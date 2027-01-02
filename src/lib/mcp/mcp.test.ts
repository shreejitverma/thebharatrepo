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
import { createHandler, type WorkerRoutes } from '../hosting/worker';
import { A2A_PATH, BOT_KEY_DIRECTORY_PATH, MCP_PATH, SEARCH_PATH } from '../agents/endpoints';
import { DIRECTORY_MEDIA_TYPE, DIRECTORY_PATH, generateEd25519Jwk } from '../webbotauth/signatures';
import { exportFiles, fakeAssets, isolateArchive, publicArchive } from './__fixtures__/export';
import { agentArchiveFiles } from './agent-files';
import { packOf } from '../hash';
import { ARCHIVE_SCHEMA_VERSION, Archive, ENTITY_TYPES, RECORD_PACKS, astronomicalYear, historicalYear, normalizeText, searchLang, tokenize, type ArchiveExport, type Lang, type TranslationFileExport } from './archive';
import { searchResponse } from './search';
import { TOOLS, TOOL_NAMES, ToolError, checkArguments, type ToolContext } from './tools';
import { ARCHIVE_PATH, createAgentEndpoints } from './worker';

const SITE = 'https://www.thebharatrepo.com';
/** The files the endpoints read, by site path. */
let files: Record<string, string>;
/** The export itself, by path under /data/. */
let exported: Record<string, string>;
/** The archive with its Hindi text read; what is read when is tested on fresh isolates below. */
let archive: Archive;
let ctx: ToolContext;
const MARKDOWN: Record<string, string> = { '/archive/person/ashoka.md': '# Ashoka\n\nMarkdown rendition.\n' };

beforeAll(async () => {
  const graph = loadPublicContent();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-mcp-'));
  try {
    writeDataExport(dir, graph as Parameters<typeof writeDataExport>[1], { date: '2026-12-01T00:00:00.000Z', note: null });
    files = exportFiles(dir);
    exported = Object.fromEntries((fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.json')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const load = isolateArchive(files, agentData(graph.sources.values()).verifiedIdentifiers);
  archive = await load('hi');
  ctx = { archive: load, markdown: async (p) => MARKDOWN[p] ?? null, today: () => '2026-12-06' };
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
  });

  it('get_source counts repeated claims once and includes a record cited only by an attestation', async () => {
    const id = 'src.fixture';
    const person = (id: string) => ({ id, type: 'person', kind: 'person', names: { en: id }, aliases: [], tags: [], summary: 'Fixture', datings: [], claims: [], relations: [] });
    const fixture = {
      schemaVersion: 8, license: 'CC', articles: [], debates: [], learningPaths: [], tellings: [], lineages: [], houses: [], translationFiles: [],
      sources: [{ id, type: 'book', title: 'Fixture source', authors: [], editors: [] }],
      entities: [
        { ...person('person.alpha'), claims: [{ text: 'One', sources: [id] }, { text: 'Two', sources: [id] }] },
        { ...person('person.beta'), attested: [{ telling: 'telling.fixture', source: id }] },
        person('person.gamma'),
      ],
    };
    const projected = agentArchiveFiles(() => JSON.stringify(fixture));
    const load = isolateArchive(Object.fromEntries([...projected].map(([file, text]) => [`/${file}`, text])));
    const tool = TOOLS.find((t) => t.name === 'get_source')!;
    const answer = await tool.handler(checkArguments(tool.inputSchema, { id }), { ...ctx, archive: load });
    expect(answer).toMatchObject({ citedBy: { entities: { total: 2, records: [{ id: 'person.alpha' }, { id: 'person.beta' }] } } });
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
    const res = await searchResponse(new URL(`${SITE}${SEARCH_PATH}?q=ashoka&limit=3`), ctx.archive);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const text = await res.text();
    expect(text.startsWith('# Search results for: "ashoka"\n')).toBe(true);
    expect(text).toContain(`1. [Ashoka](${SITE}/archive/person/ashoka)`);
    expect(text.match(/^\d+\. /gm)).toHaveLength(3);
  });

  it('says so plainly when nothing matches, and refuses bad parameters', async () => {
    expect(await (await searchResponse(new URL(`${SITE}${SEARCH_PATH}?q=zzqqxxyy`), ctx.archive)).text()).toContain('No results');
    for (const q of ['', '?q=', `?q=${'a'.repeat(201)}`, '?q=x&lang=fr', '?q=x&type=planet', '?q=x&limit=0']) {
      expect((await searchResponse(new URL(`${SITE}${SEARCH_PATH}${q}`), ctx.archive)).status, q).toBe(400);
    }
  });
});

/* ---------- In the Worker ---------- */

const ROUTES: WorkerRoutes = {
  markdownSections: ['archive'],
  markdownPages: '/archive/[a-z]+/[a-z0-9-]+',
  negotiated: {},
  kaalchakraPaths: [],
  kaalchakraAliases: {},
  pathRedirects: {},
  notFoundPage: '/404',
  siteUrl: SITE,
  contentSignal: 'search=yes',
  headers: { 'Strict-Transport-Security': 'max-age=63072000', 'Access-Control-Allow-Origin': '*' },
  noindexHostSuffix: '.workers.dev', languageWorkers: [], hashedFiles: '/_next/static/',
};

describe('agent endpoints in the Worker', () => {
  it('reads the export once per isolate and serves A2A, search and the given MCP endpoint with the site headers', async () => {
    const assets = fakeAssets({ ...files, '/archive/person/ashoka.md': '# Ashoka\n' });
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
    const ok = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=ashoka`), fakeAssets(files), {}))!;
    expect(ok.status).toBe(200);
    const post405 = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=x`, { method: 'POST' }), missing, {}))!;
    expect(post405.status).toBe(405);
  });
});

/* ---------- Hindi text, read only when needed ---------- */

describe('the Hindi translation files', () => {
  const HINDI = /^\/agents\/translations\//;
  const context = (load: ReturnType<typeof isolateArchive>): ToolContext => ({ archive: load, markdown: async () => null, today: () => '2026-12-06' });
  const run = (name: string, args: Record<string, unknown>, load: ReturnType<typeof isolateArchive>) => {
    const tool = TOOLS.find((t) => t.name === name)!;
    return tool.handler(checkArguments(tool.inputSchema, args), context(load));
  };
  const lineage = () => [...archive.lineages.keys()][0];
  /** One call of every tool, with the languages it takes. */
  const calls = (): [string, Record<string, unknown>, boolean][] => [
    ['search', { query: 'ashoka' }, true],
    ['get_entity', { id: 'person.ashoka' }, true],
    ['get_article', { id: 'history/maurya-empire' }, true],
    ['get_source', { id: 'src.thapar-2002-early-india' }, true],
    ['list_debates', {}, false],
    ['get_debate', { id: 'debate.date-of-the-rigveda' }, false],
    ['timeline', { from: -300, to: -250 }, true],
    ['cite', { id: 'person.ashoka' }, true],
    ['get_family', { focus: 'person.rama' }, true],
    ['get_lineage', { id: lineage() }, true],
  ];

  it('are not read by any tool answering in English, and give every tool the same Hindi answer in a fresh isolate as in a warm one', async () => {
    expect(calls().map(([name]) => name)).toEqual(TOOL_NAMES);
    const english = isolateArchive(files);
    for (const [name, args] of calls()) await run(name, args, english);
    // The archive, and the pack with the whole record of the one entity asked for.
    expect(english.fetched).toEqual([ARCHIVE_PATH, `/agents/records/${packOf('person.ashoka', RECORD_PACKS)}.json`]);

    for (const [name, args, localized] of calls()) {
      if (!localized) continue;
      const fresh = isolateArchive(files);
      const answer = await run(name, { ...args, lang: 'hi' }, fresh);
      expect(fresh.fetched.filter((p) => HINDI.test(p)).length, name).toBeGreaterThan(0);
      // `english` has answered in English before; it now answers in Hindi like an isolate that has not.
      expect(await run(name, { ...args, lang: 'hi' }, english), name).toEqual(answer);
    }
  });

  it('name the tellings, the houses and the figures only a lineage names, and give the context of a lineage', async () => {
    const family = (await call('get_family', { focus: 'person.arjuna', lang: 'hi' })) as { people: { parents: { tellingLabel: string; asTold: string }[] }[]; tellings: { id: string; label: string }[] };
    expect(family.people[0].parents[0]).toMatchObject({ tellingLabel: 'महाभारत, समीक्षित संस्करण', asTold: expect.stringMatching(/^महाभारत, समीक्षित संस्करण [\d.-]+.* के अनुसार$/) });
    expect(family.tellings.filter((t) => /[A-Za-z]/.test(t.label))).toEqual([]);
    const house = JSON.stringify(await call('get_lineage', { id: 'house.gandhara', lang: 'hi' }));
    for (const text of ['सुबल का गांधार कुल', 'आदिपर्व के पाठभेद-संग्रह का एक अंश', 'दशार्णा']) expect(house).toContain(text);
    expect(JSON.stringify(await call('get_lineage', { id: 'house.gandhara' }))).toContain('Gandhara house of Subala');
  });

  it('are each read once per isolate, those it answers with only, however many requests come at once', async () => {
    const load = isolateArchive(files);
    const [a, b, c] = await Promise.all([load('hi'), load(), load('hi')]);
    expect(a).toBe(b);
    expect(a).toBe(c);
    await load('hi');
    expect(load.fetched).toEqual([ARCHIVE_PATH, ...a.hindiFiles().map((f) => `/agents/${f.file}`)]);
    expect(new Set(load.fetched).size).toBe(load.fetched.length);
    expect(load.fetched.some((p) => /source|learning-path|order-of-battle|cluster/.test(p))).toBe(false);
    expect(a.hiEntities.size).toBe(a.data.translationFiles.filter((f) => (ENTITY_TYPES as readonly string[]).includes(f.records)).reduce((n, f) => n + f.count, 0));
  });

  it('keeps only the text the server answers with', async () => {
    const [ashoka] = [archive.hiEntities.get('person.ashoka')!];
    expect(ashoka.name).toBe('अशोक');
    for (const field of ['basis', 'review', 'summaries', 'imageAlt']) expect(ashoka).not.toHaveProperty(field);
  });

  it('are needed by a search in Hindi or with a word that is not plain Latin letters', () => {
    const needs: [string, Lang, Lang][] = [
      ['ashoka', 'en', 'en'], ['Aśoka edict', 'en', 'en'], ['r6', 'en', 'en'], ['  ', 'en', 'en'],
      ['ashoka', 'hi', 'hi'], ['अशोक', 'en', 'hi'], ['ashoka अशोक', 'en', 'hi'], ['1950', 'en', 'hi'], ['kalinga 50', 'en', 'hi'],
    ];
    for (const [query, lang, expected] of needs) expect(searchLang(query, lang), query).toBe(expected);
  });

  it('never change the results of a search that does not need them', async () => {
    const load = isolateArchive(files);
    const cold = await load();
    const queries = ['ashoka', 'Aśoka', 'maurya empire', 'temple', 'ka', 'xii', 'mahabharata', 'add', 'indus script'];
    const before = queries.map((q) => cold.search(q));
    expect(cold.hasHindi).toBe(false);
    await load('hi');
    expect(cold.hasHindi).toBe(true);
    expect(queries.map((q) => cold.search(q))).toEqual(before);
  });

  it('make a request that skipped them fail, rather than answer in English', async () => {
    const cold = await isolateArchive(files)();
    const ashoka = { kind: 'entity', id: 'person.ashoka' } as const;
    for (const ask of [() => cold.name(ashoka, 'hi'), () => cold.url(ashoka, 'hi'), () => cold.search('अशोक'), () => cold.search('ashoka', {}, 'hi'), () => cold.family('person.rama', {}, 'hi')]) {
      expect(ask).toThrow('before its files were read');
    }
    expect(cold.name(ashoka)).toBe('Ashoka');
    expect(() => cold.addHindi([])).toThrow('not those archive.json lists');
  });
});

describe('what an isolate holds', () => {
  const full = () => new Archive({ ...publicArchive((file) => exported[file]), schemaVersion: ARCHIVE_SCHEMA_VERSION });

  it('is a fraction of the export, and gives the same answers', async () => {
    const load = isolateArchive(files);
    const slim = await load('hi');
    const whole = full();
    whole.addHindi(slim.hindiFiles().map((f) => ({ ...JSON.parse(exported[f.file]), schemaVersion: ARCHIVE_SCHEMA_VERSION }) as TranslationFileExport));
    const fullSize = Object.entries(exported).filter(([file]) => file === 'archive.json' || file.startsWith('entities/')).reduce((sum, [, text]) => sum + text.length, 0);
    expect(files[ARCHIVE_PATH].length).toBeLessThan(0.5 * fullSize);
    for (const q of ['ashoka', 'Aśoka', 'अशोक', 'temple', 'ka', 'maurya empire', '1950', 'kurukshetra war', 'nala', 'गंगा']) expect(slim.search(q), q).toEqual(whole.search(q));
    for (const id of [...slim.sources.keys()].filter((_, i) => i % 23 === 0)) expect(slim.citedBy(id), id).toEqual(whole.citedBy(id));
    const ask = (a: Archive, id: string, lang: Lang) => TOOLS.find((t) => t.name === 'get_entity')!.handler({ id, lang, include_markdown: false }, { archive: async () => a, markdown: async () => null, today: () => '2026-12-06' });
    // Every eleventh record, in both languages: all of it, from the pack as from the export.
    for (const id of [...slim.entities.keys()].filter((_, i) => i % 11 === 0)) for (const lang of ['en', 'hi'] as const) expect(await ask(slim, id, lang), `${id} ${lang}`).toEqual(await ask(whole, id, lang));
  }, 60_000);

  it('never includes claims, notes or reviews of entities', () => {
    const held = JSON.parse(files[ARCHIVE_PATH]) as ArchiveExport;
    for (const e of held.entities) expect([e.claims, e.review, e.datings.some((d) => 'note' in d), e.datings.some((d) => d.sources.length)], e.id).toEqual([[], undefined, false, false]);
  });
});

describe('a Worker and assets from different builds', () => {
  const PERSON = '/agents/translations/hi/person.json';
  const hindiSearch = () => new Request(`${SITE}${SEARCH_PATH}?q=ashoka&lang=hi`);

  it('refuses an archive.json of another schema version on every endpoint', async () => {
    const old = JSON.stringify({ ...JSON.parse(files[ARCHIVE_PATH]), schemaVersion: 6, translationFiles: undefined, translations: {} });
    const errors: string[] = [];
    const endpoints = createAgentEndpoints({ verifiedIdentifiers: {} }, (e) => errors.push((e as Error).message));
    const res = (await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=ashoka`), fakeAssets({ [ARCHIVE_PATH]: old }), {}))!;
    expect(res.status).toBe(503);
    const a2a = (await endpoints[A2A_PATH](new Request(`${SITE}${A2A_PATH}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { messageId: 'm', role: 'user', parts: [{ kind: 'text', text: 'ashoka' }] } } }) }), fakeAssets({ [ARCHIVE_PATH]: old }), {}))!;
    expect(a2a.status).toBe(500);
    expect(errors).toEqual(Array(2).fill('archive.json schema version 6; this server reads version 8'));
  });

  it('refuses a missing or different translation file, keeps answering in English, and recovers when the assets agree', async () => {
    const other = files[PERSON].replace('अशोक', 'अकोश');
    expect(other).not.toBe(files[PERSON]);
    for (const [broken, message] of [[undefined, 'missing'], [other, 'is not the file']] as const) {
      const served = { ...files };
      if (broken === undefined) delete served[PERSON];
      else served[PERSON] = broken;
      const assets = fakeAssets(served);
      const errors: string[] = [];
      const endpoints = createAgentEndpoints({ verifiedIdentifiers: {} }, (e) => errors.push((e as Error).message));
      expect((await endpoints[SEARCH_PATH](hindiSearch(), assets, {}))!.status).toBe(503);
      expect(errors).toEqual([expect.stringContaining(`${PERSON} `)]);
      expect(errors[0]).toContain(message);
      expect(errors[0]).toContain('different builds');
      expect((await endpoints[SEARCH_PATH](new Request(`${SITE}${SEARCH_PATH}?q=ashoka`), assets, {}))!.status).toBe(200);
      served[PERSON] = files[PERSON];
      const recovered = (await endpoints[SEARCH_PATH](hindiSearch(), assets, {}))!;
      expect(recovered.status).toBe(200);
      expect(await recovered.text()).toContain('[अशोक]');
      // The archive itself may have been the stale one, so it was read again too.
      expect(assets.fetched.filter((p) => p === ARCHIVE_PATH)).toHaveLength(2);
    }
  });

  it('refuses translation files when the archive in memory is the older one, then reads the newer', async () => {
    const served = { ...files };
    const load = isolateArchive(served);
    const stale = await load();
    // A later build: another Hindi name, and an archive.json that lists the new file.
    const { createHash } = await import('node:crypto');
    const person = files[PERSON].replace('अशोक', 'अकोश');
    const next = JSON.parse(files[ARCHIVE_PATH]) as Archive['data'];
    Object.assign(next.translationFiles.find((f) => `/agents/${f.file}` === PERSON)!, { sha256: createHash('sha256').update(person).digest('hex'), bytes: Buffer.byteLength(person) });
    Object.assign(served, { [PERSON]: person, [ARCHIVE_PATH]: JSON.stringify(next) });
    await expect(load('hi')).rejects.toThrow('different builds');
    expect(stale.hasHindi).toBe(false);
    expect((await load('hi')).data.translationFiles).toEqual(next.translationFiles);
  });

  it('refuses a record of another build, and reads the archive again for the next request', async () => {
    const pack = `/agents/records/${packOf('person.ashoka', RECORD_PACKS)}.json`;
    const served = { ...files, [pack]: files[pack].replace(/("person\.ashoka":\{"digest":")[0-9a-f]{12}/, '$1000000000000') };
    expect(served[pack]).not.toBe(files[pack]);
    const load = isolateArchive(served);
    const get = async () => TOOLS.find((t) => t.name === 'get_entity')!.handler({ id: 'person.ashoka', lang: 'en', include_markdown: false }, { archive: load, markdown: async () => null, today: () => '2026-12-06' });
    await expect(get()).rejects.toThrow('from different builds');
    served[pack] = files[pack];
    expect(await get()).toMatchObject({ id: 'person.ashoka' });
    expect(load.fetched.filter((p) => p === ARCHIVE_PATH)).toHaveLength(2);
  });
});
