/**
 * The hub's pages and data: registered in publicPages (and so the sitemap) once they have something to show, the
 * telling a corpus shows first, person JSON-LD kinship from that telling only, and names set in drawing boxes.
 */

import { describe, expect, it } from 'vitest';
import { familyGraph, FIRST_TELLING, SECOND_TELLING, p } from '../content/__fixtures__/family';
import { localizeGraph } from '../content/translations';
import { publicPages } from '../agents/pages';
import { entityJsonLd } from '../agents/jsonld';
import { corpusTellings, primaryTelling, primaryTellingOf, registryDefault } from './corpus';
import { hubData } from './hub-data';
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

describe('nameLines', () => {
  it('breaks a name at spaces into two lines at most', () => {
    expect(nameLines('Rama', 10)).toEqual(['Rama']);
    expect(nameLines('Test fixture: the neighbour king', 19)).toEqual(['Test fixture: the', 'neighbour king']);
    expect(nameLines('one two three four five six seven', 10)).toEqual(['one two', 'three fou…']);
    expect(nameLines('Vishvamitraputrasya', 8)).toEqual(['Vishvam-', 'itraput…']);
  });
});
