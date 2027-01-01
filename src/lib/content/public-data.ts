/**
 * URLs of the static files scripts/build-content.ts writes into public/ (run by `npm run build` and predev).
 * A plain module, so server components can import the values: a constant exported from a 'use client' file would arrive as a client reference.
 * The files and their encoding are described in kaalchakra-files.ts.
 *
 * Every other language shares the core and has its own files under /<code>/data/: the names of its translated entries,
 * their entry text, and the filter's text. They are under the language's prefix, like its pages, so that a language served
 * by a Worker of its own brings them along (`languageWorkers` in src/lib/hosting/switches.ts).
 */

import { DEFAULT_LOCALE, localePath, type Locale } from '../../i18n/locales';
import { packOf } from '../hash';

/** The Kaalchakra core: every entry with what the views draw from, fetched by the client instead of being inlined in the page. Shared by every language. */
export const KC_ITEMS_URL = '/data/kaalchakra.json';

/**
 * The static wheel's marks (src/components/kaalchakra/wheelMarks.ts), an SVG document the home page's wheel draws with
 * <use> instead of inlining every mark in its HTML and RSC payload. Shared by every language: marks carry no text.
 */
export const KC_WHEEL_MARKS_URL = '/data/kaalchakra-wheel.svg';

/** Directory of a language's files: /data for English, /<code>/data for every other language. */
function dataDir(locale: Locale): string {
  return localePath(locale, '/data');
}

/**
 * Files the entry texts of a language are packed in. One file an entry was two files a record, of the 100,000 a deployment may have. In 512 packs an
 * opened entry brings about 6 others at 3,400 entries and 19 at 10,000, 3 to 9 KB compressed: 15 to 45 ms more on slow 4G.
 */
export const KC_ENTRY_PACKS = 512;

/** Directory of the packed entry texts, read when the panel opens an entry. A translation holds only its translated entries. */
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

/** The pack that holds one entry's text. */
export function kcEntryPackUrl(id: string, locale: Locale = DEFAULT_LOCALE): string {
  return `${kcEntryDir(locale)}/${packOf(id, KC_ENTRY_PACKS)}.json`;
}

/** The English files, under the names they have always had. */
export const KC_ENTRY_DIR = kcEntryDir();
export const KC_SEARCH_URL = kcSearchUrl();
