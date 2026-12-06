/**
 * sitemap.xml (sitemaps.org protocol 0.9), written as static files by scripts/build-agent-files.ts.
 *
 * One <urlset> while the site fits the protocol's limits (50,000 URLs and 50 MB uncompressed per file); beyond them,
 * sitemap.xml becomes a <sitemapindex> of /sitemaps/<n>.xml files.
 *
 * Languages: LOCALES holds the site's languages (derived from src/i18n/locales.ts, the default first). Each entry
 * lists the languages its page is published in (src/lib/agents/pages.ts): one <url> per language, and when there is
 * more than one, every one of them carries an xhtml:link alternate per language plus x-default, the default
 * language's URL (Google's localized-versions format), matching the page's own hreflang links. A language a page
 * is not published in (its URL shows the English fallback, canonical to the English page) gets no <url> and no
 * alternate.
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

export interface SitemapVersion {
  locale: Pick<Locale, 'hreflang' | 'prefix'>;
  /** ISO 8601 date-time of this language version's last change, or null when unknown (left out). */
  lastModified: string | null;
}

export interface SitemapEntry {
  /** Site-relative path in the default language. */
  path: string;
  /** The page in each language it is published in, the default language first (its URL is x-default). */
  versions: readonly SitemapVersion[];
}

export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_MAX_BYTES = 50 * 1024 * 1024;
/** Directory of the numbered sitemaps when sitemap.xml is an index. */
export const SITEMAP_CHUNK_DIR = 'sitemaps';

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** W3C datetime without milliseconds, as most validators show it. */
function w3cDate(iso: string): string {
  return iso.replace(/\.\d{3}Z$/, 'Z');
}

function absolute(path: string, site: string): string {
  return path === '/' ? `${site}/` : `${site}${path}`;
}

/** One <url> element per language version of a page. */
function urlElements(e: SitemapEntry, site: string): string[] {
  if (!e.versions.length) throw new Error(`sitemap: ${e.path} has no language version`);
  const url = (l: SitemapVersion['locale']) => xml(absolute(localizedPath(l, e.path), site));
  const alternates =
    e.versions.length > 1
      ? [
          ...e.versions.map((v) => `    <xhtml:link rel="alternate" hreflang="${xml(v.locale.hreflang)}" href="${url(v.locale)}"/>`),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${url(e.versions[0].locale)}"/>`,
        ]
      : [];
  return e.versions.map((v) =>
    ['  <url>', `    <loc>${url(v.locale)}</loc>`, ...alternates, ...(v.lastModified ? [`    <lastmod>${w3cDate(v.lastModified)}</lastmod>`] : []), '  </url>'].join('\n'),
  );
}

function urlset(urls: string[], multilingual: boolean): string {
  const ns = multilingual ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.map((u) => `${u}\n`).join('')}</urlset>\n`;
}

export interface SitemapLimits {
  maxUrls: number;
  maxBytes: number;
}

/**
 * The sitemap files, keyed by their path under public/: { "sitemap.xml": ... } while the site fits one file, else
 * the index and its numbered parts. Pages are never split across files, so all language versions of one page sit
 * together. Throws if a single page cannot fit within the limits.
 */
export function buildSitemaps(
  entries: readonly SitemapEntry[],
  { site = SITE_URL, limits = { maxUrls: SITEMAP_MAX_URLS, maxBytes: SITEMAP_MAX_BYTES } }: { site?: string; limits?: SitemapLimits } = {},
): Record<string, string> {
  const multilingual = entries.some((e) => e.versions.length > 1);
  const overhead = Buffer.byteLength(urlset([], multilingual));
  const chunks: string[][] = [[]];
  const pagesPerChunk = [0];
  let urls = 0;
  let bytes = overhead;
  for (const entry of entries) {
    const elements = urlElements(entry, site);
    const size = elements.reduce((n, el) => n + Buffer.byteLength(el) + 1, 0);
    if (elements.length > limits.maxUrls || overhead + size > limits.maxBytes) throw new Error(`sitemap: ${entry.path} alone exceeds the sitemap limits`);
    if (urls + elements.length > limits.maxUrls || bytes + size > limits.maxBytes) {
      chunks.push([]);
      pagesPerChunk.push(0);
      urls = 0;
      bytes = overhead;
    }
    chunks[chunks.length - 1].push(...elements);
    pagesPerChunk[pagesPerChunk.length - 1] += 1;
    urls += elements.length;
    bytes += size;
  }
  if (chunks.length === 1) return { 'sitemap.xml': urlset(chunks[0], multilingual) };

  const files: Record<string, string> = {};
  const lastmods = chunkLastModified(entries, pagesPerChunk);
  const index = chunks.map((chunk, i) => {
    const name = `${SITEMAP_CHUNK_DIR}/${i + 1}.xml`;
    files[name] = urlset(chunk, multilingual);
    return ['  <sitemap>', `    <loc>${xml(`${site}/${name}`)}</loc>`, ...(lastmods[i] ? [`    <lastmod>${w3cDate(lastmods[i]!)}</lastmod>`] : []), '  </sitemap>'].join('\n');
  });
  return {
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${index.map((s) => `${s}\n`).join('')}</sitemapindex>\n`,
    ...files,
  };
}

/** The latest last-modified date of each chunk's pages, given how many pages each chunk holds. */
function chunkLastModified(entries: readonly SitemapEntry[], pagesPerChunk: number[]): (string | null)[] {
  let start = 0;
  return pagesPerChunk.map((n) => {
    const dates = entries
      .slice(start, start + n)
      .flatMap((e) => e.versions.map((v) => v.lastModified))
      .filter((d): d is string => d !== null);
    start += n;
    return dates.length ? dates.reduce((a, b) => (b > a ? b : a)) : null;
  });
}
