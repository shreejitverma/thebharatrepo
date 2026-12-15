/**
 * The hub's pages and data: registered in publicPages (and so the sitemap) once they have something to show, the
 * telling a corpus shows first, person JSON-LD kinship from that telling only, and names set in drawing boxes.
 */

import { describe, expect, it } from 'vitest';
import { familyGraph, FIRST_TELLING, HOUSE, SECOND_TELLING, p } from '../content/__fixtures__/family';
import { LUNAR, epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { kinshipOf, nodeRef } from '../content/kinship';
import type { ContentGraph, LineageDoc } from '../content/load';
import { localizeGraph } from '../content/translations';
import { publicPages } from '../agents/pages';
import { entityJsonLd } from '../agents/jsonld';
import { corpusTellings, primaryTelling, primaryTellingOf, registryDefault } from './corpus';
import { hubHouses } from './houses';
import { personRef } from './view';
import { hubData, lineageSummary } from './hub-data';
import { RAMAYANA, treeHref, compareHref, lineageHref } from './hubs';
import { nameLines } from './text';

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

describe('nameLines', () => {
  it('breaks a name at spaces into two lines at most', () => {
    expect(nameLines('Rama', 10)).toEqual(['Rama']);
    expect(nameLines('Test fixture: the neighbour king', 19)).toEqual(['Test fixture: the', 'neighbour king']);
    expect(nameLines('one two three four five six seven', 10)).toEqual(['one two', 'three fou…']);
    expect(nameLines('Vishvamitraputrasya', 8)).toEqual(['Vishvam-', 'itraput…']);
  });
});
