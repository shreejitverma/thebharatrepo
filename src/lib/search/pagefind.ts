/**
 * Minimal typed loader for the Pagefind browser API written to public/pagefind by scripts/build-search.ts.
 * The module is loaded at runtime from the static site, never bundled.
 */

import { DEFAULT_LOCALE, isLocale, localePath, type Locale } from '../../i18n/locales';
import { FACETS } from './facets';
import { NAMESAKES, foldNasals, foldNukta, nasalSpellings, normaliseWord } from './normalise';

export interface PagefindResultData {
  url: string;
  excerpt: string;
  /** Indexed text; `locations` are indices into its whitespace-separated words. */
  content: string;
  locations: number[];
  meta: Record<string, string | undefined>;
  filters: Record<string, string[]>;
}

export interface PagefindResult {
  id: string;
  score: number;
  data: () => Promise<PagefindResultData>;
}

export type FilterCounts = Record<string, Record<string, number>>;

export interface PagefindSearchResponse {
  results: PagefindResult[];
  unfilteredResultCount: number;
  filters: FilterCounts;
  totalFilters: FilterCounts;
}

export interface Pagefind {
  options: (o: Record<string, unknown>) => Promise<void>;
  init: () => Promise<void>;
  search: (term: string | null, options?: { filters?: Record<string, unknown>; sort?: Record<string, 'asc' | 'desc'> }) => Promise<PagefindSearchResponse>;
  filters: () => Promise<FilterCounts>;
  preload: (term: string) => Promise<void>;
}

/**
 * Directory of a language's index: Pagefind's files and the name index (./names.ts). Each language has its own, under its own prefix, so that a
 * language served by a Worker of its own brings its index along (`languageWorkers` in src/lib/hosting/switches.ts).
 */
export function pagefindDirectory(locale: Locale): string {
  return localePath(locale, '/pagefind/');
}

export function pagefindUrl(locale: Locale): string {
  return `${pagefindDirectory(locale)}pagefind.js`;
}

/**
 * Ranking. Pagefind's default page-length penalty (0.75) let short bibliography records outrank the entity
 * a reader is looking for: on 20 name queries ("buddha", "aryabhata", "ashoka", ...) the expected page
 * ranked 4th or 5th for three of them. At 0.25 all but "ashoka" ranked first; lower values changed nothing
 * further. At 1,027 entities shorter pages that mention a name in their titles outrank its own record again
 * ("ashoka" 8th, "buddha" 6th), so ranking alone cannot do it: Search pins the record whose title or alternate
 * name is exactly the query (see pinExact and ./names.ts). An entity's qualifier is metadata
 * that its page's text already holds, so it weighs nothing a second time.
 */
export const RANKING = { pageLength: 0.25, metaWeights: { qualifier: 0 } } as const;

/** Filter naming the house of a name-only lineage member (lineage-names.ts). Shown on its result, never in the filter panel. */
export const HOUSE_FILTER = 'house';

export interface PagefindHandle {
  pagefind: Pagefind;
  /** Resolves once the filter index has loaded; searches issued before it report no filter counts. */
  filtersReady: Promise<unknown>;
}

const loading = new Map<Locale, Promise<PagefindHandle>>();

/** The language of the page, as its <html lang> says it: the index a search on it uses. */
export function pageLocale(): Locale {
  const lang = document.documentElement.lang;
  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

/**
 * Loads and initialises a language's Pagefind once. Resolves as soon as the index entry is ready, with the filter index
 * still loading, so a caller can fetch the filter index and a query's index chunks in parallel.
 */
export function loadPagefind(locale: Locale = pageLocale()): Promise<PagefindHandle> {
  let handle = loading.get(locale);
  if (!handle) {
    handle = (async () => {
      const url = pagefindUrl(locale);
      const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as Pagefind;
      // The records carry the addresses of their pages whole. Without a base Pagefind takes the directory above its own, "/hi/", and puts it before them.
      await mod.options({ baseUrl: '/', excerptLength: 28, ranking: RANKING });
      await mod.init();
      return { pagefind: mod, filtersReady: mod.filters() };
    })();
    loading.set(locale, handle);
    // A failed load (offline, missing index in `next dev`) must be retryable.
    handle.catch(() => loading.delete(locale));
  }
  return handle;
}

const INDIC = /[\u0900-\u0dff]/;

/**
 * A letter that sorts after those of every script the site is searched in. Pagefind cuts its index into files in the
 * order of the words, sometimes in the middle of one word's pages, and a search reads only the first file that holds the
 * word: the first search for "पड़ती" gave 42 of its 44 pages. The word with this letter after it lies in the file where
 * the word ends, which is nearly always the same one, so reading both costs nothing then.
 */
const LAST_LETTER = '\u097f';

/**
 * Readies Pagefind for a query and returns the term to search for. Every search goes through it.
 *
 * Pagefind files a word under its letters without their marks, so that "asoka" finds "Aśoka". In an Indic script the
 * vowels are marks: "कर्ण", "कारण" and "किरण" are all filed under "करण", and a search for the first returned the pages
 * of all three, often with another word on top. `exactDiacritics` keeps the words spelled as the query begins (or as its
 * stem is), so an Indic query uses it; a Latin query does not, so its diacritics stay optional.
 *
 * Then "गङ्गा" and "गंगा", two correct spellings of one word, are different words to it. The content keeps to one of them
 * for each word (docs/i18n.md, Rules), so each word of the query is searched for in the spelling the index has.
 */
export async function prepareQuery(pagefind: Pagefind, query: string): Promise<string> {
  await pagefind.options({ exactDiacritics: INDIC.test(query) });
  const words = normaliseQuery(query).split(/(\s+)/);
  await Promise.all(words.filter((w) => w.trim()).flatMap((w) => [pagefind.preload(w), pagefind.preload(w + LAST_LETTER)]));
  return (await Promise.all(words.map((w) => indexedSpelling(pagefind, w)))).join('');
}

/**
 * The spelling of a word's nasals, with its nuktas or without, that most pages of the index have; the first that begins
 * an indexed word when none is a whole one, as while a reader types; else the word as given. A quoted search has no
 * fallback to shorter words.
 * A namesake (NAMESAKES) is another word in each spelling, so it keeps the spelling typed whenever the index has it.
 * The indexer records a word with a nukta that a danda follows ("पड़ा।") only without the nukta, so the spelling as typed
 * can miss pages that have it. Neither form finds them all for every word, so the index decides here too.
 */
async function indexedSpelling(pagefind: Pagefind, word: string): Promise<string> {
  const spellings = [...new Set(nasalSpellings(word).flatMap((s) => [s, foldNukta(s)]))];
  if (spellings.length === 1) return word;
  const found = await Promise.all(spellings.map(async (s) => (await pagefind.search(`"${s.replace(/"/g, '')}"`)).results.length));
  if (found[0] && NAMESAKES.has(foldNasals(normaliseWord(word)))) return word;
  const most = Math.max(...found);
  if (most) return spellings[found.indexOf(most)];
  for (const s of spellings) {
    const { results } = await pagefind.search(s);
    if (results.length && isGenuineMatch(s, matchedWords(await results[0].data()))) return s;
  }
  return word;
}

/** The content is in NFC, and the indexer drops zero-width joiners, which some keyboards type. */
function normaliseQuery(query: string): string {
  return query.normalize('NFC').replace(/[\u200c\u200d]/g, '');
}

/** Only the facets the filter panel shows: the house of a lineage's member is a filter of the index too, and never reaches the panel. */
export function facetCounts(counts: FilterCounts): FilterCounts {
  return Object.fromEntries(FACETS.filter((f) => counts[f]).map((f) => [f, counts[f]]));
}

const fragmentIds = new WeakMap<Pick<Pagefind, 'search'>, Set<string>>();

/** The name index names a record that the loaded index does not have: a deploy replaced the files since the page was opened. */
export class IndexUpdatedError extends Error {}

/** A name absent from ranked hits may be an alternate spelling or a newer deployment.
 * Ask the loaded index for its IDs once, without downloading result fragments. */
export async function pinCurrent(pagefind: Pick<Pagefind, 'search'>, ranked: PagefindResult[], groups: readonly PagefindResult[][]): Promise<PagefindResult[]> {
  const exact = groups.flat();
  if (!exact.length) return ranked;
  const present = new Set(ranked.map((r) => r.id));
  if (exact.some((hit) => !present.has(hit.id))) {
    let ids = fragmentIds.get(pagefind);
    if (!ids) {
      ids = new Set((await pagefind.search(null)).results.map((r) => r.id));
      fragmentIds.set(pagefind, ids);
    }
    for (const hit of exact) {
      if (!ids.has(hit.id)) throw new IndexUpdatedError(`the loaded search index has no record ${hit.id}, which the name index has`);
    }
  }
  return pinExact(ranked, groups);
}

/**
 * Puts the exact-name hits first, then the ranked results without them. `groups` are the hits by how the name is
 * theirs, best first (lookupValues in ./normalise.ts): titled with it, having it as an alternate name, sharing it with
 * others, only named it by a lineage. So "elephanta caves" pins the site titled Elephanta Caves before the bibliography
 * entry of that title, and "nala" lists everyone who bears that name before Nalanda. A hit in several groups counts in
 * the first. Within a group, hits keep the order the ranked results give them, as the ranked result objects; one the
 * ranked results lack (a name matched only through an alternate spelling) follows those, in the order the name index
 * has it. A reader who types a name expects those records first, even when shorter pages that mention the name in
 * their own titles score higher.
 */
export function pinExact<T extends { id: string }>(ranked: T[], groups: readonly T[][]): T[] {
  const hits = new Map<string, { hit: T; group: number }>();
  groups.forEach((group, g) => group.forEach((hit) => hits.has(hit.id) || hits.set(hit.id, { hit, group: g })));
  if (!hits.size) return ranked;
  const rank = new Map(ranked.map((r, i) => [r.id, i]));
  const pinned = [...hits.values()]
    .map(({ hit, group }, i) => ({ hit, group, at: rank.get(hit.id) ?? ranked.length + i }))
    .sort((a, b) => a.group - b.group || a.at - b.at)
    // The ranked result, where there is one, carries the query's matched words for excerpts and the
    // genuine-match check; a result of the name index has none.
    .map(({ hit, at }) => (at < ranked.length ? ranked[at] : hit));
  return [...pinned, ...ranked.filter((r) => !hits.has(r.id))];
}

/**
 * The exact hits alone, in the order pinExact put them at the front of `pinned` (its result), so the results kept
 * when the query term itself matched nothing are in the same order as the fragments already loaded from `pinned`.
 */
export function exactHits<T extends { id: string }>(pinned: T[], groups: readonly T[][]): T[] {
  return pinned.slice(0, new Set(groups.flat().map((r) => r.id)).size);
}

/**
 * Splits a Pagefind excerpt into plain text and highlighted parts. Pagefind escapes indexed text and adds
 * only <mark> tags, so after splitting on those tags every part is decoded as text and rendered by React,
 * never injected as HTML.
 */
export function excerptParts(excerpt: string): { text: string; mark: boolean }[] {
  const decode = (s: string) =>
    s
      .replace(/<[^>]*>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'")
      .replace(/&amp;/g, '&');
  const parts: { text: string; mark: boolean }[] = [];
  const re = /<mark>([\s\S]*?)<\/mark>/g;
  let last = 0;
  for (const m of excerpt.matchAll(re)) {
    if (m.index > last) parts.push({ text: decode(excerpt.slice(last, m.index)), mark: false });
    parts.push({ text: decode(m[1]), mark: true });
    last = m.index + m[0].length;
  }
  if (last < excerpt.length) parts.push({ text: decode(excerpt.slice(last)), mark: false });
  return parts.filter((p) => p.text);
}

/** Excerpt parts with "..." added where the excerpt starts or ends inside the page's text. */
export function excerptWithEllipses(excerpt: string, content: string): { text: string; mark: boolean }[] {
  const parts = excerptParts(excerpt);
  const plain = parts.map((p) => p.text).join('').trim();
  if (!plain) return parts;
  const flat = content.replace(/\s+/g, ' ').trim();
  const probe = (s: string) => s.replace(/\s+/g, ' ');
  const out = [...parts];
  if (!flat.startsWith(probe(plain.slice(0, 24)))) out.unshift({ text: '...', mark: false });
  if (!flat.endsWith(probe(plain.slice(-24)))) out.push({ text: '...', mark: false });
  return out;
}

/** Longest suffix a stem may drop and still count as the same word ("running" to "run"). */
const MAX_STEM_CUT = 4;
const MIN_STEM = 3;

/**
 * When a term matches nothing, Pagefind falls back to the longest indexed word that is a prefix of it,
 * so "xyzzyplugh" returns every page containing "x". That fallback is right for stems ("running" finds
 * "run") and wrong for nonsense. A match is genuine when, for every query term, some matched word
 * either extends the term (prefix search) or shares a stem with it at least MIN_STEM long that leaves at
 * most MAX_STEM_CUT characters of the term unmatched ("cities" and "city" share "cit"). Pagefind also indexes the
 * parts of a compound, so "हाकरा" is matched by "घग्गर-हाकरा" and each part counts as a word here too. Pagefind
 * applies the fallback to the whole result set of a term, so checking the top result decides it for all of them.
 * Either spelling of a nasal matches the other, a namesake's too: the index may hold only one of them.
 * It judges by spelling alone and cannot see every stem; isGenuineResult asks the index about the rest.
 */
export function isGenuineMatch(query: string, matchedWords: string[]): boolean {
  const fold = (w: string) => foldNukta(foldNasals(normaliseWord(w)));
  const terms = query.split(/\s+/).map(fold).filter(Boolean);
  const words = matchedWords.flatMap((w) => [w, ...w.split(/[^\p{L}\p{N}\p{M}]+/u)]).map(fold).filter(Boolean);
  return terms.every((t) =>
    words.some((w) => {
      if (w.startsWith(t)) return true;
      const shared = commonPrefix(t, w);
      return shared >= MIN_STEM && t.length - shared <= MAX_STEM_CUT;
    }),
  );
}

/**
 * Whether a query's results are matches and not Pagefind's fallback, given the matched words of the top one. A term
 * whose top match does not look like it may still be right: stems can be shorter than MIN_STEM ("घरों" to "घर") or cut
 * more than MAX_STEM_CUT ("publications" to "public"). A quoted search has no fallback: it finds a term only if the
 * index holds the term's stem, so it settles those. It reads index chunks the query has already loaded.
 * `query` is the term prepareQuery returned.
 */
export async function isGenuineResult(pagefind: Pagefind, query: string, matchedWords: string[]): Promise<boolean> {
  const unsure = query.split(/\s+/).filter((t) => !isGenuineMatch(t, matchedWords));
  const found = await Promise.all(unsure.map((t) => pagefind.search(`"${t.replace(/"/g, '')}"`)));
  return found.every((r) => r.results.length > 0);
}

/**
 * The results for the words spelled much like an Indic query (a vowel sign too long or too short, "अतिथी" for
 * "अतिथि"), or null when there are none or the query is not Indic. For a query whose exact search found nothing at
 * all, and only then: these results are other words, so whoever shows them says so.
 *
 * It leaves Pagefind ignoring marks, so searches that follow for the same query, such as filtered ones, match alike. The
 * quoted search of isGenuineResult ignores them too and would accept any word with the same consonants, so here the
 * top result must look like the query (isGenuineMatch).
 */
export async function similarSpellings(pagefind: Pagefind, query: string): Promise<PagefindResult[] | null> {
  if (!INDIC.test(query)) return null;
  await pagefind.options({ exactDiacritics: false });
  for (const spelling of nasalSpellings(normaliseQuery(query))) {
    const { results } = await pagefind.search(spelling);
    if (results.length && isGenuineMatch(query, matchedWords(await results[0].data()))) return results;
  }
  return null;
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** The words of a result that Pagefind matched. */
export function matchedWords(d: Pick<PagefindResultData, 'content' | 'locations'>): string[] {
  const words = d.content.split(/\s+/);
  return d.locations.map((i) => words[i]).filter((w): w is string => Boolean(w));
}
