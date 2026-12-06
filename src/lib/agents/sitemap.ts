/**
 * sitemap.xml (sitemaps.org protocol 0.9), written as static files by scripts/build-agent-files.ts.
 *
 * One <urlset> while the site fits the protocol's limits (50,000 URLs and 50 MB uncompressed per file); beyond them,
 * sitemap.xml becomes a <sitemapindex> of /sitemaps/<n>.xml files.
 *
 * Languages: LOCALES lists the languages every page is published in. With one language no alternates are written;
 * when a translation is added to LOCALES, every <url> gains an xhtml:link alternate per language plus x-default
 * (Google's localized-versions format), with no other change here.
 */

import { SITE_URL } from '../content/site-url';

export interface Locale {
  /** BCP 47 tag written as hreflang. */
  hreflang: string;
  /** Path prefix of the language's pages, "" for the default language (served at the root). */
  prefix: string;
}

/** Languages of the site, the default first. A Hindi edition adds { hreflang: 'hi', prefix: '/hi' }. */
export const LOCALES: readonly Locale[] = [{ hreflang: 'en', prefix: '' }];

/** The same page in another language: the prefix before the path, and the home page as the bare prefix. */
export function localizedPath(locale: Locale, path: string): string {
  return locale.prefix ? (path === '/' ? locale.prefix : `${locale.prefix}${path}`) : path;
}

export interface SitemapEntry {
  /** Site-relative path in the default language. */
  path: string;
  /** ISO 8601 date-time of the page's last change, or null when unknown (left out). */
  lastModified: string | null;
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

/** One <url> element, one language version per locale. */
function urlElements(e: SitemapEntry, locales: readonly Locale[], site: string): string[] {
  const alternates =
    locales.length > 1
      ? [
          ...locales.map((l) => `    <xhtml:link rel="alternate" hreflang="${xml(l.hreflang)}" href="${xml(absolute(localizedPath(l, e.path), site))}"/>`),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${xml(absolute(localizedPath(locales[0], e.path), site))}"/>`,
        ]
      : [];
  return locales.map((l) =>
    [
      '  <url>',
      `    <loc>${xml(absolute(localizedPath(l, e.path), site))}</loc>`,
      ...alternates,
      ...(e.lastModified ? [`    <lastmod>${w3cDate(e.lastModified)}</lastmod>`] : []),
      '  </url>',
    ].join('\n'),
  );
}

function urlset(urls: string[], locales: readonly Locale[]): string {
  const ns = locales.length > 1 ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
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
  { locales = LOCALES, site = SITE_URL, limits = { maxUrls: SITEMAP_MAX_URLS, maxBytes: SITEMAP_MAX_BYTES } }: { locales?: readonly Locale[]; site?: string; limits?: SitemapLimits } = {},
): Record<string, string> {
  const overhead = Buffer.byteLength(urlset([], locales));
  const chunks: string[][] = [[]];
  let urls = 0;
  let bytes = overhead;
  for (const entry of entries) {
    const elements = urlElements(entry, locales, site);
    const size = elements.reduce((n, el) => n + Buffer.byteLength(el) + 1, 0);
    if (elements.length > limits.maxUrls || overhead + size > limits.maxBytes) throw new Error(`sitemap: ${entry.path} alone exceeds the sitemap limits`);
    if (urls + elements.length > limits.maxUrls || bytes + size > limits.maxBytes) {
      chunks.push([]);
      urls = 0;
      bytes = overhead;
    }
    chunks[chunks.length - 1].push(...elements);
    urls += elements.length;
    bytes += size;
  }
  if (chunks.length === 1) return { 'sitemap.xml': urlset(chunks[0], locales) };

  const files: Record<string, string> = {};
  const lastmods = chunkLastModified(entries, chunks.map((c) => c.length / locales.length));
  const index = chunks.map((chunk, i) => {
    const name = `${SITEMAP_CHUNK_DIR}/${i + 1}.xml`;
    files[name] = urlset(chunk, locales);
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
    const dates = entries.slice(start, start + n).map((e) => e.lastModified).filter((d): d is string => d !== null);
    start += n;
    return dates.length ? dates.reduce((a, b) => (b > a ? b : a)) : null;
  });
}
