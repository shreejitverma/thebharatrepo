/**
 * The paged lists of the archive's records, in every language:
 *
 *   /archive/<type>, then /archive/<type>/page/<n>                    one record type, A to Z
 *   /archive/by-kind/<kind>, then /archive/by-kind/<kind>/page/<n>    one kind (a ring of the Kaalchakra), in time order
 *                                                                   (inTimeOrder)
 *
 * The A to Z lists are the crawlable index of the archive: plain links, rendered on the server, a bounded number per
 * page, so every record is reachable from the home page in three clicks (the footer links each type's first page,
 * every page links every other page of its type) without the archive's index page. scripts/check-click-depth.ts holds
 * the built site to that. The lists by kind are what /archive itself was until it became an index of them: every
 * record of a kind in time order.
 *
 * The paging, the filing order and the addresses are shared with the lists of the bibliography (source-listing.ts) and
 * of the corrections log (corrections.ts).
 *
 * Client-safe: no node APIs.
 */

import { segmentOf } from '../time/scale';
import { ENTITY_TYPES, KINDS, type EntityType, type Kind } from './labels';
import { primaryAnchor } from './lens';

/** Records per listing page: enough that the largest type (about 1,250 events) needs fewer than ten pages, few enough that a page stays light. */
export const LISTING_PAGE_SIZE = 150;

/**
 * The path segment before a page number. A record whose slug were "page" would sit at the same address as the
 * listing's page directory; src/lib/content/listing.test.ts fails on such a slug.
 */
export const LISTING_PAGE_SEGMENT = 'page';

/** Page `page` (from 1) of the list at `base`: the first page is the list's own address. */
export function listPageHref(base: string, page = 1): string {
  if (!Number.isInteger(page) || page < 1) throw new Error(`listing page ${page} is not a page number`);
  return page === 1 ? base : `${base}/${LISTING_PAGE_SEGMENT}/${page}`;
}

/**
 * The catch-all segments of a list's page, `[<group>]` or `[<group>, 'page', <n>]`, read back: the group and the page,
 * or null for anything else. Page 1 has the group's own address only, never /page/1 as well.
 */
export function parseListPath(path: readonly string[]): { group: string; page: number } | null {
  if (path.length === 1) return { group: path[0], page: 1 };
  if (path.length !== 3 || path[1] !== LISTING_PAGE_SEGMENT || !/^[1-9]\d*$/.test(path[2]) || path[2] === '1') return null;
  return { group: path[0], page: Number(path[2]) };
}

/** The catch-all segments of every page of a list with `pages` pages: parseListPath's inverse, for generateStaticParams. */
export function listPaths(group: string, pages: number): string[][] {
  return Array.from({ length: pages }, (_, i) => (i === 0 ? [group] : [group, LISTING_PAGE_SEGMENT, String(i + 1)]));
}

/** An ordered list cut into pages of `size`, in order. An empty list has no pages. */
export function paginate<T>(entries: readonly T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < entries.length; i += size) pages.push(entries.slice(i, i + size));
  return pages;
}

/** Page `page` (from 1) of a type's listing: the first page is the type's own address. */
export function typeListingHref(type: EntityType, page = 1): string {
  return listPageHref(`/archive/${type}`, page);
}

/**
 * The path segment the lists by kind sit under. It has a hyphen on purpose: an entity type is letters only, so no
 * pattern that reads /archive/<type>/<slug> as a record (MARKDOWN_PAGE_PATTERNS, scripts/check-click-depth.ts) takes
 * /archive/by-kind/<kind> for one. src/lib/content/listing.test.ts checks it.
 */
export const KIND_LISTING_SEGMENT = 'by-kind';

/** Page `page` (from 1) of a kind's list. */
export function kindListingHref(kind: Kind, page = 1): string {
  return listPageHref(`/archive/${KIND_LISTING_SEGMENT}/${kind}`, page);
}

export function isKind(value: string): value is Kind {
  return (KINDS as readonly string[]).includes(value);
}

export function isEntityType(value: string): value is EntityType {
  return (ENTITY_TYPES as readonly string[]).includes(value);
}

/** A leading English article does not decide where a title files: "The Battle of Plassey" files under B. */
const LEADING_ARTICLE = /^(?:the|a|an)\s+(?=\S)/i;

/** The text a name is filed by: the name without a leading English article. */
export function filingName(name: string): string {
  return name.trim().replace(LEADING_ARTICLE, '');
}

/**
 * The heading a name files under: its first letter, without diacritics and upper-cased ("Ā" and "a" both file
 * under "A"), or "#" for a name that starts with anything but a letter. Devanagari letters are their own headings.
 */
export function filingLetter(name: string): string {
  const first = [...filingName(name).normalize('NFD')][0] ?? '';
  return /\p{L}/u.test(first) ? first.toLocaleUpperCase('en') : '#';
}

/**
 * A short label for where a name files, for the page links of a listing: the first two letters of a Latin name
 * ("Ba" for "Battle of Plassey", diacritics dropped), which tells pages apart when several fall under one letter;
 * the filing letter otherwise.
 */
export function filingPrefix(name: string): string {
  const letters = [...filingName(name).normalize('NFD').replace(/\p{M}/gu, '')];
  const [a, b] = letters;
  if (!a || !/\p{Script=Latin}/u.test(a)) return filingLetter(name);
  return a.toLocaleUpperCase('en') + (b && /\p{Script=Latin}/u.test(b) ? b.toLocaleLowerCase('en') : '');
}

export interface ListingEntry {
  id: string;
  /** Absent on an index item that is no entity (a wheel cluster's): it is in no type's listing. */
  type?: EntityType;
  name: string;
}

export interface ListingPage<T extends ListingEntry> {
  /** From 1. */
  page: number;
  entries: T[];
}

const collators = new Map<string, Intl.Collator>();

function collator(lang: string): Intl.Collator {
  let c = collators.get(lang);
  if (!c) collators.set(lang, (c = new Intl.Collator(lang, { sensitivity: 'base', numeric: true })));
  return c;
}

/**
 * One type's records, A to Z by filing name in the page's language, split into pages of LISTING_PAGE_SIZE.
 * Equal names fall back to the id, so the order, and the page each record lands on, is the same on every build.
 * A type with no records has no pages.
 */
export function typeListing<T extends ListingEntry>(entries: readonly T[], type: EntityType, lang: string, size = LISTING_PAGE_SIZE): ListingPage<T>[] {
  const c = collator(lang);
  const sorted = entries.filter((e) => e.type === type).sort((a, b) => c.compare(filingName(a.name), filingName(b.name)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return paginate(sorted, size).map((page, i) => ({ page: i + 1, entries: page }));
}

/** What the lists by kind read of a record: where it stands in time in each lens (lensAnchors). */
export interface TimedEntry {
  id: string;
  kind: Kind;
  anchor: { scholarship: number | null; tradition: number | null };
}

/**
 * The era of an entry that only tradition dates. Such a date is never history, so these entries are a group of their
 * own: filed by their years among the scale's eras, Agastya would stand under the Palaeolithic.
 */
export const TRADITION_ERA = 'tradition';

/** The era an entry files under in its kind's list: TRADITION_ERA, or the era of its scholarly date (SEGMENTS). */
export function eraOf({ anchor }: TimedEntry): string {
  return anchor.scholarship === null ? TRADITION_ERA : segmentOf(anchor.scholarship).id;
}

/**
 * One kind's records in the order its list gives them: those only tradition dates first, then the rest, each part from
 * the earliest to the latest. Records at one date fall back to the id, so the order is the same on every build.
 */
export function inTimeOrder<T extends TimedEntry>(entries: readonly T[], kind: Kind): T[] {
  const year = (e: T) => primaryAnchor(e, 'both') ?? 0;
  const dated = (e: T) => Number(e.anchor.scholarship !== null);
  return entries.filter((e) => e.kind === kind).sort((a, b) => dated(a) - dated(b) || year(a) - year(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Consecutive runs of a kind's ordered entries in the same era, in order: the headings of one page. */
export function byEra<T extends TimedEntry>(ordered: readonly T[]): { era: string; entries: T[] }[] {
  const groups: { era: string; entries: T[] }[] = [];
  for (const e of ordered) {
    const last = groups[groups.length - 1];
    if (last?.era === eraOf(e)) last.entries.push(e);
    else groups.push({ era: eraOf(e), entries: [e] });
  }
  return groups;
}

/**
 * A few entries that stand for a long time-ordered list: the one with the highest score of each era the list spans
 * (the eras with the best ones when there are more eras than places), then the best of the rest, back in time order.
 * Without the eras the epics, whose figures are the best connected of all, would take every place. Ties go to the earlier entry.
 */
export function representatives<T extends TimedEntry>(ordered: readonly T[], score: (e: T) => number, limit: number): T[] {
  const best = (a: T, b: T) => score(b) - score(a) || ordered.indexOf(a) - ordered.indexOf(b);
  const firsts = byEra(ordered).map((g) => [...g.entries].sort(best)[0]).sort(best);
  const chosen = new Set([...firsts, ...[...ordered].sort(best).filter((e) => !firsts.includes(e))].slice(0, limit));
  return ordered.filter((e) => chosen.has(e));
}

/** Consecutive runs of entries under the same filing letter, in order: the letter headings of one page. */
export function byLetter<T extends ListingEntry>(entries: readonly T[]): { letter: string; entries: T[] }[] {
  const groups: { letter: string; entries: T[] }[] = [];
  for (const e of entries) {
    const letter = filingLetter(e.name);
    const last = groups[groups.length - 1];
    if (last && last.letter === letter) last.entries.push(e);
    else groups.push({ letter, entries: [e] });
  }
  return groups;
}

/** Text cut to about `length` characters at a word, with an ellipsis, for a list that only introduces its entries. */
export function shorten(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 3).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}...` : text;
}
