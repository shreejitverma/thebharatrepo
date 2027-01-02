/**
 * The site's languages. Client-safe: no node APIs and no message catalogues.
 *
 * Adding a language is a data change: one entry here, one directory of message files
 * (src/i18n/messages/<code>/, registered in src/i18n/messages.ts) and, for content, one directory of
 * translation files (content/i18n/<code>/). No route, component or build script names a locale.
 * See docs/i18n.md.
 */

export interface LocaleDefinition {
  /** The language's own name, shown in the language switcher. */
  name: string;
  /** BCP 47 tag for <html lang>, hreflang and Pagefind's per-language index. */
  htmlLang: string;
  dir: 'ltr' | 'rtl';
  /** ISO 15924 code of the script the language is written in; the stylesheet gives non-Latin scripts more leading. */
  script: string;
  /** Open Graph locale. */
  ogLocale: string;
  /**
   * Font files (public/fonts/v1/<name>.woff2) preloaded on every page in this language: the subsets its
   * above-the-fold text needs. Every other subset but IAST_FONT loads on demand through its unicode-range.
   */
  preloadFonts: readonly string[];
}

export const LOCALES = {
  en: {
    name: 'English',
    htmlLang: 'en',
    dir: 'ltr',
    script: 'Latn',
    ogLocale: 'en_IN',
    preloadFonts: ['tiro-devanagari-hindi-normal-latin', 'noto-serif-normal-latin', 'noto-sans-normal-latin'],
  },
  hi: {
    name: 'हिंदी',
    htmlLang: 'hi',
    dir: 'ltr',
    script: 'Deva',
    ogLocale: 'hi_IN',
    // Devanagari for headings and interface text, plus the latin interface subset for digits and punctuation.
    preloadFonts: ['tiro-devanagari-hindi-normal-devanagari', 'noto-sans-normal-devanagari', 'noto-sans-normal-latin'],
  },
} as const satisfies Record<string, LocaleDefinition>;

export type Locale = keyof typeof LOCALES;

/**
 * The interface face's transliteration letters (IAST). No language needs them above the fold, so no page preloads them but
 * one too large to be laid out again when they arrive (TreeView.tsx).
 */
export const IAST_FONT = 'noto-sans-normal-latin-ext-iast-0eb81de2';

/** The source language: its pages keep the unprefixed URLs, and every other language falls back to it. */
export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_CODES = Object.keys(LOCALES) as Locale[];

/**
 * Whether a page in `page` sets text in `script` in its web fonts: its own script, and Latin, which every language
 * preloads (preloadFonts) and src/app/globals.css names in every stack. Any other script there has no web face of
 * its own, so text in it (another language's name in the language switcher) is set in a system face instead of
 * fetching that script's subset for a word.
 */
export function pageHasFontsFor(page: Locale, script: string): boolean {
  return script === 'Latn' || script === LOCALES[page].script;
}

export function isLocale(value: string): value is Locale {
  return Object.prototype.hasOwnProperty.call(LOCALES, value);
}

/**
 * Splits a pathname into its locale and the locale-free path. English pages are served both at their
 * public unprefixed URL and, internally, under /en (next.config.ts rewrites one to the other), so
 * "/history", "/en/history" and "/hi/history" all have the path "/history". Client components must compare
 * paths through this function: during prerendering usePathname() returns the internal "/en/..." form and in
 * the browser the public one.
 */
export function splitLocale(pathname: string): { locale: Locale; path: string } {
  const [, first = '', ...rest] = pathname.split('/');
  if (isLocale(first)) return { locale: first, path: `/${rest.join('/')}` };
  return { locale: DEFAULT_LOCALE, path: pathname || '/' };
}

/**
 * The public URL of a site path in a locale: unchanged for English, prefixed for every other language
 * ("/archive" -> "/hi/archive", "/" -> "/hi"). Query strings and fragments are kept. A fragment-only or
 * external href is returned unchanged.
 */
export function localePath(locale: Locale, href: string): string {
  if (locale === DEFAULT_LOCALE || !href.startsWith('/') || href.startsWith('//')) return href;
  return href === '/' || href.startsWith('/?') || href.startsWith('/#') ? `/${locale}${href.slice(1)}` : `/${locale}${href}`;
}
