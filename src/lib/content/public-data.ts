/**
 * URLs of the static files scripts/build-content.ts writes into public/ (run by `npm run build` and predev).
 * A plain module, so server components can import the values: a constant exported from a 'use client' file would arrive as a client reference.
 */

import { DEFAULT_LOCALE, type Locale } from '../../i18n/locales';

/**
 * Every Kaalchakra item in one language, fetched by the client instead of being inlined in the page.
 * English keeps its original file name; every other language has its own file beside it.
 */
export function kcItemsUrl(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? '/data/kaalchakra.json' : `/data/kaalchakra.${locale}.json`;
}

/** The English items file. */
export const KC_ITEMS_URL = kcItemsUrl(DEFAULT_LOCALE);
