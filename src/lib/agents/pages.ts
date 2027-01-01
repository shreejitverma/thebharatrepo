/**
 * Every public, indexable page of the site, with the content files it is built from. One list feeds the sitemap,
 * the Markdown renditions and llms.txt, so the three can never disagree about what the site publishes.
 *
 * Left out on purpose: unpublished debates (owner rule, whatever the build), /search (a results page), the printable
 * learning packs (noindex) and the /debates index while it has no published debate (noindex).
 *
 * Languages (src/i18n/locales.ts, docs/i18n.md): every route exists in every language, but a page is published in a
 * language only where it is a page of its own there, with its own canonical URL, exactly as its hreflang alternates
 * (alternates() in src/i18n/server.ts) say: interface pages and source pages in every language; an entity, article or
 * learning path in English and each language with a usable translation of it; a debate in English only. A page shown
 * in the English fallback is canonical to the English page, so it is not listed. The Markdown renditions are English.
 *
 * Published is not the same as indexable. A source page is published in every language, but only its English page may
 * be indexed, and only when enough of the archive cites the work (src/lib/seo/indexing.ts); `indexable` names the
 * languages whose page a search engine may index. The sitemap and hreflang follow `indexable`; the Markdown
 * renditions, llms.txt, the MCP index and the feeds follow `locales`, so a noindex page stays on every agent surface.
 */

import type { ContentGraph } from '../content/load';
import type { TranslationSet } from '../content/translations';
import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from '../../i18n/locales';
import { CATEGORIES, ENTITY_TYPES, KINDS, type Category } from '../content/labels';
import { debateHref, publishedDebates } from '../content/debates';
import { learnHref } from '../content/learning';
import { entityHref, sourceHref } from '../content/hrefs';
import { LISTING_PAGE_SIZE, kindListingHref, typeListingHref } from '../content/listing';
import { correctionDays, correctionsHref } from '../content/corrections';
import { SOURCE_LISTS, sourceGroups, sourceListHref } from '../content/source-listing';
import { buildCitationIndex, type CitedBy } from '../content/references';
import { sourceIndexable } from '../seo/indexing';
import { SITEMAP_CHUNK_DIR } from './sitemap';
import { HUBS, compareHref, lineageHref, treeHref, warHref } from '../epics/hubs';
import { hubData, hubHasContent } from '../epics/hub-data';
import { warHasContent } from '../epics/war';

/** File name of an Atom feed (src/lib/agents/feed.ts), here because the feeds are among the files this list owns. */
export const FEED_FILE = 'feed.xml';

/**
 * The entries of public/ that scripts/build-agent-files.ts owns and replaces whole on every run (and that .gitignore
 * lists): the crawler files, the agent discovery files (.well-known, and mcp for the MCP Server Card) and one directory
 * per first path segment of a Markdown rendition, all at the top level, and the Atom feeds of the other languages,
 * which sit under the language's code (public/hi/feed.xml, public/hi/history/feed.xml) and are owned file by file, as
 * /hi itself is the language's pages.
 */
export const AGENT_FILE_ROOTS: readonly string[] = [
  'robots.txt',
  'llms.txt',
  'sitemap.xml',
  'home.md',
  'auth.md',
  '.well-known',
  'agents',
  'mcp',
  SITEMAP_CHUNK_DIR,
  'archive',
  'sources',
  'learn',
  'debates',
  ...CATEGORIES,
  FEED_FILE,
  ...LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE).flatMap((l) => [`${l}/${FEED_FILE}`, ...CATEGORIES.map((c) => `${l}/${c}/${FEED_FILE}`)]),
];

/** The owned entry a file written by scripts/build-agent-files.ts falls under, or undefined when it is outside them all. */
export function agentFileRoot(name: string): string | undefined {
  return AGENT_FILE_ROOTS.find((root) => name === root || name.startsWith(`${root}/`));
}

export type PageKind = 'home' | 'index' | 'entity' | 'article' | 'category' | 'source' | 'learning' | 'debate';

export interface PublicPage {
  /** Site-relative path, such as /archive/person/ashoka; the home page is "/". */
  path: string;
  kind: PageKind;
  /**
   * Repo-relative content files the page is built from, for its last-modified date. Empty for a page drawn from the
   * whole archive (its date is the archive's), and for a page with no content files at all (methodology).
   */
  files: string[];
  /** True for a page drawn from the whole archive, dated by the archive's last change. */
  wholeArchive?: boolean;
  /** True when the page has a Markdown rendition at `path` + ".md". */
  markdown: boolean;
  /** The languages the page is published in, the default language first. */
  locales: Locale[];
  /**
   * The languages whose page a search engine may index, a subset of `locales` in the same order: the ones the sitemap
   * lists and hreflang pairs. Empty for a page that is `noindex` in every language.
   */
  indexable: Locale[];
  /** Per language other than the default: the translation files its version is also built from, for its last-modified date. */
  translationFiles?: Partial<Record<Locale, string[]>>;
  /**
   * The date the record itself gives for its last change (YYYY-MM-DD), where it has one: an article's `updated`, else
   * its `date`, which is also the `dateModified` of the article page's own JSON-LD. For a day of the corrections log, the day.
   */
  contentDate?: string;
}

export function entityFile(id: string): string {
  const [type, slug] = id.split('.');
  return `content/entities/${type}/${slug}.yaml`;
}

export function sourceFile(id: string): string {
  return `content/sources/${id.replace(/^src\./, '')}.yaml`;
}

export function articleHref(a: { category: Category; slug: string }): string {
  return `/${a.category}/${a.slug}`;
}

/** The URL of a page's Markdown rendition: the page URL plus ".md" (llmstxt.org). */
export function markdownPath(path: string): string {
  if (path === '/') throw new Error('the home page has no Markdown rendition');
  return `${path}.md`;
}

/**
 * Metadata `alternates.types` naming a page's Markdown rendition, <link rel="alternate" type="text/markdown"> (relative;
 * the root layout's metadataBase makes it absolute), to spread into the page's `alternates`. English pages only: the
 * renditions are English, so on a page in another language the link would name a different text as the same page in
 * another format. That page names its English version through hreflang, and the English page names the Markdown.
 */
export function markdownAlternate(locale: Locale, path: string): { types?: { 'text/markdown': string } } {
  return locale === DEFAULT_LOCALE ? { types: { 'text/markdown': markdownPath(path) } } : {};
}

type Graph = Pick<ContentGraph, 'entities' | 'sources' | 'articles' | 'corrections' | 'debates' | 'learningPaths' | 'translations' | 'tellings' | 'lineages' | 'houses' | 'ordersOfBattle'>;

type Translated = Exclude<keyof TranslationSet, 'sources'>;

/**
 * Every public page in a stable order: site pages first, then each content type sorted by path. `citedBy` is the
 * graph's citation index (buildCitationIndex), for a caller that already has it.
 */
export function publicPages(g: Graph, citedBy: ReadonlyMap<string, CitedBy> = buildCitationIndex(g)): PublicPage[] {
  const byPath = (a: PublicPage, b: PublicPage) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const debates = publishedDebates(g.debates);
  const others = LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE);
  const sets = others.map((l) => [l, g.translations.get(l)] as const);
  const all = [DEFAULT_LOCALE, ...others];
  const every = { locales: all, indexable: all };
  /** A page of every language, built in each from the translation files of one kind (all of them, or those of the given records). */
  const everyWith = (kind: keyof TranslationSet, keys?: readonly string[]) => ({
    ...every,
    translationFiles: Object.fromEntries(
      sets.map(([l, set]) => {
        const map = set?.[kind] ?? new Map<string, { file: string }>();
        return [l, (keys ? keys.map((k) => map.get(k)) : [...map.values()]).filter((t) => t !== undefined).map((t) => t.file)];
      }),
    ),
  });
  /** A record's page: in English, and in each language with a usable translation of it (never a fallback). */
  const record = (kind: Translated, key: string) => {
    const found = sets.flatMap(([l, set]) => {
      const t = set?.[kind].get(key);
      return t ? [[l, t.file] as const] : [];
    });
    const locales = [DEFAULT_LOCALE, ...found.map(([l]) => l)];
    return { locales, indexable: locales, translationFiles: Object.fromEntries(found.map(([l, file]) => [l, [file]])) };
  };
  const site: PublicPage[] = [
    { path: '/', kind: 'home', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/kaalchakra', kind: 'index', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/archive', kind: 'index', files: [...g.entities.keys()].map(entityFile), markdown: false, ...everyWith('entities') },
    // Each record type's A to Z listing (src/lib/content/listing.ts), every page of it, in every language: each page
    // lists every record of the type, translated or not, so it is dated by all of them.
    ...ENTITY_TYPES.flatMap((type) => {
      const ids = [...g.entities.values()].filter((e) => e.type === type).map((e) => e.id);
      const pages = Math.ceil(ids.length / LISTING_PAGE_SIZE);
      return Array.from({ length: pages }, (_, i) => ({ path: typeListingHref(type, i + 1), kind: 'index' as const, files: ids.map(entityFile), markdown: false, ...everyWith('entities', ids) }));
    }),
    // Each kind's list in time order, on the same terms.
    ...KINDS.flatMap((kind) => {
      const ids = [...g.entities.values()].filter((e) => e.kind === kind).map((e) => e.id);
      return Array.from({ length: Math.ceil(ids.length / LISTING_PAGE_SIZE) }, (_, i) => ({ path: kindListingHref(kind, i + 1), kind: 'index' as const, files: ids.map(entityFile), markdown: false, ...everyWith('entities', ids) }));
    }),
    { path: '/sources', kind: 'index', files: [...g.sources.keys()].map(sourceFile), markdown: false, ...everyWith('sources') },
    // The bibliography's own lists, by letter and by type (src/lib/content/source-listing.ts).
    ...SOURCE_LISTS.flatMap((list) =>
      sourceGroups(g.sources.values(), list).flatMap(({ group, pages }) =>
        pages.map((works, i) => {
          const ids = works.map((s) => s.id);
          return { path: sourceListHref(list, group, i + 1), kind: 'index' as const, files: ids.map(sourceFile), markdown: false, ...everyWith('sources', ids) };
        }),
      ),
    ),
    { path: '/learn', kind: 'index', files: g.learningPaths.map((p) => p.file), markdown: false, ...everyWith('learningPaths') },
    ...(debates.length ? [{ path: '/debates', kind: 'index' as const, files: debates.map((d) => d.file), markdown: false, ...every }] : []),
    { path: '/methodology', kind: 'index', files: [], markdown: false, ...every },
    { path: '/data', kind: 'index', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/corrections', kind: 'index', files: ['content/corrections.yaml'], markdown: false, ...every },
    // Each day of the log (src/lib/content/corrections.ts), dated by the day itself: one file holds every day.
    ...correctionDays(g.corrections).flatMap((d) =>
      d.pages.map((_, i) => ({ path: correctionsHref(d.date, i + 1), kind: 'index' as const, files: ['content/corrections.yaml'], markdown: false, contentDate: d.date, ...every })),
    ),
    // Epic hubs (src/lib/epics/hubs.ts): the hub in every language once its corpus has something to show (hubHasContent),
    // and its trees, lineages and war once there is one to show. A page left out is noindex (routes.tsx, unindexed).
    ...HUBS.flatMap((hub) => {
      const d = hubData(g, hub);
      const page = (path: string) => ({ path, kind: 'index' as const, files: [], wholeArchive: true, markdown: false, ...every });
      return [
        ...(hubHasContent(d) ? [page(hub.path)] : []),
        ...(hub.war && warHasContent(d.wars) ? [page(warHref(hub))] : []),
        ...(d.combined.nodes.length ? [page(treeHref(hub)), ...d.named.map((h) => page(treeHref(hub, h.id)))] : []),
        ...(d.lineages.length
          ? [page(lineageHref(hub)), ...d.lineages.map((l) => page(lineageHref(hub, l.id))), ...[...d.comparable.keys()].map((house) => page(compareHref(hub, house)))]
          : []),
      ];
    }),
    ...CATEGORIES.map((c) => {
      const articles = g.articles.filter((a) => a.category === c);
      return { path: `/${c}`, kind: 'category' as const, files: articles.map((a) => a.file), markdown: false, ...everyWith('articles', articles.map((a) => `${a.category}/${a.slug}`)) };
    }),
  ];
  const content: PublicPage[] = [
    ...[...g.entities.keys()].map((id) => ({ path: entityHref(id), kind: 'entity' as const, files: [entityFile(id)], markdown: true, ...record('entities', id) })),
    ...g.articles.map((a) => ({ path: articleHref(a), kind: 'article' as const, files: [a.file], markdown: true, contentDate: a.updated ?? a.date, ...record('articles', `${a.category}/${a.slug}`) })),
    ...[...g.sources.keys()].map((id) => ({
      path: sourceHref(id),
      kind: 'source' as const,
      files: [sourceFile(id)],
      markdown: true,
      ...everyWith('sources', [id]),
      indexable: all.filter((l) => sourceIndexable(l, citedBy.get(id))),
    })),
    ...g.learningPaths.map((p) => ({ path: learnHref(p), kind: 'learning' as const, files: [p.file], markdown: true, ...record('learningPaths', p.id) })),
    // Debates are not translated: every other language shows the English text, canonical to the English page.
    ...debates.map((d) => ({ path: debateHref(d), kind: 'debate' as const, files: [d.file], markdown: true, locales: [DEFAULT_LOCALE], indexable: [DEFAULT_LOCALE] })),
  ].sort(byPath);
  return [...site, ...content];
}

/**
 * A page's last change in a language: the latest commit date among its files (with, in a language other than the
 * default, its translation files), or the archive's last change for a page drawn from the whole archive. A file
 * missing from `fileDates` did not change within the history the build could read (a shallow clone), so it changed
 * before every dated file: the latest dated file is still the page's last change. Null when none of the page's files
 * is dated, so the sitemap leaves the date out rather than guess.
 */
export function pageLastModified(page: PublicPage, fileDates: ReadonlyMap<string, string>, archiveDate: string | null, locale: Locale = DEFAULT_LOCALE): string | null {
  if (page.wholeArchive) return archiveDate;
  let latest: string | null = null;
  for (const file of [...page.files, ...(page.translationFiles?.[locale] ?? [])]) {
    const date = fileDates.get(file);
    if (date && (latest === null || date > latest)) latest = date;
  }
  return latest;
}

/**
 * The <lastmod> of a page's language version in the sitemap: when its content last changed, never when it was built.
 *
 * - A record that states its own date (PublicPage.contentDate, an article's `updated` or `date`): that date, so the
 *   sitemap agrees with the `dateModified` the page itself declares. Its version in another language changed on the
 *   later of that date and the day of the last commit to its translation files.
 * - Any other page: pageLastModified, the last commit that changed its content files.
 *
 * Null when neither is known, so the sitemap leaves the date out rather than guess.
 */
export function sitemapLastModified(page: PublicPage, fileDates: ReadonlyMap<string, string>, archiveDate: string | null, locale: Locale = DEFAULT_LOCALE): string | null {
  if (!page.contentDate) return pageLastModified(page, fileDates, archiveDate, locale);
  let latest = page.contentDate;
  for (const file of locale === DEFAULT_LOCALE ? [] : (page.translationFiles?.[locale] ?? [])) {
    const day = fileDates.get(file)?.slice(0, 10);
    if (day && day > latest) latest = day;
  }
  return latest;
}
