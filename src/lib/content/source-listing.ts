/**
 * The paged lists of the bibliography, in every language:
 *
 *   /sources/by-letter/<a to z, or other>, then .../page/<n>    the works filed under a letter
 *   /sources/by-type/<source type>, then .../page/<n>           the works of one type, A to Z
 *
 * Every work is in exactly one list of each kind. A work files under the first word of its citation as the page prints
 * it (formatSource): the first author's or editor's name as catalogued, or the issuing body where no person is named.
 * Citations are not translated, so the lists hold the same works in the same order in every language.
 */

import { formatSource, type CitableSource } from './citation';
import { filingLetter, filingName, listPageHref, paginate } from './listing';
import { SOURCE_TYPES } from './schema';

/** Works per page. A citation is about 1.5 KB of HTML, so a page is near 250 KB unpacked. */
export const SOURCE_PAGE_SIZE = 150;

/**
 * The two ways the bibliography is listed, which are also the path segments the lists sit under. A source slug of the
 * same name would collide; src/lib/content/source-listing.test.ts fails on one.
 */
export const SOURCE_LISTS = ['by-letter', 'by-type'] as const;
export type SourceList = (typeof SOURCE_LISTS)[number];

/** The group of the works that file under no letter from A to Z: a citation that begins with a number or in another script. */
export const OTHER_LETTER = 'other';

export function sourceListHref(list: SourceList, group: string, page = 1): string {
  return listPageHref(`/sources/${list}/${group}`, page);
}

type Listed = CitableSource & { id: string; type: (typeof SOURCE_TYPES)[number] };

/** The text a work is filed by: its citation without leading quotation marks, brackets or an English article. */
export function sourceFilingName(s: CitableSource): string {
  return filingName(formatSource(s).replace(/^[^\p{L}\p{N}]+/u, ''));
}

/** The letter group of a work, as its address has it: "a" to "z", or "other". */
export function sourceLetter(s: CitableSource): string {
  const letter = filingLetter(sourceFilingName(s)).toLowerCase();
  return /^[a-z]$/.test(letter) ? letter : OTHER_LETTER;
}

export interface SourceGroup<S> {
  /** The group's path segment: a letter group or a source type. */
  group: string;
  sources: S[];
  /** The same works, cut into the pages of the list. */
  pages: S[][];
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Every non-empty group of one list, in order (A to Z then the rest, or SOURCE_TYPES order), each A to Z within. */
export function sourceGroups<S extends Listed>(sources: Iterable<S>, list: SourceList, size = SOURCE_PAGE_SIZE): SourceGroup<S>[] {
  const named = [...sources].map((s) => ({ s, name: sourceFilingName(s) }));
  named.sort((a, b) => collator.compare(a.name, b.name) || (a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0));
  const groups = new Map<string, S[]>((list === 'by-type' ? SOURCE_TYPES : [...'abcdefghijklmnopqrstuvwxyz', OTHER_LETTER]).map((group) => [group, []]));
  for (const { s } of named) groups.get(list === 'by-type' ? s.type : sourceLetter(s))!.push(s);
  return [...groups].filter(([, works]) => works.length).map(([group, works]) => ({ group, sources: works, pages: paginate(works, size) }));
}
