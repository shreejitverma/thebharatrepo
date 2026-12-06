/**
 * Every public, indexable page of the site, with the content files it is built from. One list feeds the sitemap,
 * the Markdown renditions and llms.txt, so the three can never disagree about what the site publishes.
 *
 * Left out on purpose: unpublished debates (owner rule, whatever the build), /search (a results page), the printable
 * learning packs (noindex) and the /debates index while it has no published debate (noindex).
 */

import type { ContentGraph } from '../content/load';
import { CATEGORIES, type Category } from '../content/labels';
import { debateHref, publishedDebates } from '../content/debates';
import { learnHref } from '../content/learning';
import { entityHref, sourceHref } from '../content/hrefs';
import { SITEMAP_CHUNK_DIR } from './sitemap';

/**
 * The top-level entries of public/ that scripts/build-agent-files.ts owns and replaces whole on every run (and that
 * .gitignore lists): the crawler files and one directory per first path segment of a Markdown rendition.
 */
export const AGENT_FILE_ROOTS: readonly string[] = ['robots.txt', 'llms.txt', 'sitemap.xml', SITEMAP_CHUNK_DIR, 'archive', 'sources', 'learn', 'debates', ...CATEGORIES];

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
 * Metadata `alternates` of a content page: its canonical URL, and its Markdown rendition as
 * <link rel="alternate" type="text/markdown"> (relative; the root layout's metadataBase makes both absolute).
 */
export function contentPageAlternates(path: string) {
  return { canonical: path, types: { 'text/markdown': markdownPath(path) } };
}

type Graph = Pick<ContentGraph, 'entities' | 'sources' | 'articles' | 'debates' | 'learningPaths'>;

/** Every public page in a stable order: site pages first, then each content type sorted by path. */
export function publicPages(g: Graph): PublicPage[] {
  const byPath = (a: PublicPage, b: PublicPage) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const debates = publishedDebates(g.debates);
  const site: PublicPage[] = [
    { path: '/', kind: 'home', files: [], wholeArchive: true, markdown: false },
    { path: '/kaalchakra', kind: 'index', files: [], wholeArchive: true, markdown: false },
    { path: '/archive', kind: 'index', files: [...g.entities.keys()].map(entityFile), markdown: false },
    { path: '/sources', kind: 'index', files: [...g.sources.keys()].map(sourceFile), markdown: false },
    { path: '/learn', kind: 'index', files: g.learningPaths.map((p) => p.file), markdown: false },
    ...(debates.length ? [{ path: '/debates', kind: 'index' as const, files: debates.map((d) => d.file), markdown: false }] : []),
    { path: '/methodology', kind: 'index', files: [], markdown: false },
    { path: '/data', kind: 'index', files: [], wholeArchive: true, markdown: false },
    { path: '/corrections', kind: 'index', files: ['content/corrections.yaml'], markdown: false },
    ...CATEGORIES.map((c) => ({ path: `/${c}`, kind: 'category' as const, files: g.articles.filter((a) => a.category === c).map((a) => a.file), markdown: false })),
  ];
  const content: PublicPage[] = [
    ...[...g.entities.keys()].map((id) => ({ path: entityHref(id), kind: 'entity' as const, files: [entityFile(id)], markdown: true })),
    ...g.articles.map((a) => ({ path: articleHref(a), kind: 'article' as const, files: [a.file], markdown: true })),
    ...[...g.sources.keys()].map((id) => ({ path: sourceHref(id), kind: 'source' as const, files: [sourceFile(id)], markdown: true })),
    ...g.learningPaths.map((p) => ({ path: learnHref(p), kind: 'learning' as const, files: [p.file], markdown: true })),
    ...debates.map((d) => ({ path: debateHref(d), kind: 'debate' as const, files: [d.file], markdown: true })),
  ].sort(byPath);
  return [...site, ...content];
}

/**
 * A page's last change: the latest commit date among its files, or the archive's last change for a page drawn from
 * the whole archive. A file missing from `fileDates` did not change within the history the build could read (a
 * shallow clone), so it changed before every dated file: the latest dated file is still the page's last change.
 * Null when none of the page's files is dated, so the sitemap leaves the date out rather than guess.
 */
export function pageLastModified(page: PublicPage, fileDates: ReadonlyMap<string, string>, archiveDate: string | null): string | null {
  if (page.wholeArchive) return archiveDate;
  let latest: string | null = null;
  for (const file of page.files) {
    const date = fileDates.get(file);
    if (date && (latest === null || date > latest)) latest = date;
  }
  return latest;
}
