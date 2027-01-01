import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SUPPORTED_PROTOCOL_VERSIONS as SDK_VERSIONS } from '@modelcontextprotocol/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPublicContent, writeDataExport } from '../../../scripts/data-export';
import { exportFiles, isolateArchive } from '../mcp/__fixtures__/export';
import { SUPPORTED_PROTOCOL_VERSIONS } from './endpoints';
import { MCP_TOOL_NAMES } from './mcp-constants';
import { RECORD_TOOLS, createMcpEndpoint, zodFor } from './mcp';
import type { AgentIndex } from './agent-search';

const SITE = 'https://www.thebharatrepo.com';
const index: AgentIndex = {
  site: SITE,
  records: [
    { path: '/archive/person/ashoka', type: 'entity', title: 'Ashoka', label: 'People', summary: 'The third Maurya emperor.', when: 'c. 273 to 232 BCE' },
    { path: '/mahabharata/lineages/line#member-abhaya', type: 'lineage-name', title: 'Abhaya', label: 'Name in a lineage', summary: 'Named only in a lineage.', lineage: 'lineage.line' },
    { path: '/sources/thapar-2012', type: 'source', title: 'Asoka and the Decline of the Mauryas', label: 'Source', summary: 'Romila Thapar. 2012' },
  ],
};
const FILES: Record<string, string> = {
  '/archive/person/ashoka.md': '# Ashoka\n\nGrade A: the Maski edict names him.\n',
  '/home.md': '# The Bharat Repo\n',
  '/llms.txt': '# The Bharat Repo\n\n> Evidence-based archive.\n',
};

let indexReads = 0;
const endpoint = createMcpEndpoint({
  site: SITE,
  async loadIndex() {
    indexReads += 1;
    return index;
  },
  async readText(path) {
    return FILES[path] ?? null;
  },
});

const HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' };

/** One JSON-RPC exchange; a 2025-era answer may be framed as server-sent events. */
async function rpc(body: object) {
  const response = await endpoint(new Request(`${SITE}/mcp`, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) }));
  const text = await response.text();
  return { response, message: JSON.parse(text.startsWith('{') ? text : text.split('\n').find((l) => l.startsWith('data: '))!.slice(6)) };
}

const call = async (name: string, args: object = {}) => (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } })).message.result;

describe('MCP endpoint', () => {
  it('initializes with the server name and instructions, with open CORS and no caching', async () => {
    const { response, message } = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    expect(message.result.serverInfo.name).toBe('com.thebharatrepo/archive');
    expect(message.result.instructions).toContain('evidence grade');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('lists four read-only tools', async () => {
    const { message } = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = message.result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(['browse_archive', 'get_overview', 'read_page', 'search_archive']);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  });

  it('searches, and reads the index once however many calls come', async () => {
    const before = indexReads;
    const first = JSON.parse((await call('search_archive', { query: 'ashoka' })).content[0].text);
    expect(first.results[0]).toMatchObject({ title: 'Ashoka', url: `${SITE}/archive/person/ashoka`, markdownUrl: `${SITE}/archive/person/ashoka.md` });
    await call('search_archive', { query: 'thapar', type: 'source' });
    expect(indexReads - before).toBeLessThanOrEqual(1);
  });

  it('reads a page from a path or URL, and refuses pages it does not publish as Markdown', async () => {
    expect((await call('read_page', { path: `${SITE}/archive/person/ashoka` })).content[0].text).toContain('Maski edict');
    expect((await call('read_page', { path: '/' })).content[0].text).toBe('# The Bharat Repo\n');
    const missing = await call('read_page', { path: '/archive/person/nobody' });
    expect(missing.isError).toBe(true);
    const foreign = await call('read_page', { path: 'https://example.com/x' });
    expect(foreign.isError).toBe(true);
  });

  it('finds a figure only a lineage names, and says to open the lineage with get_lineage', async () => {
    const { results } = JSON.parse((await call('search_archive', { query: 'abhaya' })).content[0].text);
    expect(results).toEqual([{ title: 'Abhaya', type: 'lineage-name', label: 'Name in a lineage', summary: 'Named only in a lineage.', url: `${SITE}/mahabharata/lineages/line#member-abhaya`, lineage: 'lineage.line' }]);
    const page = await call('read_page', { path: results[0].url });
    expect(page.isError).toBe(true);
    expect(page.content[0].text).toBe('/mahabharata/lineages/line has no Markdown version. Call get_lineage with id lineage.line to read this lineage.');
  });

  it('browses and gives an overview with counts and the reading guide', async () => {
    const browse = JSON.parse((await call('browse_archive', { type: 'entity' })).content[0].text);
    expect(browse).toMatchObject({ type: 'entity', total: 1, nextOffset: null });
    const overview = (await call('get_overview')).content[0].text;
    // A name in a lineage is no page.
    expect(overview).toContain('Pages by type: entity 1, article 0, learning 0, debate 0, source 1. Figures only a lineage names, without a page: 1.');
    expect(overview).toContain('Evidence-based archive.');
  });

  it('answers a CORS preflight without the MCP handler', async () => {
    const response = await endpoint(new Request(`${SITE}/mcp`, { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
  });
});

describe('MCP endpoint with the record tools', () => {
  let withArchive: (request: Request) => Promise<Response>;

  beforeAll(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-mcp-sdk-'));
    try {
      writeDataExport(dir, loadPublicContent() as Parameters<typeof writeDataExport>[1], { date: '2026-12-01T00:00:00.000Z', note: null });
      withArchive = createMcpEndpoint({ site: SITE, loadIndex: async () => index, readText: async (p) => FILES[p] ?? null, loadArchive: isolateArchive(exportFiles(dir)), today: () => '2026-12-06' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  async function rpcWith(body: object) {
    const response = await withArchive(new Request(`${SITE}/mcp`, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) }));
    const text = await response.text();
    return JSON.parse(text.startsWith('{') ? text : text.split('\n').find((l) => l.startsWith('data: '))!.slice(6));
  }

  it('advertises the protocol versions of the SDK it is built on', () => {
    expect(SUPPORTED_PROTOCOL_VERSIONS).toEqual(SDK_VERSIONS);
  });

  it('lists every tool, read-only, in the published order, with distinct names', async () => {
    const { result } = await rpcWith({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tools = result.tools as { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema: { properties: Record<string, unknown> } }[];
    expect(tools.map((t) => t.name)).toEqual([...MCP_TOOL_NAMES]);
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect(Object.keys(tools.find((t) => t.name === 'timeline')!.inputSchema.properties)).toEqual(expect.arrayContaining(['from', 'to', 'lens', 'contained']));
  });

  it('returns a record with graded datings, cited claims and the page Markdown', async () => {
    const { result } = await rpcWith({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_entity', arguments: { id: 'person.ashoka' } } });
    expect(result.isError).toBeFalsy();
    const data = result.structuredContent as { canonicalUrl: string; datings: { grade: string }[]; claims: { sources: unknown[] }[]; markdown: string };
    expect(data.canonicalUrl).toBe(`${SITE}/archive/person/ashoka`);
    expect(data.datings[0].grade).toMatch(/^[A-E]$/);
    expect(data.claims[0].sources.length).toBeGreaterThan(0);
    expect(data.markdown).toContain('Maski edict');
    expect(JSON.parse(result.content[0].text)).toEqual(data);
  });

  it('reports an unknown record as a tool error and refuses bad arguments', async () => {
    const missing = (await rpcWith({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_entity', arguments: { id: 'person.nobody-at-all' } } })).result;
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('Use the search tool');
    const bad = await rpcWith({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'timeline', arguments: { from: 'old', to: 10 } } });
    expect(bad.error ?? bad.result?.isError).toBeTruthy();
  });

  it("converts the record tools' schemas faithfully", () => {
    const schema = zodFor({ type: 'object', properties: { id: { type: 'string', minLength: 1 }, n: { type: 'integer', minimum: 1, maximum: 3 }, lens: { type: 'string', enum: ['a', 'b'] } }, required: ['id'] });
    expect(schema.safeParse({ id: 'x' }).success).toBe(true);
    expect(schema.safeParse({ id: '' }).success).toBe(false);
    expect(schema.safeParse({ id: 'x', n: 4 }).success).toBe(false);
    expect(schema.safeParse({ id: 'x', lens: 'c' }).success).toBe(false);
    expect(schema.safeParse({ id: 'x', other: 1 }).success).toBe(false);
    expect(RECORD_TOOLS.map((t) => t.name)).toEqual(MCP_TOOL_NAMES.slice(4));
  });
});
