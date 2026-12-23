/**
 * The fictional Fixture epic of e2e/fixtures/content as a content graph of its own, for unit tests: its persons,
 * events, source, locator shape, tellings, houses, lineages, dating profile, cluster and order of battle, without the rest of the
 * fixture root and without the real content. It exercises what the first fixture family (family.ts) does not:
 * legal, begetter and ritual parentage, origins, a bond a character asserts, catalogues, branching recitations,
 * houses, a dating profile and a battle day.
 */

import { E2E_FIXTURE_ROOT, assembleContent, readContentRecords, type ContentGraph, type ContentRecords } from '../load';

export const MAIN = 'fixture-main';
export const VARIANT = 'fixture-variant';
export const EDITION = 'src.fixture-epic-edition';
export const LUNAR = 'house.fixture-lunar';
export const RIVAL = 'house.fixture-rival';
/** A Fixture epic person's id from its short name: "garen" is person.fixture-garen. */
export const f = (name: string) => `person.fixture-${name}`;

export function epicRecords(): ContentRecords {
  const { records, errors } = readContentRecords([E2E_FIXTURE_ROOT], null);
  if (errors.length) throw new Error(`fixture root does not parse: ${errors.map((e) => `${e.file}: ${e.message}`).join('; ')}`);
  const own = (id: string) => /(^|\.)fixture-/.test(id);
  return {
    ...records,
    entities: records.entities.filter(({ data }) => own(data.id)),
    sources: records.sources.filter(({ data }) => own(data.id)),
    articles: [],
    debates: [],
    learningPaths: [],
    corrections: [],
    translations: [],
    tellings: records.tellings!.filter(({ data }) => own(data.id)),
    lineages: records.lineages!.filter((l) => own(l.id)),
    clusters: records.clusters!.filter(({ data }) => own(data.id)),
    // The Fixture epic's entities also belong to the mahabharata corpus (so the end-to-end build fills /mahabharata),
    // which the real registry defines; the graph carries that one row of it.
    corpora: [...records.corpora!.filter(({ data }) => own(data.id)), { file: 'content/corpora.yaml', data: { id: 'mahabharata', label: 'Mahabharata' } }],
    houses: records.houses!.filter(({ data }) => own(data.id)),
    datingProfiles: records.datingProfiles!.filter(({ data }) => own(data.id)),
    ordersOfBattle: records.ordersOfBattle!.filter(({ data }) => own(data.war)),
    locatorShapes: records.locatorShapes!.filter(({ data }) => own(data.id)),
  };
}

export function epicGraph(): ContentGraph {
  return assembleContent(epicRecords(), []);
}
