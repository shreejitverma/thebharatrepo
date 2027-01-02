/**
 * The machine surfaces over the fictional Fixture epic of e2e/fixtures/content: what schema version 4 added to the
 * open data export and its round trip, to the Family section of a Markdown page, and to the MCP tools and A2A
 * skills (a father in law beside a begetter, origins, a bond a character asserts, catalogues, houses, ancestry).
 * The archive is written and read back exactly as `npm run data:export` and the Worker do.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyDataExport, writeDataExport } from '../../../scripts/data-export';
import type { ContentCommitDate } from '../../../scripts/content-commit-date';
import { createA2AServer } from '../a2a/server';
import { entityMarkdown, type MarkdownContext } from '../agents/markdown';
import { fixtureGraph } from '../agents/__fixtures__/graph';
import { EDITION, LUNAR, MAIN, RIVAL, VARIANT, epicGraph, epicRecords, f } from '../content/__fixtures__/fixture-epic';
import { assembleContent } from '../content/load';
import { basisOf, orderText } from '../content/translations';
import { nodeRef } from '../content/kinship';
import { buildCitationIndex } from '../content/references';
import { DATA_SCHEMA_VERSION } from '../content/open-data';
import { ARCHIVE_SCHEMA_VERSION, Archive, type ArchiveExport } from './archive';
import { exportFiles, isolateArchive, publicArchive } from './__fixtures__/export';
import { TOOLS, checkArguments, type ToolContext } from './tools';

const SITE = 'https://www.thebharatrepo.com';
const known: ContentCommitDate = { date: '2026-12-15T00:00:00.000Z', note: null };
const graph = epicGraph();
let temp: string;
let exported: ArchiveExport & Record<string, unknown>;
let ctx: ToolContext;

beforeAll(() => {
  expect(graph.errors).toEqual([]);
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-epic-'));
  writeDataExport(temp, graph, known);
  exported = publicArchive((file) => fs.readFileSync(path.join(temp, file), 'utf8'));
  ctx = { archive: isolateArchive(exportFiles(temp)), markdown: async () => null, today: () => '2026-12-15' };
});

afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

async function call(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name)!;
  return tool.handler(checkArguments(tool.inputSchema, args), ctx) as Promise<Record<string, never>>;
}

type Line = Record<string, unknown> & { id: string; name: string };
const names = (lines: Line[]) => lines.map((l) => l.name);

describe('the open data export from schema version 4 on', () => {
  it('the Worker reads the version the exporter writes', () => {
    expect(exported.schemaVersion).toBe(DATA_SCHEMA_VERSION);
    expect(JSON.parse(exportFiles(temp)['/agents/archive.json']).schemaVersion).toBe(ARCHIVE_SCHEMA_VERSION);
  });

  it('carries the registries of corpora, houses and dating profiles', () => {
    expect(exported.corpora).toEqual([
      { id: 'fixture-epic', label: 'Fixture epic (test fixture)' },
      { id: 'mahabharata', label: 'Mahabharata' },
    ]);
    expect(exported.houses).toEqual([
      { id: LUNAR, label: 'Fixture Lunar house (test fixture)', corpus: 'fixture-epic' },
      { id: RIVAL, label: 'Fixture rival house (test fixture)', corpus: 'fixture-epic' },
    ]);
    expect((exported.datingProfiles as { id: string }[]).map((p) => p.id)).toEqual(['fixture-war']);
    expect(exported.tellings.map((t) => [t.id, t.corpus, t.default])).toEqual([[MAIN, 'fixture-epic', true], [VARIANT, 'fixture-epic', undefined]]);
  });

  it('carries the new fields of an entity as authored, and nothing derived', () => {
    const entity = (id: string) => exported.entities.find((e) => e.id === id) as unknown as Record<string, unknown> & { bonds: Record<string, unknown>[] };
    expect(entity(f('garen')).bonds.slice(0, 2)).toEqual([
      { bond: 'child-of', target: f('calen'), role: 'father', parentage: 'legal', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.22' }] },
      { bond: 'child-of', target: f('hesh'), role: 'father', parentage: 'begetter', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.23' }] },
    ]);
    expect(entity(f('garen')).bonds.find((b) => b.bond === 'incarnation-of')).toMatchObject({ portion: 'partial' });
    expect(entity(f('garen')).names).toMatchObject({ shared: ['Fixture Prince'] });
    expect(entity(f('osha')).bonds.find((b) => b.speaker)).toMatchObject({ bond: 'child-of', parentage: 'legal', speaker: f('jorun') });
    expect(entity(f('tovan')).bonds.find((b) => b.bond === 'slain-by')).toMatchObject({ event: 'event.fixture-war-day-01' });
    expect(entity(f('calen')).bonds.find((b) => b.marriage)).toMatchObject({ bond: 'spouse-of', marriage: 'chosen at a bridegroom choice' });
    expect(entity(f('tovan')).origin).toMatchObject({ mode: 'joined-halves', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.85' }] });
    const day = entity('event.fixture-war-day-01');
    expect(day).toMatchObject({ datingProfile: { profile: 'fixture-war', phase: 'war' }, sequence: { corpus: 'fixture-epic', book: 2, order: 2, epicYear: 0 }, battle: { day: 1 } });
    // The profile line is exported as the datings it stands for.
    expect((day.datings as { method: string }[]).map((d) => d.method)).toEqual(['traditional-puranic', 'traditional-siddhantic']);
    expect(JSON.stringify(exported)).not.toMatch(/"(children|siblings|coSpouses|inLaws|siblingsInLaw|cousins|asserted)"/);
  });

  it('carries catalogues, branches, mothers and alignment keys of lineages, and the shape a source names', () => {
    const lineage = (id: string) => exported.lineages.find((l) => l.id === id)!;
    expect(lineage('lineage.fixture-rival-sons')).toMatchObject({ kind: 'catalogue', house: RIVAL, sharedBonds: [{ bond: 'child-of', target: f('ulan'), role: 'father', parentage: 'birth' }] });
    const verse = lineage('lineage.fixture-lunar-verse').members;
    expect(verse.find((m) => 'entity' in m && m.entity === f('ivar'))).toEqual({ entity: f('ivar'), link: 'child', parent: f('calen') });
    expect(verse.find((m) => 'entity' in m && m.entity === f('calen'))).toMatchObject({ mother: { entity: f('dara') } });
    expect(verse.find((m) => 'entity' in m && m.entity === f('orun'))).toMatchObject({ locator: '1.2.3' });
    expect(lineage('lineage.fixture-lunar-prose').members.find((m) => m.alignKey)).toMatchObject({ node: 'fixture-beshan', alignKey: 'fixture-besh' });
    expect(exported.sources.find((s) => s.id === EDITION)).toMatchObject({ locatorScheme: 'ramayana-ce', locatorShape: 'fixture-epic' });
    // A shape is a check aid, not data: the export names it and does not carry it.
    expect(exported).not.toHaveProperty('locatorShapes');
  });

  it('describes the new lists and fields in schema.json', () => {
    const schema = JSON.parse(fs.readFileSync(path.join(temp, 'schema.json'), 'utf8'));
    expect(schema.required).toEqual(expect.arrayContaining(['corpora', 'houses', 'datingProfiles']));
    const entity = (schema.$defs.entityFile ?? schema).properties.entities.items.properties;
    expect(Object.keys(entity)).toEqual(expect.arrayContaining(['origin', 'sequence', 'battle', 'datingProfile']));
    expect(Object.keys(entity.names.properties)).toEqual(expect.arrayContaining(['shared', 'qualifier']));
    const bond = entity.bonds.items.properties;
    expect(Object.keys(bond)).toEqual(expect.arrayContaining(['speaker', 'event', 'portion', 'marriage']));
    expect(bond.bond.enum).toEqual(expect.arrayContaining(['reborn-as', 'pupil-of', 'charioteer-of', 'sworn-friend-of', 'boon-from']));
    expect(bond.parentage.enum).toEqual(expect.arrayContaining(['legal', 'begetter', 'ritual']));
    expect(entity.origin.properties.mode.enum).toEqual(['womb', 'pot', 'reeds', 'fire-altar', 'joined-halves', 'earth', 'other']);
    const lineage = schema.properties.lineages.items.properties;
    expect(Object.keys(lineage)).toEqual(expect.arrayContaining(['kind', 'sharedBonds']));
    expect(schema.properties.lineages.items.required).not.toContain('kind');
    expect(schema.properties.sources.items.properties).toHaveProperty('locatorShape');
    expect(schema.properties.tellings.items.properties).toHaveProperty('corpus');
    for (const key of ['origin', 'sequence', 'battle', 'datingProfile']) expect((schema.$defs.entityFile ?? schema).properties.entities.items.required).not.toContain(key);
  });

  it('round-trips through the validators, and proves the datings of a profile are the profile\'s', () => {
    expect(() => verifyDataExport(temp, graph, known)).not.toThrow();
  });

  it('a content without the new records exports empty registries and entities with exactly the fields they had', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-epic-plain-'));
    try {
      const plain = fixtureGraph();
      for (const article of plain.articles) article.file = `_content/${article.category}/${article.slug}.md`;
      writeDataExport(dir, plain, known);
      const archive = publicArchive((file) => fs.readFileSync(path.join(dir, file), 'utf8'));
      expect([archive.corpora, archive.houses, archive.datingProfiles]).toEqual([[], [], []]);
      for (const e of archive.entities) for (const key of ['origin', 'sequence', 'battle', 'datingProfile']) expect(e).not.toHaveProperty(key);
      for (const s of archive.sources) expect(s).not.toHaveProperty('locatorShape');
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

  it('lists a father in law and a begetter as two parents, each of its kind', () => {
    const family = section(md(f('garen')));
    expect(family).toContain(`- Father: [Fixture Calen](${SITE}/archive/person/fixture-calen.md), by law. As told in Fixture epic, main telling (test fixture).`);
    expect(family).toContain('- Father: [Fixture Hesh]');
    expect(family).toContain('as begetter. As told in Fixture epic, main telling (test fixture).');
  });

  it('says how a marriage was made, which siblings share only the legal father, and who the cousins and siblings-in-law are', () => {
    const calen = section(md(f('calen')));
    expect(calen).toContain('- Spouse: [Fixture Elin]');
    expect(calen).toContain(', chosen at a bridegroom choice. As told in');
    const garen = section(md(f('garen')));
    expect(garen).toContain('- Half-sibling: [Fixture Ivar]');
    expect(garen).toContain(', and of the same legal father. As told in');
    expect(garen).toContain('- Sibling through the legal father: [Fixture Kesh]');
    expect(garen).not.toMatch(/sibling[ -]in[ -]law: \[Fixture Kesh\]/i);
    expect(section(md(f('fara')))).toContain('### Siblings-in-law');
  });

  it('gives the origin of a figure, the portion of an incarnation and the day of a slaying', () => {
    expect(section(md(f('tovan')))).toContain('### Origin\n\n- Born as two halves that were joined. As told in Fixture epic, main telling (test fixture). Each queen bears half a child; the halves are joined and live. Sources: [');
    expect(section(md(f('garen')))).toContain('- Incarnation of [Fixture Yal]');
    expect(section(md(f('garen')))).toContain(', in part. As told in');
    expect(section(md(f('tovan')))).toContain(`- Slain by [Fixture Ivar](${SITE}/archive/person/fixture-ivar.md), in [Fixture War, day 1](${SITE}/archive/event/fixture-war-day-01.md). As told in`);
  });

  it('lists what a character asserts apart, with the speaker, and derives nothing from it', () => {
    const osha = section(md(f('osha')));
    expect(osha).toContain('### Said by a character');
    expect(osha).toContain(`- Child of [Fixture Calen](${SITE}/archive/person/fixture-calen.md) (as father, by law), as [Fixture Jorun](${SITE}/archive/person/fixture-jorun.md) says. As told in`);
    expect(osha.slice(osha.indexOf('### Parents'), osha.indexOf('### Siblings'))).not.toContain('Fixture Calen](');
    const calen = section(md(f('calen')));
    expect(calen.slice(calen.indexOf('### Children'), calen.indexOf('### In-laws'))).not.toContain('Fixture Osha');
    expect(calen).toContain('- Parent of [Fixture Osha]');
  });

  it('names a name-only son of a catalogue without a link, since he has no page', () => {
    const ulan = section(md(f('ulan')));
    expect(ulan).toContain('- Child: Fixture Second Son, by birth. As told in');
    expect(ulan).toContain('- Child: [Fixture Tovan]');
  });
});

describe('the order of battle and its Hindi notes', () => {
  const order = graph.ordersOfBattle.get('event.fixture-war')!;
  const data = {
    id: order.war,
    basis: basisOf(orderText(order)),
    unit: 'एक अक्षौहिणी सौ रथ है।',
    sides: { 'fixture-lunar': { strength: { [VARIANT]: 'वन की सेना भी गिनी गई है।' }, leaders: { 'Fixture Sumar': 'संख्या नहीं दी गई।' } } },
    apart: { [f('hesh')]: 'वे नदी को जाते हैं।' },
    review: { status: 'draft' as const, author: 'test', reviewer: null, lastReviewed: null },
  };
  const translated = assembleContent({ ...epicRecords(), translations: [{ locale: 'hi', kind: 'orders-of-battle', file: 'content/i18n/hi/orders-of-battle/fixture-war.yaml', data }] }, []);
  const md = (g: typeof graph) => entityMarkdown({ graph: g, citedBy: buildCitationIndex(g), markdownPaths: new Set([...g.entities.keys()].map((e) => `/archive/${e.replace('.', '/')}`)) }, g.entities.get(order.war)!);

  it("are on the Markdown page of the war, each note in English and under it in Hindi", () => {
    const page = md(translated);
    const section = page.slice(page.indexOf('## Order of battle'), page.indexOf('## Sources'));
    expect(section).toContain('As told in Fixture epic, main telling (test fixture), unless a line names another telling.');
    expect(section).toMatch(/- One akshauhini \[\d+, 1\.1\.60\]\.\n {2}- Note: One akshauhini of the Fixture epic is a hundred invented chariots\.\n {2}- हिंदी: एक अक्षौहिणी सौ रथ है।/);
    expect(section).toMatch(/### Fixture Lunar host\n\n- Strength: 2 akshauhinis \[\d+, 1\.1\.61\]\.\n- Strength: 3 akshauhinis \[\d+, 1\.1\.62\]\. As told in Fixture epic, a regional variant \(test fixture\)\./);
    expect(section).toMatch(/- \[Fixture Kesh\]\([^)]*\/fixture-kesh\.md\) of Fixture hills: commands a division \[\d+, 1\.1\.63\]; brings 1 akshauhini \[\d+, 1\.1\.64\]\./);
    expect(section).toMatch(/- Fixture Sumar of Fixture shore \[\d+, 1\.1\.65\]\.\n {2}- Note: The epic gives his troops no number\.\n {2}- हिंदी: संख्या नहीं दी गई।/);
    expect(section).toMatch(/### Who joined neither side\n\n- \[Fixture Hesh\]/);
  });

  it('show English alone without a translation, and no other event has the section', () => {
    expect(md(graph)).toContain('  - Note: He goes to the river instead.');
    expect(md(graph)).not.toContain('हिंदी');
    const g = translated;
    expect(entityMarkdown({ graph: g, citedBy: buildCitationIndex(g), markdownPaths: new Set() }, g.entities.get('event.fixture-war-day-01')!)).not.toContain('## Order of battle');
  });

  it('are a translation file of the export, which round-trips and which the Worker does not read', () => {
    expect(translated.errors).toEqual([]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-order-'));
    try {
      const manifest = writeDataExport(dir, translated, known);
      expect(JSON.parse(fs.readFileSync(path.join(dir, 'translations/hi/order-of-battle.json'), 'utf8'))).toMatchObject({ records: 'order-of-battle', translations: [data] });
      expect(verifyDataExport(dir, translated, known)).toEqual(manifest);
      const archive = publicArchive((file) => fs.readFileSync(path.join(dir, file), 'utf8')) as ArchiveExport;
      expect(archive.translationFiles.map((t) => t.records)).toEqual(['order-of-battle']);
      expect(new Archive({ ...archive, schemaVersion: ARCHIVE_SCHEMA_VERSION }).hindiFiles()).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('get_family', () => {
  it('gives a father in law, a begetter and a mother, each with its parentage', async () => {
    const result = await call('get_family', { focus: f('garen') });
    const [garen] = result.people as unknown as Record<string, Line[]>[];
    expect(garen.parents.map((l) => [l.name, l.term, l.parentage, l.parentageLabel])).toEqual([
      ['Fixture Calen', 'father', 'legal', 'by law'],
      ['Fixture Hesh', 'father', 'begetter', 'as begetter'],
      ['Fixture Elin', 'mother', 'birth', 'by birth'],
    ]);
    expect(garen.siblings.map((l) => [l.name, l.term, l.legal])).toEqual([
      ['Fixture Ivar', 'half-sibling', true],
      // The teacher is a son by birth of the sage who begot Garen; his mother is unrecorded, so the neutral word stands.
      ['Fixture Rhun', 'sibling', undefined],
      ['Fixture Kesh', 'legal-sibling', undefined],
    ]);
    expect(garen.bonds.find((l) => l.bond === 'incarnation-of')).toMatchObject({ name: 'Fixture Yal', portion: 'partial', portionLabel: 'in part' });
    expect(garen.spouses[0]).toMatchObject({ name: 'Fixture Lera', marriage: 'won at a contest of arms' });
    expect(names(garen.coSpouses)).toEqual(['Fixture Ivar', 'Fixture Kesh']);
    expect(result).not.toHaveProperty('ancestry');
  });

  it('returns what a character asserts apart from the family, at both ends', async () => {
    const [osha] = (await call('get_family', { focus: f('osha') })).people as unknown as Record<string, Line[]>[];
    expect(osha.asserted).toEqual([expect.objectContaining({ id: f('calen'), bond: 'child-of', direction: 'outbound', role: 'father', parentage: 'legal', saidBy: 'As Fixture Jorun says', speaker: expect.objectContaining({ id: f('jorun') }) })]);
    expect(names(osha.parents)).not.toContain('Fixture Calen');
    const [calen] = (await call('get_family', { focus: f('calen') })).people as unknown as Record<string, Line[]>[];
    expect(names(calen.children)).toEqual(['Fixture Garen', 'Fixture Ivar', 'Fixture Kesh']);
    expect(calen.asserted.map((l) => [l.name, l.direction])).toEqual([['Fixture Brea', 'inbound'], ['Fixture Osha', 'inbound']]);
  });

  it('gives the origin of a figure and the event of a slaying, in English and Hindi', async () => {
    const [tovan] = (await call('get_family', { focus: f('tovan') })).people as unknown as (Record<string, Line[]> & { origin: Record<string, unknown> })[];
    expect(tovan.origin).toMatchObject({ mode: 'joined-halves', modeLabel: 'born as two halves that were joined', telling: MAIN, note: 'Each queen bears half a child; the halves are joined and live.' });
    expect(names(tovan.parents)).toEqual(['Fixture Ulan', 'Fixture Vena', 'Fixture Wyn']);
    expect(tovan.bonds.find((l) => l.bond === 'slain-by')).toMatchObject({ name: 'Fixture Ivar', event: { id: 'event.fixture-war-day-01', name: 'Fixture War, day 1' } });
    const [hindi] = (await call('get_family', { focus: f('tovan'), lang: 'hi' })).people as unknown as { origin: Record<string, unknown> }[];
    expect(hindi.origin.modeLabel).toBe('दो अर्धभागों के जुड़ने से जन्म');
  });

  it('lists the name-only sons of a catalogue as children, with the lineage that names them', async () => {
    const [ulan] = (await call('get_family', { focus: f('ulan') })).people as unknown as Record<string, Line[]>[];
    expect(ulan.children.map((l) => [l.id, l.name, l.lineage])).toEqual([
      [nodeRef('lineage.fixture-rival-sons', 'fixture-fourth-son'), 'Fixture Fourth Son', 'lineage.fixture-rival-sons'],
      [nodeRef('lineage.fixture-rival-sons', 'fixture-second-son'), 'Fixture Second Son', 'lineage.fixture-rival-sons'],
      [nodeRef('lineage.fixture-rival-sons', 'fixture-third-son'), 'Fixture Third Son', 'lineage.fixture-rival-sons'],
      [f('tovan'), 'Fixture Tovan', undefined],
    ]);
    expect(ulan.children[0]).not.toHaveProperty('url');
  });

  it('with a telling, gives the way up each recitation that names the person or the nearest forebear it names', async () => {
    type Path = { lineage?: string; complete: boolean; steps: (Record<string, unknown> & { name: string; alongside?: Line[] })[] };
    // Garen is himself a member of the verse recitation, so his way up is that recitation's.
    const garen = (await call('get_family', { focus: f('garen'), telling: MAIN })).ancestry as unknown as Path[];
    expect(garen.map((p) => [p.lineage, p.complete, p.steps.map((s) => s.name)])).toEqual([['lineage.fixture-lunar-verse', true, ['Fixture Garen', 'Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Besh', 'Fixture Amun']]]);
    expect(garen[0].steps[1].via).toEqual({ kind: 'lineage', lineage: 'lineage.fixture-lunar-verse', link: 'child', linkLabel: 'child' });
    // Calen is named by both recitations, which disagree above Orun: one path each.
    const calen = (await call('get_family', { focus: f('calen'), telling: MAIN })).ancestry as unknown as Path[];
    expect(calen.map((p) => [p.lineage, p.steps.map((s) => s.name)])).toEqual([
      ['lineage.fixture-lunar-prose', ['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Beshan', 'Fixture Dovan', 'Fixture Amun']],
      ['lineage.fixture-lunar-verse', ['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Besh', 'Fixture Amun']],
    ]);
    // Osha is in no recitation: the bonds are followed, through the divine father, with the mother alongside.
    const osha = (await call('get_family', { focus: f('osha'), telling: MAIN })).ancestry as unknown as Path[];
    expect(osha.map((p) => [p.complete, p.steps.map((s) => s.name)])).toEqual([[false, ['Fixture Osha', 'Fixture Jorun']]]);
    expect(osha[0].steps[1].via).toMatchObject({ kind: 'bond', role: 'father', parentage: 'divine', parentageLabel: 'by divine parentage' });
    expect(osha[0].steps[1].alongside!.map((l) => [l.name, l.parentage])).toEqual([['Fixture Fara', 'birth']]);
    const variant = await call('get_family', { focus: f('osha'), telling: VARIANT });
    expect((variant.ancestry as unknown as { complete: boolean; steps: { name: string }[] }[]).map((p) => [p.complete, p.steps.map((s) => s.name)])).toEqual([[false, ['Fixture Osha', 'Fixture Pell']]]);
  });
});

describe('a bond the telling contests, denies, states under a condition or foretells', () => {
  const md = (id: string) => {
    const context: MarkdownContext = { graph, citedBy: buildCitationIndex(graph), markdownPaths: new Set([...graph.entities.keys()].map((e) => `/archive/${e.replace('.', '/')}`)) };
    const text = entityMarkdown(context, graph.entities.get(id)!);
    return text.slice(text.indexOf('## Family'), text.indexOf('## Sources'));
  };

  it('is exported as authored, with its status and the patronymic flag', () => {
    const bonds = (id: string) => (exported.entities.find((e) => e.id === id) as unknown as { bonds: Record<string, unknown>[] }).bonds;
    expect(bonds(f('zia')).filter((b) => b.status).map((b) => [b.target, b.status])).toEqual([[f('quen'), 'contested'], [f('noru'), 'contested']]);
    expect(bonds(f('xan')).find((b) => b.status)).toMatchObject({ bond: 'child-of', target: f('ulan'), status: 'denied' });
    expect(bonds(f('miro')).find((b) => b.patronymic)).toMatchObject({ parentage: 'unstated', patronymic: true, telling: VARIANT });
    expect(bonds(f('miro')).find((b) => b.bond === 'kin-of')).toMatchObject({ relation: 'twin', target: f('lera') });
    const schema = JSON.parse(fs.readFileSync(path.join(temp, 'schema.json'), 'utf8'));
    const bond = (schema.$defs.entityFile ?? schema).properties.entities.items.properties.bonds.items.properties;
    expect(bond.status.enum).toEqual(['stated', 'contested', 'denied', 'conditional', 'foretold']);
    expect(bond.parentage.enum).toContain('unstated');
    expect(bond.relation.enum).toContain('twin');
    expect(bond.bond.enum).toEqual(expect.arrayContaining(['purohita-of', 'friend-of']));
    expect(Object.keys(bond)).toContain('patronymic');
    expect(Object.keys(schema.properties.lineages.items.properties.members.items.anyOf[0].properties)).toContain('begetter');
  });

  it('a contested tie stays in the family, flagged, in Markdown and in get_family', async () => {
    const zia = md(f('zia'));
    expect(zia).toContain('- Father: [Fixture Noru]');
    expect(zia).toContain(', by birth, contested in the telling. As told in Fixture epic, main telling (test fixture). A rival account names the allied king.');
    const [family] = (await call('get_family', { focus: f('zia') })).people as unknown as Record<string, Line[]>[];
    expect(family.parents.map((l) => [l.name, l.contested, l.statusLabel])).toEqual([['Fixture Noru', true, 'contested in the telling'], ['Fixture Quen', true, 'contested in the telling']]);
    expect(family.qualified).toEqual([]);
    // Her siblings through either claimant are flagged with her.
    expect(family.siblings.every((l) => l.contested === true)).toBe(true);
    expect(family.siblings.length).toBeGreaterThan(0);
  });

  it('a denied, conditional or foretold tie is listed apart, with its status and any speaker', async () => {
    const xan = md(f('xan'));
    expect(xan).toContain('### Denied, conditional or foretold');
    expect(xan).toContain(`- Child of [Fixture Ulan](${SITE}/archive/person/fixture-ulan.md) (as father, by birth): denied in the telling. As told in`);
    expect(xan.slice(xan.indexOf('### Parents'), xan.indexOf('### Denied'))).not.toContain('Fixture Ulan');
    const arv = md(f('arv'));
    expect(arv).toContain('- Pupil of [Fixture Rhun]');
    expect(arv).toContain(`: foretold, as [Fixture Hesh](${SITE}/archive/person/fixture-hesh.md) says. As told in`);
    const [family] = (await call('get_family', { focus: f('arv') })).people as unknown as Record<string, Line[]>[];
    expect(family.qualified.map((l) => [l.bond, l.name, l.status, l.statusLabel, l.saidBy])).toEqual([
      ['slain-by', 'Fixture Tovan', 'foretold', 'foretold', 'As Fixture Hesh says'],
      ['pupil-of', 'Fixture Rhun', 'conditional', 'said under a condition', undefined],
    ]);
    expect(family.bonds.map((l) => l.bond)).toEqual(['minister-of']);
    expect(family.asserted).toEqual([]);
    const [ulan] = (await call('get_family', { focus: f('ulan') })).people as unknown as Record<string, Line[]>[];
    expect(names(ulan.children)).not.toContain('Fixture Xan');
    expect(ulan.qualified.map((l) => [l.name, l.status, l.direction])).toEqual([['Fixture Xan', 'denied', 'inbound']]);
  });

  it('gives a family priest, a friend, a twin and a patronymic father', async () => {
    const [hesh] = (await call('get_family', { focus: f('hesh') })).people as unknown as Record<string, Line[]>[];
    expect(hesh.bonds.filter((l) => l.direction === 'outbound').map((l) => [l.bond, l.label, l.name])).toEqual([['purohita-of', 'family priest of', 'Fixture Calen'], ['friend-of', 'friend of', 'Fixture Quen']]);
    const [miro] = (await call('get_family', { focus: f('miro') })).people as unknown as Record<string, Line[]>[];
    expect(miro.bonds.find((l) => l.bond === 'kin-of')).toMatchObject({ relation: 'twin', label: 'twin', name: 'Fixture Lera' });
    expect(miro.parents.map((l) => [l.name, l.parentage, l.telling, l.patronymic])).toEqual([['Fixture Noru', 'ritual', MAIN, undefined], ['Fixture Noru', 'unstated', VARIANT, true]]);
    expect(md(f('miro'))).toContain('in a sense the text does not state (read from a patronymic). As told in Fixture epic, a regional variant (test fixture).');
  });

  it('a recitation names the begetter of a member beside the member he follows', async () => {
    const result = await call('get_lineage', { id: 'lineage.fixture-lunar-verse' });
    const verse = (result.lineages as unknown as { id: string; members: Record<string, unknown>[] }[]).find((l) => l.id === 'lineage.fixture-lunar-verse')!;
    expect(verse.members[5]).toMatchObject({ entity: { id: f('garen') }, link: 'child', begetter: { entity: { id: f('hesh'), name: 'Fixture Hesh' } } });
  });
});

describe('get_lineage', () => {
  it('lists recitations and catalogues, each with the house it belongs to', async () => {
    const result = await call('get_lineage', {});
    expect(result.lineages).toEqual([
      { id: 'lineage.fixture-lunar-prose', house: { id: LUNAR, name: 'Fixture Lunar house (test fixture)' }, telling: MAIN, members: 6 },
      { id: 'lineage.fixture-lunar-verse', house: { id: LUNAR, name: 'Fixture Lunar house (test fixture)' }, telling: MAIN, members: 8 },
      { id: 'lineage.fixture-rival-sons', house: { id: RIVAL, name: 'Fixture rival house (test fixture)' }, kind: 'catalogue', telling: MAIN, members: 4 },
    ]);
  });

  it('takes a house id, and aligns two disagreeing recitations by entity and by alignKey', async () => {
    const result = await call('get_lineage', { id: LUNAR });
    expect(result.house).toEqual({ id: LUNAR, name: 'Fixture Lunar house (test fixture)', corpus: 'fixture-epic' });
    const alignment = result.alignment as unknown as { lineages: string[]; rows: { key: string; name: string; cells: ({ position: number } | null)[] }[] };
    expect(alignment.lineages).toEqual(['lineage.fixture-lunar-prose', 'lineage.fixture-lunar-verse']);
    expect(alignment.rows.map((r) => [r.name, r.cells.map((c) => c?.position ?? null)])).toEqual([
      ['Fixture Amun', [1, 1]],
      ['Fixture Dovan', [2, null]],
      // The prose spells the name differently and joins the verse's node through its alignKey.
      ['Fixture Beshan', [3, 2]],
      ['Fixture Orun', [4, 3]],
      ['Fixture Belan', [5, 4]],
      ['Fixture Calen', [6, 5]],
      ['Fixture Garen', [null, 6]],
      ['Fixture Ivar', [null, 7]],
      ['Fixture Kesh', [null, 8]],
    ]);
    const verse = (result.lineages as unknown as { id: string; kind: string; members: Record<string, unknown>[] }[]).find((l) => l.id === 'lineage.fixture-lunar-verse')!;
    expect(verse.kind).toBe('recitation');
    expect(verse.members[6]).toMatchObject({ position: 7, link: 'child', linkLabel: 'child', parent: f('calen') });
    expect(verse.members[4]).toMatchObject({ mother: { entity: { id: f('dara'), name: 'Fixture Dara' } } });
    expect(verse.members[3]).toMatchObject({ mother: { name: { en: 'Fixture Cira' } } });
    expect(verse.members[2]).toMatchObject({ locator: '1.2.3' });
  });

  it('gives a catalogue with the bonds its members share, and no alignment column', async () => {
    const result = await call('get_lineage', { id: 'lineage.fixture-rival-sons' });
    expect(result.requested).toBe('lineage.fixture-rival-sons');
    const [catalogue] = result.lineages as unknown as { kind: string; sharedBonds: Record<string, unknown>[]; members: Record<string, unknown>[] }[];
    expect(catalogue.kind).toBe('catalogue');
    expect(catalogue.sharedBonds).toEqual([{ bond: 'child-of', label: 'child of', role: 'father', parentage: 'birth', target: expect.objectContaining({ id: f('ulan'), name: 'Fixture Ulan' }) }]);
    expect(catalogue.members).toHaveLength(4);
    expect((result.alignment as unknown as { lineages: string[]; rows: unknown[] })).toEqual({ lineages: [], rows: [] });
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
    const body = (await response.json()) as { result: { message: { parts: [{ text: string }, { data: Record<string, unknown> }] } } };
    return body.result.message;
  };

  it('get_family lists the new groups and what a character asserts, as text', async () => {
    const osha = await send({ skill: 'get_family', focus: f('osha') });
    expect(osha.parts[0].text).toContain('- child of: Fixture Calen, by law. As told in Fixture epic, main telling (test fixture) 1.1.64. As Fixture Jorun says');
    const garen = await send({ skill: 'get_family', focus: f('garen') });
    expect(garen.parts[0].text).toContain('- father: Fixture Calen, by law.');
    expect(garen.parts[0].text).toContain('- sibling through the legal father: Fixture Kesh.');
  });

  it('get_lineage recites a house named by its house id', async () => {
    const message = await send({ skill: 'get_lineage', id: LUNAR });
    expect(message.parts[0].text).toContain('Fixture Lunar house (test fixture), As told in Fixture epic, main telling (test fixture) 1.2.1-20 (lineage.fixture-lunar-verse):');
    expect(message.parts[0].text).toContain('Fixture Amun > Fixture Besh > Fixture Orun');
  });
});

describe('a name several figures share', () => {
  it('finds everyone who bears it in the Worker search, and is the exact name of none', () => {
    const archive = new Archive({ ...exported, schemaVersion: ARCHIVE_SCHEMA_VERSION });
    const ids = archive.search('Fixture Prince', { type: 'person' }).map((h) => h.ref.id);
    expect(ids.slice(0, 3).sort()).toEqual([f('garen'), f('ivar'), f('kesh')]);
    expect(archive.search('sky god', { type: 'person' }).map((h) => h.ref.id)).toContain(f('ivar'));
  });
});
