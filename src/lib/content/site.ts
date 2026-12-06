/** Site-wide data helpers for server components. */

import { loadContentOrThrow } from './load';
import { buildKaalchakraIndex, type KcItem } from './kaalchakra';
import { buildCitationIndex, type CitedBy } from './references';
import { localizeGraph, type LocalizedGraph } from './translations';
import { DEFAULT_LOCALE, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';

import { REPO_URL } from './site-url';
export { SITE_URL, REPO_URL } from './site-url';

const dev = () => process.env.NODE_ENV === 'development';

/** One value per language, rebuilt on every call in development so content edits show without a restart. */
function perLocale<T>(build: (locale: Locale) => T): (locale?: Locale) => T {
  const cache = new Map<Locale, T>();
  return (locale = DEFAULT_LOCALE) => {
    let value = cache.get(locale);
    if (value === undefined || dev()) cache.set(locale, (value = build(locale)));
    return value;
  };
}

/**
 * The content graph as a language reads it: translated text where a usable translation exists, English
 * otherwise (see translations.ts). Without a locale, the English source graph.
 */
export const getGraph: (locale?: Locale) => LocalizedGraph = perLocale((locale) => localizeGraph(loadContentOrThrow(), locale));

/** The Kaalchakra index in a language, each item linking to its page in that language. */
export const getIndex: (locale?: Locale) => KcItem[] = perLocale((locale) => buildKaalchakraIndex(getGraph(locale), (path) => localePath(locale, path)));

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
