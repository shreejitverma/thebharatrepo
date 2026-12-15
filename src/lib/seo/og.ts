/**
 * Open Graph and Twitter card images: which image each page shows, and what is written on it. Pure functions of the
 * content and the message catalogue; scripts/build-og-images.ts renders every image in `ogImages()` to a PNG under
 * public/og/, and each page's metadata names its image with `ogImage()` (src/lib/seo/metadata.ts). Both go through the
 * same builders below, so a page can only name an image that the build renders (src/lib/seo/og.test.ts checks it).
 *
 * Which pages get an image of their own (measured against Cloudflare's 100,000 files per Worker version, of which the
 * export uses about 68,000; see docs/deploy/cloudflare.md):
 * - The home page, each index page and each article category, in every language.
 * - Each article and learning path, in English and in every language that translates it; a page shown in the English
 *   fallback shows the English image, as its text is English.
 * - Each published debate, in English (debates are not translated).
 * - Entities (2,116 of them, so 4,232 images at two languages) share one branded image per kind and language, and
 *   sources one per language: about 200 images in all instead of about 4,600.
 *
 * Images are 1200 x 630 (the 1.91:1 ratio of Open Graph and of Twitter's summary_large_image card).
 */

import type { LocalizedGraph } from '../content/translations';
import { articleRef } from '../content/translations';
import type { Article, LearningPathDoc, DebateDoc } from '../content/load';
import type { Category, Kind } from '../content/labels';
import { CATEGORIES, KINDS } from '../content/labels';
import { summarizeDatings } from '../content/lens';
import { debateHref } from '../content/debates';
import { learnHref } from '../content/learning';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, type Locale } from '../../i18n/locales';
import { getMessages, timeFormat, type Messages } from '../../i18n/messages';
import { fmt } from '../../i18n/format';
import { HUBS, type Hub } from '../epics/hubs';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** The public/ directory the images are written to, and their URL prefix. */
export const OG_DIR = 'og';

/** An image as a page names it. */
export interface OgImage {
  /** Site path of the PNG, such as /og/en/history/british-raj.png. */
  path: string;
  /** og:image:alt and twitter:image:alt: what the image shows, in the language of its text. */
  alt: string;
}

/** An image as the build renders it: its text, in the language `locale`. */
export interface OgSpec extends OgImage {
  /** The language of the text on the image (the page's language, or English for an English fallback). */
  locale: Locale;
  /** Small line above the title: what the page is. */
  eyebrow: string;
  title: string;
  /** One or two lines under the title: a dating, a question or a description. */
  subtitle?: string;
}

/** The site pages that are not records: the home page and the index pages. */
export const OG_SITE_PAGES = ['home', 'kaalchakra', 'archive', 'sources', 'learn', 'debates', 'methodology', 'data', 'corrections', 'search'] as const;
export type OgSitePage = (typeof OG_SITE_PAGES)[number];

/** The graph a builder reads, in one language. */
type Graph = Pick<LocalizedGraph, 'articles' | 'learningPaths' | 'debates' | 'lang' | 'locale'>;
/** The graph in each language (getGraph in pages, localizeGraph in the build script). */
export type Graphs = (locale: Locale) => Graph;

function imagePath(locale: Locale, name: string): string {
  return `/${OG_DIR}/${locale}/${name}.png`;
}

function spec(locale: Locale, name: string, label: string, title: string, subtitle?: string): OgSpec {
  const t = getMessages(locale).common;
  return { path: imagePath(locale, name), alt: fmt(t.og.alt, { label, title, site: t.site.name }), locale, eyebrow: label, title, subtitle };
}

/** What each site page's image says: its name as the navigation gives it, its heading, and its description. */
function sitePage(t: Messages, page: OgSitePage): { label: string; title: string; subtitle: string } {
  const site = t.common.site;
  switch (page) {
    case 'home':
      return { label: site.name, title: t.home.title, subtitle: site.description };
    case 'kaalchakra':
      return { label: t.common.nav.kaalchakra, title: t.kaalchakra.title, subtitle: t.kaalchakra.metaDescription };
    case 'archive':
      return { label: t.common.nav.archive, title: t.archive.title, subtitle: t.archive.metaDescription };
    case 'sources':
      return { label: t.sources.record.bibliography, title: t.sources.index.title, subtitle: t.sources.index.description };
    case 'learn':
      return { label: t.common.nav.learn, title: t.learn.index.title, subtitle: t.learn.index.metaDescription };
    case 'debates':
      return { label: t.common.nav.debates, title: t.debates.title, subtitle: t.debates.metaDescription };
    case 'methodology':
      return { label: site.name, title: t.pages.methodology.title, subtitle: t.pages.methodology.description };
    case 'data':
      return { label: site.name, title: t.pages.data.title, subtitle: t.pages.data.description };
    case 'corrections':
      return { label: site.name, title: t.pages.corrections.title, subtitle: t.pages.corrections.description };
    case 'search':
      return { label: site.name, title: t.search.title, subtitle: t.search.metaDescription };
  }
}

export function sitePageOg(locale: Locale, page: OgSitePage): OgSpec {
  const { label, title, subtitle } = sitePage(getMessages(locale), page);
  return spec(locale, page, label, title, subtitle);
}

export function categoryOg(locale: Locale, category: Category): OgSpec {
  const t = getMessages(locale);
  return spec(locale, category, t.article.eyebrow, t.labels.category[category], t.common.categoryDescription[category]);
}

/** The image of every record page of one kind: the kind's name in the archive. */
export function entityKindOg(locale: Locale, kind: Kind): OgSpec {
  const t = getMessages(locale);
  return spec(locale, `archive/${kind}`, t.common.nav.archive, t.labels.kind[kind], t.common.site.description);
}

/** The language a record's text is in on a page in `locale`: the page's language, or English for a fallback. */
function textLocale(g: Graph, key: string): Locale {
  return g.lang(key) === LOCALES[g.locale].htmlLang ? g.locale : DEFAULT_LOCALE;
}

export function articleOg(graphs: Graphs, locale: Locale, ref: Pick<Article, 'category' | 'slug'>): OgSpec {
  const l = textLocale(graphs(locale), articleRef(ref));
  const a = graphs(l).articles.find((x) => x.category === ref.category && x.slug === ref.slug);
  if (!a) throw new Error(`og: no article ${articleRef(ref)}`);
  const t = getMessages(l);
  return spec(l, `${a.category}/${a.slug}`, fmt(t.common.og.article, { category: t.labels.category[a.category] }), a.title, summarizeDatings(a.datings, timeFormat(l)));
}

export function learningOg(graphs: Graphs, locale: Locale, ref: Pick<LearningPathDoc, 'id' | 'slug'>): OgSpec {
  const l = textLocale(graphs(locale), ref.id);
  const p = graphs(l).learningPaths.find((x) => x.id === ref.id);
  if (!p) throw new Error(`og: no learning path ${ref.id}`);
  const t = getMessages(l);
  return spec(l, learnHref(p).slice(1), fmt(t.common.og.learning, { level: t.labels.readingLevel[p.level] }), p.title, p.summary);
}

/** A debate's image: English, as debates are not translated. A draft (seen only in a preview build) shows the index image. */
export function debateOg(locale: Locale, d: Pick<DebateDoc, 'slug' | 'title' | 'question' | 'published'>): OgSpec {
  if (!d.published) return sitePageOg(locale, 'debates');
  const t = getMessages(DEFAULT_LOCALE);
  return spec(DEFAULT_LOCALE, debateHref(d).slice(1), t.debates.page.eyebrow, d.title, d.question);
}

/** The image of an epic hub and every page under it (its trees and lineages): the hub's title and description. */
export function hubOg(locale: Locale, hub: Pick<Hub, 'id'>): OgSpec {
  const t = getMessages(locale);
  const strings = t.epic.hubs[hub.id as keyof Messages['epic']['hubs']];
  return spec(locale, hub.id, t.common.site.name, strings.title, strings.metaDescription);
}

/** Every image the build renders, each once, in a stable order. */
export function ogImages(graphs: Graphs, debates: readonly Pick<DebateDoc, 'slug' | 'title' | 'question' | 'published'>[]): OgSpec[] {
  const out = new Map<string, OgSpec>();
  const add = (s: OgSpec) => out.set(s.path, s);
  const english = graphs(DEFAULT_LOCALE);
  for (const locale of LOCALE_CODES) {
    for (const page of OG_SITE_PAGES) add(sitePageOg(locale, page));
    for (const category of CATEGORIES) add(categoryOg(locale, category));
    for (const kind of KINDS) add(entityKindOg(locale, kind));
    for (const hub of HUBS) add(hubOg(locale, hub));
    for (const a of english.articles) add(articleOg(graphs, locale, a));
    for (const p of english.learningPaths) add(learningOg(graphs, locale, p));
  }
  for (const d of debates) if (d.published) add(debateOg(DEFAULT_LOCALE, d));
  return [...out.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
