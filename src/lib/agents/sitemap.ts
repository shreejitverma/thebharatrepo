/**
 * The sitemaps (sitemaps.org protocol 0.9), written as static files by scripts/build-agent-files.ts.
 *
 * /sitemap.xml is always a <sitemapindex>. Its children sit under /sitemaps/, one per section and language
 * (SITEMAP_SECTIONS: archive-en.xml, archive-hi.xml, articles-en.xml, articles-hi.xml, sources-en.xml), so Search
 * Console reports coverage per section and a crawler refetches only the section that changed. A child that would pass
 * the protocol's limits (50,000 URLs and 50 MB uncompressed per file) continues in <section>-<code>-2.xml and so on.
 * A section and language with no URL has no file.
 *
 * What is listed: only what the caller passes, which is the pages a search engine may index in the languages it may
 * index them in (PublicPage.indexable in src/lib/agents/pages.ts). This module adds one guard of its own: a path
 * with a query string or a fragment is never a canonical URL, so it is refused.
 *
 * Languages: LOCALES holds the site's languages (derived from src/i18n/locales.ts, the default first). Each entry
 * lists the languages its page is indexable in: one <url> per language, each in its own language's file, and when
 * there is more than one, every one of them carries an xhtml:link alternate per language plus x-default, the default
 * language's URL (Google's localized-versions format). The set is the same on every version, so it is reciprocal by
 * construction, and it matches the page's own hreflang links. A page in one language carries no alternate.
 *
 * <lastmod> is the date the caller gives for a language version, which is never the build time
 * (sitemapLastModified in src/lib/agents/pages.ts), and is left out when the date is unknown. A child's <lastmod> in
 * the index is the latest among its URLs.
 */

import { SITE_URL } from '../content/site-url';
import { DEFAULT_LOCALE, LOCALES as LANGUAGES, LOCALE_CODES, localePath, type Locale as Code } from '../../i18n/locales';

export interface Locale {
  /** Code of the language in src/i18n/locales.ts. */
  code: Code;
  /** BCP 47 tag written as hreflang. */
  hreflang: string;
  /** Path prefix of the language's pages, "" for the default language (served at the root). */
  prefix: string;
}

/** Languages of the site, the default first: [{ hreflang: 'en', prefix: '' }, { hreflang: 'hi', prefix: '/hi' }]. */
export const LOCALES: readonly Locale[] = [DEFAULT_LOCALE, ...LOCALE_CODES.filter((c) => c !== DEFAULT_LOCALE)].map((code) => ({
  code,
  hreflang: LANGUAGES[code].htmlLang,
  prefix: localePath(code, '/') === '/' ? '' : localePath(code, '/'),
}));

/** The same page in another language: the prefix before the path, and the home page as the bare prefix. */
export function localizedPath(locale: Pick<Locale, 'prefix'>, path: string): string {
  return locale.prefix ? (path === '/' ? locale.prefix : `${locale.prefix}${path}`) : path;
}

/**
 * The sections, in the order the index lists them:
 * - archive: the archive index, the listing pages of each record type and of each kind, and every record page;
 * - articles: the home page, the Kaalchakra, every category and its articles, the learning paths, the debates and the
 *   other site pages (methodology, the corrections log by day, the open data page, the bibliography and its lists);
 * - sources: the source record pages.
 */
export const SITEMAP_SECTIONS = ['archive', 'articles', 'sources'] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];

/** The section of a page, from its path in the default language. */
export function sitemapSection(path: string): SitemapSection {
  if (path === '/archive' || path.startsWith('/archive/')) return 'archive';
  if (/^\/sources\/[^/]+$/.test(path)) return 'sources';
  return 'articles';
}

export interface SitemapVersion {
  locale: Locale;
  /** W3C date or date-time (ISO 8601) of this language version's last change, or null when unknown (left out). */
  lastModified: string | null;
}

export interface SitemapEntry {
  /** Site-relative path in the default language. */
  path: string;
  /** The page in each language it is indexable in, the default language first when present (its URL is x-default). */
  versions: readonly SitemapVersion[];
}

export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_MAX_BYTES = 50 * 1024 * 1024;
/** Directory of the child sitemaps. */
export const SITEMAP_CHUNK_DIR = 'sitemaps';
export const SITEMAP_INDEX = 'sitemap.xml';

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** W3C datetime without milliseconds, as most validators show it. A date alone is written as it is. */
function w3cDate(iso: string): string {
  return iso.replace(/\.\d{3}Z$/, 'Z');
}

function absolute(path: string, site: string): string {
  return path === '/' ? `${site}/` : `${site}${path}`;
}

/** The later of two W3C dates. A date alone sorts before any time of that day, which is the order wanted. */
function later(a: string | null, b: string | null): string | null {
  if (a === null || b === null) return a ?? b;
  return b > a ? b : a;
}

interface UrlElement {
  text: string;
  lastModified: string | null;
  alternates: boolean;
}

/** One <url> element per language version of a page, keyed by the language's code. */
function urlElements(e: SitemapEntry, site: string): [Code, UrlElement][] {
  if (!e.versions.length) throw new Error(`sitemap: ${e.path} has no language version`);
  if (/[?#]/.test(e.path)) throw new Error(`sitemap: ${e.path} has a query string or a fragment, so it is not a canonical URL`);
  if (new Set(e.versions.map((v) => v.locale.code)).size !== e.versions.length) throw new Error(`sitemap: ${e.path} lists a language twice`);
  const url = (l: Locale) => xml(absolute(localizedPath(l, e.path), site));
  // x-default is the default language's page; a page not indexable in the default language has no x-default.
  const fallback = e.versions.find((v) => v.locale.code === DEFAULT_LOCALE);
  const alternates =
    e.versions.length > 1
      ? [
          ...e.versions.map((v) => `    <xhtml:link rel="alternate" hreflang="${xml(v.locale.hreflang)}" href="${url(v.locale)}"/>`),
          ...(fallback ? [`    <xhtml:link rel="alternate" hreflang="x-default" href="${url(fallback.locale)}"/>`] : []),
        ]
      : [];
  return e.versions.map((v) => [
    v.locale.code,
    {
      text: ['  <url>', `    <loc>${url(v.locale)}</loc>`, ...alternates, ...(v.lastModified ? [`    <lastmod>${w3cDate(v.lastModified)}</lastmod>`] : []), '  </url>'].join('\n'),
      lastModified: v.lastModified,
      alternates: alternates.length > 0,
    },
  ]);
}

function urlset(urls: readonly string[], multilingual: boolean): string {
  const ns = multilingual ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.map((u) => `${u}\n`).join('')}</urlset>\n`;
}

export interface SitemapLimits {
  maxUrls: number;
  maxBytes: number;
}

/** File name of a child sitemap under public/: sitemaps/archive-en.xml, then sitemaps/archive-en-2.xml and so on. */
export function sitemapChildName(section: SitemapSection, code: Code, part = 1): string {
  return `${SITEMAP_CHUNK_DIR}/${section}-${code}${part > 1 ? `-${part}` : ''}.xml`;
}

/**
 * The sitemap files, keyed by their path under public/: the index at "sitemap.xml" and each child at
 * "sitemaps/<section>-<code>.xml", in the order the index names them (sections in SITEMAP_SECTIONS order, languages
 * as the entries list them, the default first). URLs keep the order of `entries` within a child. Throws on an entry
 * that cannot be listed (no language, a query string, one <url> over the byte limit).
 */
export function buildSitemaps(
  entries: readonly SitemapEntry[],
  { site = SITE_URL, limits = { maxUrls: SITEMAP_MAX_URLS, maxBytes: SITEMAP_MAX_BYTES } }: { site?: string; limits?: SitemapLimits } = {},
): Record<string, string> {
  const groups = new Map<string, { section: SitemapSection; code: Code; urls: UrlElement[] }>();
  for (const entry of entries) {
    const section = sitemapSection(entry.path);
    for (const [code, element] of urlElements(entry, site)) {
      const key = `${section} ${code}`;
      const group = groups.get(key) ?? { section, code, urls: [] };
      groups.set(key, group);
      group.urls.push(element);
    }
  }
  const order = LOCALES.map((l) => l.code);
  const sorted = [...groups.values()].sort((a, b) => SITEMAP_SECTIONS.indexOf(a.section) - SITEMAP_SECTIONS.indexOf(b.section) || order.indexOf(a.code) - order.indexOf(b.code));

  const files: Record<string, string> = {};
  const index: string[] = [];
  for (const { section, code, urls } of sorted) {
    const multilingual = urls.some((u) => u.alternates);
    const overhead = Buffer.byteLength(urlset([], multilingual));
    const parts: UrlElement[][] = [[]];
    let bytes = overhead;
    for (const u of urls) {
      const size = Buffer.byteLength(u.text) + 1;
      if (limits.maxUrls < 1 || overhead + size > limits.maxBytes) throw new Error(`sitemap: one URL of ${section}-${code} alone exceeds the sitemap limits`);
      if (parts[parts.length - 1].length + 1 > limits.maxUrls || bytes + size > limits.maxBytes) {
        parts.push([]);
        bytes = overhead;
      }
      parts[parts.length - 1].push(u);
      bytes += size;
    }
    parts.forEach((part, i) => {
      const name = sitemapChildName(section, code, i + 1);
      files[name] = urlset(part.map((u) => u.text), multilingual);
      const lastModified = part.reduce<string | null>((latest, u) => later(latest, u.lastModified), null);
      index.push(['  <sitemap>', `    <loc>${xml(`${site}/${name}`)}</loc>`, ...(lastModified ? [`    <lastmod>${w3cDate(lastModified)}</lastmod>`] : []), '  </sitemap>'].join('\n'));
    });
  }
  return {
    [SITEMAP_INDEX]: `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${index.map((s) => `${s}\n`).join('')}</sitemapindex>\n`,
    ...files,
  };
}

/** How many URLs each file of buildSitemaps lists (the index: how many children), for the build's report. */
export function sitemapCounts(files: Readonly<Record<string, string>>): Record<string, number> {
  return Object.fromEntries(Object.entries(files).map(([name, text]) => [name, (text.match(/<loc>/g) ?? []).length]));
}
