import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPublicContent, writeDataExport } from '../../../scripts/data-export';
import { agentCard } from '../agents/discovery';
import { Archive, type ArchiveExport } from '../mcp/archive';
import type { ToolContext } from '../mcp/tools';
import { A2A_ERRORS, A2A_SKILLS, createA2AServer, interpret, requestedVersion } from './server';

const SITE = 'https://www.thebharatrepo.com';
let ctx: ToolContext;

beforeAll(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-a2a-'));
  try {
    writeDataExport(dir, loadPublicContent() as Parameters<typeof writeDataExport>[1], { date: '2026-12-01T00:00:00.000Z', note: null });
    const archive = new Archive(JSON.parse(fs.readFileSync(path.join(dir, 'archive.json'), 'utf8')) as ArchiveExport);
    ctx = { archive, markdown: async () => null, today: () => '2026-12-06' };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

const server = () => createA2AServer({ context: async () => ctx });

function send(method: string, params: unknown, version?: string) {
  return server()(
    new Request(`${SITE}/a2a`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(version === undefined ? {} : { 'A2A-Version': version }) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'r1', method, params }),
    }),
  );
}

describe('Agent Card', () => {
  it('has the required 1.0 fields, a JSON-RPC interface per version, and every skill', () => {
    const card = agentCard();
    for (const field of ['name', 'description', 'supportedInterfaces', 'version', 'capabilities', 'defaultInputModes', 'defaultOutputModes', 'skills'] as const) expect(card[field], field).toBeTruthy();
    expect(card.supportedInterfaces).toEqual([
      { url: `${SITE}/a2a`, protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
      { url: `${SITE}/a2a`, protocolBinding: 'JSONRPC', protocolVersion: '0.3' },
    ]);
    expect(card.skills.map((s) => s.id)).toEqual(A2A_SKILLS.map((s) => s.id));
    for (const s of card.skills) expect(s.tags.length && s.description && s.name).toBeTruthy();
    expect(card.capabilities).toEqual({ streaming: false, pushNotifications: false, extendedAgentCard: false });
  });
});

describe('A2A agent', () => {
  it('reads the version from the header, empty meaning 0.3', () => {
    const r = (v?: string) => new Request(`${SITE}/a2a`, { headers: v === undefined ? {} : { 'A2A-Version': v } });
    expect(requestedVersion(r())).toBe('0.3');
    expect(requestedVersion(r('1.0'))).toBe('1.0');
    expect(requestedVersion(r('0.3'))).toBe('0.3');
    expect(requestedVersion(r('2.0'))).toBeNull();
  });

  it('interprets text as search or cite and data parts as a named skill', () => {
    expect(interpret([{ text: 'Ashoka' }])).toEqual({ skill: 'search', args: { query: 'Ashoka' } });
    expect(interpret([{ kind: 'text', text: 'cite person.ashoka' }])).toEqual({ skill: 'cite', args: { id: 'person.ashoka' } });
    expect(interpret([{ data: { skill: 'timeline', from: -300, to: -250 } }])).toEqual({ skill: 'timeline', args: { from: -300, to: -250 } });
    expect(interpret([{ text: '  ' }])).toBeNull();
  });

  it('answers SendMessage (1.0) with an agent Message holding text and data', async () => {
    const res = await send('SendMessage', { message: { messageId: 'm1', contextId: 'c1', role: 'ROLE_USER', parts: [{ text: 'Ashoka' }] } }, '1.0');
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { message: { role: string; contextId: string; parts: { text?: string; data?: { results: { id: string }[] } }[] } } };
    expect(result.message.role).toBe('ROLE_AGENT');
    expect(result.message.contextId).toBe('c1');
    expect(result.message.parts[0].text).toContain('https://www.thebharatrepo.com/archive/person/ashoka');
    expect(result.message.parts[1].data!.results[0].id).toBe('person.ashoka');
  });

  it('answers message/send (0.3) in that version\'s shape, and returns a record for an id', async () => {
    const res = await send('message/send', { message: { kind: 'message', messageId: 'm1', role: 'user', parts: [{ kind: 'text', text: 'person.ashoka' }] } });
    const { result } = (await res.json()) as { result: { kind: string; role: string; parts: { kind: string; data?: { id: string; claims: unknown[] } }[] } };
    expect(result).toMatchObject({ kind: 'message', role: 'agent' });
    expect(result.parts[1].kind).toBe('data');
    expect(result.parts[1].data!.id).toBe('person.ashoka');
    expect(result.parts[1].data!.claims.length).toBeGreaterThan(0);
  });

  it('runs cite and timeline from data parts', async () => {
    const cite = (await (await send('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ data: { skill: 'cite', id: 'history/maurya-empire' } }] } }, '1.0')).json()) as { result: { message: { parts: { data?: { url: string } }[] } } };
    expect(cite.result.message.parts[1].data!.url).toBe(`${SITE}/history/maurya-empire`);
    const tl = (await (await send('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ data: { skill: 'timeline', from: -300, to: -250, limit: 3 } }] } }, '1.0')).json()) as { result: { message: { parts: { data?: { entities: unknown[] } }[] } } };
    expect(tl.result.message.parts[1].data!.entities).toHaveLength(3);
  });

  it('reports an unknown record in the reply, and protocol problems as A2A errors', async () => {
    const missing = (await (await send('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ data: { skill: 'get_entry', id: 'person.nobody-at-all' } }] } }, '1.0')).json()) as { result: { message: { parts: { text: string }[]; metadata: { error: boolean } } } };
    expect(missing.result.message.parts[0].text).toContain('no record found');
    expect(missing.result.message.metadata.error).toBe(true);
    const code = async (method: string, params: unknown, version?: string) => ((await (await send(method, params, version)).json()) as { error: { code: number } }).error.code;
    expect(await code('GetTask', { id: 't1' }, '1.0')).toBe(A2A_ERRORS.taskNotFound);
    expect(await code('tasks/get', { id: 't1' })).toBe(A2A_ERRORS.taskNotFound);
    expect(await code('SendStreamingMessage', {}, '1.0')).toBe(A2A_ERRORS.unsupportedOperation);
    expect(await code('SendMessage', { message: { parts: [] } }, '1.0')).toBe(A2A_ERRORS.invalidParams);
    expect(await code('SendMessage', {}, '9.9')).toBe(A2A_ERRORS.versionNotSupported);
    expect(await code('Nonsense', {}, '1.0')).toBe(A2A_ERRORS.methodNotFound);
    expect((await server()(new Request(`${SITE}/a2a`))).status).toBe(405);
    expect((await server()(new Request(`${SITE}/a2a`, { method: 'POST', body: '{bad' }))).status).toBe(400);
  });
});
