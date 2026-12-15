/**
 * The A to Z listing of each record type: /archive/<type>, then /archive/<type>/page/<n>, in every language.
 *
 * They are the crawlable index of the archive: plain links, rendered on the server, a bounded number per page, so
 * every record is reachable from the home page in three clicks (the footer links each type's first page, every page
 * links every other page of its type) without the whole-archive page. scripts/check-click-depth.ts holds the
 * built site to that.
 *
 * Client-safe: no node APIs.
 */

import { ENTITY_TYPES, type EntityType } from './labels';

/** Records per listing page: enough that the largest type (about 1,250 events) needs fewer than ten pages, few enough that a page stays light. */
export const LISTING_PAGE_SIZE = 150;

/**
 * The path segment before a page number. A record whose slug were "page" would sit at the same address as the
 * listing's page directory; src/lib/content/listing.test.ts fails on such a slug.
 */
export const LISTING_PAGE_SEGMENT = 'page';

/** Page `page` (from 1) of a type's listing: the first page is the type's own address. */
export function typeListingHref(type: EntityType, page = 1): string {
  if (!Number.isInteger(page) || page < 1) throw new Error(`listing page ${page} is not a page number`);
  return page === 1 ? `/archive/${type}` : `/archive/${type}/${LISTING_PAGE_SEGMENT}/${page}`;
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
  const pages: ListingPage<T>[] = [];
  for (let i = 0; i < sorted.length; i += size) pages.push({ page: pages.length + 1, entries: sorted.slice(i, i + size) });
  return pages;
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
