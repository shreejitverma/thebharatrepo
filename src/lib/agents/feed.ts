/**
 * Atom feeds (RFC 4287) of the archive's newest changes, written as static files by scripts/build-agent-files.ts:
 *
 *   /feed.xml, /<code>/feed.xml                       entities and articles, newest change first, one feed per language
 *   /<category>/feed.xml, /<code>/<category>/feed.xml the articles of one category
 *
 * An entry is a page published in the feed's language (src/lib/agents/pages.ts: English, and each language with a
 * usable translation of the record), dated by the last commit that changed its content files, exactly as the sitemap
 * dates it (pageLastModified). A page the build cannot date (a shallow clone whose history ends before its last change)
 * is left out rather than given a guessed date. The entry's id is its page URL, which never changes for a record.
 *
 * A category feed exists in a language only when that category has an article published in it, so no page advertises
 * an empty feed; the language-wide feeds always exist.
 */

import type { ContentGraph } from '../content/load';
import type { LocalizedGraph } from '../content/translations';
import { CATEGORIES, type Category } from '../content/labels';
import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/open-data';
import { SITE_NAME, SITE_URL } from '../content/site-url';
import { entityHref } from '../content/hrefs';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';
import { getMessages } from '../../i18n/messages';
import { FEED_FILE, articleHref, markdownPath, pageLastModified, type PublicPage } from './pages';

export { FEED_FILE };
export const ATOM_TYPE = 'application/atom+xml';
/** Entries per feed: the newest changes, enough for a reader that polls daily to miss none on a busy day. */
export const FEED_LIMIT = 100;

/** Site path of a feed: the language's whole feed, or one category's. */
export function feedPath(locale: Locale, category?: Category): string {
  return localePath(locale, category ? `/${category}/${FEED_FILE}` : `/${FEED_FILE}`);
}

/** The title of a feed in its language, as feed readers and the page's <link rel="alternate"> show it. */
export function feedTitle(locale: Locale, category?: Category): string {
  const t = getMessages(locale);
  return category ? `${t.common.site.name}: ${t.labels.category[category]}` : t.common.site.name;
}

type Pages = Pick<ContentGraph, 'articles' | 'translations'>;

/** Whether a category has an article published in a language (English always; another language when it translates one). */
export function hasCategoryFeed(g: Pages, locale: Locale, category: Category): boolean {
  const articles = g.articles.filter((a) => a.category === category);
  if (locale === DEFAULT_LOCALE) return articles.length > 0;
  const set = g.translations.get(locale);
  return articles.some((a) => set?.articles.has(`${a.category}/${a.slug}`));
}

/** Every feed the build writes: each language's, then each category's where it has articles in that language. */
export function feeds(g: Pages): { locale: Locale; category?: Category }[] {
  return LOCALE_CODES.flatMap((locale) => [{ locale }, ...CATEGORIES.filter((c) => hasCategoryFeed(g, locale, c)).map((category) => ({ locale, category }))]);
}

export interface FeedEntry {
  /** Site-relative path of the page in the feed's language. */
  path: string;
  title: string;
  summary: string;
  /** ISO 8601 date-time of the page's last change in this language. */
  updated: string;
  /** What the entry is: a kind of record or an article category, with its label in the feed's language. */
  category: { term: string; label: string };
  /** Site path of the page's Markdown rendition (English pages only). */
  markdown?: string;
}

/**
 * The entries of a feed: entity and article pages published in `locale` (an article only, for a category feed),
 * newest change first (then by path, so equal dates keep a stable order), at most `limit`.
 */
export function feedEntries(
  { pages, graph, dates, archiveDate, locale, category, limit = FEED_LIMIT }: {
    pages: readonly PublicPage[];
    /** The graph in the feed's language, for titles and summaries. */
    graph: Pick<LocalizedGraph, 'entities' | 'articles'>;
    dates: ReadonlyMap<string, string>;
    archiveDate: string | null;
    locale: Locale;
    category?: Category;
    limit?: number;
  },
): FeedEntry[] {
  const t = getMessages(locale);
  const articles = new Map(graph.articles.map((a) => [articleHref(a), a]));
  const out: FeedEntry[] = [];
  for (const page of pages) {
    if (!page.locales.includes(locale)) continue;
    if (page.kind !== 'article' && (category || page.kind !== 'entity')) continue;
    const updated = pageLastModified(page, dates, archiveDate, locale);
    if (!updated) continue;
    const markdown = locale === DEFAULT_LOCALE && page.markdown ? markdownPath(page.path) : undefined;
    if (page.kind === 'article') {
      const a = articles.get(page.path);
      if (!a || (category && a.category !== category)) continue;
      out.push({ path: localePath(locale, page.path), title: a.title, summary: a.summary, updated, category: { term: `article/${a.category}`, label: t.labels.category[a.category] }, markdown });
    } else {
      const [, , type, slug] = page.path.split('/');
      const e = graph.entities.get(`${type}.${slug}`);
      if (!e || entityHref(e.id) !== page.path) continue;
      out.push({ path: localePath(locale, page.path), title: e.names.en, summary: e.summary, updated, category: { term: e.kind, label: t.labels.kind[e.kind] }, markdown });
    }
  }
  return out.sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).slice(0, limit);
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** RFC 3339 date-time without milliseconds. */
function rfc3339(iso: string): string {
  return new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function absolute(path: string, site: string): string {
  return path === '/' ? `${site}/` : `${site}${path}`;
}

/**
 * An Atom feed document. `updated` is the newest entry's date; a feed with no dated entry takes `fallbackUpdated` (the
 * archive's last change, or the build time when even that is unknown), since atom:updated is required.
 */
export function atomFeed(
  { locale, category, entries, fallbackUpdated, site = SITE_URL }: { locale: Locale; category?: Category; entries: readonly FeedEntry[]; fallbackUpdated: string; site?: string },
): string {
  const t = getMessages(locale);
  const lang = LOCALES[locale].htmlLang;
  const self = `${site}${feedPath(locale, category)}`;
  const home = absolute(localePath(locale, category ? `/${category}` : '/'), site);
  const updated = rfc3339(entries[0]?.updated ?? fallbackUpdated);
  const subtitle = category ? t.common.categoryDescription[category] : t.common.site.description;
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${xml(lang)}">`,
    `  <id>${xml(self)}</id>`,
    `  <title>${xml(feedTitle(locale, category))}</title>`,
    `  <subtitle>${xml(subtitle)}</subtitle>`,
    `  <updated>${updated}</updated>`,
    `  <link rel="self" type="${ATOM_TYPE}" href="${xml(self)}"/>`,
    `  <link rel="alternate" type="text/html" hreflang="${xml(lang)}" href="${xml(home)}"/>`,
    `  <author><name>${xml(SITE_NAME)}</name><uri>${xml(`${site}/`)}</uri></author>`,
    `  <rights>${xml(`${DATA_LICENSE} (${DATA_LICENSE_URL})`)}</rights>`,
    `  <icon>${xml(`${site}/icon.svg`)}</icon>`,
    `  <generator uri="${xml(`${site}/`)}">${xml(SITE_NAME)}</generator>`,
  ];
  for (const e of entries) {
    const url = absolute(e.path, site);
    lines.push(
      '  <entry>',
      `    <id>${xml(url)}</id>`,
      `    <title>${xml(e.title)}</title>`,
      `    <link rel="alternate" type="text/html" hreflang="${xml(lang)}" href="${xml(url)}"/>`,
      ...(e.markdown ? [`    <link rel="alternate" type="text/markdown" href="${xml(`${site}${e.markdown}`)}"/>`] : []),
      `    <updated>${rfc3339(e.updated)}</updated>`,
      `    <category term="${xml(e.category.term)}" label="${xml(e.category.label)}"/>`,
      `    <summary type="text">${xml(e.summary)}</summary>`,
      '  </entry>',
    );
  }
  lines.push('</feed>', '');
  return lines.join('\n');
}
