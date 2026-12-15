/**
 * The MCP server, its tools and Search for Agents, over the real archive: the open data export is written from the
 * content to a temporary directory, exactly as `npm run data:export` writes it, and read back as the Worker reads it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPublicContent, writeDataExport } from '../../../scripts/data-export';
import { agentData } from '../hosting/cloudflare';
import { createHandler, type Assets, type WorkerRoutes } from '../hosting/worker';
import { A2A_PATH, BOT_KEY_DIRECTORY_PATH, MCP_PATH, SEARCH_PATH } from '../agents/endpoints';
import { DIRECTORY_MEDIA_TYPE, DIRECTORY_PATH, generateEd25519Jwk } from '../webbotauth/signatures';
import { Archive, astronomicalYear, historicalYear, normalizeText, tokenize, type ArchiveExport } from './archive';
import { searchResponse } from './search';
import { TOOLS, TOOL_NAMES, ToolError, checkArguments, type ToolContext } from './tools';
import { ARCHIVE_PATH, createAgentEndpoints } from './worker';

const SITE = 'https://www.thebharatrepo.com';
let archiveText: string;
let archive: Archive;
let ctx: ToolContext;
const MARKDOWN: Record<string, string> = { '/archive/person/ashoka.md': '# Ashoka\n\nMarkdown rendition.\n' };

beforeAll(() => {
  const graph = loadPublicContent();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-mcp-'));
  try {
    writeDataExport(dir, graph as Parameters<typeof writeDataExport>[1], { date: '2026-12-01T00:00:00.000Z', note: null });
    archiveText = fs.readFileSync(path.join(dir, 'archive.json'), 'utf8');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  archive = new Archive(JSON.parse(archiveText) as ArchiveExport, agentData(graph.sources.values()).verifiedIdentifiers);
  ctx = { archive, markdown: async (p) => MARKDOWN[p] ?? null, today: () => '2026-12-06' };
}, 120_000);

async function call(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name)!;
  return tool.handler(checkArguments(tool.inputSchema, args), ctx);
}

describe('archive index', () => {
  it('folds Latin diacritics but keeps Devanagari vowel signs', () => {
    expect(normalizeText('Aśoka')).toBe('asoka');
    expect(tokenize('अशोक का शिलालेख')).toEqual(['अशोक', 'का', 'शिलालेख']);
  });

  it('converts between historical and astronomical years', () => {
    expect(astronomicalYear(-1)).toBe(0);
    expect(astronomicalYear(-500)).toBe(-499);
    expect(astronomicalYear(1)).toBe(1);
    expect(historicalYear(0)).toBe(-1);
    expect(historicalYear(-499)).toBe(-500);
  });

  it('resolves ids, page URLs, Markdown URLs, Hindi URLs and former ids', () => {
    expect(archive.resolve('person.ashoka')).toEqual({ kind: 'entity', id: 'person.ashoka' });
    expect(archive.resolve(`${SITE}/archive/person/ashoka.md`)).toEqual({ kind: 'entity', id: 'person.ashoka' });
    expect(archive.resolve('https://thebharatrepo.com/hi/archive/person/ashoka/')).toEqual({ kind: 'entity', id: 'person.ashoka' });
    expect(archive.resolve('/history/maurya-empire')).toEqual({ kind: 'article', id: 'history/maurya-empire' });
    expect(archive.resolve('history/maurya-empire')).toEqual({ kind: 'article', id: 'history/maurya-empire' });
    expect(archive.resolve('debate.date-of-the-rigveda')).toEqual({ kind: 'debate', id: 'debate.date-of-the-rigveda' });
    expect(archive.resolve(`${SITE}/learn/harappan-evidence-adult`)).toEqual({ kind: 'learning-path', id: 'learn.harappan-evidence-adult' });
    const merged = [...archive.entities.values()].find((e) => e.aliases.length)!;
    expect(archive.resolve(merged.aliases[0])).toEqual({ kind: 'entity', id: merged.id });
    expect(archive.resolve('person.no-such-person')).toBeNull();
    expect(archive.resolve('https://example.com/archive/person/ashoka')).toBeNull();
  });

  it('ranks the record named by the query first, in English, IAST and Hindi', () => {
    for (const q of ['ashoka', 'Aśoka', 'अशोक']) expect(archive.search(q)[0].ref.id, q).toBe('person.ashoka');
    expect(archive.search('maurya empire')[0].ref.id).toBe('polity.maurya-empire');
    expect(archive.search('date of the rigveda', { type: 'debate' })[0].ref.id).toBe('debate.date-of-the-rigveda');
  });

  it('requires every word of the query and applies filters', () => {
    expect(archive.search('ashoka zzzzqqq')).toEqual([]);
    expect(archive.search('   ')).toEqual([]);
    for (const hit of archive.search('temple', { type: 'site' })) expect(hit.ref.kind).toBe('entity');
    for (const hit of archive.search('kali', { lens: 'tradition' })) {
      const e = archive.entities.get(hit.ref.id);
      if (e) expect(e.datings.some((d) => d.grade === 'D')).toBe(true);
    }
  });

  it('builds a timeline of datings overlapping, or contained in, a span', () => {
    const from = astronomicalYear(-300);
    const to = astronomicalYear(-250);
    const overlapping = archive.timeline(from, to);
    const contained = archive.timeline(from, to, { contained: true });
    expect(contained.length).toBeLessThan(overlapping.length);
    for (const { dating } of contained) expect(dating.range.earliest >= from && dating.range.latest <= to).toBe(true);
    for (let i = 1; i < overlapping.length; i++) expect(overlapping[i].dating.range.earliest).toBeGreaterThanOrEqual(overlapping[i - 1].dating.range.earliest);
    expect(overlapping.map((x) => x.entity.id)).toContain('person.ashoka');
  });
});

describe('tools', () => {
  it('defines ten read-only tools with input schemas', () => {
    expect(TOOL_NAMES).toEqual(['search', 'get_entity', 'get_article', 'get_source', 'list_debates', 'get_debate', 'timeline', 'cite', 'get_family', 'get_lineage']);
    for (const t of TOOLS) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(t.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      expect(t.description.length).toBeGreaterThan(40);
    }
  });

  it('checks arguments: required, types, enums, ranges, unknown names, defaults', () => {
    const schema = TOOLS.find((t) => t.name === 'search')!.inputSchema;
    expect(() => checkArguments(schema, {})).toThrow(ToolError);
    expect(() => checkArguments(schema, { query: 3 })).toThrow('must be a string');
    expect(() => checkArguments(schema, { query: 'x', type: 'planet' })).toThrow('must be one of');
    expect(() => checkArguments(schema, { query: 'x', limit: 51 })).toThrow('at most 50');
    expect(() => checkArguments(schema, { query: 'x', limit: 1.5 })).toThrow('integer');
    expect(() => checkArguments(schema, { query: 'x', colour: 'red' })).toThrow('unknown argument');
    expect(() => checkArguments(schema, { query: '  ' })).toThrow('must not be empty');
    expect(checkArguments(schema, { query: 'x' })).toEqual({ query: 'x', lang: 'en', limit: 10 });
  });

  it('search returns ids, names, one-line datings and URLs', async () => {
    const out = (await call('search', { query: 'ashoka', limit: 3 })) as { total: number; results: Record<string, unknown>[] };
    expect(out.total).toBeGreaterThan(3);
    expect(out.results).toHaveLength(3);
    expect(out.results[0]).toMatchObject({ id: 'person.ashoka', name: 'Ashoka', type: 'person', url: `${SITE}/archive/person/ashoka`, markdownUrl: `${SITE}/archive/person/ashoka.md` });
    expect(out.results[0].dating).toMatch(/BCE/);
  });

  it('search in Hindi gives Hindi names and /hi URLs for translated records', async () => {
    const out = (await call('search', { query: 'अशोक', lang: 'hi', limit: 1 })) as { results: { name: string; url: string; dating: string }[] };
    const translated = archive.hiEntities.has('person.ashoka');
    expect(out.results[0].url).toBe(`${SITE}${translated ? '/hi' : ''}/archive/person/ashoka`);
    if (translated) expect(out.results[0].name).toBe(archive.hiEntities.get('person.ashoka')!.name);
    expect(out.results[0].dating).toMatch(/ईसा पूर्व|ई\.पू\./);
  });

  it('get_entity returns datings with grades and sources, claims with citations, relations, the canonical URL and Markdown', async () => {
    const e = (await call('get_entity', { id: `${SITE}/archive/person/ashoka` })) as Record<string, unknown> & {
      datings: { grade: string; gradeLabel: string; lens: string; sources: { citation: string; url: string }[] }[];
      claims: { grade: string; sources: unknown[] }[];
      relations: { direction: string; url: string }[];
    };
    expect(e).toMatchObject({ id: 'person.ashoka', canonicalUrl: `${SITE}/archive/person/ashoka`, markdown: MARKDOWN['/archive/person/ashoka.md'], license: 'CC BY-SA 4.0' });
    expect(e.datings.length).toBeGreaterThan(0);
    for (const d of e.datings) {
      expect(['A', 'B', 'C', 'D', 'E']).toContain(d.grade);
      expect(d.gradeLabel.length).toBeGreaterThan(3);
      expect(['scholarship', 'tradition']).toContain(d.lens);
      for (const s of d.sources) expect(s.url.startsWith(`${SITE}/sources/`)).toBe(true);
    }
    expect(e.claims.length).toBeGreaterThan(0);
    expect(e.claims.every((c) => c.sources.length > 0)).toBe(true);
    expect(e.relations.some((r) => r.direction === 'outbound')).toBe(true);
    expect(e.relations.some((r) => r.direction === 'inbound')).toBe(true);
    const lean = await call('get_entity', { id: 'person.ashoka', include_markdown: false });
    expect(lean).not.toHaveProperty('markdown');
  });

  it('get_entity refuses unknown ids and records of another kind with a hint', async () => {
    await expect(call('get_entity', { id: 'person.nobody-at-all' })).rejects.toThrow('Use the search tool');
    await expect(call('get_entity', { id: 'src.thapar-2002-early-india' })).rejects.toThrow('Use get_source');
  });

  it('get_article returns the article with its datings, entities and sources', async () => {
    const a = (await call('get_article', { id: 'history/maurya-empire', include_markdown: false })) as Record<string, unknown> & { entities: unknown[]; sources: unknown[] };
    expect(a).toMatchObject({ id: 'history/maurya-empire', url: `${SITE}/history/maurya-empire`, category: 'history' });
    expect(a.sources.length).toBeGreaterThan(0);
  });

  it('get_source marks each identifier verified or not and links only the verified ones', async () => {
    const withDoi = [...archive.sources.values()].find((s) => s.doi && archive.verified[s.id]?.includes('DOI'))!;
    const s = (await call('get_source', { id: withDoi.id })) as { identifiers: { kind: string; verified: boolean; url?: string }[]; citation: string; citedBy: { entities: { total: number } } };
    const doi = s.identifiers.find((i) => i.kind === 'DOI')!;
    expect(doi).toMatchObject({ verified: true, url: `https://doi.org/${withDoi.doi}` });
    for (const i of s.identifiers) expect(Boolean(i.url)).toBe(i.verified);
    expect(s.citation).toContain(withDoi.title.slice(0, 20));
    const cited = [...archive.citedBy.entries()].find(([, c]) => c.entities.size > 0)!;
    const c = (await call('get_source', { id: cited[0] })) as { citedBy: { entities: { total: number } } };
    expect(c.citedBy.entities.total).toBe(cited[1].entities.size);
  });

  it('lists the debates and returns one in full', async () => {
    const list = (await call('list_debates', {})) as { total: number; debates: { id: string; positions: unknown[] }[] };
    expect(list.total).toBe(archive.debates.size);
    expect(list.debates[0].positions.length).toBeGreaterThan(1);
    const d = (await call('get_debate', { id: list.debates[0].id, include_markdown: false })) as { positions: { evidence: { sources: unknown[] }[] }[]; commonGround: unknown[] };
    expect(d.positions[0].evidence[0].sources.length).toBeGreaterThan(0);
  });

  it('timeline speaks historical years, pages, and refuses year 0 and reversed spans', async () => {
    const t = (await call('timeline', { from: -300, to: -250, limit: 5 })) as { total: number; entities: { dating: { earliest: number; latest: number } }[]; nextOffset?: number };
    expect(t.entities).toHaveLength(5);
    expect(t.nextOffset).toBe(5);
    for (const e of t.entities) expect(e.dating.earliest <= -250 && e.dating.latest >= -300).toBe(true);
    const page2 = (await call('timeline', { from: -300, to: -250, limit: 5, offset: 5 })) as { entities: unknown[] };
    expect(page2.entities[0]).not.toEqual(t.entities[0]);
    await expect(call('timeline', { from: 0, to: 10 })).rejects.toThrow('no year 0');
    await expect(call('timeline', { from: 10, to: -10 })).rejects.toThrow('must not be later');
  });

  it('cite returns a citation, BibTeX, the canonical URL and the licence, and the work for a source', async () => {
    const c = (await call('cite', { id: 'person.ashoka' })) as Record<string, string>;
    expect(c.text).toBe(`"Ashoka." The Bharat Repo. ${SITE}/archive/person/ashoka. Licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Accessed 2026-12-06.`);
    expect(c.bibtex).toContain(`\\url{${SITE}/archive/person/ashoka}`);
    expect(c).toMatchObject({ url: `${SITE}/archive/person/ashoka`, license: 'CC BY-SA 4.0' });
    const s = (await call('cite', { id: 'src.thapar-2002-early-india' })) as Record<string, string>;
    expect(s.work).toContain('Thapar');
    await expect(call('cite', { id: 'nothing.here' })).rejects.toThrow(ToolError);
  });
});

describe('Search for Agents', () => {
  it('answers Markdown starting with the results heading', async () => {
    const res = searchResponse(new URL(`${SITE}${SEARCH_PATH}?q=ashoka&limit=3`), archive);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const text = await res.text();
    expect(text.startsWith('# Search results for: "ashoka"\n')).toBe(true);
    expect(text).toContain(`1. [Ashoka](${SITE}/archive/person/ashoka)`);
    expect(text.match(/^\d+\. /gm)).toHaveLength(3);
  });

  it('says so plainly when nothing matches, and refuses bad parameters', async () => {
    expect(await searchResponse(new URL(`${SITE}${SEARCH_PATH}?q=zzqqxxyy`), archive).text()).toContain('No results');
    for (const q of ['', '?q=', `?q=${'a'.repeat(201)}`, '?q=x&lang=fr', '?q=x&type=planet', '?q=x&limit=0']) {
      expect(searchResponse(new URL(`${SITE}${SEARCH_PATH}${q}`), archive).status, q).toBe(400);
    }
  });
});

/* ---------- In the Worker ---------- */

const ROUTES: WorkerRoutes = {
  markdownPages: '/archive/[a-z]+/[a-z0-9-]+',
  negotiated: {},
  kaalchakraPaths: [],
  kaalchakraAliases: {},
  pathRedirects: {},
  notFoundPage: '/404',
  siteUrl: SITE,
  contentSignal: 'search=yes',
  headers: { 'Strict-Transport-Security': 'max-age=63072000', 'Access-Control-Allow-Origin': '*' },
  noindexHostSuffix: '.workers.dev',
};

function fakeAssets(files: Record<string, string>): Assets & { fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    async fetch(request: Request) {
      const p = new URL(request.url).pathname;
      fetched.push(p);
      return p in files ? new Response(files[p], { status: 200 }) : new Response('not found', { status: 404 });
    },
  };
}

describe('agent endpoints in the Worker', () => {
  it('reads the export once per isolate and serves A2A, search and the given MCP endpoint with the site headers', async () => {
    const assets = fakeAssets({ [ARCHIVE_PATH]: archiveText, '/archive/person/ashoka.md': '# Ashoka\n' });
    const mcpCalls: string[] = [];
    const mcp = async (request: Request) => (mcpCalls.push(request.method), new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
    const handle = createHandler(ROUTES, createAgentEndpoints({ verifiedIdentifiers: {} }, () => {}, undefined, mcp));
    const res = await handle(
      new Request(`${SITE}${A2A_PATH}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'A2A-Version': '1.0' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ data: { skill: 'get_entry', id: 'person.ashoka', include_markdown: true } }] } } }) }),
      assets,
    );
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    const { result } = await res.json();
    expect(result.message.parts[1].data.markdown).toBe('# Ashoka\n');
    const viaMcp = await handle(new Request(`${SITE}${MCP_PATH}`, { method: 'POST', body: '{}' }), assets);
    expect(viaMcp.status).toBe(200);
    expect(mcpCalls).toEqual(['POST']);
    expect(createAgentEndpoints({ verifiedIdentifiers: {} })[MCP_PATH]).toBeUndefined();
    const search = await handle(new Request(`${SITE}${SEARCH_PATH}?q=harappa`), assets);
    expect(search.status).toBe(200);
    expect(assets.fetched.filter((p) => p === ARCHIVE_PATH)).toHaveLength(1);
    const preview = await handle(new Request(`https://thebharatrepo.example.workers.dev${SEARCH_PATH}?q=harappa`), assets);
    expect(preview.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('serves the bot key directory signed when the secret is set, and as the file otherwise', async () => {
    expect(BOT_KEY_DIRECTORY_PATH).toBe(DIRECTORY_PATH);
    const { privateJwk, publicJwk } = await generateEd25519Jwk();
    const directory = JSON.stringify({ keys: [publicJwk] });
    const endpoints = createAgentEndpoints({ verifiedIdentifiers: {} });
    const req = () => new Request(`${SITE}${DIRECTORY_PATH}`);
    const plain = (await endpoints[DIRECTORY_PATH](req(), fakeAssets({ [DIRECTORY_PATH]: directory }), {}))!;
    expect(plain.headers.get('signature')).toBeNull();
    expect(await plain.text()).toBe(directory);
    const signed = (await endpoints[DIRECTORY_PATH](req(), fakeAssets({ [DIRECTORY_PATH]: directory }), { WEB_BOT_AUTH_PRIVATE_KEY: JSON.stringify(privateJwk) }))!;
    expect(signed.status).toBe(200);
    expect(signed.headers.get('content-type')).toBe(DIRECTORY_MEDIA_TYPE);
    expect(signed.headers.get('signature-input')).toContain('tag="http-message-signatures-directory"');
    expect(await signed.text()).toBe(directory);
    // No published file: declined, so the Worker serves its 404 page there as for any unknown path.
    expect(await endpoints[DIRECTORY_PATH](req(), fakeAssets({}), { WEB_BOT_AUTH_PRIVATE_KEY: JSON.stringify(privateJwk) })).toBeNull();
  });

  it('retries a failed load on the next request, and reports it', async () => {
    const errors: string[] = [];
    const endpoints = createAgentEndpoints({ verifiedIdentifiers: {} }, (_e, where) => errors.push(where));
    const missing = fakeAssets({});
    const res = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=x`), missing, {}))!;
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(errors).toEqual(['search']);
    const ok = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=ashoka`), fakeAssets({ [ARCHIVE_PATH]: archiveText }), {}))!;
    expect(ok.status).toBe(200);
    const post405 = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=x`, { method: 'POST' }), missing, {}))!;
    expect(post405.status).toBe(405);
  });
});
