/**
 * Locale helpers for pages and layouts (server only: it pulls in the whole message catalogue).
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, isLocale, localePath, type Locale } from './locales';
import { getMessages, timeFormat, type Messages } from './messages';
import type { TimeFormat } from '../lib/time';

/** What a page needs to render in one language. */
export interface PageI18n {
  locale: Locale;
  /** The message catalogue in this language. */
  t: Messages;
  /** Date formatting in this language, for formatRange and friends. */
  tf: TimeFormat;
  /** The public URL of a site path in this language. */
  href: (path: string) => string;
}

export function i18n(locale: Locale): PageI18n {
  return { locale, t: getMessages(locale), tf: timeFormat(locale), href: (path) => localePath(locale, path) };
}

/** Resolves the [lang] route parameter; an unknown language is a 404. */
export async function pageI18n(params: Promise<{ lang: string }>): Promise<PageI18n> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return i18n(lang);
}

/** As pageI18n, for generateMetadata, where notFound() must not run: an unknown language falls back to English. */
export async function metadataI18n(params: Promise<{ lang: string }>): Promise<PageI18n> {
  const { lang } = await params;
  return i18n(isLocale(lang) ? lang : DEFAULT_LOCALE);
}

/** One static param per language, for generateStaticParams. */
export function localeParams(): { lang: Locale }[] {
  return LOCALE_CODES.map((lang) => ({ lang }));
}

/** Crosses every language with a route's own static params. */
export function withLocales<T extends object>(params: readonly T[]): (T & { lang: Locale })[] {
  return LOCALE_CODES.flatMap((lang) => params.map((p) => ({ ...p, lang })));
}

/**
 * Canonical URL and hreflang alternates for a page at the locale-free `path`.
 *
 * `translated` lists the languages in which the page's content exists; the default is every language, which
 * is right for pages that are interface text only. A content page shown in the English fallback is not a
 * translation: it is left out of the hreflang set and its canonical URL is the English page, so search engines
 * never index the same English text twice.
 */
export function alternates(locale: Locale, path: string, translated: readonly Locale[] = LOCALE_CODES): NonNullable<Metadata['alternates']> {
  const real = translated.includes(DEFAULT_LOCALE) ? translated : [DEFAULT_LOCALE, ...translated];
  const languages: Record<string, string> = Object.fromEntries(real.map((l) => [LOCALES[l].htmlLang, localePath(l, path)]));
  languages['x-default'] = localePath(DEFAULT_LOCALE, path);
  return { canonical: localePath(real.includes(locale) ? locale : DEFAULT_LOCALE, path), languages };
}
