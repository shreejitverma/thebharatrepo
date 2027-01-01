/**
 * The hub's pages and data: registered in publicPages (and so the sitemap) once they have something to show, the
 * telling a corpus shows first, person JSON-LD kinship from that telling only, and names set in drawing boxes.
 */

import { describe, expect, it } from 'vitest';
import { familyGraph, FIRST_TELLING, HOUSE, SECOND_TELLING, p } from '../content/__fixtures__/family';
import { LUNAR, epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { deriveKinship, kinshipOf, nodeRef, type BondHolder } from '../content/kinship';
import type { Parentage } from '../content/labels';
import { loadContentUncached, type ContentGraph, type LineageDoc } from '../content/load';
import { localizeGraph } from '../content/translations';
import { LOCALE_CODES } from '../../i18n/locales';
import { publicPages } from '../agents/pages';
import { entityJsonLd } from '../agents/jsonld';
import { corpusTellings, primaryTelling, primaryTellingOf, registryDefault } from './corpus';
import { hubHouses } from './houses';
import { lineagePageHref, personRef } from './view';
import { hubData, lineageSummary } from './hub-data';
import { HUBS, MAHABHARATA, RAMAYANA, treeHref, compareHref, lineageHref } from './hubs';
import { NODE_H } from './layout';
import { boxBaselines, boxText, clampLines, nameLines } from './text';

describe('the hub', () => {
  const g = familyGraph();

  it('shows first the telling the corpus cites that comes first in the registry', () => {
    expect(registryDefault(g)).toBe(FIRST_TELLING);
    expect(corpusTellings(g, 'ramayana')).toEqual([FIRST_TELLING, SECOND_TELLING]);
    expect(primaryTelling(g, 'ramayana')).toBe(FIRST_TELLING);
    expect(primaryTelling(g, 'mahabharata')).toBeUndefined();
    // Without the registry default among its tellings, a corpus leads with its own.
    const reordered = { ...g, tellings: new Map([['other', { id: 'other', label: 'Other', family: 'folk' as const, editions: ['src.x'], default: true as const }], ...g.tellings]) };
    expect(primaryTelling(reordered, 'ramayana')).toBe(FIRST_TELLING);
    expect(primaryTellingOf(reordered, { corpus: undefined })).toBe('other');
  });

  it("shows first a corpus's own default telling, even when the registry lists it later", () => {
    // The second fixture telling becomes the ramayana corpus's default; the family cites it, so it leads.
    const withDefault = (id: string) => ({
      ...g,
      entities: new Map(g.entities),
      tellings: new Map([...g.tellings].map(([tid, row]) => [tid, tid === id ? { ...row, corpus: 'ramayana', default: true as const } : row])),
    });
    expect(primaryTelling(withDefault(SECOND_TELLING), 'ramayana')).toBe(SECOND_TELLING);
    expect(corpusTellings(withDefault(SECOND_TELLING), 'ramayana')).toEqual([SECOND_TELLING, FIRST_TELLING]);
    expect(primaryTellingOf(withDefault(SECOND_TELLING), { corpus: ['ramayana'] })).toBe(SECOND_TELLING);
    // A default the corpus never cites has nothing to show: registry order decides.
    const uncited = { ...withDefault('other'), tellings: new Map([...g.tellings, ['other', { id: 'other', label: 'Other', family: 'folk' as const, editions: ['src.x'], corpus: 'ramayana', default: true as const }]]) };
    expect(primaryTelling(uncited, 'ramayana')).toBe(FIRST_TELLING);
  });

  it('registers the hub, its trees and its lineages in publicPages', () => {
    const paths = publicPages(g).map((x) => x.path);
    const d = hubData(g, RAMAYANA);
    expect(paths).toContain('/ramayana');
    expect(paths).toContain(treeHref(RAMAYANA));
    expect(paths).toContain(treeHref(RAMAYANA, d.named[0].id));
    expect(paths).toContain(lineageHref(RAMAYANA));
    expect(paths).toContain(lineageHref(RAMAYANA, 'lineage.e2e-fixture-first-recitation'));
    expect(paths).toContain(compareHref(RAMAYANA, 'polity.e2e-fixture-first-house'));
    expect(publicPages(g).find((x) => x.path === '/ramayana')?.locales).toEqual(['en', 'hi']);
  });

  it('registers only the hub while the corpus has no bonds or lineages', () => {
    const empty = { ...g, entities: new Map([...g.entities].map(([id, e]) => [id, { ...e, bonds: undefined }])), lineages: [] };
    const paths = publicPages(empty).map((x) => x.path).filter((x) => x.startsWith('/ramayana'));
    expect(paths).toEqual(['/ramayana']);
    const d = hubData(empty, RAMAYANA);
    expect(d.combined.nodes).toEqual([]);
    expect(d.houses).toEqual([]);
  });

  it('gives a person schema.org kinship from the telling shown first only', () => {
    const lg = localizeGraph(g, 'en');
    const data = entityJsonLd(lg, lg.entities.get(p('found-princess'))!) as { '@graph': Record<string, unknown>[] };
    const person = data['@graph'].find((n) => n['@type'] === 'Person')!;
    // The adoptive father of the first telling is a parent; the birth father of the second is not.
    expect(person.parent).toEqual([expect.objectContaining({ name: 'Test fixture: the neighbour king' })]);
    expect(person.spouse).toEqual([expect.objectContaining({ name: 'Test fixture: the heir' })]);
    expect(person.sibling).toEqual([expect.objectContaining({ name: 'Test fixture: the born princess' })]);
    const heir = (entityJsonLd(lg, lg.entities.get(p('heir'))!) as { '@graph': Record<string, unknown>[] })['@graph'].find((n) => n['@type'] === 'Person')!;
    expect(JSON.stringify(heir.parent)).not.toContain('sky deity');
  });
});

describe('the comparison view of a house', () => {
  const FIRST = 'lineage.e2e-fixture-first-recitation';
  const SECOND = 'lineage.e2e-fixture-second-recitation';
  /** The fixture family with its lineages replaced; fresh entity and kinship caches, which are keyed by the entity map. */
  const withLineages = (g: ContentGraph, pick: (ls: LineageDoc[]) => LineageDoc[]): ContentGraph => ({ ...g, entities: new Map(g.entities), lineages: pick(g.lineages) });
  /** A catalogue of the first house: a list of names, which has no order of descent to compare. */
  const catalogue = (g: ContentGraph, id: string): LineageDoc => ({
    ...g.lineages.find((l) => l.id === FIRST)!,
    id,
    slug: id.slice('lineage.'.length),
    kind: 'catalogue',
    members: [{ entity: p('heir') }, { node: 'e2e-fixture-listed-son', name: { en: 'Fixture Listed Son' } }],
  });
  const comparePaths = (g: ContentGraph) => publicPages(g).map((x) => x.path).filter((x) => x.startsWith('/ramayana/lineages/compare/'));

  it('compares the recitations of a house and leaves its catalogues out', () => {
    const base = familyGraph();
    const g = withLineages(base, (ls) => [...ls, catalogue(base, 'lineage.e2e-fixture-listed-sons')]);
    const d = hubData(g, RAMAYANA);
    expect(d.lineagesByHouse.get(HOUSE)!.map((l) => l.id).sort()).toEqual([FIRST, 'lineage.e2e-fixture-listed-sons', SECOND]);
    expect(d.comparable.get(HOUSE)!.map((l) => l.id).sort()).toEqual([FIRST, SECOND]);
    expect(comparePaths(g)).toEqual([compareHref(RAMAYANA, HOUSE)]);
  });

  it('has no comparison view for one recitation beside a catalogue, or for catalogues alone', () => {
    const base = familyGraph();
    const one = withLineages(base, (ls) => [...ls.filter((l) => l.id === FIRST), catalogue(base, 'lineage.e2e-fixture-listed-sons')]);
    expect(hubData(one, RAMAYANA).lineagesByHouse.get(HOUSE)).toHaveLength(2);
    expect(hubData(one, RAMAYANA).comparable.size).toBe(0);
    expect(comparePaths(one)).toEqual([]);
    const none = withLineages(base, () => [catalogue(base, 'lineage.e2e-fixture-listed-sons'), catalogue(base, 'lineage.e2e-fixture-more-sons')]);
    expect(hubData(none, RAMAYANA).comparable.size).toBe(0);
    expect(comparePaths(none)).toEqual([]);
  });

  it("counts a house's recitations and catalogues apart, and opens its recitation before a catalogue that sorts first", () => {
    const base = familyGraph();
    // "a-listed-sons" sorts before "first-recitation" in the same telling, so the catalogue leads the house's lineages.
    const one = withLineages(base, (ls) => [...ls.filter((l) => l.id === FIRST), catalogue(base, 'lineage.e2e-fixture-a-listed-sons')]);
    const ls = hubData(one, RAMAYANA).lineagesByHouse.get(HOUSE)!;
    expect(ls[0].id).toBe('lineage.e2e-fixture-a-listed-sons');
    expect(lineageSummary(ls)).toMatchObject({ recitations: 1, catalogues: 1, lead: { id: FIRST } });
    const none = withLineages(base, () => [catalogue(base, 'lineage.e2e-fixture-listed-sons')]);
    expect(lineageSummary(hubData(none, RAMAYANA).lineagesByHouse.get(HOUSE)!)).toMatchObject({ recitations: 0, catalogues: 1, lead: { id: 'lineage.e2e-fixture-listed-sons' } });
  });
});

describe('a catalogue that names no entity', () => {
  const listed = 'lineage.e2e-fixture-listed-daughters';
  /** The fixture family with one more house row and one catalogue of names alone in that house. */
  const withCatalogue = (house: { id: string; corpus: string }, sharedBonds?: LineageDoc['sharedBonds']): ContentGraph => {
    const g = familyGraph();
    const base = g.lineages[0];
    const catalogue: LineageDoc = {
      ...base,
      id: listed,
      slug: listed.slice('lineage.'.length),
      kind: 'catalogue',
      house: house.id,
      ...(sharedBonds ? { sharedBonds } : {}),
      members: [
        { node: 'e2e-fixture-first-daughter', name: { en: 'Fixture First Daughter' } },
        { node: 'e2e-fixture-second-daughter', name: { en: 'Fixture Second Daughter' } },
      ],
    };
    return { ...g, entities: new Map(g.entities), houses: new Map([...g.houses, [house.id, { ...house, label: 'Test fixture: the listed house' }]]), lineages: [...g.lineages, catalogue] };
  };

  it("is the hub's when its house is a registry row of the hub's corpus, with a lineage page and no empty tree", () => {
    const g = withCatalogue({ id: 'house.e2e-fixture-listed', corpus: 'ramayana' });
    const d = hubData(g, RAMAYANA);
    expect(d.lineages.map((l) => l.id)).toContain(listed);
    expect(d.named.map((h) => h.id)).not.toContain('house.e2e-fixture-listed');
    const paths = publicPages(g).map((x) => x.path);
    expect(paths).toContain(lineageHref(RAMAYANA, listed));
    expect(paths).not.toContain(treeHref(RAMAYANA, 'house.e2e-fixture-listed'));
  });

  it("is the hub's when its shared bonds name a person of the hub's corpus, and its names link to its page", () => {
    // The house row is of another corpus: only the shared bond ties the catalogue to the Ramayana hub.
    const g = withCatalogue({ id: 'house.e2e-fixture-listed', corpus: 'fixture-epic' }, [{ bond: 'child-of', target: p('heir'), role: 'father', parentage: 'birth' }]);
    expect(hubData(g, RAMAYANA).lineages.map((l) => l.id)).toContain(listed);
    const daughter = nodeRef(listed, 'e2e-fixture-first-daughter');
    expect(kinshipOf(g).get(p('heir'))!.children.map((l) => l.id)).toContain(daughter);
    expect(personRef(localizeGraph(g, 'en'), daughter, (x) => x)).toMatchObject({ name: 'Fixture First Daughter', href: '/ramayana/lineages/e2e-fixture-listed-daughters#member-e2e-fixture-first-daughter' });
  });

  it("is no hub's when neither its house nor any member or shared bond is of the hub's corpus", () => {
    const g = withCatalogue({ id: 'house.e2e-fixture-listed', corpus: 'fixture-epic' });
    expect(hubData(g, RAMAYANA).lineages.map((l) => l.id)).not.toContain(listed);
  });
});

describe('household parents', () => {
  // Fixture Ivar has a father in law (Fixture Calen, of the Lunar house), a divine father and a birth mother of no house.
  it("places a son in law in his legal father's house, not in a family of his own", () => {
    const base = epicGraph();
    // Out of the recitation that names him, so his house comes from his parents alone.
    const g = { ...base, entities: new Map(base.entities), lineages: base.lineages.map((l) => ({ ...l, members: l.members.filter((m) => !('entity' in m && m.entity === f('ivar'))) })) };
    const { houseOf } = hubHouses(g, kinshipOf(g), { corpus: 'fixture-epic' });
    expect(houseOf.get(f('calen'))).toBe(LUNAR);
    expect(houseOf.get(f('ivar'))).toBe(LUNAR);
  });

  it('gives schema.org a father in law as a parent, and not a divine father', () => {
    const lg = localizeGraph(epicGraph(), 'en');
    const data = entityJsonLd(lg, lg.entities.get(f('ivar'))!) as { '@graph': Record<string, unknown>[] };
    const person = data['@graph'].find((n) => n['@type'] === 'Person')!;
    expect(person.parent).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Fixture Calen' })]));
    expect(JSON.stringify(person.parent)).not.toContain('Fixture Jorun');
  });

  it("leaves out of schema.org a parent a character asserts and one the telling denies", () => {
    const lg = localizeGraph(epicGraph(), 'en');
    const kin = (id: string) => (entityJsonLd(lg, lg.entities.get(id)!) as { '@graph': Record<string, unknown>[] })['@graph'].find((n) => n['@type'] === 'Person')!;
    // Fixture Osha: the god Fixture Jorun says Fixture Calen is his father in law (speaker). Fixture Xan: Fixture Ulan denies him (status denied).
    expect(JSON.stringify(kin(f('osha')).parent ?? [])).not.toContain('Fixture Calen');
    expect(JSON.stringify(kin(f('calen')).children ?? [])).not.toContain('Fixture Osha');
    expect(JSON.stringify(kin(f('xan')).parent ?? [])).not.toContain('Fixture Ulan');
    expect(JSON.stringify(kin(f('ulan')).children ?? [])).not.toContain('Fixture Xan');
    expect(JSON.stringify(kin(f('ulan')).children)).toContain('Fixture Tovan');
  });
});

describe("a house's root", () => {
  // A small saga of its own. The elder line's recitation names the ancestors, the root (Ros), one of the root's sons
  // (Cal) and a grandson (Gil): by recitation alone they would all be of the elder house, which sorts first.
  //
  //   Ama ── Ash ── Ros (root) ═ Que          Ama ── Abe ── Ally (named by the younger house's own recitation)
  //                  ├── Cal ── Gil                    └── Dov (legal father Abe, divine father Cal) ── Eno
  //                  └── Cyr (legal father Ros, begetter Sage) ── Gwen ── Eno (father Dov), Fen (no father)
  const T = 'saga-telling';
  const ELDER = 'house.saga-elder';
  const YOUNGER = 'house.saga-younger';
  const INNER = 'house.saga-inner';
  const s = (name: string) => `person.saga-${name}`;
  type Parent = [name: string, role: 'father' | 'mother', parentage: Parentage];
  const at = { telling: T, sources: [{ id: 'src.saga', locator: '1' }] };
  const person = (name: string, parents: Parent[] = [], spouse?: string) => ({
    id: s(name),
    type: 'person',
    corpus: ['saga'],
    claims: [],
    bonds: [
      ...parents.map(([target, role, parentage]) => ({ bond: 'child-of', target: s(target), role, parentage, ...at })),
      ...(spouse ? [{ bond: 'spouse-of', target: s(spouse), ...at }] : []),
    ],
  });
  const persons = [
    person('ama'),
    person('ash', [['ama', 'father', 'birth']]),
    person('abe', [['ama', 'father', 'birth']]),
    person('ros', [['ash', 'father', 'birth']]),
    person('que', [], 'ros'),
    person('sage'),
    person('cal', [['ros', 'father', 'birth'], ['que', 'mother', 'birth']]),
    person('cyr', [['ros', 'father', 'legal'], ['sage', 'father', 'begetter'], ['que', 'mother', 'birth']]),
    person('gil', [['cal', 'father', 'birth']]),
    person('gwen', [['cyr', 'father', 'birth']]),
    person('dov', [['abe', 'father', 'legal'], ['cal', 'father', 'divine']]),
    person('eno', [['dov', 'father', 'birth'], ['gwen', 'mother', 'birth']]),
    person('fen', [['gwen', 'mother', 'birth']]),
    person('ally', [['abe', 'father', 'birth']]),
  ];
  const recitation = (id: string, house: string, names: string[]) => ({ id, slug: id.slice('lineage.'.length), file: `${id}.yaml`, house, telling: T, members: names.map((n) => ({ entity: s(n) })) });
  const lineages = [recitation('lineage.saga-elder', ELDER, ['ama', 'ash', 'ros', 'cal', 'gil']), recitation('lineage.saga-younger', YOUNGER, ['ros', 'ally'])];
  const row = (id: string, root?: string) => [id, { id, label: id, corpus: 'saga', ...(root ? { root: s(root) } : {}) }] as const;
  const saga = (houses: (readonly [string, { id: string; label: string; corpus: string; root?: string }])[], extra: typeof persons = []) => {
    const all = [...persons, ...extra];
    const g = { entities: new Map(all.map((e) => [e.id, e])), tellings: new Map([[T, { id: T, label: 'Saga', family: 'folk', editions: ['src.saga'] }]]), lineages, houses: new Map(houses) } as unknown as ContentGraph;
    return hubHouses(g, deriveKinship(all as BondHolder[], [T]), { corpus: 'saga' });
  };
  /** person -> house, written out by hand from the rule in STYLE.md section 23, and compared whole. */
  const expectHouses = (houseOf: ReadonlyMap<string, string>, expected: Record<string, string[]>) => {
    const want = new Map(Object.entries(expected).flatMap(([house, names]) => names.map((n) => [s(n), house] as const)));
    expect(new Map([...houseOf].sort(([a], [b]) => (a < b ? -1 : 1)))).toEqual(new Map([...want].sort(([a], [b]) => (a < b ? -1 : 1))));
  };

  it('without a root, the elder recitation holds the root and the line below it', () => {
    expectHouses(saga([row(ELDER), row(YOUNGER)]).houseOf, {
      [ELDER]: ['ama', 'ash', 'abe', 'ros', 'cal', 'cyr', 'gil', 'gwen', 'dov', 'eno', 'fen'],
      [YOUNGER]: ['ally'],
    });
  });

  it('gives the rooted house its root and the household descendants, and leaves the ancestors to the elder house', () => {
    const { houses, houseOf } = saga([row(ELDER), row(YOUNGER, 'ros')]);
    expectHouses(houseOf, {
      // Dov's divine father is Cal of the younger house, his legal father Abe of the elder; Eno follows his father Dov.
      [ELDER]: ['ama', 'ash', 'abe', 'dov', 'eno'],
      // Cal and Gil are named by the elder recitation; Cyr's father in law is Ros, his begetter Sage; Fen has no
      // father, so her mother's house; Ally descends from no root, and the younger house's own recitation names him.
      [YOUNGER]: ['ros', 'cal', 'cyr', 'gil', 'gwen', 'fen', 'ally'],
    });
    expect(houses.map((h) => [h.id, h.named, h.lineages])).toEqual([
      [ELDER, true, ['lineage.saga-elder']],
      [YOUNGER, true, ['lineage.saga-younger']],
    ]);
    // The trees: the elder house draws Ros no longer (he is nobody's parent there), and the younger house draws Ros's
    // father, his wife and Cyr's begetter beside its members.
    const drawn = (id: string) => houses.find((h) => h.id === id)!.drawn;
    expect(drawn(ELDER)).toEqual(['abe', 'ama', 'ash', 'cal', 'dov', 'eno', 'gwen'].map(s));
    expect(drawn(YOUNGER)).toEqual(['abe', 'ally', 'ash', 'cal', 'cyr', 'fen', 'gil', 'gwen', 'que', 'ros', 'sage'].map(s));
  });

  it("follows a birth father before a foster father, even when the foster father's house is rooted", () => {
    const rows = [row(ELDER), row(YOUNGER, 'ros')];
    // Kit's foster father Cal is of the rooted younger house and sorts first by id; Kit's birth father Dov is of the elder.
    const fostered = saga(rows, [person('kit', [['cal', 'father', 'foster'], ['dov', 'father', 'birth']])]);
    expect(fostered.houseOf.get(s('kit'))).toBe(ELDER);
    // A foster father still gives his house where no birth or legal father has one.
    const fosteredOnly = saga(rows, [person('kit', [['cal', 'father', 'foster']])]);
    expect(fosteredOnly.houseOf.get(s('kit'))).toBe(YOUNGER);
  });

  it('gives a person under two roots to the nearer one, whatever order the registry lists them in', () => {
    const rows = [row(ELDER), row(YOUNGER, 'ros'), row(INNER, 'cal')];
    const expected = {
      [ELDER]: ['ama', 'ash', 'abe', 'dov', 'eno'],
      [INNER]: ['cal', 'gil'],
      [YOUNGER]: ['ros', 'cyr', 'gwen', 'fen', 'ally'],
    };
    const forward = saga(rows);
    expectHouses(forward.houseOf, expected);
    expectHouses(saga([...rows].reverse()).houseOf, expected);
    // A rooted house is a named house of the hub before any recitation of its own is entered.
    expect(forward.houses.map((h) => [h.id, h.named, h.lineages])).toEqual([
      [ELDER, true, ['lineage.saga-elder']],
      [INNER, true, []],
      [YOUNGER, true, ['lineage.saga-younger']],
    ]);
  });
});

describe('figures two epics share', () => {
  // A Ramayana house and a Mahabharata house, each with its own recitation, over persons the corpora share:
  //   Patriarch (both corpora) ── Heir (Ramayana; birth, Ramayana telling)
  //                            └─ Bird (Ramayana; parentage unstated, only in the Mahabharata telling) ── Chick (birth, Ramayana telling)
  //   Sage (Ramayana only, named by the Mahabharata recitation) ── Seer (Mahabharata; birth, Mahabharata telling)
  // The Ramayana telling names no corpus, as valmiki-ce does; the Mahabharata telling names its corpus, as mbh-ce does.
  const R = 'shared-ramayana-telling';
  const M = 'shared-mahabharata-telling';
  const R_HOUSE = 'house.shared-ramayana-line';
  const M_HOUSE = 'house.shared-mahabharata-line';
  const R_LINE = 'lineage.shared-ramayana-line';
  const M_LINE = 'lineage.shared-mahabharata-line';
  const s = (name: string) => `person.shared-${name}`;
  const person = (name: string, corpus: string[], parent?: [name: string, parentage: Parentage, telling: string]) => ({
    id: s(name),
    type: 'person',
    corpus,
    claims: [],
    bonds: parent ? [{ bond: 'child-of', target: s(parent[0]), role: 'father', parentage: parent[1], telling: parent[2], sources: [{ id: 'src.shared', locator: '1' }] }] : [],
  });
  const persons = [
    person('patriarch', ['ramayana', 'mahabharata']),
    person('heir', ['ramayana'], ['patriarch', 'birth', R]),
    person('bird', ['ramayana'], ['patriarch', 'unstated', M]),
    person('chick', ['ramayana'], ['bird', 'birth', R]),
    person('sage', ['ramayana']),
    person('seer', ['mahabharata'], ['sage', 'birth', M]),
  ];
  const recitation = (id: string, house: string, telling: string, names: string[]) => ({ id, slug: id.slice('lineage.'.length), file: `${id}.yaml`, house, telling, members: names.map((n) => ({ entity: s(n) })) });
  const graph = () =>
    ({
      entities: new Map(persons.map((e) => [e.id, e])),
      tellings: new Map([
        [R, { id: R, label: 'Ramayana telling', family: 'valmiki', editions: ['src.shared'] }],
        [M, { id: M, label: 'Mahabharata telling', family: 'epic-purana', editions: ['src.shared'], corpus: 'mahabharata' }],
      ]),
      lineages: [recitation(R_LINE, R_HOUSE, R, ['patriarch', 'heir']), recitation(M_LINE, M_HOUSE, M, ['sage', 'seer'])],
      houses: new Map([
        [R_HOUSE, { id: R_HOUSE, label: 'Ramayana line', corpus: 'ramayana' }],
        [M_HOUSE, { id: M_HOUSE, label: 'Mahabharata line', corpus: 'mahabharata' }],
      ]),
    }) as unknown as ContentGraph;
  const houseOf = (d: { houseOf: ReadonlyMap<string, string> }) => Object.fromEntries([...d.houseOf].sort(([a], [b]) => (a < b ? -1 : 1)));

  it("shows a recitation of a house on the hub of the house's corpus only, even when it names a shared figure", () => {
    const g = graph();
    expect(hubData(g, RAMAYANA).lineages.map((l) => l.id)).toEqual([R_LINE]);
    expect(hubData(g, MAHABHARATA).lineages.map((l) => l.id)).toEqual([M_LINE]);
    expect(lineagePageHref(g, M_LINE, (x) => x)).toBe('/mahabharata/lineages/shared-mahabharata-line');
    expect(lineagePageHref(g, R_LINE, (x) => x)).toBe('/ramayana/lineages/shared-ramayana-line');
  });

  it("groups nobody into a house or a family through a bond only another hub's telling states", () => {
    const g = graph();
    // Bird's one father is of the Mahabharata telling: on the Ramayana hub she and Chick are a family of their own, not
    // of Patriarch's house; Sage is named by no recitation the Ramayana hub shows and is in no house.
    expect(houseOf(hubData(g, RAMAYANA))).toEqual({
      [s('bird')]: s('bird'),
      [s('chick')]: s('bird'),
      [s('heir')]: R_HOUSE,
      [s('patriarch')]: R_HOUSE,
    });
    // The family's tree still draws the bond the other telling states.
    expect(hubData(g, RAMAYANA).houses.find((h) => h.id === s('bird'))!.drawn).toEqual([s('bird'), s('chick'), s('patriarch')]);
    expect(houseOf(hubData(g, MAHABHARATA))).toEqual({
      [s('sage')]: M_HOUSE,
      [s('seer')]: M_HOUSE,
    });
  });
});

describe('nameLines', () => {
  it('breaks a name at spaces into two lines at most', () => {
    expect(nameLines('Rama', 10)).toEqual(['Rama']);
    expect(nameLines('Test fixture: the neighbour king', 19)).toEqual(['Test fixture: the', 'neighbour king']);
    expect(nameLines('one two three four five six seven', 10)).toEqual(['one two', 'three fou…']);
    expect(nameLines('Vishvamitraputrasya', 8)).toEqual(['Vishvam-', 'itraput…']);
  });
});

describe('boxText', () => {
  it('sets a name and its qualifier on three lines at most', () => {
    expect(boxText({ name: 'Rama' }, 19, 23)).toEqual({ name: ['Rama'], qualifier: [] });
    expect(boxText({ name: 'Lava', qualifier: 'son of Rama and Sita, twin of Kusha' }, 19, 23)).toEqual({ name: ['Lava'], qualifier: ['son of Rama and Sita,', 'twin of Kusha'] });
    expect(boxText({ name: 'The five Kekaya brothers', qualifier: 'princes of the Kekayas, kin of Kunti' }, 19, 23)).toEqual({ name: ['The five Kekaya', 'brothers'], qualifier: ['princes of the…'] });
  });

  it('lets the qualifier stand in for the parenthesis of a title, and keeps a parenthesis that has none', () => {
    expect(boxText({ name: 'Lakshmana (son of Duryodhana)', qualifier: 'son of Duryodhana, killed by Abhimanyu' }, 19, 23)).toEqual({ name: ['Lakshmana'], qualifier: ['son of Duryodhana,', 'killed by Abhimanyu'] });
    expect(boxText({ name: 'Lakshmana (son of Duryodhana)' }, 19, 23).name.join(' ')).toContain('(son of');
  });

  it('cuts a qualifier after a whole word, and only a word longer than the line inside it', () => {
    expect(clampLines('younger son of Shantanu and Satyavati, legal father', 23, 2)).toEqual(['younger son of Shantanu', 'and Satyavati, legal…']);
    expect(clampLines('one two three, four five', 15, 1)).toEqual(['one two three…']);
    expect(clampLines('Chitravahanaputrika', 10, 1)).toEqual(['Chitravah…']);
    // The signs above and below a Devanagari letter take no room on the line.
    expect(clampLines('कुंती के पुत्र', 9, 1)).toEqual(['कुंती के पुत्र']);
  });

  it('keeps every line inside the box, clear of the collapse button, whatever it holds', () => {
    for (const name of ['Lava', 'The five Kekaya brothers']) {
      for (const qualifier of [undefined, 'son of Rama', 'son of Rama and Sita, twin of Kusha']) {
        const at = boxBaselines(boxText({ name, qualifier }, 19, 23), NODE_H, 16, 13);
        const lines = [...at.name, ...at.qualifier];
        expect(lines[0]).toBeGreaterThan(12);
        // The button reaches 10 units into the box from its lower edge; a letter 3 below its baseline.
        expect(lines.at(-1)! + 3).toBeLessThanOrEqual(NODE_H - 10 + 1);
      }
    }
  });

  it('tells every two persons of one name in a tree of the real content apart, in both languages', () => {
    const real = loadContentUncached();
    for (const locale of LOCALE_CODES) {
      const g = localizeGraph(real, locale);
      for (const hub of HUBS) {
        const seen = new Map<string, string>();
        for (const { id } of hubData(real, hub).combined.nodes) {
          const person = personRef(g, id, (x) => x);
          const box = JSON.stringify(boxText(person, 19, 23));
          // A name only a lineage gives has no record and so no qualifier.
          if (!id.includes('#')) expect(seen.get(box), `${locale} ${hub.id}: ${id} reads as ${seen.get(box)} does, ${box}`).toBeUndefined();
          seen.set(box, id);
        }
      }
    }
  });
});
