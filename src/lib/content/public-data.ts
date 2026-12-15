/**
 * URLs of the static files scripts/build-content.ts writes into public/ (run by `npm run build` and predev).
 * A plain module, so server components can import the values: a constant exported from a 'use client' file would arrive as a client reference.
 * The files and their encoding are described in kaalchakra-files.ts.
 *
 * English keeps its original file names. Every other language shares the core and has its own files under
 * /data/<code>/: the names of its translated entries, their entry text, and the filter's text.
 */

import { DEFAULT_LOCALE, type Locale } from '../../i18n/locales';

/** The Kaalchakra core: every entry with what the views draw from, fetched by the client instead of being inlined in the page. Shared by every language. */
export const KC_ITEMS_URL = '/data/kaalchakra.json';

/**
 * The static wheel's marks (src/components/kaalchakra/wheelMarks.ts), an SVG document the home page's wheel draws with
 * <use> instead of inlining every mark in its HTML and RSC payload. Shared by every language: marks carry no text.
 */
export const KC_WHEEL_MARKS_URL = '/data/kaalchakra-wheel.svg';

/** Directory of a language's files: /data for English, /data/<code> for every other language. */
function dataDir(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? '/data' : `/data/${locale}`;
}

/** Directory of the per-entry text files, read when the panel opens an entry. A translation holds only its translated entries. */
export function kcEntryDir(locale: Locale = DEFAULT_LOCALE): string {
  return `${dataDir(locale)}/kaalchakra`;
}

/** The text the Kaalchakra filter matches besides names, read when the filter is used: one whole file per language. */
export function kcSearchUrl(locale: Locale = DEFAULT_LOCALE): string {
  return `${dataDir(locale)}/kaalchakra-search.json`;
}

/**
 * The names a translation gives its translated entries, loaded with the core. English has none: its names are in the core.
 */
export function kcNamesUrl(locale: Locale): string | undefined {
  return locale === DEFAULT_LOCALE ? undefined : `${dataDir(locale)}/kaalchakra-names.json`;
}

/** One entry's text file. Entity ids are lower-case letters, digits, dashes and one dot, all safe in a path. */
export function kcEntryTextUrl(id: string, locale: Locale = DEFAULT_LOCALE): string {
  return `${kcEntryDir(locale)}/${id}.json`;
}

/** The English files, under the names they have always had. */
export const KC_ENTRY_DIR = kcEntryDir();
export const KC_SEARCH_URL = kcSearchUrl();

/**
 * A hub's laid-out family tree (src/lib/epics/tree.ts) as JSON, beside the page that draws it: `all` for the combined
 * tree, else the house's slug. Shared by every language: the layout and the bonds carry ids, not names.
 */
export function treeDataUrl(hub: string, tree: string): string {
  return `/data/trees/${hub}/${tree}.json`;
}
