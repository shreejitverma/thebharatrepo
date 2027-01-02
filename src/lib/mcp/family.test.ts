/**
 * Kinship on the machine surfaces, over the fictional family of e2e/fixtures/content: the open data export and its
 * round trip, the Family section of a Markdown page, the MCP tools get_family and get_lineage, and the A2A skills.
 * The archive is written and read back exactly as `npm run data:export` and the Worker do.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyDataExport, writeDataExport } from '../../../scripts/data-export';
import type { ContentCommitDate } from '../../../scripts/content-commit-date';
import { createA2AServer } from '../a2a/server';
import { entityMarkdown, type MarkdownContext } from '../agents/markdown';
import { fixtureGraph } from '../agents/__fixtures__/graph';
import { FIRST_SOURCE, FIRST_TELLING, HOUSE, SECOND_TELLING, familyGraph, p } from '../content/__fixtures__/family';
import { assembleContent } from '../content/load';
import { DATA_SCHEMA_VERSION } from '../content/open-data';
import { buildCitationIndex } from '../content/references';
import { Archive, type ArchiveExport } from './archive';
import { exportFiles, isolateArchive } from './__fixtures__/export';
import { TOOLS, ToolError, checkArguments, type ToolContext } from './tools';

// These tamper tests edit the inline version 8 document.
vi.mock(import('../hosting/switches'), async (original) => {
  const actual = await original();
  return { ...actual, switches: () => ({ ...actual.SWITCHES, entityFiles: false }) };
});

const SITE = 'https://www.thebharatrepo.com';
const known: ContentCommitDate = { date: '2026-12-15T00:00:00.000Z', note: null };
const graph = familyGraph();
let temp: string;
let exported: ArchiveExport & Record<string, unknown>;
let ctx: ToolContext;

beforeAll(() => {
  expect(graph.errors).toEqual([]);
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-family-'));
  writeDataExport(temp, graph, known);
  exported = JSON.parse(fs.readFileSync(path.join(temp, 'archive.json'), 'utf8'));
  ctx = { archive: isolateArchive(exportFiles(temp)), markdown: async () => null, today: () => '2026-12-15' };
});

afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

async function call(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name)!;
  return tool.handler(checkArguments(tool.inputSchema, args), ctx) as Promise<Record<string, never>>;
}

describe('kinship in the open data export', () => {
  it('is schema version 8 and carries tellings, lineages, clusters and the bonds of each entity', () => {
    expect(DATA_SCHEMA_VERSION).toBe(8);
    expect(exported.schemaVersion).toBe(8);
    expect(exported.tellings.map((t) => t.id)).toEqual([FIRST_TELLING, SECOND_TELLING]);
    expect(exported.tellings[0]).toEqual({ default: true, editions: [FIRST_SOURCE], family: 'folk', id: FIRST_TELLING, label: 'Test fixture: first telling' });
    expect(exported.lineages.map((l) => l.id)).toEqual(['lineage.e2e-fixture-first-recitation', 'lineage.e2e-fixture-second-recitation']);
    expect(exported.lineages[0]).not.toHaveProperty('file');
    expect(exported.lineages[0].members[0]).toEqual({ name: { en: 'Fixture Founder' }, node: 'e2e-fixture-founder' });
    expect(exported.clusters).toEqual([expect.objectContaining({ id: 'e2e-fixture-epic', corpus: 'e2e-fixture-epic', hub: '/ramayana', kind: 'person' })]);
    const heir = exported.entities.find((e) => e.id === p('heir'))!;
    expect(heir.bonds).toHaveLength(3);
    expect(heir.bonds![2]).toEqual({ bond: 'child-of', note: expect.stringContaining('share in the birth'), parentage: 'divine', role: 'father', sources: [{ id: FIRST_SOURCE, locator: '1.4.3-5' }], target: p('sky-deity'), telling: FIRST_TELLING });
    expect(heir.corpus).toEqual(['e2e-fixture-epic', 'ramayana']);
    expect(heir.attested).toEqual([{ locator: '1.1.1', source: FIRST_SOURCE, telling: FIRST_TELLING }]);
    expect(heir.claims[0]).toMatchObject({ telling: SECOND_TELLING });
    expect(exported.sources.find((s) => s.id === FIRST_SOURCE)).toMatchObject({ locatorScheme: 'book.chapter.verse|App.I.n' });
  });

  it('never exports derived kinship: an entity without authored bonds has no bonds field', () => {
    expect(exported.entities.find((e) => e.id === p('elder-king'))).not.toHaveProperty('bonds');
    expect(JSON.stringify(exported)).not.toMatch(/"(children|siblings|coSpouses|inLaws)"/);
  });

  it('describes the new lists and fields in schema.json', () => {
    const schema = JSON.parse(fs.readFileSync(path.join(temp, 'schema.json'), 'utf8'));
    expect(schema.required).toEqual(expect.arrayContaining(['tellings', 'lineages', 'clusters']));
    const entity = schema.properties.entities.items.properties;
    expect(Object.keys(entity)).toEqual(expect.arrayContaining(['bonds', 'attested', 'corpus']));
    expect(entity.bonds.items.properties.bond.enum).toContain('child-of');
    expect(entity.bonds.items.required).toEqual(expect.arrayContaining(['bond', 'target', 'telling', 'sources']));
    expect(schema.properties.entities.items.required).not.toContain('bonds');
    expect(schema.properties.sources.items.properties).toHaveProperty('locatorScheme');
    expect(schema.properties.lineages.items.required).toEqual(expect.arrayContaining(['id', 'house', 'telling', 'context', 'source', 'members']));
  });

  it('round-trips through the validators, and a tampered bond fails the re-import with the validator message', () => {
    expect(() => verifyDataExport(temp, graph, known)).not.toThrow();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-family-bad-'));
    try {
      writeDataExport(dir, graph, known);
      const archive = JSON.parse(fs.readFileSync(path.join(dir, 'archive.json'), 'utf8'));
      archive.entities.find((e: { id: string }) => e.id === p('heir')).bonds[0].telling = 'no-such-telling';
      const bytes = JSON.stringify(archive);
      fs.writeFileSync(path.join(dir, 'archive.json'), bytes);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      manifest.sha256['archive.json'] = createHash('sha256').update(bytes).digest('hex');
      manifest.bytes['archive.json'] = Buffer.byteLength(bytes);
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
      expect(() => verifyDataExport(dir, graph, known)).toThrow(/unknown telling no-such-telling/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a content without kinship exports empty lists and entities with exactly the fields they had', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-family-plain-'));
    try {
      const plain = fixtureGraph();
      for (const article of plain.articles) article.file = `_content/${article.category}/${article.slug}.md`;
      writeDataExport(dir, plain, known);
      const archive = JSON.parse(fs.readFileSync(path.join(dir, 'archive.json'), 'utf8'));
      expect([archive.tellings, archive.lineages, archive.clusters]).toEqual([[], [], []]);
      for (const e of archive.entities) for (const key of ['bonds', 'attested', 'corpus']) expect(e).not.toHaveProperty(key);
      for (const s of archive.sources) expect(s).not.toHaveProperty('locatorScheme');
      expect(() => verifyDataExport(dir, plain, known)).not.toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Family section of a Markdown page', () => {
  const md = (id: string) => {
    const context: MarkdownContext = { graph, citedBy: buildCitationIndex(graph), markdownPaths: new Set([...graph.entities.keys()].map((e) => `/archive/${e.replace('.', '/')}`)) };
    return entityMarkdown(context, graph.entities.get(id)!);
  };
  const section = (text: string) => text.slice(text.indexOf('## Family'), text.indexOf('## Sources'));

  it('lists parents, spouses, siblings, in-laws and other bonds, each with its telling and numbered source', () => {
    const family = section(md(p('heir')));
    expect(family).toContain(`- Father: [Test fixture: the elder king](${SITE}/archive/person/e2e-fixture-elder-king.md), by birth. As told in Test fixture: first telling. Sources: [1, 1.4.1]`);
    expect(family).toContain('- Father: [Test fixture: the sky deity]');
    expect(family).toContain('by divine parentage. As told in Test fixture: first telling. The first telling gives the deity a share in the birth, beside the birth father. Sources: [1, 1.4.3-5]');
    expect(family).toContain('### Spouses\n\n- Spouse: [Test fixture: the found princess]');
    expect(family).toContain('- Full sibling: [Test fixture: the twin prince]');
    expect(family).toMatch(/- Half-sibling: \[Test fixture: the younger prince\]\([^)]+\), through \[Test fixture: the elder king\]\([^)]+\)\. As told in Test fixture: first telling\.\n/);
    expect(family).toContain('### In-laws\n\n- Parent-in-law: [Test fixture: the neighbour king]');
    expect(family).toMatch(/### Other bonds\n\nEach line reads "Test fixture: the heir <bond> <person>"; [^\n]+\n\n- Slew \[Test fixture: the rival lord\]\([^)]+\)\. As told in Test fixture: first telling\. Sources: \[1, App\.I\.3\]/);
    expect(family.indexOf('### Parents')).toBeLessThan(family.indexOf('### Spouses'));
    expect(family.indexOf('### Siblings')).toBeLessThan(family.indexOf('### Children') === -1 ? Infinity : family.indexOf('### Children'));
  });

  it('names a kinship the text states outright from both ends', () => {
    expect(section(md(p('born-princess')))).toMatch(/- Maternal uncle: \[Test fixture: the rival lord\]\([^)]+\)\. As told in Test fixture: first telling\. Sources: \[1, 2\.2\.3\]/);
    expect(section(md(p('rival-lord')))).toMatch(/- Sister's child: \[Test fixture: the born princess\]\([^)]+\)\. As told in Test fixture: first telling\. Sources: \[1, 2\.2\.3\]/);
  });

  it('shows a variant telling under its own name, beside the other', () => {
    const family = section(md(p('found-princess')));
    expect(family).toMatch(/- Father: \[Test fixture: the neighbour king\]\([^)]+\), by adoption\. As told in Test fixture: first telling\. Sources: \[1, 2\.1\.7\]/);
    expect(family).toMatch(/- Father: \[Test fixture: the rival lord\]\([^)]+\), by birth\. As told in Test fixture: second telling\. Sources: \[2, 4\.2\]/);
    expect(family).toContain('- Sibling by adoption or fostering: [Test fixture: the born princess]');
  });

  it('derives the other side: children and co-wives appear without being authored', () => {
    expect(section(md(p('elder-king')))).toContain('### Children\n\n- Child: [Test fixture: the heir]');
    expect(section(md(p('first-queen')))).toMatch(/### Co-spouses\n\n- Co-wife: \[Test fixture: the second queen\]\([^)]+\), through \[Test fixture: the elder king\]/);
  });

  it('an entity without bonds has no Family section, so every existing page is unchanged', () => {
    expect(md(HOUSE)).not.toContain('## Family');
    const plain = fixtureGraph();
    const context: MarkdownContext = { graph: plain, citedBy: buildCitationIndex(plain), markdownPaths: new Set() };
    for (const e of plain.entities.values()) expect(entityMarkdown(context, e)).not.toContain('## Family');
  });
});

describe('get_family', () => {
  it('gives the focus with every tie, its telling, locator and citation', async () => {
    const r = await call('get_family', { focus: p('heir') });
    expect(r).toMatchObject({ focus: { id: p('heir'), name: 'Test fixture: the heir', url: `${SITE}/archive/person/e2e-fixture-heir` }, telling: 'all', depth: 1, total: 1, license: 'CC BY-SA 4.0' });
    const [heir] = r.people as Record<string, Record<string, unknown>[]>[];
    expect(heir.parents.map((l) => `${l.termLabel} ${l.id} ${l.parentageLabel}`)).toEqual([`father ${p('elder-king')} by birth`, `father ${p('sky-deity')} by divine parentage`, `mother ${p('first-queen')} by birth`]);
    expect(heir.parents[0]).toMatchObject({
      name: 'Test fixture: the elder king',
      term: 'father',
      parentage: 'birth',
      telling: FIRST_TELLING,
      tellingLabel: 'Test fixture: first telling',
      asTold: 'As told in Test fixture: first telling 1.4.1',
      sources: [{ id: FIRST_SOURCE, locator: '1.4.1', url: `${SITE}/sources/e2e-fixture-first-recension` }],
    });
    expect(heir.parents[1].note).toMatch(/share in the birth/);
    expect(heir.parents[0]).not.toHaveProperty('authored');
    expect(heir.siblings.map((l) => `${l.term} ${l.id}`)).toEqual([`full-sibling ${p('twin-prince')}`, `half-sibling ${p('younger-prince')}`]);
    expect(heir.siblings[1]).toMatchObject({ via: [{ id: p('elder-king'), name: 'Test fixture: the elder king' }], asTold: 'As told in Test fixture: first telling' });
    expect(heir.siblings[1]).not.toHaveProperty('sources');
    expect(heir.spouses.map((l) => l.id)).toEqual([p('found-princess')]);
    expect(heir.inLaws.map((l) => `${l.termLabel} ${l.id}`)).toEqual([`parent-in-law ${p('neighbour-king')}`]);
    expect(heir.bonds).toEqual([expect.objectContaining({ id: p('rival-lord'), bond: 'slain-by', direction: 'inbound', label: 'slew', asTold: 'As told in Test fixture: first telling App.I.3' })]);
    expect((r.tellings as { id: string; default?: boolean }[]).map((t) => `${t.id}${t.default ? ' default' : ''}`)).toEqual([`${FIRST_TELLING} default`, SECOND_TELLING]);
  });

  it('gives a kinship the text states outright, labelled from either end', async () => {
    const niece = await call('get_family', { focus: p('born-princess') });
    expect((niece.people as { bonds: Record<string, unknown>[] }[])[0].bonds).toEqual([expect.objectContaining({ id: p('rival-lord'), bond: 'kin-of', relation: 'maternal-uncle', direction: 'outbound', label: 'maternal uncle', asTold: 'As told in Test fixture: first telling 2.2.3' })]);
    const uncle = await call('get_family', { focus: p('rival-lord'), lang: 'hi' });
    expect((uncle.people as { bonds: Record<string, unknown>[] }[])[0].bonds[0]).toMatchObject({ id: p('born-princess'), relation: 'maternal-uncle', direction: 'inbound', label: 'भांजा-भांजी' });
  });

  it('filters to one telling, so a variant edge is read on its own', async () => {
    const all = await call('get_family', { focus: p('found-princess') });
    expect((all.people as { parents: { id: string; telling: string }[] }[])[0].parents.map((l) => `${l.id} ${l.telling}`)).toEqual([`${p('neighbour-king')} ${FIRST_TELLING}`, `${p('rival-lord')} ${SECOND_TELLING}`]);
    const second = await call('get_family', { focus: p('found-princess'), telling: SECOND_TELLING });
    const [princess] = second.people as Record<string, { id: string }[]>[];
    expect(second.telling).toBe(SECOND_TELLING);
    expect(princess.parents.map((l) => l.id)).toEqual([p('rival-lord')]);
    expect(princess.spouses).toEqual([]);
    expect(princess.siblings).toEqual([]);
  });

  it('widens with depth along parent, child and spouse ties', async () => {
    const two = await call('get_family', { focus: p('heir'), depth: 2 });
    expect((two.people as { id: string; distance: number }[]).map((x) => `${x.distance} ${x.id}`)).toEqual([`0 ${p('heir')}`, `1 ${p('elder-king')}`, `1 ${p('first-queen')}`, `1 ${p('found-princess')}`, `1 ${p('sky-deity')}`]);
    const three = await call('get_family', { focus: p('heir'), depth: 3 });
    expect((three.people as { id: string }[]).map((x) => x.id)).toEqual(expect.arrayContaining([p('neighbour-king'), p('second-queen'), p('younger-prince'), p('rival-lord')]));
    expect(three.total).toBe((three.people as unknown[]).length);
  });

  it('answers in Hindi with Hindi labels, and takes a page URL as the focus', async () => {
    const r = await call('get_family', { focus: `${SITE}/archive/person/e2e-fixture-heir.md`, lang: 'hi' });
    const [heir] = r.people as Record<string, Record<string, unknown>[]>[];
    expect(heir.parents[0]).toMatchObject({ termLabel: 'पिता', parentageLabel: 'जन्म से', asTold: 'Test fixture: first telling 1.4.1 के अनुसार' });
    expect(heir.bonds[0].label).toBe('इनके द्वारा वध');
  });

  it('says so when there is no kinship, and refuses an unknown telling, focus or depth', async () => {
    const none = await call('get_family', { focus: HOUSE });
    expect(none).toMatchObject({ total: 0, people: [], note: `No kinship is recorded for ${HOUSE}.` });
    const elsewhere = await call('get_family', { focus: p('heir'), telling: SECOND_TELLING });
    expect(elsewhere).toMatchObject({ total: 0, note: `No kinship is recorded for ${p('heir')} in telling ${SECOND_TELLING}.` });
    await expect(call('get_family', { focus: p('heir'), telling: 'kamban' })).rejects.toThrow(new ToolError(`unknown telling "kamban". Tellings: ${FIRST_TELLING}, ${SECOND_TELLING}.`));
    await expect(call('get_family', { focus: 'person.e2e-fixture-nobody' })).rejects.toThrow(/no entity found/);
    const tool = TOOLS.find((t) => t.name === 'get_family')!;
    expect(() => checkArguments(tool.inputSchema, { focus: p('heir'), depth: 4 })).toThrow('"depth" must be at most 3');
    expect(() => checkArguments(tool.inputSchema, {})).toThrow('missing argument "focus"');
  });
});

describe('get_lineage', () => {
  it('lists every lineage without an id', async () => {
    const r = await call('get_lineage', {});
    expect(r).toEqual({
      total: 2,
      lineages: [
        { id: 'lineage.e2e-fixture-first-recitation', house: { id: HOUSE, name: 'Test fixture: the first house' }, telling: FIRST_TELLING, members: 5 },
        { id: 'lineage.e2e-fixture-second-recitation', house: { id: HOUSE, name: 'Test fixture: the first house' }, telling: SECOND_TELLING, members: 5 },
      ],
    });
  });

  it('gives every recitation of the house with entities and name-only nodes, and their alignment', async () => {
    const r = await call('get_lineage', { id: 'lineage.e2e-fixture-second-recitation' });
    expect(r.requested).toBe('lineage.e2e-fixture-second-recitation');
    expect(r.house).toMatchObject({ id: HOUSE, name: 'Test fixture: the first house' });
    const lineages = r.lineages as Record<string, unknown>[];
    expect(lineages.map((l) => l.id)).toEqual(['lineage.e2e-fixture-first-recitation', 'lineage.e2e-fixture-second-recitation']);
    expect(lineages[0]).toMatchObject({ telling: FIRST_TELLING, asTold: 'As told in Test fixture: first telling 1.2.1-9', context: expect.stringContaining('court bard'), source: { id: FIRST_SOURCE, locator: '1.2.1-9' } });
    const members = lineages[0].members as Record<string, unknown>[];
    expect(members[0]).toEqual({ position: 1, node: 'e2e-fixture-founder', name: { en: 'Fixture Founder' } });
    expect(members[4]).toEqual({ position: 5, link: 'son', linkLabel: 'son', entity: { id: p('heir'), name: 'Test fixture: the heir', url: `${SITE}/archive/person/e2e-fixture-heir` } });
    const { alignment } = r as unknown as { alignment: { lineages: string[]; rows: { key: string; name: string; url?: string; cells: ({ position: number } | null)[] }[] } };
    expect(alignment.lineages).toEqual(lineages.map((l) => l.id));
    expect(alignment.rows.map((row) => `${row.name}: ${row.cells.map((c) => c?.position ?? '-').join(' ')}`)).toEqual([
      'Fixture Founder: 1 1',
      'Fixture Second Ancestor: 2 -',
      'Fixture Third Ancestor: 3 2',
      'Fixture Added Ancestor: - 3',
      'Test fixture: the elder king: 4 4',
      'Test fixture: the heir: 5 -',
      'Test fixture: the younger prince: - 5',
    ]);
    expect(alignment.rows[0]).not.toHaveProperty('url');
    expect(alignment.rows[4].url).toBe(`${SITE}/archive/person/e2e-fixture-elder-king`);
  });

  it('takes the house id, and refuses an entity that is no recited house', async () => {
    const r = await call('get_lineage', { id: HOUSE });
    expect(r).not.toHaveProperty('requested');
    expect((r.lineages as unknown[]).length).toBe(2);
    await expect(call('get_lineage', { id: p('heir') })).rejects.toThrow(`no lineage is recorded for the house ${p('heir')}. Call get_lineage without an id to list every lineage.`);
    await expect(call('get_lineage', { id: 'lineage.e2e-fixture-nothing' })).rejects.toThrow(/no lineage or house found/);
  });
});

describe('an archive without kinship', () => {
  it('answers both tools with definitive empty results, and refuses an older schema version', async () => {
    const plain = fixtureGraph();
    for (const article of plain.articles) article.file = `_content/${article.category}/${article.slug}.md`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-family-none-'));
    try {
      writeDataExport(dir, assembleContent({ entities: [...plain.entities.values()].map((data) => ({ data, file: `content/entities/${data.id.replace('.', '/')}.yaml` })), sources: [...plain.sources.values()].map((data) => ({ data, file: `content/sources/${data.id.slice(4)}.yaml` })), articles: [], corrections: [], debates: [], learningPaths: [] }), known);
      const data = JSON.parse(fs.readFileSync(path.join(dir, 'archive.json'), 'utf8')) as ArchiveExport;
      const empty: ToolContext = { archive: isolateArchive(exportFiles(dir)), markdown: async () => null, today: () => '2026-12-15' };
      const family = TOOLS.find((t) => t.name === 'get_family')!;
      expect(await family.handler(checkArguments(family.inputSchema, { focus: 'person.someone' }), empty)).toMatchObject({ total: 0, people: [], tellings: [] });
      const lineage = TOOLS.find((t) => t.name === 'get_lineage')!;
      expect(await lineage.handler(checkArguments(lineage.inputSchema, {}), empty)).toEqual({ total: 0, lineages: [] });
      expect(() => new Archive({ ...data, schemaVersion: 2 })).toThrow('archive.json schema version 2; this server reads version 8');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('A2A skills', () => {
  const send = async (data: Record<string, unknown>) => {
    const server = createA2AServer({ context: async () => ctx });
    const response = await server(
      new Request(`${SITE}/a2a`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'A2A-Version': '1.0' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'r1', method: 'SendMessage', params: { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ data }] } } }),
      }),
    );
    const body = (await response.json()) as { result: { message: { parts: [{ text: string }, { data: Record<string, unknown> }]; metadata?: { error: boolean } } } };
    return body.result.message;
  };

  it('get_family answers with the relatives as text and the full result as data', async () => {
    const message = await send({ skill: 'get_family', focus: p('heir') });
    expect(message.metadata).toBeUndefined();
    expect(message.parts[0].text).toContain(`Family of Test fixture: the heir (${SITE}/archive/person/e2e-fixture-heir):`);
    expect(message.parts[0].text).toContain('- father: Test fixture: the elder king, by birth. As told in Test fixture: first telling 1.4.1');
    expect(message.parts[0].text).toContain('- slew: Test fixture: the rival lord. As told in Test fixture: first telling App.I.3');
    expect(message.parts[1].data).toMatchObject({ total: 1, telling: 'all' });
    expect((await send({ skill: 'get_family', focus: HOUSE })).parts[0].text).toBe(`No kinship is recorded for ${HOUSE}.`);
  });

  it('get_lineage lists the lineages, and recites a house', async () => {
    expect((await send({ skill: 'get_lineage' })).parts[0].text).toBe(
      `2 lineages:\n- lineage.e2e-fixture-first-recitation: Test fixture: the first house, ${FIRST_TELLING}, 5 members\n- lineage.e2e-fixture-second-recitation: Test fixture: the first house, ${SECOND_TELLING}, 5 members`,
    );
    const house = await send({ skill: 'get_lineage', id: HOUSE });
    expect(house.parts[0].text).toContain('Test fixture: the first house, As told in Test fixture: first telling 1.2.1-9 (lineage.e2e-fixture-first-recitation):\nFixture Founder > Fixture Second Ancestor > Fixture Third Ancestor > Test fixture: the elder king > Test fixture: the heir');
    expect(house.parts[0].text).toContain('Fixture Founder > Fixture Third Forebear > Fixture Added Ancestor > Test fixture: the elder king > Test fixture: the younger prince');
  });

  it('reports a bad argument as an error message, not a failure', async () => {
    const message = await send({ skill: 'get_family', focus: p('heir'), telling: 'kamban' });
    expect(message.metadata).toEqual({ error: true });
    expect(message.parts[0].text).toContain('unknown telling "kamban"');
  });
});
