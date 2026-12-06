/**
 * The site's MCP server (https://modelcontextprotocol.io): read-only tools over the archive for AI agents, served
 * statelessly over streamable HTTP at /mcp by the Cloudflare Worker (src/lib/hosting/worker.ts routes it here).
 *
 * Every answer comes from files the static build publishes, so the server can say nothing the site does not:
 * search runs over /agents/index.json (src/lib/agents/agent-index.ts), and a page is its Markdown rendition. Every
 * result carries the page URL and its Markdown URL, for citation.
 *
 * Discovery: /.well-known/mcp/server-card.json (src/lib/agents/discovery.ts) names this endpoint.
 *
 * No node or Next.js imports: this file is bundled into the Worker, and loaded only when /mcp is asked for.
 */

import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { AGENT_RECORD_TYPES, createAgentSearch, pagePath, type AgentIndex, type AgentSearch } from './agent-search';
import { MCP_SERVER_NAME, MCP_SERVER_VERSION } from './mcp-constants';

export { MCP_PATH, MCP_SERVER_NAME, MCP_SERVER_VERSION, MCP_TOOL_NAMES } from './mcp-constants';

/** What the server reads: the search index and a published text file, both by site path. */
export interface McpSources {
  site: string;
  loadIndex(): Promise<AgentIndex>;
  /** A published text file by site path, such as /archive/person/ashoka.md, or null if there is none. */
  readText(path: string): Promise<string | null>;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });
const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] });
const failure = (message: string): CallToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

const TYPE = z.enum(AGENT_RECORD_TYPES);
const TYPE_HELP =
  '"entity" for archive records (people, events, texts, sites, polities, artifacts, traditions, concepts, cosmology), ' +
  '"article", "learning" for learning paths, "debate", "source" for bibliography entries';

export const MCP_INSTRUCTIONS =
  'Read-only access to The Bharat Repo, an evidence-based archive of the history, knowledge and living traditions of ' +
  'Bharat (India) and Sanatana Dharma. Every dating and claim cites its sources and carries an evidence grade from A ' +
  '(directly attested) to E (speculative); traditional (Puranic) chronology is marked as tradition, never as dated ' +
  'history. Use search_archive to find pages, then read_page for the full record with its datings, graded claims and ' +
  'citations. Cite the page URL and give the evidence grade when you repeat a claim. Content is CC BY-SA 4.0.';

function buildServer(sources: McpSources, search: () => Promise<AgentSearch>): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, title: 'The Bharat Repo', version: MCP_SERVER_VERSION, websiteUrl: sources.site },
    { instructions: MCP_INSTRUCTIONS },
  );

  server.registerTool(
    'search_archive',
    {
      title: 'Search the archive',
      description:
        'Keyword search across every archive record, article, learning path, debate and source. Accents and case are ignored ' +
        '("asoka" finds Aśoka) and Devanagari works. Returns ranked pages with a summary, the dating that stands for each ' +
        '(marked "(tradition)" for traditional reckonings), the page URL and its Markdown URL. Read a result with read_page.',
      inputSchema: z.object({
        query: z.string().min(1).max(200).describe('Keywords, such as "Ashoka edicts" or "Indus script"'),
        type: TYPE.optional().describe(`Only pages of one type: ${TYPE_HELP}`),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum results, default 10'),
      }),
      annotations: READ_ONLY,
    },
    async ({ query, type, limit }) => {
      const results = (await search()).search(query, { type, limit: limit ?? 10 });
      return json({ query, count: results.length, results, ...(results.length ? {} : { hint: 'No page matches every word. Try fewer or other words, or the English name.' }) });
    },
  );

  server.registerTool(
    'read_page',
    {
      title: 'Read a page as Markdown',
      description:
        'The full Markdown of one page: for an archive record its datings and claims with evidence grades, numbered citations, ' +
        'relations and the cited works with verified identifiers; for an article, learning path or debate its full text. ' +
        'Pass a path or URL from search_archive or browse_archive, such as "/archive/person/ashoka". "/" is the reading guide to the whole site.',
      inputSchema: z.object({ path: z.string().min(1).max(300).describe('Site path or full URL, with or without ".md"') }),
      annotations: READ_ONLY,
    },
    async ({ path }) => {
      const page = pagePath(path, sources.site);
      if (page === null) return failure(`"${path}" is not a page of ${sources.site}. Use a path from search_archive, such as /archive/person/ashoka.`);
      if (page !== '/' && !(await search()).find(page)) {
        return failure(`There is no page at ${page}, or it has no Markdown version. Pages in other languages and index pages are HTML only; use search_archive to find the record.`);
      }
      const markdown = await sources.readText(page === '/' ? '/index.md' : `${page}.md`);
      return markdown === null ? failure(`The Markdown of ${page} could not be read.`) : text(markdown);
    },
  );

  server.registerTool(
    'browse_archive',
    {
      title: 'List pages of one type',
      description: 'Every page of one type in alphabetical order, a page of results at a time, with the same fields as search_archive. Use nextOffset to continue.',
      inputSchema: z.object({
        type: TYPE.describe(TYPE_HELP),
        offset: z.number().int().min(0).optional().describe('Start of the page, default 0'),
        limit: z.number().int().min(1).max(200).optional().describe('Page size, default 50'),
      }),
      annotations: READ_ONLY,
    },
    async ({ type, offset, limit }) => json({ type, ...(await search()).browse(type, offset ?? 0, limit ?? 50) }),
  );

  server.registerTool(
    'get_overview',
    {
      title: 'About the archive',
      description: 'What the archive is, how evidence is graded, how datings and the two lenses (scholarship and tradition) work, how many pages of each type there are, the open data downloads, and the licence. Call it first if the archive is new to you.',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => {
      const [guide, s] = await Promise.all([sources.readText('/llms.txt'), search()]);
      return text(`Pages by type: ${Object.entries(s.counts()).map(([t, n]) => `${t} ${n}`).join(', ')}.\n\n${guide ?? `The reading guide is at ${sources.site}/llms.txt.`}`);
    },
  );

  return server;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
};

/**
 * The /mcp endpoint. The index is read on first use and kept for the life of the isolate; a failed read is not kept,
 * so the next request tries again.
 */
export function createMcpEndpoint(sources: McpSources) {
  let pending: Promise<AgentSearch> | null = null;
  const search = () => {
    pending ??= sources.loadIndex().then(createAgentSearch, (error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
  const handler = createMcpHandler(() => buildServer(sources, search));

  return async function handle(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } });
    const response = await handler.fetch(request);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
