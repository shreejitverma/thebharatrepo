/**
 * The indexing checks of a built site (scripts/seo-verify.ts, run by scripts/build-cloudflare.ts on the static
 * export): what the sitemaps, the canonical URLs and the hreflang alternates of the built pages say together. Any
 * problem fails the build, so none of these can reach a search engine:
 *
 * Sitemaps
 * - /sitemap.xml is a <sitemapindex>; every child it names exists, and no sitemap file exists that it does not name;
 *   a child holds at most 50,000 URLs and 50 MB.
 * - Every URL listed is a built page that is indexable (no `noindex`) and its own canonical URL, with no query string
 *   or fragment; it is not a printable pack, a Markdown rendition or the source of a redirect; no URL is listed twice.
 * - A <lastmod> is a W3C date or date-time.
 * - xhtml:link alternates: the set names the URL itself, every URL it names is listed with the same set (reciprocal),
 *   x-default is the default language's URL, and the set is the page's own hreflang set.
 *
 * Canonical URLs
 * - No page has more than one. An indexable page has exactly one; a `noindex` page may have none.
 * - A canonical URL is a built page that is its own canonical URL (no chains), and it is never another page that is
 *   `noindex`. A `noindex` page may name itself.
 *
 * hreflang
 * - A `noindex` page has none, and no page names a `noindex` page or a page that was not built.
 * - Reciprocal: every page named carries the same set. x-default is the default language's URL, which the set names.
 * - A page that is its own canonical URL is in its own set.
 *
 * Pure functions of text, so they are tested on small documents (verify.test.ts).
 */

import { decodeEntities } from './audit';
import { detach } from './detach';

export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_MAX_BYTES = 50 * 1024 * 1024;

/** What a built page tells a search engine about its own indexing. */
export interface PageIndexing {
  /** Public URL of the page. */
  url: string;
  noindex: boolean;
  /** The href of every <link rel="canonical">, in document order. */
  canonicals: string[];
  /** Every <link rel="alternate" hreflang>, as [hreflang, href], in document order. */
  hreflang: [string, string][];
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'));
  return m ? decodeEntities(m[1]) : null;
}

export function readIndexing(url: string, html: string): PageIndexing {
  const links = [...html.matchAll(/<link\s[^>]*>/gi)].map((m) => m[0]);
  const robots = [...html.matchAll(/<meta\s[^>]*>/gi)].map((m) => m[0]).filter((m) => attr(m, 'name')?.toLowerCase() === 'robots');
  const hreflang: [string, string][] = [];
  for (const l of links) {
    if (attr(l, 'rel') !== 'alternate') continue;
    const lang = attr(l, 'hreflang');
    const href = attr(l, 'href');
    if (lang && href) hreflang.push([lang, href]);
  }
  return detach({
    url,
    noindex: robots.some((m) => /noindex/i.test(attr(m, 'content') ?? '')),
    canonicals: links.filter((l) => attr(l, 'rel') === 'canonical').map((l) => attr(l, 'href') ?? ''),
    hreflang,
  });
}

export interface SitemapUrl {
  loc: string;
  lastmod: string | null;
  /** The xhtml:link alternates of the <url>, as [hreflang, href]. */
  alternates: [string, string][];
}

export interface ParsedSitemap {
  kind: 'index' | 'urlset' | 'unknown';
  /** The <loc> of every child (an index) or the URLs listed (a urlset). */
  urls: SitemapUrl[];
}

export function parseSitemap(xml: string): ParsedSitemap {
  const kind = /<sitemapindex[\s>]/.test(xml) ? 'index' : /<urlset[\s>]/.test(xml) ? 'urlset' : 'unknown';
  const urls = [...xml.matchAll(kind === 'index' ? /<sitemap>([\s\S]*?)<\/sitemap>/g : /<url>([\s\S]*?)<\/url>/g)].map(([, body]) => ({
    loc: decodeEntities(body.match(/<loc>([^<]*)<\/loc>/)?.[1] ?? ''),
    lastmod: body.match(/<lastmod>([^<]*)<\/lastmod>/)?.[1] ?? null,
    alternates: [...body.matchAll(/<xhtml:link\s[^>]*>/g)].flatMap(([tag]) => {
      const lang = attr(tag, 'hreflang');
      const href = attr(tag, 'href');
      return attr(tag, 'rel') === 'alternate' && lang && href ? [[lang, href] as [string, string]] : [];
    }),
  }));
  return { kind, urls };
}

/**
 * The redirect sources of a Cloudflare `_redirects` file and of the Worker's `pathRedirects`, as a test of a site
 * path. A source with a splat (an asterisk, as in the rule that sends every /en/ path to its unprefixed form) matches
 * any non-empty text in its place; every other source matches exactly.
 */
export function redirectMatcher(redirectsFile: string, workerRedirects: Readonly<Record<string, string>> = {}): (path: string) => boolean {
  const exact = new Set(Object.keys(workerRedirects));
  const patterns: RegExp[] = [];
  for (const line of redirectsFile.split('\n')) {
    const [from] = line.trim().split(/\s+/);
    if (!from || from.startsWith('#')) continue;
    if (from.includes('*')) patterns.push(new RegExp(`^${from.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`));
    else exact.add(from);
  }
  return (path) => exact.has(path) || patterns.some((p) => p.test(path));
}

export interface IndexingProblem {
  /** The sitemap file or page URL the problem is in. */
  where: string;
  problem: string;
}

export interface IndexingInput {
  /** Origin of the public site, as the sitemaps and canonical URLs write it: https://www.example.com. */
  site: string;
  /** hreflang of the default language, which x-default must equal. */
  defaultHreflang: string;
  pages: readonly PageIndexing[];
  /** Every sitemap file of the build, by its site path ("/sitemap.xml", "/sitemaps/archive-en.xml"), with its text. */
  sitemaps: ReadonlyMap<string, string>;
  /** Whether a site path is the source of a redirect (redirectMatcher). */
  redirects: (path: string) => boolean;
}

export interface IndexingReport {
  problems: IndexingProblem[];
  pages: number;
  /** Pages with no `noindex` that are their own canonical URL. */
  indexable: number;
  noindex: number;
  /** URLs listed per child sitemap, by its site path. */
  sitemapUrls: Record<string, number>;
}

const INDEX_PATH = '/sitemap.xml';
const W3C_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;

function sameSet(a: readonly [string, string][], b: readonly [string, string][]): boolean {
  const key = (set: readonly [string, string][]) => set.map(([lang, href]) => `${lang} ${href}`).sort().join('\n');
  return key(a) === key(b);
}

/** Problems of one hreflang set, wherever it is written (a page's head or a sitemap <url>). */
function setProblems(set: readonly [string, string][], defaultHreflang: string): string[] {
  const problems: string[] = [];
  const langs = set.map(([lang]) => lang);
  const repeated = langs.find((lang, i) => langs.indexOf(lang) !== i);
  if (repeated) problems.push(`hreflang ${repeated} is given twice`);
  const xDefault = set.find(([lang]) => lang === 'x-default')?.[1];
  const fallback = set.find(([lang]) => lang === defaultHreflang)?.[1];
  if (!fallback) problems.push(`the hreflang set does not name the ${defaultHreflang} page`);
  if (!xDefault) problems.push('the hreflang set has no x-default');
  else if (fallback && xDefault !== fallback) problems.push(`hreflang x-default is ${xDefault}, not the ${defaultHreflang} page ${fallback}`);
  return problems;
}

export function verifyIndexing({ site, defaultHreflang, pages: built, sitemaps, redirects }: IndexingInput): IndexingReport {
  const problems: IndexingProblem[] = [];
  // The home page is one URL whether or not it is written with its slash (Next.js writes the canonical URL without).
  const home = (url: string) => (url === site ? `${site}/` : url);
  const homes = (set: readonly [string, string][]) => set.map(([lang, href]) => [lang, home(href)] as [string, string]);
  const pages = built.map((p) => ({ ...p, url: home(p.url), canonicals: p.canonicals.map(home), hreflang: homes(p.hreflang) }));
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  const selfCanonical = (p: PageIndexing) => p.canonicals.length === 1 && p.canonicals[0] === p.url;

  // Canonical URLs and hreflang of every page.
  for (const p of pages) {
    const err = (problem: string) => problems.push({ where: p.url, problem });
    if (p.canonicals.length > 1) err(`${p.canonicals.length} canonical URLs: ${p.canonicals.join(', ')}`);
    else if (!p.canonicals.length && !p.noindex) err('an indexable page with no canonical URL');
    for (const href of new Set(p.canonicals)) {
      if (href === p.url) continue;
      const target = byUrl.get(href);
      if (!target) err(`canonical URL ${href} is not a built page`);
      else if (target.noindex) err(`canonical URL ${href} is a noindex page`);
      else if (!selfCanonical(target)) err(`canonical URL ${href} is not its own canonical URL`);
    }
    if (!p.hreflang.length) continue;
    if (p.noindex) err('a noindex page with hreflang alternates');
    for (const problem of setProblems(p.hreflang, defaultHreflang)) err(problem);
    if (selfCanonical(p) && !p.hreflang.some(([, href]) => href === p.url)) err('the hreflang set does not name the page itself');
    for (const [lang, href] of p.hreflang) {
      if (lang === 'x-default' || href === p.url) continue;
      const target = byUrl.get(href);
      if (!target) err(`hreflang ${lang} names ${href}, which is not a built page`);
      else if (target.noindex) err(`hreflang ${lang} names ${href}, a noindex page`);
      else if (!sameSet(target.hreflang, p.hreflang)) err(`hreflang ${lang} names ${href}, which does not carry the same set back`);
    }
  }

  // The sitemap index and its children.
  const sitemapUrls: Record<string, number> = {};
  const listed = new Map<string, { file: string; url: SitemapUrl }>();
  const index = sitemaps.get(INDEX_PATH);
  if (index === undefined) problems.push({ where: INDEX_PATH, problem: 'the sitemap index is missing' });
  const parsedIndex = index === undefined ? null : parseSitemap(index);
  if (parsedIndex && parsedIndex.kind !== 'index') problems.push({ where: INDEX_PATH, problem: 'not a <sitemapindex>' });
  const named = new Set<string>();
  for (const child of parsedIndex?.kind === 'index' ? parsedIndex.urls : []) {
    const file = child.loc.startsWith(`${site}/`) ? child.loc.slice(site.length) : null;
    if (!file || /[?#]/.test(file)) {
      problems.push({ where: INDEX_PATH, problem: `child ${child.loc} is not a file of ${site}` });
      continue;
    }
    if (named.has(file)) problems.push({ where: INDEX_PATH, problem: `child ${file} is named twice` });
    named.add(file);
    if (child.lastmod !== null && !W3C_DATE.test(child.lastmod)) problems.push({ where: INDEX_PATH, problem: `child ${file} has the lastmod ${child.lastmod}, which is not a W3C date` });
    const text = sitemaps.get(file);
    if (text === undefined) {
      problems.push({ where: INDEX_PATH, problem: `child ${file} does not exist in the build` });
      continue;
    }
    const err = (problem: string) => problems.push({ where: file, problem });
    const parsed = parseSitemap(text);
    if (parsed.kind !== 'urlset') err('not a <urlset>');
    sitemapUrls[file] = parsed.urls.length;
    if (!parsed.urls.length) err('lists no URL');
    if (parsed.urls.length > SITEMAP_MAX_URLS) err(`lists ${parsed.urls.length} URLs; a sitemap may hold ${SITEMAP_MAX_URLS}`);
    const bytes = Buffer.byteLength(text);
    if (bytes > SITEMAP_MAX_BYTES) err(`is ${bytes} bytes; a sitemap may be ${SITEMAP_MAX_BYTES}`);
    for (const written of parsed.urls) {
      const url = { ...written, loc: home(written.loc), alternates: homes(written.alternates) };
      const first = listed.get(url.loc);
      if (first) err(`${url.loc} is listed twice (also in ${first.file})`);
      else listed.set(url.loc, { file, url });
    }
  }
  for (const file of sitemaps.keys()) {
    if (file !== INDEX_PATH && !named.has(file)) problems.push({ where: file, problem: 'a sitemap file the index does not name' });
  }

  // Every URL the sitemaps list.
  for (const [loc, { file, url }] of listed) {
    const err = (problem: string) => problems.push({ where: file, problem: `${loc} ${problem}` });
    if (url.lastmod !== null && !W3C_DATE.test(url.lastmod)) err(`has the lastmod ${url.lastmod}, which is not a W3C date`);
    if (!loc.startsWith(`${site}/`)) {
      err(`is not a URL of ${site}`);
      continue;
    }
    const path = loc.slice(site.length);
    if (/[?#]/.test(path)) err('has a query string or a fragment');
    if (/\/print$/.test(path)) err('is a printable page');
    if (/\.md$/.test(path)) err('is a Markdown rendition');
    if (redirects(path)) err('is the source of a redirect');
    const page = byUrl.get(loc);
    if (!page) {
      err('is not a built page');
      continue;
    }
    if (page.noindex) err('is a noindex page');
    if (!selfCanonical(page)) err(`is not its own canonical URL (${page.canonicals.join(', ') || 'none'})`);
    if (!url.alternates.length) continue;
    for (const problem of setProblems(url.alternates, defaultHreflang)) err(`in the sitemap: ${problem}`);
    if (!url.alternates.some(([, href]) => href === loc)) err('has sitemap alternates that do not name the URL itself');
    if (!sameSet(url.alternates, page.hreflang)) err('has sitemap alternates that differ from the hreflang set of the page');
    for (const [lang, href] of url.alternates) {
      if (lang === 'x-default' || href === loc) continue;
      const other = listed.get(href);
      if (!other) err(`names ${href} as its ${lang} alternate, which no sitemap lists`);
      else if (!sameSet(other.url.alternates, url.alternates)) err(`names ${href} as its ${lang} alternate, which does not carry the same set back`);
      if (byUrl.get(href)?.noindex) err(`names ${href} as its ${lang} alternate, a noindex page`);
    }
  }

  return {
    problems,
    pages: pages.length,
    indexable: pages.filter((p) => !p.noindex && selfCanonical(p)).length,
    noindex: pages.filter((p) => p.noindex).length,
    sitemapUrls,
  };
}
