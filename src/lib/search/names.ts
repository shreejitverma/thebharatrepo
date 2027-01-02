/**
 * The name index: who bears exactly a name. Search puts those records first, even when longer pages that mention the name outrank
 * them (pinExact in ./pagefind.ts).
 *
 * It was a Pagefind filter until 2027-01-01. Every search downloads the whole filter file first, and it grew with the
 * number of names: 75 KB in English and 99 KB in Hindi at 3,445 records, more than 200 KB at 10,000. Now the names are in
 * 1,024 packs, filed by a hash of the name (packOf in ../hash.ts), and a search reads the one pack its query is in.
 *
 * scripts/build-search.ts writes the packs beside Pagefind's index, from the values each page declares (SearchIndexMeta)
 * and the ids Pagefind gave the pages. Client-safe: no node APIs.
 */

import { packOf } from '../hash';
import { FACETS, type FacetSelection } from './facets';
import { exactHash, exactKey, lookupValues } from './normalise';
import type { FilterCounts, PagefindResult, PagefindResultData } from './pagefind';

export const NAME_PACKS = 1024;
/** Directory of the packs, inside a language's Pagefind directory. */
export const NAMES_DIRECTORY = 'names';

/** What a result shows of a record, when the ranked results do not have it. */
export interface NamedRecord {
  /** Pagefind's id of the page, the same as on a ranked result. */
  id: string;
  url: string;
  meta: Record<string, string>;
  filters: Record<string, string[]>;
  /** The first words of the indexed text, a few more than an excerpt shows. */
  start: string;
}

export interface NamePack {
  /** Exact value (the hash of a name, marked by how it is the record's: normalise.ts) -> the records that carry it, as places in `records`. */
  values: Record<string, number[]>;
  records: NamedRecord[];
}

/** The pack a value is filed in: that of its hash, whatever its mark, so that one pack answers a query whole. */
export function namePackOf(value: string): string {
  return packOf(value.replace(/^[^0-9a-z]/, ''), NAME_PACKS);
}

/** Words of a page's text kept for a result with no matched words; Pagefind shows the first 28 (excerptLength in ./pagefind.ts). */
const EXCERPT_WORDS = 28;
const START_WORDS = EXCERPT_WORDS + 6;

export function startOf(content: string): string {
  return content.split(/\s+/).filter(Boolean).slice(0, START_WORDS).join(' ');
}

/** The packs of a language, by name; every pack exists, so a miss is an empty answer and not a 404. */
export function packNames(records: Iterable<{ record: NamedRecord; values: readonly string[] }>): Map<string, NamePack> {
  const packs = new Map<string, NamePack & { places: Map<string, number> }>(
    Array.from({ length: NAME_PACKS }, (_, i) => [i.toString(16).padStart(3, '0'), { values: {}, records: [], places: new Map() }]),
  );
  for (const { record, values } of records) {
    for (const value of new Set(values)) {
      const pack = packs.get(namePackOf(value));
      if (!pack) throw new Error(`no pack for ${value}`);
      let place = pack.places.get(record.id);
      if (place === undefined) {
        pack.places.set(record.id, (place = pack.records.length));
        pack.records.push(record);
      }
      (pack.values[value] ??= []).push(place);
    }
  }
  return new Map([...packs].map(([name, { values, records: own }]) => [name, { values, records: own }]));
}

/** The records that bear a name, by how it is theirs, best first: titled with it, having it alone, sharing it, only named it by a lineage. */
export interface NameHits {
  groups: PagefindResult[][];
  /** Facet counts over all of them. */
  counts: FilterCounts;
}

const NO_HITS: NameHits = { groups: [], counts: {} };

const matches = (record: NamedRecord, filters: FacetSelection) => FACETS.every((f) => !filters[f].length || filters[f].some((v) => record.filters[f]?.includes(v)));

function resultOf({ id, url, meta, filters, start }: NamedRecord): PagefindResult {
  const words = start.split(' ');
  const escaped = words.slice(0, EXCERPT_WORDS).join(' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const data: PagefindResultData = { url, excerpt: escaped, content: start, locations: [], meta, filters };
  return { id, score: 0, data: async () => data };
}

/** What a pack says of a query, within the selected filters. */
export function hitsIn(pack: NamePack, query: string, filters: FacetSelection): NameHits {
  const name = exactKey(query);
  if (!name) return NO_HITS;
  const groups = lookupValues(exactHash(name)).map((value) => (Object.hasOwn(pack.values, value) ? pack.values[value] : []).map((place) => pack.records[place]).filter((r) => matches(r, filters)));
  const counts: FilterCounts = {};
  for (const record of new Set(groups.flat())) {
    for (const facet of FACETS) for (const value of new Set(record.filters[facet] ?? [])) (counts[facet] ??= {})[value] = (counts[facet][value] ?? 0) + 1;
  }
  return { groups: groups.map((group) => group.map(resultOf)), counts };
}

const loading = new Map<string, Promise<NamePack>>();

/** The pack a query is in, from a language's Pagefind directory; each is read once a page load, and a failed read is not kept. */
export function loadNamePack(directory: string, query: string): Promise<NamePack> | null {
  const name = exactKey(query);
  if (!name) return null;
  const url = `${directory}${NAMES_DIRECTORY}/${namePackOf(exactHash(name))}.json`;
  let pack = loading.get(url);
  if (!pack) {
    const read = async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url} answered ${r.status}`);
      return r.json() as Promise<NamePack>;
    };
    pack = read().catch(read);
    loading.set(url, pack);
    pack.catch(() => loading.delete(url));
  }
  return pack;
}
