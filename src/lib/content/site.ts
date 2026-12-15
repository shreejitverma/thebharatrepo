/** Site-wide data helpers for server components. */

import { loadContentOrThrow, type ContentGraph } from './load';
import { buildKaalchakraIndex, drawnItems, entryItems, type KcItem } from './kaalchakra';
import { buildCitationIndex, type CitedBy } from './references';
import { localizeGraph, type LocalizedGraph } from './translations';
import { DEFAULT_LOCALE, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';

import { REPO_URL } from './site-url';
export { SITE_URL, REPO_URL } from './site-url';

/**
 * One value per language, derived from the loaded content and kept until the content is loaded again. In
 * production that is once; in development the loader re-reads the files as they change (see loadContent), and
 * everything derived here follows, so content edits show without a restart.
 */
function perLocale<T>(build: (locale: Locale) => T): (locale?: Locale) => T {
  const cache = new Map<Locale, T>();
  let from: ContentGraph | undefined;
  return (locale = DEFAULT_LOCALE) => {
    const content = loadContentOrThrow();
    if (content !== from) {
      cache.clear();
      from = content;
    }
    let value = cache.get(locale);
    if (value === undefined) cache.set(locale, (value = build(locale)));
    return value;
  };
}

/**
 * The content graph as a language reads it: translated text where a usable translation exists, English
 * otherwise (see translations.ts). Without a locale, the English source graph.
 */
export const getGraph: (locale?: Locale) => LocalizedGraph = perLocale((locale) => localizeGraph(loadContentOrThrow(), locale));

const fullIndex: (locale?: Locale) => KcItem[] = perLocale((locale) => buildKaalchakraIndex(getGraph(locale), (path) => localePath(locale, path)));

/** The entities of the Kaalchakra index in a language, each item linking to its page in that language. */
export const getIndex: (locale?: Locale) => KcItem[] = perLocale((locale) => entryItems(fullIndex(locale)));

/** What the Kaalchakra draws a mark for in a language: every wheel cluster as one item, and every entity outside a cluster. */
export const getDrawnIndex: (locale?: Locale) => KcItem[] = perLocale((locale) => drawnItems(fullIndex(locale)));

/** Source id -> every entity, article, correction, quiz and published debate that cites it. */
export const getCitationIndex: (locale?: Locale) => Map<string, CitedBy> = perLocale((locale) => buildCitationIndex(getGraph(locale)));

/**
 * The languages in which a record's content exists: English, and every language with a usable translation
 * of it. A page shown in the English fallback is not one of them. Used for hreflang, so the English page
 * and each translated page name the same set.
 */
export function translatedLocales(key: string): Locale[] {
  return LOCALE_CODES.filter((locale) => getGraph(locale).state(key) !== 'fallback');
}

export function issueUrl(title: string, body: string): string {
  const p = new URLSearchParams({ title, body, labels: 'content' });
  return `${REPO_URL}/issues/new?${p.toString()}`;
}
