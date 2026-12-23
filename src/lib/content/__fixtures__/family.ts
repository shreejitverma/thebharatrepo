/**
 * The fictional two-house family of e2e/fixtures/content as a content graph of its own, for unit tests: its persons,
 * house, sources, tellings, lineages and cluster, without the rest of the fixture root (which cites real sources) and
 * without the real content. The registry of a real build takes its default telling from content/tellings.yaml; here
 * the first fixture telling stands in as the default. The family is also in the ramayana corpus, which only the real
 * content registers: its row is read from content/corpora.yaml, as an e2e build reads it from that root.
 */

import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { CONTENT_DIR, E2E_FIXTURE_ROOT, assembleContent, readContentRecords, type ContentGraph, type ContentRecords } from '../load';
import { CorpusSchema } from '../schema';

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
  // The fixture root also holds the Fixture epic (fixture-epic.ts); this family is the records named e2e-fixture-*.
  const own = (id: string) => id.includes('e2e-fixture-');
  const entities = records.entities.filter(({ data }) => data.id.includes('.e2e-fixture-'));
  const named = new Set(entities.flatMap(({ data }) => data.corpus ?? []).filter((c) => !own(c)));
  return {
    ...records,
    entities,
    sources: records.sources.filter(({ data }) => own(data.id)),
    articles: [],
    debates: [],
    tellings: records.tellings!.filter(({ data }) => own(data.id)).map((row, i) => (i === 0 ? { ...row, data: { ...row.data, default: true as const } } : row)),
    lineages: records.lineages!.filter((l) => own(l.id)),
    clusters: records.clusters!.filter(({ data }) => own(data.id)),
    corpora: [...records.corpora!.filter(({ data }) => own(data.id)), ...contentCorpora(named)],
    houses: [],
    datingProfiles: [],
    ordersOfBattle: [],
    locatorShapes: [],
  };
}

/** The rows of content/corpora.yaml for the given corpora. */
function contentCorpora(ids: ReadonlySet<string>): NonNullable<ContentRecords['corpora']> {
  const file = path.join(CONTENT_DIR, 'corpora.yaml');
  const rows = CorpusSchema.array().parse(YAML.parse(fs.readFileSync(file, 'utf8')));
  return rows.filter((row) => ids.has(row.id)).map((data) => ({ file: path.relative(process.cwd(), file), data }));
}

export function familyGraph(): ContentGraph {
  return assembleContent(familyRecords(), []);
}
