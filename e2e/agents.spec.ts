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
      ['/.well-known/mcp/server-card.json', 'application/json'],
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

  const mcp = (body: unknown, headers: Record<string, string> = {}) => ({
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    data: body,
  });

  test('the MCP server: legacy handshake, tools, a call, and the modern revision', async ({ request }) => {
    const init = await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } }));
    expect(init.status()).toBe(200);
    expect(init.headers()['access-control-allow-origin']).toBe('*');
    expect((await init.json()).result.serverInfo.name).toBe('com.thebharatrepo/archive');
    const list = await (await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'MCP-Protocol-Version': '2025-06-18' }))).json();
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain('get_entity');
    const call = await (await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_entity', arguments: { id: 'person.ashoka' } } }, { 'MCP-Protocol-Version': '2025-06-18' }))).json();
    expect(call.result.structuredContent.canonicalUrl).toBe('https://www.thebharatrepo.com/archive/person/ashoka');
    expect(call.result.structuredContent.markdown).toContain('Ashoka');

    const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
    const discover = await request.post('/mcp', mcp({ jsonrpc: '2.0', id: 4, method: 'server/discover', params: { _meta: meta } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' }));
    expect((await discover.json()).result.supportedVersions).toContain('2026-07-28');
    expect((await request.get('/mcp')).status()).toBe(405);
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
