/**
 * The titles and meta audit of built pages (scripts/seo-audit.ts): what each page's <head> says to a search engine,
 * and the site-wide checks that need every page at once (unique titles and descriptions, reciprocal hreflang).
 * Pure functions of HTML text, so they are tested on small documents.
 *
 * What counts:
 * - Every page needs a <title>, a meta description, exactly one <h1>, a canonical URL and an <html lang>; a page in
 *   another language than English needs that language in <html lang>. A page the caller names as having no canonical
 *   (a noindex printable page) must carry none and be noindex; src/lib/seo/verify.ts holds the canonical and hreflang
 *   rules that fail a build.
 * - Titles of 50 to 65 characters and descriptions of 120 to 160 are what search results show whole; outside that
 *   range is reported, not failed.
 * - Uniqueness counts only indexable pages that are their own canonical: a Hindi page shown in the English fallback is
 *   canonical to the English page and repeats its text by design, and a noindex page is not in the index.
 * - hreflang: every alternate a page names must name it back, with the same set of languages (Google ignores
 *   one-sided pairs).
 * - Internal links: the caller says which links a kind of page must carry (scripts/seo-audit.ts: a record page links
 *   its type's A to Z listing, the Kaalchakra and another record; an article links other articles).
 */

export const TITLE_RANGE = [50, 65] as const;
export const DESCRIPTION_RANGE = [120, 160] as const;

export interface PageHead {
  /** Public URL of the page. */
  url: string;
  lang: string | null;
  title: string | null;
  description: string | null;
  canonical: string | null;
  /** hreflang to URL, as the page's <link rel="alternate" hreflang> elements give them. */
  hreflang: Record<string, string>;
  h1: number;
  noindex: boolean;
  ogImage: string | null;
  /** schema.org types of the page's JSON-LD blocks (top level and @graph). */
  jsonLdTypes: string[];
  /** The href of every <a> in the page, as written (site paths are relative). */
  links: string[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'));
  return m ? decodeEntities(m[1]) : null;
}

/** Characters as a reader counts them (code points, not UTF-16 units). */
export function length(s: string): number {
  return [...s].length;
}

export function readHead(url: string, html: string): PageHead {
  const tags = (re: RegExp) => [...html.matchAll(re)].map((m) => m[0]);
  const metas = tags(/<meta\s[^>]*>/gi);
  const meta = (key: string, value: string) => metas.find((m) => attr(m, key)?.toLowerCase() === value);
  const links = tags(/<link\s[^>]*>/gi);
  const title = html.match(/<title>([^<]*)<\/title>/i);
  const hreflang: Record<string, string> = {};
  for (const l of links) {
    if (attr(l, 'rel') !== 'alternate') continue;
    const lang = attr(l, 'hreflang');
    const href = attr(l, 'href');
    if (lang && href) hreflang[lang] = href;
  }
  const jsonLdTypes: string[] = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const data = JSON.parse(m[1]) as { '@type'?: string; '@graph'?: { '@type'?: string }[] };
    for (const node of [data, ...(data['@graph'] ?? [])]) if (node['@type']) jsonLdTypes.push(node['@type']);
  }
  const description = meta('name', 'description');
  const canonical = links.find((l) => attr(l, 'rel') === 'canonical');
  const robots = meta('name', 'robots');
  const og = meta('property', 'og:image');
  return {
    url,
    lang: attr(html.match(/<html\s[^>]*>/i)?.[0] ?? '', 'lang'),
    title: title ? decodeEntities(title[1]).trim() : null,
    description: description ? attr(description, 'content') : null,
    canonical: canonical ? attr(canonical, 'href') : null,
    hreflang,
    h1: (html.match(/<h1[\s>]/gi) ?? []).length,
    noindex: robots ? /noindex/i.test(attr(robots, 'content') ?? '') : false,
    ogImage: og ? attr(og, 'content') : null,
    jsonLdTypes,
    links: [...html.matchAll(/<a\s[^>]*href="([^"]*)"/gi)].map((m) => decodeEntities(m[1])),
  };
}

export interface AuditProblem {
  url: string;
  problem: string;
}

export interface AuditReport {
  pages: number;
  /** Pages that count for uniqueness: indexable and their own canonical. */
  indexed: number;
  errors: AuditProblem[];
  duplicateTitles: { title: string; urls: string[] }[];
  duplicateDescriptions: { description: string; urls: string[] }[];
  titleShort: AuditProblem[];
  titleLong: AuditProblem[];
  descriptionShort: AuditProblem[];
  descriptionLong: AuditProblem[];
}

function duplicates<K extends 'title' | 'description'>(pages: PageHead[], key: K): { value: string; urls: string[] }[] {
  const by = new Map<string, string[]>();
  for (const p of pages) {
    const v = p[key];
    if (v) by.set(v, [...(by.get(v) ?? []), p.url]);
  }
  return [...by].filter(([, urls]) => urls.length > 1).map(([value, urls]) => ({ value, urls })).sort((a, b) => b.urls.length - a.urls.length || a.value.localeCompare(b.value));
}

/**
 * Audits a set of pages. `expectLang(url)` is the language a URL's page must declare; `contentPage(url)` says whether
 * it is a record or article page, which must carry a BreadcrumbList and an og:image.
 */
export function audit(
  heads: readonly PageHead[],
  {
    expectLang,
    contentPage,
    noCanonical = () => false,
    linkProblems = () => [],
  }: {
    expectLang: (url: string) => string;
    contentPage: (url: string) => boolean;
    /** Pages that must be noindex and name no canonical URL (printable pages); none by default. */
    noCanonical?: (url: string) => boolean;
    /** Internal links a page must have (its hub, the Kaalchakra, related pages), as problems; none by default. */
    linkProblems?: (head: PageHead) => string[];
  },
): AuditReport {
  const errors: AuditProblem[] = [];
  const byUrl = new Map(heads.map((h) => [h.url, h]));
  for (const h of heads) {
    const err = (problem: string) => errors.push({ url: h.url, problem });
    if (!h.title) err('no <title>');
    if (!h.description) err('no meta description');
    if (h.h1 !== 1) err(`${h.h1} <h1> elements`);
    if (noCanonical(h.url)) {
      if (h.canonical) err('a canonical URL on a page that must have none');
      if (!h.noindex) err('indexable, but must be noindex');
    } else if (!h.canonical) err('no canonical URL');
    if (h.lang !== expectLang(h.url)) err(`<html lang="${h.lang}">, expected "${expectLang(h.url)}"`);
    if (!h.ogImage) err('no og:image');
    if (contentPage(h.url) && !h.jsonLdTypes.includes('BreadcrumbList')) err('no BreadcrumbList');
    for (const problem of linkProblems(h)) err(problem);
    // hreflang: every alternate names this page back, with the same languages.
    const own = Object.entries(h.hreflang);
    if (own.length && !Object.values(h.hreflang).includes(h.canonical ?? '')) err('the hreflang set does not include the canonical URL');
    for (const [lang, href] of own) {
      if (lang === 'x-default' || href === h.url) continue;
      const other = byUrl.get(href);
      if (!other) continue;
      const back = Object.entries(other.hreflang).sort().join(' ');
      if (back !== [...own].sort().join(' ')) err(`hreflang ${lang} -> ${href} does not name the same set back`);
    }
  }
  const indexed = heads.filter((h) => !h.noindex && h.canonical === h.url);
  const inRange = (key: 'title' | 'description', [min, max]: readonly [number, number], short: boolean) =>
    indexed.filter((h) => h[key] && (short ? length(h[key]!) < min : length(h[key]!) > max)).map((h) => ({ url: h.url, problem: `${length(h[key]!)}: ${h[key]}` }));
  return {
    pages: heads.length,
    indexed: indexed.length,
    errors,
    duplicateTitles: duplicates(indexed, 'title').map(({ value, urls }) => ({ title: value, urls })),
    duplicateDescriptions: duplicates(indexed, 'description').map(({ value, urls }) => ({ description: value, urls })),
    titleShort: inRange('title', TITLE_RANGE, true),
    titleLong: inRange('title', TITLE_RANGE, false),
    descriptionShort: inRange('description', DESCRIPTION_RANGE, true),
    descriptionLong: inRange('description', DESCRIPTION_RANGE, false),
  };
}
