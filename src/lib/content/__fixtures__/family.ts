/**
 * The fictional two-house family of e2e/fixtures/content as a content graph of its own, for unit tests: its persons,
 * house, sources, tellings, lineages and cluster, without the rest of the fixture root (which cites real sources) and
 * without the real content. The registry of a real build takes its default telling from content/tellings.yaml; here
 * the first fixture telling stands in as the default.
 */

import { E2E_FIXTURE_ROOT, assembleContent, readContentRecords, type ContentGraph, type ContentRecords } from '../load';

export const FIRST_TELLING = 'e2e-fixture-first-telling';
export const SECOND_TELLING = 'e2e-fixture-second-telling';
export const FIRST_SOURCE = 'src.e2e-fixture-first-recension';
export const SECOND_SOURCE = 'src.e2e-fixture-second-recension';
export const HOUSE = 'polity.e2e-fixture-first-house';
/** A fixture person's id from its short name: "heir" is person.e2e-fixture-heir. */
export const p = (name: string) => `person.e2e-fixture-${name}`;

export function familyRecords(): ContentRecords {
  const { records, errors } = readContentRecords([E2E_FIXTURE_ROOT], null);
  if (errors.length) throw new Error(`fixture root does not parse: ${errors.map((e) => `${e.file}: ${e.message}`).join('; ')}`);
  return {
    ...records,
    entities: records.entities.filter(({ data }) => data.id.includes('.e2e-fixture-')),
    articles: [],
    debates: [],
    tellings: records.tellings!.map((row, i) => (i === 0 ? { ...row, data: { ...row.data, default: true as const } } : row)),
  };
}

export function familyGraph(): ContentGraph {
  return assembleContent(familyRecords(), []);
}
