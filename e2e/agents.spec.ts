import fs from 'node:fs';
import { switches } from '../src/lib/hosting/switches';
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { CLOUDFLARE } from './target';

/**
 * The agent interfaces over HTTP, as agents and Cloudflare's Agent Readiness scan reach them. The discovery files are
 * static on both hosts; the endpoints the Worker answers in code (src/lib/agents/endpoints.ts) are tested against the
 * Cloudflare build only (E2E_TARGET=cloudflare, served by scripts/cloudflare-serve.ts), the integration test of
 * src/lib/mcp, src/lib/a2a and src/lib/oauth in workerd.
 */

test.describe('discovery files', () => {
  test('the MCP Server Card, at both addresses, with the fields the scan reads', async ({ request }) => {
    for (const [path, type] of [
      ['/mcp/server-card', 'application/mcp-server-card+json'],
      ['/.well-known/mcp/server-card.json', 'application/mcp-server-card+json'],
    ]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type']).toContain(type);
      const card = await res.json();
      expect(card).toMatchObject({ name: 'com.thebharatrepo/archive', serverInfo: { name: 'com.thebharatrepo/archive' }, transport: { endpoint: 'https://www.thebharatrepo.com/mcp' } });
      expect(card.capabilities.tools).toBeDefined();
    }
  });

  test('the AI Catalog, Agent Card and API catalog', async ({ request }) => {
    const catalog = await request.get('/.well-known/ai-catalog.json');
    expect(catalog.status()).toBe(200);
    expect(catalog.headers()['content-type']).toContain('application/json');
    const c = await catalog.json();
    expect(c.specVersion).toBeTruthy();
    expect(c.entries.length).toBeGreaterThan(1);
    const card = await (await request.get('/.well-known/agent-card.json')).json();
    expect(card.supportedInterfaces[0]).toMatchObject({ protocolBinding: 'JSONRPC', url: 'https://www.thebharatrepo.com/a2a' });
    const linkset = await request.get('/.well-known/api-catalog');
    expect(linkset.headers()['content-type']).toContain('application/linkset+json');
    expect(JSON.stringify(await linkset.json())).toContain('https://www.thebharatrepo.com/mcp');
  });

  test('the Agent Skills index, whose digest matches the skill file served', async ({ request }) => {
    const index = await (await request.get('/.well-known/agent-skills/index.json')).json();
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    for (const skill of index.skills) {
      const file = await request.get(skill.url);
      expect(file.status()).toBe(200);
      expect(file.headers()['content-type']).toContain('text/markdown');
      expect(`sha256:${createHash('sha256').update(await file.body()).digest('hex')}`).toBe(skill.digest);
    }
  });

  test('auth.md names the file and describes registration', async ({ request }) => {
    const text = await (await request.get('/auth.md')).text();
    expect(text.split('\n')[0]).toMatch(/^# .*auth\.md$/);
    expect(text).toContain('/agent/identity');
  });
});

test.describe('Worker endpoints', () => {
  test.skip(!CLOUDFLARE, 'answered by the Cloudflare Worker only');

  /** A JSON-RPC answer, sent as JSON or as one server-sent event, as the MCP SDK may frame it. */
  async function rpcBody(res: { text(): Promise<string> }) {
    const text = await res.text();
    return JSON.parse(text.startsWith('{') ? text : text.split('\n').find((l) => l.startsWith('data: '))!.slice(6));
  }

  const mcp = (body: unknown, headers: Record<string, string> = {}) => ({
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    data: body,
  });

  test('both rewrite probes distinguish a static asset from Worker negotiation', async ({ request }) => {
    for (const path of ['/', '/archive/person/ashoka', '/history/maurya-empire']) {
      const response = await request.get(path, { headers: { Accept: 'text/markdown' }, maxRedirects: 0 });
      expect(response.status()).toBe(200);
      const asset = path === '/' ? '/home.md' : `${path}.md`;
      expect(response.headers()['x-markdown-asset']).toBe(switches().staticPages ? asset : 'negotiated');
      if (!switches().staticPages) expect(response.headers()['cache-control']).toContain('private');
    }
  });

  test('the MCP server: handshake, tools, a record call and a page read', async ({ request }) => {
    if (switches().agentsWorker) {
      // Exercise the named RPC entrypoint, even if a stale single-Worker build would also answer /mcp.
      const config = JSON.parse(fs.readFileSync('build/cloudflare/wrangler.json', 'utf8'));
      expect(config.main).toBe('../../cloudflare/site.ts');
      expect(config.services).toContainEqual({ binding: 'AGENTS', service: 'thebharatrepo-agents', entrypoint: 'AgentEndpoints' });
    }
    const init = await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } }));
    expect(init.status()).toBe(200);
    expect(init.headers()['access-control-allow-origin']).toBe('*');
    expect((await rpcBody(init)).result.serverInfo.name).toBe('com.thebharatrepo/archive');
    const list = await rpcBody(await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'MCP-Protocol-Version': '2025-06-18' })));
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain('get_entity');
    const call = await rpcBody(await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_entity', arguments: { id: 'person.ashoka' } } }, { 'MCP-Protocol-Version': '2025-06-18' })));
    expect(call.result.structuredContent.canonicalUrl).toBe('https://www.thebharatrepo.com/archive/person/ashoka');
    expect(call.result.structuredContent.markdown).toContain('Ashoka');

    const read = await rpcBody(await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_page', arguments: { path: '/archive/person/ashoka' } } }, { 'MCP-Protocol-Version': '2025-06-18' })));
    expect(read.result.content[0].text).toContain('Ashoka');
  });

  test('the MCP search finds a figure only a lineage names, and get_lineage opens the lineage it gives', async ({ request }) => {
    const tool = async (name: string, args: object) => (await rpcBody(await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { 'MCP-Protocol-Version': '2025-06-18' })))).result;
    // The fixture's lineages are in the index of an end-to-end build, and never in the export get_lineage reads.
    const { results } = JSON.parse((await tool('browse_archive', { type: 'lineage-name', limit: 200 })).content[0].text) as { results: { title: string; url: string; lineage: string }[] };
    const figure = results.find((r) => !r.lineage.includes('fixture'));
    test.skip(!figure, 'no lineage of the archive has a figure without a record');
    const found = JSON.parse((await tool('search_archive', { query: figure!.title, limit: 50 })).content[0].text);
    expect(found.results.map((r: { url: string }) => r.url)).toContain(figure!.url);
    const { structuredContent } = await tool('get_lineage', { id: figure!.lineage });
    expect(structuredContent.requested).toBe(figure!.lineage);
    expect(JSON.stringify(structuredContent.lineages)).toContain(figure!.title);
    // The address opens the figure's line on the site.
    const url = new URL(figure!.url);
    expect(await (await request.get(url.pathname)).text()).toContain(`id="${url.hash.slice(1)}"`);
  });

  test('the A2A agent answers a message with records and citations', async ({ request }) => {
    const res = await request.post('/a2a', { headers: { 'Content-Type': 'application/json', 'A2A-Version': '1.0' }, data: { jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ text: 'Harappa' }] } } } });
    expect(res.status()).toBe(200);
    const { result } = await res.json();
    expect(result.message.role).toBe('ROLE_AGENT');
    expect(result.message.parts[0].text).toContain('https://www.thebharatrepo.com/');
  });

  test('Search for Agents answers Markdown', async ({ request }) => {
    const res = await request.get('/.well-known/search?q=ashoka');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
    expect((await res.text()).startsWith('# Search results for: "ashoka"')).toBe(true);
  });

  test('the OAuth endpoints: metadata when configured, 503 otherwise, never a page', async ({ request }) => {
    for (const path of ['/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource', '/.well-known/jwks.json']) {
      const res = await request.get(path);
      expect([200, 503], path).toContain(res.status());
      expect(res.headers()['content-type']).toContain('application/json');
      const body = await res.json();
      if (res.status() === 503) expect(body.error).toBe('temporarily_unavailable');
      else if (path.endsWith('authorization-server')) expect(body.agent_auth.register_uri).toMatch(/\/agent\/identity$/);
    }
  });
});
