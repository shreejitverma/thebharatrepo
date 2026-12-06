import { describe, expect, it } from 'vitest';
import { createMcpEndpoint } from './mcp';
import type { AgentIndex } from './agent-search';

const SITE = 'https://www.thebharatrepo.com';
const index: AgentIndex = {
  site: SITE,
  records: [
    { path: '/archive/person/ashoka', type: 'entity', title: 'Ashoka', label: 'People', summary: 'The third Maurya emperor.', when: 'c. 273 to 232 BCE' },
    { path: '/sources/thapar-2012', type: 'source', title: 'Asoka and the Decline of the Mauryas', label: 'Source', summary: 'Romila Thapar. 2012' },
  ],
};
const FILES: Record<string, string> = {
  '/archive/person/ashoka.md': '# Ashoka\n\nGrade A: the Maski edict names him.\n',
  '/index.md': '# The Bharat Repo\n',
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

  it('browses and gives an overview with counts and the reading guide', async () => {
    const browse = JSON.parse((await call('browse_archive', { type: 'entity' })).content[0].text);
    expect(browse).toMatchObject({ type: 'entity', total: 1, nextOffset: null });
    const overview = (await call('get_overview')).content[0].text;
    expect(overview).toContain('entity 1');
    expect(overview).toContain('Evidence-based archive.');
  });

  it('answers a CORS preflight without the MCP handler', async () => {
    const response = await endpoint(new Request(`${SITE}/mcp`, { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
  });
});
