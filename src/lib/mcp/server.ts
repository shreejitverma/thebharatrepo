/**
 * The MCP endpoint (/mcp): the Streamable HTTP transport of the Model Context Protocol, stateless, answering every
 * request with one JSON object (never an event stream: no tool here reports progress).
 *
 * Both eras of the protocol are served on the one endpoint, as a dual-era server
 * (https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning):
 *
 * - Modern (2026-07-28): every request carries its protocol version in params._meta and in the MCP-Protocol-Version
 *   header, with Mcp-Method (and Mcp-Name for tools/call) mirroring the body. No handshake; `server/discover` tells
 *   a client what is supported. Header and body must agree (400, HeaderMismatch -32020); an unknown version is
 *   400 with UnsupportedProtocolVersionError (-32022); an unknown method 404 with -32601.
 * - Legacy (2025-11-25, 2025-06-18, 2025-03-26): an `initialize` request negotiates the version; later requests
 *   name it in MCP-Protocol-Version (a request without the header is taken as 2025-03-26, as the specification
 *   allows). No session id is minted: every request stands alone, which a server may do.
 *
 * GET and DELETE are 405 (no server-initiated stream, no sessions). CORS is open: the server is public, read-only and
 * holds no credentials, so every origin is allowed; an Origin header that is not an origin at all is refused (403),
 * which is the validation the transport requires.
 *
 * No node imports: bundled into the Cloudflare Worker.
 */

import {
  LEGACY_PROTOCOL_VERSIONS, MCP_SERVER_NAME, MCP_SERVER_TITLE, MCP_SERVER_VERSION, MODERN_PROTOCOL_VERSIONS, SERVER_CARD_PATH, SUPPORTED_PROTOCOL_VERSIONS,
} from '../agents/endpoints';
import { DATA_LICENSE, SITE_URL } from '../content/site-url';
import { TOOLS, ToolError, checkArguments, type ToolContext, type ToolDefinition } from './tools';

/** JSON-RPC and MCP error codes. */
export const ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  headerMismatch: -32020,
  unsupportedVersion: -32022,
} as const;

/** The largest request body read, in bytes: tool arguments are a few short strings. */
export const MAX_BODY_BYTES = 64 * 1024;

/** How long a client may reuse a tools/list or server/discover result (modern `ttlMs`): the tools change only with a deploy. */
const LIST_TTL_MS = 60 * 60 * 1000;

const META = 'io.modelcontextprotocol/protocolVersion';

export const INSTRUCTIONS = [
  'The Bharat Repo is an evidence-based archive of the history, knowledge and living traditions of Bharat (India) and Sanatana Dharma.',
  'Every dating and claim cites its sources and carries an evidence grade: A directly attested, B strong scholarly consensus, C reasoned estimate (debated), D traditional reckoning, E speculative or fringe.',
  'Two lenses keep evidence and tradition apart: scholarship (dating from evidence) and tradition (traditional reckonings such as Puranic chronology); a traditional date is never presented as dated history.',
  'Start with search, then get_entity, get_article, get_source or get_debate for the full record; timeline lists entities overlapping a span of years (negative years are BCE, no year 0).',
  'When you use the archive in an answer, give the grade with each date, cite the sources the record cites, and link the page: cite returns the citation and URL.',
  `Content is ${DATA_LICENSE}: attribute The Bharat Repo with a link to the canonical page. All tools are read-only; no authentication. Site: ${SITE_URL}. Bulk data: ${SITE_URL}/data/archive.json.`,
].join(' ');

const SERVER_INFO = { name: MCP_SERVER_NAME, title: MCP_SERVER_TITLE, version: MCP_SERVER_VERSION, websiteUrl: SITE_URL };

/** Headers of every response from the endpoint. */
export const MCP_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};

const PREFLIGHT_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  // Any request header: MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Param-*, Mcp-Session-Id, Last-Event-ID.
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

type JsonRpcId = string | number;

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId | null;
  method: string;
  params?: Record<string, unknown>;
}

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...MCP_HEADERS, 'Content-Type': 'application/json', ...extra } });
}

function rpcError(status: number, id: JsonRpcId | null | undefined, code: number, message: string, data?: unknown): Response {
  return json(status, { jsonrpc: '2.0', ...(id === undefined || id === null ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } });
}

function rpcResult(id: JsonRpcId, result: unknown): Response {
  return json(200, { jsonrpc: '2.0', id, result });
}

/** A header value as Mcp-Name and Mcp-Param-* carry it: plain, or "=?base64?<UTF-8 in Base64>?=". Null when it cannot be decoded. */
export function decodeHeaderValue(value: string): string | null {
  const m = /^=\?base64\?(.*)\?=$/.exec(value);
  if (!m) return value;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(m[1])) return null;
  try {
    const bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Whether an Origin header is an origin: "null", or a scheme, host and optional port with nothing else. */
export function validOrigin(origin: string): boolean {
  if (origin === 'null') return true;
  try {
    const url = new URL(origin);
    return /^https?:$/.test(url.protocol) && url.origin === origin;
  } catch {
    return false;
  }
}

function toolListing(t: ToolDefinition) {
  return { name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations };
}

export interface McpServerOptions {
  /** The data the tools read, loaded on first use (src/lib/mcp/worker.ts caches it per isolate). */
  context(): Promise<ToolContext>;
  tools?: readonly ToolDefinition[];
  /** Called with an unexpected error before the client is told "internal error". */
  onError?(error: unknown, method: string): void;
}

export function createMcpServer(options: McpServerOptions) {
  const tools = options.tools ?? TOOLS;
  const byName = new Map(tools.map((t) => [t.name, t]));

  async function callTool(params: Record<string, unknown>) {
    const tool = byName.get(params.name as string)!;
    try {
      const args = checkArguments(tool.inputSchema, params.arguments);
      const structured = await tool.handler(args, await options.context());
      return { content: [{ type: 'text', text: JSON.stringify(structured) }], structuredContent: structured, isError: false };
    } catch (error) {
      if (error instanceof ToolError) return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      throw error;
    }
  }

  return async function handle(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    if (origin !== null && !validOrigin(origin)) return rpcError(403, null, ERRORS.invalidRequest, 'Forbidden: the Origin header is not a valid origin');

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...MCP_HEADERS, ...PREFLIGHT_HEADERS } });
    if (request.method !== 'POST') {
      const message = `Method not allowed: send JSON-RPC messages with POST. This server keeps no sessions and opens no event stream. Server card: ${SITE_URL}${SERVER_CARD_PATH}`;
      return json(405, { jsonrpc: '2.0', error: { code: ERRORS.invalidRequest, message } }, { Allow: 'POST, OPTIONS' });
    }

    const length = Number(request.headers.get('content-length') ?? '0');
    if (length > MAX_BODY_BYTES) return rpcError(413, null, ERRORS.invalidRequest, `Request body larger than ${MAX_BODY_BYTES} bytes`);
    const type = request.headers.get('content-type') ?? '';
    if (!/^application\/json\b/i.test(type)) return rpcError(415, null, ERRORS.invalidRequest, 'Content-Type must be application/json');
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return rpcError(413, null, ERRORS.invalidRequest, `Request body larger than ${MAX_BODY_BYTES} bytes`);

    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return rpcError(400, null, ERRORS.parse, 'Parse error: the body is not JSON');
    }
    if (Array.isArray(message)) return rpcError(400, null, ERRORS.invalidRequest, 'JSON-RPC batches are not supported: send one message per request');
    if (typeof message !== 'object' || message === null || (message as { jsonrpc?: unknown }).jsonrpc !== '2.0') {
      return rpcError(400, null, ERRORS.invalidRequest, 'Invalid request: expected a JSON-RPC 2.0 object');
    }
    const msg = message as Partial<JsonRpcRequest> & { result?: unknown; error?: unknown };
    // A response or a notification (notifications/initialized, notifications/cancelled): accepted, nothing to answer.
    if (typeof msg.method !== 'string') {
      if ('result' in msg || 'error' in msg) return new Response(null, { status: 202, headers: MCP_HEADERS });
      return rpcError(400, msg.id, ERRORS.invalidRequest, 'Invalid request: "method" must be a string');
    }
    if (msg.id === undefined) return new Response(null, { status: 202, headers: MCP_HEADERS });
    const id = msg.id;
    if (id === null || (typeof id !== 'string' && typeof id !== 'number')) return rpcError(400, null, ERRORS.invalidRequest, 'Invalid request: "id" must be a string or a number');
    if (msg.params !== undefined && (typeof msg.params !== 'object' || msg.params === null || Array.isArray(msg.params))) {
      return rpcError(400, id, ERRORS.invalidRequest, 'Invalid request: "params" must be an object');
    }
    const params = (msg.params ?? {}) as Record<string, unknown>;
    const method = msg.method;
    const header = request.headers.get('mcp-protocol-version');
    const meta = params._meta as Record<string, unknown> | undefined;
    const declared = meta && typeof meta === 'object' ? meta[META] : undefined;
    const modern = declared !== undefined || (header !== null && MODERN_PROTOCOL_VERSIONS.includes(header));

    let version: string;
    if (modern) {
      if (typeof declared !== 'string') return rpcError(400, id, ERRORS.headerMismatch, `Header mismatch: MCP-Protocol-Version ${header} needs params._meta["${META}"] in the body`);
      if (header === null) return rpcError(400, id, ERRORS.headerMismatch, 'Header mismatch: the MCP-Protocol-Version header is missing');
      if (header !== declared) return rpcError(400, id, ERRORS.headerMismatch, `Header mismatch: MCP-Protocol-Version header value '${header}' does not match body value '${declared}'`);
      if (!MODERN_PROTOCOL_VERSIONS.includes(declared)) {
        return rpcError(400, id, ERRORS.unsupportedVersion, 'Unsupported protocol version', { supported: SUPPORTED_PROTOCOL_VERSIONS, requested: declared });
      }
      const mcpMethod = request.headers.get('mcp-method');
      if (mcpMethod === null) return rpcError(400, id, ERRORS.headerMismatch, 'Header mismatch: the Mcp-Method header is missing');
      if (mcpMethod !== method) return rpcError(400, id, ERRORS.headerMismatch, `Header mismatch: Mcp-Method header value '${mcpMethod}' does not match body value '${method}'`);
      if (method === 'tools/call') {
        const raw = request.headers.get('mcp-name');
        if (raw === null) return rpcError(400, id, ERRORS.headerMismatch, 'Header mismatch: the Mcp-Name header is missing');
        const name = decodeHeaderValue(raw);
        if (name === null) return rpcError(400, id, ERRORS.headerMismatch, 'Header mismatch: the Mcp-Name header is not valid Base64 UTF-8');
        if (name !== params.name) return rpcError(400, id, ERRORS.headerMismatch, `Header mismatch: Mcp-Name header value '${name}' does not match body value '${String(params.name)}'`);
      }
      version = declared;
    } else if (method === 'initialize') {
      const requested = params.protocolVersion;
      version = typeof requested === 'string' && LEGACY_PROTOCOL_VERSIONS.includes(requested) ? requested : LEGACY_PROTOCOL_VERSIONS[0];
    } else {
      version = header ?? '2025-03-26';
      if (!LEGACY_PROTOCOL_VERSIONS.includes(version)) {
        return rpcError(400, id, ERRORS.unsupportedVersion, 'Unsupported protocol version', { supported: SUPPORTED_PROTOCOL_VERSIONS, requested: version });
      }
    }

    /** Fields a modern result carries. */
    const complete = (result: Record<string, unknown>, cacheable = false) =>
      modern ? { resultType: 'complete', ...result, ...(cacheable ? { ttlMs: LIST_TTL_MS, cacheScope: 'public' } : {}) } : result;
    const notFound = () => rpcError(modern ? 404 : 200, id, ERRORS.methodNotFound, `Method not found: ${method}`);

    try {
      switch (method) {
        case 'initialize':
          if (modern) return notFound();
          return rpcResult(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
        case 'server/discover':
          return rpcResult(
            id,
            complete({ supportedVersions: SUPPORTED_PROTOCOL_VERSIONS, capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO }, instructions: INSTRUCTIONS }, true),
          );
        case 'ping':
          return rpcResult(id, complete({}));
        case 'tools/list':
          return rpcResult(id, complete({ tools: tools.map(toolListing) }, true));
        case 'tools/call': {
          if (typeof params.name !== 'string' || !byName.has(params.name)) return rpcError(200, id, ERRORS.invalidParams, `Unknown tool: ${String(params.name)}. Tools: ${[...byName.keys()].join(', ')}`);
          return rpcResult(id, complete(await callTool(params)));
        }
        default:
          return notFound();
      }
    } catch (error) {
      options.onError?.(error, method);
      return rpcError(500, id, ERRORS.internal, 'Internal error');
    }
  };
}
