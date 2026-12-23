/**
 * The A2A agent (https://a2a-protocol.org, JSON-RPC binding) at /a2a, described by /.well-known/agent-card.json.
 *
 * Deterministic: no language model. Each message is answered at once with a Message (A2A allows a direct Message
 * instead of a Task for simple interactions), made by the same read-only tools as the MCP server (src/lib/mcp/tools.ts):
 *
 *   search     a data part {"skill":"search","query":...} or any plain text: the best matches with their datings
 *   get_entry  {"skill":"get_entry","id":...} or a text that is a record id or URL: the record with its citations
 *   cite       {"skill":"cite","id":...} or a text "cite <id or URL>": the citation, URL and licence
 *   timeline   {"skill":"timeline","from":-300,"to":-250}: entities in a span of years
 *
 * Versions: 1.0 (methods SendMessage, GetTask, ...; ROLE_* roles; parts without a kind) and 0.3 (message/send,
 * tasks/get, ...; kind discriminators), chosen by the A2A-Version header, empty meaning 0.3 as the specification says.
 * No tasks are kept, so GetTask and CancelTask answer TaskNotFoundError; streaming and push notifications are not
 * offered (the card says so) and answer UnsupportedOperationError.
 */

import { A2A_PATH } from '../agents/endpoints';
import { TOOLS, ToolError, checkArguments, type ToolContext } from '../mcp/tools';

export const A2A_VERSIONS = ['1.0', '0.3'] as const;
type Version = (typeof A2A_VERSIONS)[number];

export const A2A_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  taskNotFound: -32001,
  unsupportedOperation: -32004,
  contentTypeNotSupported: -32005,
  extendedCardNotConfigured: -32007,
  versionNotSupported: -32009,
} as const;

export const A2A_SKILLS = [
  {
    id: 'search',
    name: 'Search the archive',
    description: 'Find people, events, texts, sites, polities, articles, sources, learning paths and debates by name or topic. Send plain text, or a data part {"skill":"search","query":"...","limit":10}.',
    tags: ['search', 'history', 'india'],
    examples: ['Ashoka', 'Harappan seals', '{"skill":"search","query":"Kalidasa","type":"person"}'],
  },
  {
    id: 'get_entry',
    name: 'Get an entry with its citations',
    description: 'The full record of an entity, article, source or debate: datings with evidence grades (A to E), claims with cited sources, relations and the canonical URL. Send its id or URL, or {"skill":"get_entry","id":"person.ashoka"}.',
    tags: ['record', 'citations', 'evidence'],
    examples: ['person.ashoka', 'https://www.thebharatrepo.com/history/maurya-empire', '{"skill":"get_entry","id":"debate.date-of-the-rigveda"}'],
  },
  {
    id: 'cite',
    name: 'Cite a record',
    description: 'A citation string, BibTeX, the canonical URL and the licence (CC BY-SA 4.0) for any page. Send "cite <id or URL>" or {"skill":"cite","id":"..."}.',
    tags: ['citation', 'licence'],
    examples: ['cite person.ashoka', '{"skill":"cite","id":"src.thapar-2002-early-india"}'],
  },
  {
    id: 'timeline',
    name: 'Entities in a span of years',
    description: 'Entities whose datings overlap a range of years, oldest first; negative years are BCE, there is no year 0. Send {"skill":"timeline","from":-300,"to":-250}.',
    tags: ['timeline', 'chronology'],
    examples: ['{"skill":"timeline","from":-300,"to":-250,"lens":"scholarship"}'],
  },
  {
    id: 'get_family',
    name: 'Family of a person',
    description: 'Parents (by law, by birth, as begetter and of every other kind), spouses, siblings, children, co-spouses, in-laws, cousins and other bonds of a person, each tie with the telling that states it and its cited locator; what a character asserts is listed apart. Send {"skill":"get_family","focus":"<person id>"}; add "telling" for one telling only and "depth" (1 to 3) for the relatives\' own families.',
    tags: ['kinship', 'family', 'tellings'],
    examples: ['{"skill":"get_family","focus":"person.rama"}', '{"skill":"get_family","focus":"person.rama","telling":"valmiki-ce","depth":2}'],
  },
  {
    id: 'get_lineage',
    name: 'Recited lineage of a house',
    description: 'The line of a house as each telling recites it, with name-only nodes for figures the texts only list, the recitations aligned row by row, and the catalogues of names a passage lists together. Send {"skill":"get_lineage","id":"<lineage id or house id>"}, or {"skill":"get_lineage"} to list every lineage.',
    tags: ['lineage', 'genealogy', 'tellings'],
    examples: ['{"skill":"get_lineage"}', '{"skill":"get_lineage","id":"polity.ikshvaku-dynasty"}'],
  },
] as const;

type SkillId = (typeof A2A_SKILLS)[number]['id'];

interface Part {
  text?: string;
  data?: unknown;
  kind?: string;
  mediaType?: string;
}

function rpc(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', ...body }), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
}

function error(id: unknown, code: number, message: string, reason: string, status = 200): Response {
  return rpc(status, { id: id ?? null, error: { code, message, data: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'a2a-protocol.org' }] } });
}

/** The version a request asks for: the A2A-Version header or query parameter, empty meaning 0.3. Null when unsupported. */
export function requestedVersion(request: Request): Version | null {
  const raw = request.headers.get('a2a-version') ?? new URL(request.url).searchParams.get('A2A-Version') ?? '';
  if (raw.trim() === '') return '0.3';
  const m = /^(\d+)\.(\d+)/.exec(raw.trim()) ?? /^(\d+)$/.exec(raw.trim());
  if (!m) return null;
  const v = `${m[1]}.${m[2] ?? '0'}`;
  return (A2A_VERSIONS as readonly string[]).includes(v) ? (v as Version) : null;
}

/** Which skill a message asks for, with its arguments. */
export function interpret(parts: readonly Part[]): { skill: SkillId; args: Record<string, unknown> } | null {
  for (const p of parts) {
    if (p.data && typeof p.data === 'object' && !Array.isArray(p.data)) {
      const { skill, ...args } = p.data as Record<string, unknown>;
      if (typeof skill === 'string' && A2A_SKILLS.some((s) => s.id === skill)) return { skill: skill as SkillId, args };
    }
  }
  const text = parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join(' ')
    .trim();
  if (!text) return null;
  const cite = /^cite\s+(.+)$/i.exec(text);
  if (cite) return { skill: 'cite', args: { id: cite[1].trim() } };
  return { skill: 'search', args: { query: text.slice(0, 200) } };
}

const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

async function runSkill(skill: SkillId, args: Record<string, unknown>, ctx: ToolContext): Promise<{ text: string; data: Record<string, unknown> }> {
  if (skill === 'search') {
    // A plain text that names a record is a request for that record.
    const query = typeof args.query === 'string' ? args.query : '';
    if ((await ctx.archive('en')).resolve(query)) return runSkill('get_entry', { id: query }, ctx);
    const t = tool('search');
    const data = await t.handler(checkArguments(t.inputSchema, { query, ...args }), ctx);
    const results = data.results as { name: string; dating: string | null; url: string; id: string }[];
    const lines = results.map((r, i) => `${i + 1}. ${r.name}${r.dating ? ` (${r.dating})` : ''}: ${r.url} [${r.id}]`);
    return { text: results.length ? `${data.total} matches for "${query}":\n${lines.join('\n')}` : `No matches for "${query}".`, data };
  }
  if (skill === 'get_entry') {
    const id = typeof args.id === 'string' ? args.id : '';
    const ref = (await ctx.archive('en')).resolve(id);
    if (!ref) throw new ToolError(`no record found for "${id}"; search for it first`);
    const name = ref.kind === 'entity' ? 'get_entity' : ref.kind === 'article' ? 'get_article' : ref.kind === 'source' ? 'get_source' : ref.kind === 'debate' ? 'get_debate' : 'cite';
    const t = tool(name);
    const wanted = Object.fromEntries(Object.entries({ id: ref.id, lang: args.lang, include_markdown: args.include_markdown }).filter(([k, v]) => v !== undefined && k in (t.inputSchema.properties as object)));
    const data = await t.handler(checkArguments(t.inputSchema, wanted), ctx);
    const title = (data.name ?? data.title ?? data.citation ?? ref.id) as string;
    const dating = typeof data.dating === 'string' ? ` (${data.dating})` : '';
    const markdown = typeof data.markdown === 'string' ? `\n\n${data.markdown}` : '';
    return { text: `${title}${dating}: ${(data.url as string) ?? ''}${markdown}`, data };
  }
  const t = tool(skill);
  const data = await t.handler(checkArguments(t.inputSchema, args), ctx);
  if (skill === 'cite') return { text: `${data.text as string}\n\n${data.bibtex as string}`, data };
  if (skill === 'get_family') return { text: familyText(data), data };
  if (skill === 'get_lineage') return { text: lineageText(data), data };
  const entities = data.entities as { name: string; url: string; dating: { when: string; grade: string } }[];
  return { text: `${data.total} entities between ${data.from} and ${data.to}:\n${entities.map((e) => `- ${e.name} (${e.dating.when}, grade ${e.dating.grade}): ${e.url}`).join('\n')}`, data };
}

interface FamilyLine { name: string; termLabel?: string; label?: string; parentageLabel?: string; asTold: string; saidBy?: string; statusLabel?: string }

/** The get_family result as plain text: the focus's relatives, one per line, each with the telling that says so. */
function familyText(data: Record<string, unknown>): string {
  const focus = data.focus as { name: string; url: string };
  const [self] = data.people as Record<string, FamilyLine[]>[];
  if (!self) return data.note as string;
  const lines = ['parents', 'spouses', 'siblings', 'children', 'coSpouses', 'inLaws', 'siblingsInLaw', 'cousins', 'bonds', 'asserted', 'qualified'].flatMap((group) =>
    self[group].map((l) => `- ${l.termLabel ?? l.label}: ${l.name}${l.parentageLabel ? `, ${l.parentageLabel}` : ''}${l.statusLabel ? ` (${l.statusLabel})` : ''}. ${l.asTold}${l.saidBy ? `. ${l.saidBy}` : ''}`),
  );
  return `Family of ${focus.name} (${focus.url}):\n${lines.join('\n')}`;
}

/** The get_lineage result as plain text: the list of lineages, or each recitation of a house with its members in order. */
function lineageText(data: Record<string, unknown>): string {
  const lineages = data.lineages as Record<string, unknown>[];
  if (!data.house) return `${data.total} lineages:\n${lineages.map((l) => `- ${l.id as string}: ${(l.house as { name: string }).name}, ${l.telling as string}, ${l.members as number} members`).join('\n')}`;
  const house = data.house as { name: string };
  return lineages
    .map((l) => {
      const members = (l.members as { entity?: { name: string }; name?: { en: string } }[]).map((m) => m.entity?.name ?? m.name!.en);
      return `${house.name}, ${l.asTold as string} (${l.id as string}):\n${members.join(' > ')}`;
    })
    .join('\n\n');
}

/** A reply Message in the shape of the version asked for. */
function reply(version: Version, text: string, data: Record<string, unknown> | null, contextId: string | undefined, isError: boolean) {
  const messageId = crypto.randomUUID();
  const meta = isError ? { metadata: { error: true } } : {};
  if (version === '1.0') {
    const parts = [{ text }, ...(data ? [{ data, mediaType: 'application/json' }] : [])];
    return { message: { messageId, ...(contextId ? { contextId } : {}), role: 'ROLE_AGENT', parts, ...meta } };
  }
  const parts = [{ kind: 'text', text }, ...(data ? [{ kind: 'data', data }] : [])];
  return { kind: 'message', messageId, ...(contextId ? { contextId } : {}), role: 'agent', parts, ...meta };
}

const METHODS: Record<Version, { send: string; stream: string; get: string; cancel: string; others: string[] }> = {
  '1.0': { send: 'SendMessage', stream: 'SendStreamingMessage', get: 'GetTask', cancel: 'CancelTask', others: ['ListTasks', 'SubscribeToTask', 'CreateTaskPushNotificationConfig', 'GetTaskPushNotificationConfig', 'ListTaskPushNotificationConfig', 'DeleteTaskPushNotificationConfig'] },
  '0.3': { send: 'message/send', stream: 'message/stream', get: 'tasks/get', cancel: 'tasks/cancel', others: ['tasks/resubscribe', 'tasks/pushNotificationConfig/set', 'tasks/pushNotificationConfig/get', 'tasks/pushNotificationConfig/list', 'tasks/pushNotificationConfig/delete'] },
};

export interface A2AOptions {
  context(): Promise<ToolContext>;
  onError?(error: unknown, method: string): void;
}

export function createA2AServer(options: A2AOptions) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'POST') {
      const res = error(null, A2A_ERRORS.invalidRequest, `Send A2A JSON-RPC requests with POST to ${A2A_PATH}; the Agent Card is at /.well-known/agent-card.json`, 'METHOD_NOT_ALLOWED', 405);
      res.headers.set('Allow', 'POST, OPTIONS');
      return res;
    }
    if (Number(request.headers.get('content-length') ?? '0') > 64 * 1024) return error(null, A2A_ERRORS.invalidRequest, 'Request body larger than 64 KiB', 'TOO_LARGE', 413);
    const text = await request.text();
    if (text.length > 64 * 1024) return error(null, A2A_ERRORS.invalidRequest, 'Request body larger than 64 KiB', 'TOO_LARGE', 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return error(null, A2A_ERRORS.parse, 'Invalid JSON payload', 'PARSE_ERROR', 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      return error(body?.id, A2A_ERRORS.invalidRequest, 'Request payload validation error', 'INVALID_REQUEST', 400);
    }
    const { id, method } = body as { id: unknown; method: string };
    const version = requestedVersion(request);
    if (!version) return error(id, A2A_ERRORS.versionNotSupported, `A2A version not supported; this agent speaks ${A2A_VERSIONS.join(' and ')}`, 'VERSION_NOT_SUPPORTED', 400);
    const m = METHODS[version];
    const params = (body.params ?? {}) as Record<string, unknown>;

    if (method === m.get || method === m.cancel) {
      return error(id, A2A_ERRORS.taskNotFound, 'Task not found: this agent answers every message at once and keeps no tasks', 'TASK_NOT_FOUND');
    }
    if (method === m.stream || m.others.includes(method)) return error(id, A2A_ERRORS.unsupportedOperation, `${method} is not supported: no streaming, push notifications or stored tasks`, 'UNSUPPORTED_OPERATION');
    if (method === 'GetExtendedAgentCard' || method === 'agent/getAuthenticatedExtendedCard') return error(id, A2A_ERRORS.extendedCardNotConfigured, 'There is no extended Agent Card', 'EXTENDED_AGENT_CARD_NOT_CONFIGURED');
    if (method !== m.send) return error(id, A2A_ERRORS.methodNotFound, 'Method not found', 'METHOD_NOT_FOUND');

    const message = params.message as { parts?: unknown; contextId?: string; messageId?: string } | undefined;
    if (!message || !Array.isArray(message.parts) || message.parts.length === 0) return error(id, A2A_ERRORS.invalidParams, 'Invalid parameters: message.parts must hold at least one part', 'INVALID_PARAMS');
    const parts = message.parts as Part[];
    const asked = interpret(parts);
    if (!asked) return error(id, A2A_ERRORS.contentTypeNotSupported, 'Send a text part, or a data part naming a skill (search, get_entry, cite, timeline)', 'CONTENT_TYPE_NOT_SUPPORTED');
    try {
      const { text: answer, data } = await runSkill(asked.skill, asked.args, await options.context());
      return rpc(200, { id, result: reply(version, answer, data, message.contextId, false) });
    } catch (e) {
      if (e instanceof ToolError) return rpc(200, { id, result: reply(version, `Error: ${e.message}`, null, message.contextId, true) });
      options.onError?.(e, method);
      return error(id, A2A_ERRORS.internal, 'Internal error', 'INTERNAL', 500);
    }
  };
}
