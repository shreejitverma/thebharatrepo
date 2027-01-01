/**
 * The site's MCP server (https://modelcontextprotocol.io): read-only tools over the archive for AI agents, served
 * statelessly over streamable HTTP at /mcp by the Cloudflare Worker (src/lib/hosting/worker.ts routes it here).
 *
 * Every answer comes from files the static build publishes, so the server can say nothing the site does not:
 * search runs over /agents/index.json (src/lib/agents/agent-index.ts), and a page is its Markdown rendition. Every
 * result carries the page URL and its Markdown URL, for citation.
 *
 * The record tools (get_entity, get_article, get_source, list_debates, get_debate, timeline, cite, get_family, get_lineage) answer with
 * structured data from the open data export, /data/archive.json and its translation files (src/lib/mcp/tools.ts, shared with the A2A agent):
 * every dating with its grade, method and lens, every claim with its cited works, relations, and how to cite.
 *
 * Discovery: /.well-known/mcp/server-card.json (src/lib/agents/discovery.ts) names this endpoint.
 *
 * No node or Next.js imports: this file is bundled into the Worker, and loaded only when /mcp is asked for.
 */

import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { AGENT_PAGE_TYPES, AGENT_RECORD_TYPES, LINEAGE_NAME_TYPE, createAgentSearch, pagePath, type AgentIndex, type AgentSearch } from './agent-search';
import { MCP_SERVER_NAME, MCP_SERVER_VERSION } from './mcp-constants';
import type { Archive, Lang } from '../mcp/archive';
import { TOOLS, ToolError, checkArguments, type ToolContext, type ToolDefinition } from '../mcp/tools';

export { MCP_PATH, MCP_SERVER_NAME, MCP_SERVER_VERSION, MCP_TOOL_NAMES } from './mcp-constants';

/** What the server reads: the search index and a published text file, both by site path. */
export interface McpSources {
  site: string;
  loadIndex(): Promise<AgentIndex>;
  /** A published text file by site path, such as /archive/person/ashoka.md, or null if there is none. */
  readText(path: string): Promise<string | null>;
  /** The open data export, indexed (src/lib/mcp/archive.ts), with the text of a language read, for the record tools. Without it they are not offered. */
  loadArchive?(lang: Lang): Promise<Archive>;
  /** Today's date, YYYY-MM-DD, for "accessed" in citations. */
  today?(): string;
}

/** The record tools of src/lib/mcp/tools.ts that the server offers; `search` is search_archive's job here. */
export const RECORD_TOOLS: readonly ToolDefinition[] = TOOLS.filter((t) => t.name !== 'search');

/** A zod schema for the small JSON Schema subset the record tools use, so the SDK lists and validates them. */
export function zodFor(schema: Record<string, unknown>): z.ZodObject {
  const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
  const required = new Set((schema.required as string[] | undefined) ?? []);
  const shape: Record<string, z.ZodType> = {};
  for (const [name, p] of Object.entries(properties)) {
    let field: z.ZodType;
    if (p.enum) field = z.enum(p.enum as [string, ...string[]]);
    else if (p.type === 'string') {
      let str = z.string();
      if (typeof p.minLength === 'number') str = str.min(p.minLength);
      if (typeof p.maxLength === 'number') str = str.max(p.maxLength);
      field = str;
    } else if (p.type === 'integer') {
      let int = z.number().int();
      if (typeof p.minimum === 'number') int = int.min(p.minimum);
      if (typeof p.maximum === 'number') int = int.max(p.maximum);
      field = int;
    } else if (p.type === 'boolean') field = z.boolean();
    else throw new Error(`record tool parameter ${name} has a type this converter does not know`);
    if (typeof p.description === 'string') field = field.describe(p.description);
    shape[name] = required.has(name) ? field : field.optional();
  }
  return z.object(shape).strict();
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });
const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] });
const failure = (message: string): CallToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

const TYPE = z.enum(AGENT_RECORD_TYPES);
const TYPE_HELP =
  '"entity" for archive records (people, events, texts, sites, polities, artifacts, traditions, concepts, cosmology), ' +
  '"article", "learning" for learning paths, "debate", "source" for bibliography entries, "lineage-name" for figures only a recited lineage names, which have no page';

export const MCP_INSTRUCTIONS =
  'Read-only access to The Bharat Repo, an evidence-based archive of the history, knowledge and living traditions of ' +
  'Bharat (India) and Sanatana Dharma. Every dating and claim cites its sources and carries an evidence grade from A ' +
  '(directly attested) to E (speculative); traditional (Puranic) chronology is marked as tradition, never as dated ' +
  'history. Use search_archive to find pages, then read_page for the full record with its datings, graded claims and ' +
  'citations, or get_entity, get_article, get_source and get_debate for the same record as structured data; timeline ' +
  'lists entities in a span of years (negative years are BCE, no year 0) and cite gives a citation, BibTeX and the ' +
  'licence. get_family gives the kinship of a person and get_lineage the recited line of a house, every tie with the ' +
  'telling that states it and its locator; tellings that disagree are all given. Cite the page URL and give the evidence grade when you repeat a claim. Content is CC BY-SA 4.0.';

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
        '(marked "(tradition)" for traditional reckonings), the page URL and its Markdown URL. Read a result with read_page. ' +
        'A name lists first the records titled with it, then those that have it as another name, those that share it (told apart by their qualifier) and last the figures only a lineage names: ' +
        'type "lineage-name", with no page of their own and a lineage id to call get_lineage with.',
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
      const s = await search();
      const lineage = s.lineageOn(page);
      if (lineage) return failure(`${page} has no Markdown version. Call get_lineage with id ${lineage} to read this lineage.`);
      if (page !== '/' && !s.find(page)) {
        return failure(`There is no page at ${page}, or it has no Markdown version. Pages in other languages and index pages are HTML only; use search_archive to find the record.`);
      }
      const markdown = await sources.readText(page === '/' ? '/home.md' : `${page}.md`);
      return markdown === null ? failure(`The Markdown of ${page} could not be read.`) : text(markdown);
    },
  );

  server.registerTool(
    'browse_archive',
    {
      title: 'List pages of one type',
      description: 'Every page (or name in a lineage) of one type in alphabetical order, a page of results at a time, with the same fields as search_archive. Use nextOffset to continue.',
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
      const counts = s.counts();
      const lineageNames = counts[LINEAGE_NAME_TYPE];
      return text(`Pages by type: ${AGENT_PAGE_TYPES.map((t) => `${t} ${counts[t]}`).join(', ')}.${lineageNames ? ` Figures only a lineage names, without a page: ${lineageNames}.` : ''}\n\n${guide ?? `The reading guide is at ${sources.site}/llms.txt.`}`);
    },
  );

  if (sources.loadArchive) {
    const loadArchive = sources.loadArchive;
    const context: ToolContext = { archive: loadArchive, markdown: sources.readText, today: sources.today ?? (() => new Date().toISOString().slice(0, 10)) };
    for (const tool of RECORD_TOOLS) {
      server.registerTool(
        tool.name,
        { title: tool.title, description: tool.description, inputSchema: zodFor(tool.inputSchema), annotations: tool.annotations },
        async (args: Record<string, unknown>) => {
          try {
            const data = await tool.handler(checkArguments(tool.inputSchema, args), context);
            return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
          } catch (error) {
            if (error instanceof ToolError) return failure(`Error: ${error.message}`);
            throw error;
          }
        },
      );
    }
  }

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
