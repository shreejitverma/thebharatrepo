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
 */

import type { ContentGraph } from '../content/load';
import type { TranslationSet } from '../content/translations';
import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from '../../i18n/locales';
import { CATEGORIES, type Category } from '../content/labels';
import { debateHref, publishedDebates } from '../content/debates';
import { learnHref } from '../content/learning';
import { entityHref, sourceHref } from '../content/hrefs';
import { SITEMAP_CHUNK_DIR } from './sitemap';
import { HUBS, compareHref, lineageHref, treeHref } from '../epics/hubs';
import { hubData } from '../epics/hub-data';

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
  /** Per language other than the default: the translation files its version is also built from, for its last-modified date. */
  translationFiles?: Partial<Record<Locale, string[]>>;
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

type Graph = Pick<ContentGraph, 'entities' | 'sources' | 'articles' | 'debates' | 'learningPaths' | 'translations' | 'tellings' | 'lineages'>;

type Translated = Exclude<keyof TranslationSet, 'sources'>;

/** Every public page in a stable order: site pages first, then each content type sorted by path. */
export function publicPages(g: Graph): PublicPage[] {
  const byPath = (a: PublicPage, b: PublicPage) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const debates = publishedDebates(g.debates);
  const others = LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE);
  const sets = others.map((l) => [l, g.translations.get(l)] as const);
  const every = { locales: [DEFAULT_LOCALE, ...others] };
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
    return { locales: [DEFAULT_LOCALE, ...found.map(([l]) => l)], translationFiles: Object.fromEntries(found.map(([l, file]) => [l, [file]])) };
  };
  const site: PublicPage[] = [
    { path: '/', kind: 'home', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/kaalchakra', kind: 'index', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/archive', kind: 'index', files: [...g.entities.keys()].map(entityFile), markdown: false, ...everyWith('entities') },
    { path: '/sources', kind: 'index', files: [...g.sources.keys()].map(sourceFile), markdown: false, ...everyWith('sources') },
    { path: '/learn', kind: 'index', files: g.learningPaths.map((p) => p.file), markdown: false, ...everyWith('learningPaths') },
    ...(debates.length ? [{ path: '/debates', kind: 'index' as const, files: debates.map((d) => d.file), markdown: false, ...every }] : []),
    { path: '/methodology', kind: 'index', files: [], markdown: false, ...every },
    { path: '/data', kind: 'index', files: [], wholeArchive: true, markdown: false, ...every },
    { path: '/corrections', kind: 'index', files: ['content/corrections.yaml'], markdown: false, ...every },
    // Epic hubs (src/lib/epics/hubs.ts): the hub in every language; its trees and lineages once there is one to show.
    ...HUBS.flatMap((hub) => {
      const d = hubData(g, hub);
      const page = (path: string) => ({ path, kind: 'index' as const, files: [], wholeArchive: true, markdown: false, ...every });
      return [
        page(hub.path),
        ...(d.combined.nodes.length ? [page(treeHref(hub)), ...d.named.map((h) => page(treeHref(hub, h.id)))] : []),
        ...(d.lineages.length
          ? [page(lineageHref(hub)), ...d.lineages.map((l) => page(lineageHref(hub, l.id))), ...[...d.lineagesByHouse].filter(([, ls]) => ls.length > 1).map(([house]) => page(compareHref(hub, house)))]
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
    ...g.articles.map((a) => ({ path: articleHref(a), kind: 'article' as const, files: [a.file], markdown: true, ...record('articles', `${a.category}/${a.slug}`) })),
    ...[...g.sources.keys()].map((id) => ({ path: sourceHref(id), kind: 'source' as const, files: [sourceFile(id)], markdown: true, ...everyWith('sources', [id]) })),
    ...g.learningPaths.map((p) => ({ path: learnHref(p), kind: 'learning' as const, files: [p.file], markdown: true, ...record('learningPaths', p.id) })),
    // Debates are not translated: every other language shows the English text, canonical to the English page.
    ...debates.map((d) => ({ path: debateHref(d), kind: 'debate' as const, files: [d.file], markdown: true, locales: [DEFAULT_LOCALE] })),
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
