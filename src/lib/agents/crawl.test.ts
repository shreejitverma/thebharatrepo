import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from 'next';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { CATEGORIES } from '../content/labels';
import type { Manifest } from '../content/open-data';
import { robotsTxt } from './robots';
import { buildSitemaps, LOCALES, SITEMAP_SECTIONS, sitemapChildName, sitemapCounts, sitemapSection, type SitemapEntry } from './sitemap';
import { LOCALES as LANGUAGES, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';
import { buildCitationIndex } from '../content/references';
import { MIN_SOURCE_CITATIONS, sourceCitationTotal } from '../seo/indexing';
import { AGENT_FILE_ROOTS, markdownPath, pageLastModified, publicPages, sitemapLastModified, type PublicPage } from './pages';
import { llmsTxt } from './llms';
import { ACCEPTS_MARKDOWN, MARKDOWN_PAGE_PATTERNS, discoveryHeaders, homeMarkdownRewrite, markdownHeaders, markdownRewrites } from './negotiation';
import { apiCatalog, authMd, homeMarkdown, researchSkill } from './discovery';
import { epicGraph } from '../content/__fixtures__/fixture-epic';
import { fixtureGraph, i18nFixtureGraph } from './__fixtures__/graph';

// The completeness test loads the whole corpus, which takes seconds on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

const SITE = 'https://www.thebharatrepo.com';

describe('robots.txt', () => {
  const robots = robotsTxt();

  it('allows every crawler, blocks and discourages no one and points at the sitemap', () => {
    expect(robots).toContain('\nUser-agent: *\n');
    expect(robots).toContain('\nAllow: /\n');
    // The only rules that disallow anything are the Kaalchakra's state URLs (below).
    expect(robots.match(/^Disallow:.*$/gm)).toEqual(['Disallow: /kaalchakra?', 'Disallow: /hi/kaalchakra?']);
    // Exactly one group: no crawler is singled out, training crawlers included.
    expect(robots.match(/^User-agent:/gm)).toHaveLength(1);
    expect(robots).not.toMatch(/block/i);
    expect(robots).toContain('\n# Cloudflare (Bot Preference Sync) prepends its managed bot rules above this file.\n');
    expect(robots).toMatch(/\nSitemap: https:\/\/www\.thebharatrepo\.com\/sitemap\.xml\n$/);
  });

  it('states the Content Signals inside the group they apply to, with the standard policy text', () => {
    const group = robots.slice(robots.indexOf('User-agent: *')).split('\n\n')[0].split('\n');
    expect(group).toEqual(['User-agent: *', 'Content-Signal: search=yes, ai-input=yes, ai-train=yes', 'Disallow: /kaalchakra?', 'Disallow: /hi/kaalchakra?', 'Allow: /']);
    expect(robots.startsWith('# As a condition of accessing this website, you agree to\n# abide by the following content signals:\n')).toBe(true);
    for (const line of [
      '# search: building a search index and providing search',
      '# ai-input: inputting content into one or more AI models',
      '# ai-train: training or fine-tuning AI models.',
      '# UNION DIRECTIVE 2019/790 ON COPYRIGHT AND RELATED RIGHTS',
    ]) {
      expect(robots).toContain(`\n${line}\n`);
    }
    // Every non-directive line is a comment, so no parser reads the policy as a rule.
    for (const line of robots.split('\n').filter(Boolean)) expect(line).toMatch(/^(#|User-agent: |Content-Signal: |Disallow: |Allow: |Sitemap: )/);
  });

  it("keeps the Kaalchakra's state URLs out of the crawl and the Kaalchakra itself in it", () => {
    // Google's matching (RFC 9309): the longest rule whose path prefixes the URL wins, and Allow wins a tie.
    const rules = [...robots.matchAll(/^(Allow|Disallow): (.*)$/gm)].map(([, kind, path]) => ({ allow: kind === 'Allow', path }));
    const allowed = (url: string) => {
      const hits = rules.filter((r) => url.startsWith(r.path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
      return hits.length === 0 || hits[0].allow;
    };
    for (const url of ['/kaalchakra', '/hi/kaalchakra', '/kaalchakra.md', '/archive/person/ashoka', '/hi/archive/person/ashoka', '/search?q=ashoka', '/']) expect(allowed(url), url).toBe(true);
    for (const url of ['/kaalchakra?id=person.ashoka', '/kaalchakra?id=person.ashoka&view=river&win=0.81000,0.85000', '/hi/kaalchakra?view=list', '/kaalchakra?']) {
      expect(allowed(url), url).toBe(false);
    }
    // A parser that takes the first matching rule reads the same answer.
    expect(robots.indexOf('\nDisallow: /kaalchakra?')).toBeLessThan(robots.indexOf('\nAllow: /'));
  });
});

describe('public pages', () => {
  it('lists every published page of a fixture graph, and no draft debate, search page or printable pack', () => {
    const paths = publicPages(fixtureGraph()).map((p) => p.path);
    expect(paths).toEqual([
      '/',
      '/kaalchakra',
      '/archive',
      '/archive/event',
      '/archive/person',
      // The one person and the one event, by kind; the one source, by letter and by type.
      '/archive/by-kind/person',
      '/archive/by-kind/event',
      '/sources',
      '/sources/by-letter/j',
      '/sources/by-type/book',
      '/learn',
      '/debates',
      '/methodology',
      '/data',
      '/corrections',
      // No epic hub: the fixture graph gives no corpus anything to show, so each hub is noindex and left out.
      ...CATEGORIES.map((c) => `/${c}`),
      '/archive/event/thing',
      '/archive/person/someone',
      '/debates/approved-one',
      '/history/fixture',
      '/learn/a-path',
      '/sources/doe-2001-a-book',
    ]);
  });

  it('publishes interface and source pages in every language, and a record only in English and the languages it is translated into', () => {
    const byPath = (g: Parameters<typeof publicPages>[0]) => new Map(publicPages(g).map((p) => [p.path, p]));
    const english = byPath(fixtureGraph());
    for (const path of ['/', '/archive', '/methodology', '/debates', '/history', '/sources/doe-2001-a-book']) expect(english.get(path)!.locales, path).toEqual(['en', 'hi']);
    // No translations: every record page is English only, and a debate is English only whatever is translated.
    for (const path of ['/archive/person/someone', '/history/fixture', '/learn/a-path', '/debates/approved-one']) expect(english.get(path)!.locales, path).toEqual(['en']);

    const hindi = byPath(i18nFixtureGraph());
    for (const path of ['/archive/person/someone', '/history/fixture', '/learn/a-path', '/sources/doe-2001-a-book']) expect(hindi.get(path)!.locales, path).toEqual(['en', 'hi']);
    // A Hindi version is dated by its translation file as well as the English record.
    expect(hindi.get('/archive/person/someone')!.translationFiles).toEqual({ hi: [expect.stringMatching(/content\/i18n\/hi\/entities\/person\/someone\.yaml$/)] });
    expect(hindi.get('/archive')!.translationFiles!.hi).toHaveLength(1);
    expect(hindi.get('/history')!.translationFiles!.hi).toEqual([expect.stringMatching(/i18n\/hi\/articles\/history\/fixture\.md$/)]);
  });

  it('marks every page indexable where it is published, but a source page in English only, and only when cited enough', () => {
    const g = fixtureGraph();
    const pages = publicPages(g);
    for (const p of pages.filter((p) => p.kind !== 'source')) expect(p.indexable, p.path).toEqual(p.locales);
    const source = () => publicPages(g, citedBy).find((p) => p.path === '/sources/doe-2001-a-book')!;
    // The fixture's one source is cited by its person, its event and its article.
    let citedBy = buildCitationIndex(g);
    expect(sourceCitationTotal(citedBy.get('src.doe-2001-a-book'))).toBeGreaterThanOrEqual(MIN_SOURCE_CITATIONS);
    expect(source()).toMatchObject({ locales: ['en', 'hi'], indexable: ['en'], markdown: true });
    // Cited by one record only, or by quizzes and debates alone: published as before, indexable nowhere.
    const one = citedBy.get('src.doe-2001-a-book')!;
    citedBy = new Map([['src.doe-2001-a-book', { ...one, entities: one.entities.slice(0, 1), articles: [], corrections: [] }]]);
    expect(source()).toMatchObject({ locales: ['en', 'hi'], indexable: [], markdown: true });
    citedBy = new Map();
    expect(source()).toMatchObject({ locales: ['en', 'hi'], indexable: [], markdown: true });
  });

  it('dates a page by the latest change among its files, and the archive pages by the archive', () => {
    const page = (files: string[], wholeArchive = false): PublicPage => ({ path: '/x', kind: 'index', files, wholeArchive, markdown: false, locales: ['en', 'hi'], indexable: ['en', 'hi'], translationFiles: { hi: ['content/i18n/hi/c.yaml'] } });
    const dates = new Map([
      ['content/a.yaml', '2026-11-01T00:00:00.000Z'],
      ['content/b.yaml', '2026-11-03T00:00:00.000Z'],
    ]);
    const archive = '2026-12-01T00:00:00.000Z';
    expect(pageLastModified(page(['content/a.yaml', 'content/b.yaml']), dates, archive)).toBe('2026-11-03T00:00:00.000Z');
    // A file outside a shallow clone's history changed before every dated file, so the dated one still decides.
    expect(pageLastModified(page(['content/a.yaml', 'content/old.yaml']), dates, archive)).toBe('2026-11-01T00:00:00.000Z');
    expect(pageLastModified(page(['content/old.yaml']), dates, archive)).toBeNull();
    expect(pageLastModified(page([]), dates, archive)).toBeNull();
    expect(pageLastModified(page([], true), dates, archive)).toBe(archive);
    expect(pageLastModified(page([], true), dates, null)).toBeNull();
    // A language version also changes when its translation does; the English version does not.
    const translated = new Map([...dates, ['content/i18n/hi/c.yaml', '2026-11-05T00:00:00.000Z']]);
    expect(pageLastModified(page(['content/a.yaml']), translated, archive, 'hi')).toBe('2026-11-05T00:00:00.000Z');
    expect(pageLastModified(page(['content/a.yaml']), translated, archive, 'en')).toBe('2026-11-01T00:00:00.000Z');
  });

  it('keeps the files the build owns in public/ out of git', () => {
    const ignored = fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8').split('\n');
    // A line matches as git reads an anchored pattern: "*" stands for any name within one path segment.
    const patterns = ignored.filter((l) => l.startsWith('/public/')).map((l) => new RegExp(`^${l.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`));
    for (const root of AGENT_FILE_ROOTS) {
      const entry = root.includes('.') ? `/public/${root}` : `/public/${root}/`;
      expect(patterns.some((p) => p.test(entry)), root).toBe(true);
    }
  });
});

describe('sitemap.xml', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const [en, hi] = LOCALES;
  const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const englishOnly = (path: string, lastModified: string | null): SitemapEntry => ({ path, versions: [{ locale: en, lastModified }] });
  const both = (path: string): SitemapEntry => ({ path, versions: [{ locale: en, lastModified: '2026-11-01T00:00:00.000Z' }, { locale: hi, lastModified: '2026-11-02T00:00:00.000Z' }] });
  const locs = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);

  it('writes an index of one child per section and language, with absolute URLs, escaped, and a last-modified date only where known', () => {
    const files = buildSitemaps([englishOnly('/', '2026-12-01T10:00:00.000Z'), englishOnly('/archive/person/ashoka', null), englishOnly('/history/a&b', '2026-11-01'), englishOnly('/sources/doe-2001-a-book', null)]);
    expect(Object.keys(files)).toEqual(['sitemap.xml', 'sitemaps/archive-en.xml', 'sitemaps/articles-en.xml', 'sitemaps/sources-en.xml']);
    // A child's date in the index is the latest among its URLs, and is left out when none is dated.
    expect(files['sitemap.xml']).toBe(
      `${HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <sitemap>\n    <loc>${SITE}/sitemaps/archive-en.xml</loc>\n  </sitemap>\n` +
        `  <sitemap>\n    <loc>${SITE}/sitemaps/articles-en.xml</loc>\n    <lastmod>2026-12-01T10:00:00Z</lastmod>\n  </sitemap>\n` +
        `  <sitemap>\n    <loc>${SITE}/sitemaps/sources-en.xml</loc>\n  </sitemap>\n` +
        '</sitemapindex>\n',
    );
    expect(files['sitemaps/archive-en.xml']).toBe(`${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${SITE}/archive/person/ashoka</loc>\n  </url>\n</urlset>\n`);
    // A date-time loses its milliseconds; a date alone (an article's own `updated`) is written as it is.
    expect(files['sitemaps/articles-en.xml']).toBe(
      `${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <url>\n    <loc>${SITE}/</loc>\n    <lastmod>2026-12-01T10:00:00Z</lastmod>\n  </url>\n` +
        `  <url>\n    <loc>${SITE}/history/a&amp;b</loc>\n    <lastmod>2026-11-01</lastmod>\n  </url>\n` +
        '</urlset>\n',
    );
  });

  it('puts the archive, the source records and everything else in their own sections', () => {
    // By path, so any page under /archive that publicPages lists (a record, a listing page of one type) is picked up.
    for (const path of ['/archive', '/archive/person/ashoka', '/archive/person', '/archive/person/page/2', '/archive/by-kind/person']) expect(sitemapSection(path), path).toBe('archive');
    expect(sitemapSection('/sources/doe-2001-a-book')).toBe('sources');
    // The bibliography's index and lists are site pages, in every language; only the records are the sources section.
    for (const path of ['/', '/kaalchakra', '/sources', '/sources/by-letter/a', '/sources/by-type/book/page/2', '/corrections/2026-11-21', '/history', '/history/maurya-empire', '/learn', '/learn/a-path', '/debates/a-question', '/methodology', '/corrections', '/data', '/archives']) {
      expect(sitemapSection(path), path).toBe('articles');
    }
    expect(SITEMAP_SECTIONS).toEqual(['archive', 'articles', 'sources']);
    expect(sitemapChildName('archive', 'hi')).toBe('sitemaps/archive-hi.xml');
    expect(sitemapChildName('archive', 'hi', 3)).toBe('sitemaps/archive-hi-3.xml');
  });

  it('refuses a URL that cannot be canonical: a query string, a fragment, no language or a language twice', () => {
    expect(() => buildSitemaps([englishOnly('/kaalchakra?id=person.ashoka&view=list', null)])).toThrow('query string');
    expect(() => buildSitemaps([englishOnly('/archive#person', null)])).toThrow('query string or a fragment');
    expect(() => buildSitemaps([{ path: '/x', versions: [] }])).toThrow('no language version');
    expect(() => buildSitemaps([{ path: '/x', versions: [{ locale: en, lastModified: null }, { locale: en, lastModified: null }] }])).toThrow('twice');
  });

  it('takes its languages from the site\'s, the default first', () => {
    expect(LOCALES).toEqual([
      { code: 'en', hreflang: 'en', prefix: '' },
      { code: 'hi', hreflang: 'hi', prefix: '/hi' },
    ]);
  });

  it('continues a child in numbered parts past the URL or byte limit', () => {
    const many = Array.from({ length: 5 }, (_, i) => englishOnly(`/archive/person/p${i}`, `2026-11-0${i + 1}T00:00:00.000Z`));
    const files = buildSitemaps(many, { limits: { maxUrls: 2, maxBytes: 1e6 } });
    expect(Object.keys(files)).toEqual(['sitemap.xml', 'sitemaps/archive-en.xml', 'sitemaps/archive-en-2.xml', 'sitemaps/archive-en-3.xml']);
    expect(files['sitemap.xml']).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(files['sitemap.xml']).toContain(`<loc>${SITE}/sitemaps/archive-en-2.xml</loc>\n    <lastmod>2026-11-04T00:00:00Z</lastmod>`);
    expect(files['sitemaps/archive-en-3.xml'].match(/<url>/g)).toHaveLength(1);
    expect(Object.entries(files).filter(([name]) => name !== 'sitemap.xml').flatMap(([, xml]) => locs(xml))).toEqual(many.map((e) => `${SITE}${e.path}`));
    expect(sitemapCounts(files)).toEqual({ 'sitemap.xml': 3, 'sitemaps/archive-en.xml': 2, 'sitemaps/archive-en-2.xml': 2, 'sitemaps/archive-en-3.xml': 1 });
    // The byte limit splits the same way.
    const bySize = buildSitemaps(many, { limits: { maxUrls: 50_000, maxBytes: 400 } });
    expect(Object.keys(bySize).length).toBeGreaterThan(2);
    for (const [name, xml] of Object.entries(bySize)) if (name !== 'sitemap.xml') expect(Buffer.byteLength(xml)).toBeLessThanOrEqual(400);
    expect(() => buildSitemaps(many, { limits: { maxUrls: 50_000, maxBytes: 150 } })).toThrow('alone exceeds');
  });

  it('writes each language version in its own language\'s child, with reciprocal alternates and x-default, and none for a page in one language', () => {
    const files = buildSitemaps([both('/'), both('/archive/person/ashoka'), englishOnly('/archive/person/untranslated', null), englishOnly('/debates/a-question', null), englishOnly('/sources/doe-2001-a-book', null)]);
    expect(Object.keys(files)).toEqual(['sitemap.xml', 'sitemaps/archive-en.xml', 'sitemaps/archive-hi.xml', 'sitemaps/articles-en.xml', 'sitemaps/articles-hi.xml', 'sitemaps/sources-en.xml']);
    expect(locs(files['sitemaps/archive-en.xml'])).toEqual([`${SITE}/archive/person/ashoka`, `${SITE}/archive/person/untranslated`]);
    expect(locs(files['sitemaps/archive-hi.xml'])).toEqual([`${SITE}/hi/archive/person/ashoka`]);
    expect(locs(files['sitemaps/articles-en.xml'])).toEqual([`${SITE}/`, `${SITE}/debates/a-question`]);
    expect(locs(files['sitemaps/articles-hi.xml'])).toEqual([`${SITE}/hi`]);
    // Both versions of a page carry the same three alternates, whichever file each is in.
    const alternates = ['en', 'hi', 'x-default'].map((lang) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${SITE}${lang === 'hi' ? '/hi' : ''}/archive/person/ashoka"/>\n`).join('');
    expect(files['sitemaps/archive-hi.xml']).toBe(
      `${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
        // Each version carries its own last change.
        `  <url>\n    <loc>${SITE}/hi/archive/person/ashoka</loc>\n${alternates}    <lastmod>2026-11-02T00:00:00Z</lastmod>\n  </url>\n</urlset>\n`,
    );
    expect(files['sitemaps/archive-en.xml']).toContain(`  <url>\n    <loc>${SITE}/archive/person/ashoka</loc>\n${alternates}    <lastmod>2026-11-01T00:00:00Z</lastmod>\n  </url>\n`);
    expect(files['sitemaps/archive-en.xml']).toContain(`  <url>\n    <loc>${SITE}/archive/person/untranslated</loc>\n  </url>\n`);
    // A file with no alternate declares no xhtml namespace: a source page is indexable in English only.
    expect(files['sitemaps/sources-en.xml']).not.toContain('xhtml');
    expect(files['sitemap.xml']).toContain(`<loc>${SITE}/sitemaps/archive-hi.xml</loc>\n    <lastmod>2026-11-02T00:00:00Z</lastmod>`);
  });

  it('dates an article by the date it states, and its translation by the later of that and the translation\'s last commit', () => {
    const page = (contentDate?: string): PublicPage => ({ path: '/history/x', kind: 'article', files: ['_content/history/x.md'], markdown: true, locales: ['en', 'hi'], indexable: ['en', 'hi'], translationFiles: { hi: ['content/i18n/hi/x.md'] }, contentDate });
    const dates = new Map([
      ['_content/history/x.md', '2026-12-06T09:00:00.000Z'],
      ['content/i18n/hi/x.md', '2026-11-25T09:00:00.000Z'],
    ]);
    // The record's own date wins over the commit date of its file (a commit may be a mechanical sweep).
    expect(sitemapLastModified(page('2026-11-21'), dates, null)).toBe('2026-11-21');
    expect(sitemapLastModified(page('2026-11-21'), dates, null, 'hi')).toBe('2026-11-25');
    expect(sitemapLastModified(page('2026-11-30'), dates, null, 'hi')).toBe('2026-11-30');
    expect(sitemapLastModified(page('2026-11-21'), new Map(), null, 'hi')).toBe('2026-11-21');
    // A page that states no date is dated by git, and has no date at all when git cannot say.
    expect(sitemapLastModified(page(), dates, null)).toBe('2026-12-06T09:00:00.000Z');
    expect(sitemapLastModified(page(), new Map(), '2026-12-01T00:00:00.000Z')).toBeNull();
  });

  it('holds every page the build prerenders from the real content, and nothing it does not', async () => {
    // The same content roots as `npm run build:e2e`: the e2e fixture draft is loaded and must stay out.
    vi.stubEnv('DEBATES_PREVIEW', '');
    vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
    vi.resetModules();
    const { loadContentUncached } = await import('../content/load');
    const g = loadContentUncached();
    expect(g.errors).toEqual([]);
    const pages = publicPages(g);
    const paths = new Set(pages.map((p) => p.path));
    expect(paths.size).toBe(pages.length);

    // Every page each dynamic route prerenders: the routes' own generateStaticParams (the [lang] layout multiplies them by every language).
    const entity = await import('../../app/[lang]/archive/[type]/[slug]/page');
    const article = await import('../../app/[lang]/[category]/[slug]/page');
    const category = await import('../../app/[lang]/[category]/page');
    const source = await import('../../app/[lang]/sources/[slug]/page');
    const learning = await import('../../app/[lang]/learn/[slug]/page');
    const debate = await import('../../app/[lang]/debates/[slug]/page');
    const listing = await import('../../app/[lang]/archive/[type]/page');
    const listingNext = await import('../../app/[lang]/archive/[type]/page/[n]/page');
    const lists = [
      ['/archive/by-kind', await import('../../app/[lang]/archive/by-kind/[...path]/page')],
      ['/sources/by-letter', await import('../../app/[lang]/sources/by-letter/[...path]/page')],
      ['/sources/by-type', await import('../../app/[lang]/sources/by-type/[...path]/page')],
      ['/corrections', await import('../../app/[lang]/corrections/[...path]/page')],
    ] as const;
    // So are the lists by kind, letter, type and day.
    const paged = lists.flatMap(([base, route]) => route.generateStaticParams().map(({ path }) => `${base}/${path.join('/')}`));
    expect([...paths].filter((p) => lists.some(([base]) => p.startsWith(`${base}/`))).sort()).toEqual([...paged].sort());
    const listings = [
      ...listing.generateStaticParams().map((p) => `/archive/${p.type}`),
      ...listingNext.generateStaticParams().map((p) => `/archive/${p.type}/page/${p.n}`),
    ];
    // The record type listings are public pages, exactly the ones the routes build (src/lib/content/listing.ts).
    expect(pages.filter((p) => /^\/archive\/[a-z]+(?:\/page\/\d+)?$/.test(p.path) && !g.entities.has(p.path.split('/').slice(2).join('.'))).map((p) => p.path).sort()).toEqual([...listings].sort());
    const built = [
      ...listings,
      ...paged,
      ...entity.generateStaticParams().map((p) => `/archive/${p.type}/${p.slug}`),
      ...article.generateStaticParams().map((p) => `/${p.category}/${p.slug}`),
      ...category.generateStaticParams().map((p) => `/${p.category}`),
      ...source.generateStaticParams().map((p) => `/sources/${p.slug}`),
      ...learning.generateStaticParams().map((p) => `/learn/${p.slug}`),
      ...debate.generateStaticParams().map((p) => `/debates/${p.slug}`),
    ];
    const missing = built.filter((p) => !paths.has(p));
    expect(missing).toEqual([]);
    expect(built.length).toBe(listings.length + paged.length + g.entities.size + g.articles.length + CATEGORIES.length + g.sources.size + g.learningPaths.length + g.debates.filter((d) => d.published).length);
    // The site's static pages, and nothing that is noindex or a draft.
    for (const p of ['/', '/kaalchakra', '/archive', '/sources', '/learn', '/debates', '/methodology', '/data', '/corrections']) expect(paths).toContain(p);
    const drafts = g.debates.filter((d) => !d.published);
    expect(drafts.map((d) => d.slug)).toContain('e2e-unpublished-fixture');
    for (const d of drafts) expect(paths).not.toContain(`/debates/${d.slug}`);
    expect([...paths].filter((p) => /^(?:\/[a-z]{2})?\/search$|\/print$/.test(p))).toEqual([]);
    // Markdown renditions exist for exactly the content pages.
    expect(pages.filter((p) => p.markdown).length).toBe(g.entities.size + g.articles.length + g.sources.size + g.learningPaths.length + g.debates.filter((d) => d.published).length);
    const sitemaps = buildSitemaps(
      pages.filter((p) => p.indexable.length).map((p) => ({ path: p.path, versions: p.indexable.map((code) => ({ locale: LOCALES.find((l) => l.code === code)!, lastModified: null })) })),
    );
    // The search page itself is never listed; a record whose slug merely contains "search" may be.
    // The real site: the index and the five children, each far inside the protocol's limits.
    expect(Object.keys(sitemaps)).toEqual(['sitemap.xml', 'sitemaps/archive-en.xml', 'sitemaps/archive-hi.xml', 'sitemaps/articles-en.xml', 'sitemaps/articles-hi.xml', 'sitemaps/sources-en.xml']);
    const { 'sitemap.xml': children, ...counts } = sitemapCounts(sitemaps);
    expect(children).toBe(5);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(pages.reduce((n, p) => n + p.indexable.length, 0));
    for (const [name, xml] of Object.entries(sitemaps)) {
      expect(Buffer.byteLength(xml), name).toBeLessThan(50 * 1024 * 1024);
      expect(xml, name).not.toMatch(/<loc>[^<]*(\?|\/print<|\.md<|\/search<)/);
    }
    expect(sitemaps['sitemaps/sources-en.xml']).not.toContain('xhtml:link');
    expect(Object.keys(sitemaps).join(' ')).not.toContain('sources-hi');
    // Every article states its date, so its English URL carries that date whatever git says.
    const anArticle = pages.find((p) => p.kind === 'article')!;
    expect(sitemapLastModified(anArticle, new Map(), null)).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // A page is listed in a language exactly when that language's page names itself as canonical (its hreflang set):
    // the sitemap never lists a page that is a fallback copy of the English one. Checked against the pages' own metadata.
    const routes: [RegExp, (m: RegExpMatchArray, lang: string) => Promise<Metadata>][] = [
      [/^\/archive\/([a-z]+)\/([a-z0-9-]+)$/, (m, lang) => entity.generateMetadata({ params: Promise.resolve({ lang, type: m[1], slug: m[2] }) })],
      [/^\/sources\/([a-z0-9-]+)$/, (m, lang) => source.generateMetadata({ params: Promise.resolve({ lang, slug: m[1] }) })],
      [/^\/learn\/([a-z0-9-]+)$/, (m, lang) => learning.generateMetadata({ params: Promise.resolve({ lang, slug: m[1] }) })],
      [/^\/debates\/([a-z0-9-]+)$/, (m, lang) => debate.generateMetadata({ params: Promise.resolve({ lang, slug: m[1] }) })],
      [new RegExp(`^/(${CATEGORIES.join('|')})/([a-z0-9-]+)$`), (m, lang) => article.generateMetadata({ params: Promise.resolve({ lang, category: m[1], slug: m[2] }) })],
    ];
    const checked = { listed: 0, unlisted: 0, noindex: 0 };
    for (const page of pages.filter((p) => p.markdown)) {
      const [re, metadata] = routes.find(([re]) => re.test(page.path))!;
      for (const lang of LOCALE_CODES) {
        const meta = await metadata(page.path.match(re)!, lang);
        const self = meta.alternates?.canonical === localePath(lang as Locale, page.path);
        expect(self, `${lang} ${page.path}`).toBe(page.locales.includes(lang));
        checked[self ? 'listed' : 'unlisted'] += 1;
        // Indexable exactly as the page's own robots meta says, and hreflang names only indexable versions: a source
        // page, indexable in English at most, names no other language.
        const noindex = (meta.robots as { index?: boolean } | null | undefined)?.index === false;
        expect(self && !noindex, `robots of ${lang} ${page.path}`).toBe(page.indexable.includes(lang));
        const named = Object.keys(meta.alternates?.languages ?? {}).filter((l) => l !== 'x-default');
        expect(named.filter((l) => !page.indexable.some((code) => LANGUAGES[code].htmlLang === l)), `hreflang of ${lang} ${page.path}`).toEqual([]);
        if (noindex) checked.noindex += 1;
      }
    }
    // A listing page is its own page in every language, indexable in each, with every language named as its alternate.
    for (const path of listings) {
      const m = /^\/archive\/([a-z]+)(?:\/page\/(\d+))?$/.exec(path)!;
      const page = pages.find((p) => p.path === path)!;
      expect(page.indexable, path).toEqual(LOCALE_CODES);
      for (const lang of LOCALE_CODES) {
        const params = { lang, type: m[1] };
        const meta = m[2] ? await listingNext.generateMetadata({ params: Promise.resolve({ ...params, n: m[2] }) }) : await listing.generateMetadata({ params: Promise.resolve(params) });
        expect(meta.alternates?.canonical, `${lang} ${path}`).toBe(localePath(lang as Locale, path));
        expect(meta.robots, `${lang} ${path}`).toBeUndefined();
        expect(Object.keys(meta.alternates?.languages ?? {}).sort(), `${lang} ${path}`).toEqual([...LOCALE_CODES.map((l) => LANGUAGES[l].htmlLang), 'x-default'].sort());
      }
    }
    // Source pages: every one in Hindi and the thinly cited ones in English are noindex, and some English ones are not.
    const sources = pages.filter((p) => p.kind === 'source');
    expect(sources.every((p) => !p.indexable.includes('hi'))).toBe(true);
    expect(sources.filter((p) => p.indexable.length).length).toBeGreaterThan(0);
    expect(checked.noindex).toBe(sources.length * LOCALE_CODES.length - sources.filter((p) => p.indexable.length).length);
    // Both kinds occur: the real content has Hindi translations and pages still in the English fallback.
    expect(checked.listed).toBeGreaterThan(pages.filter((p) => p.markdown).length);
    expect(checked.unlisted).toBeGreaterThan(0);
  });
});

describe('llms.txt', () => {
  const manifest: Manifest = {
    schemaVersion: 8,
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    contentCommitDate: '2026-12-01T00:00:00.000Z',
    contentCommitDateNote: null,
    counts: { entities: 2, sources: 1, articles: 1, corrections: 0, datings: 2, debates: 1, learningPaths: 1 },
    sha256: { 'archive.json': 'a'.repeat(64), 'entities.csv': 'b'.repeat(64), 'datings.csv': 'c'.repeat(64), 'schema.json': 'd'.repeat(64), 'translations/hi/event.json': 'e'.repeat(64), 'translations/hi/source.json': 'f'.repeat(64) },
    bytes: { 'archive.json': 8_000_000, 'entities.csv': 800_000, 'datings.csv': 820_000, 'schema.json': 49_000, 'translations/hi/event.json': 5 * 1024 * 1024, 'translations/hi/source.json': 1024 * 1024 },
  };
  const dataSizes = { 'archive.json': 8_000_000, 'entities.csv': 800_000, 'datings.csv': 820_000, 'schema.json': 49_000, 'manifest.json': 900 };
  const text = llmsTxt({
    graph: fixtureGraph(),
    manifest,
    dataSizes,
    markdownBytes: 15_000_000,
  });
  const lines = text.split('\n');

  it('directs bulk readers to the files containing the entities and bonds in a split export', () => {
    const split: Manifest = { ...manifest, schemaVersion: 10, sha256: { ...manifest.sha256, 'entities/person.json': 'a'.repeat(64) }, bytes: { ...manifest.bytes, 'entities/person.json': 100 } };
    const guide = llmsTxt({ graph: fixtureGraph(), manifest: split, dataSizes, markdownBytes: 1 });
    expect(guide).toContain('For the whole archive use archive.json and every file listed under entityFiles');
    expect(guide).toContain('entity files carry the bonds');
    expect(guide).not.toContain('datings, grades and sources stay in archive.json');
    for (const file of [researchSkill(SITE, [], true), authMd(SITE, true)]) expect(file).toContain('entityFiles');
  });

  it('follows the llmstxt.org layout: H1, blockquote summary, detail without H1 or H2, then H2 link sections', () => {
    expect(lines[0]).toBe('# The Bharat Repo');
    expect(lines[1]).toBe('');
    expect(lines[2]).toMatch(/^> The evidence-based archive/);
    expect(lines.filter((l) => l.startsWith('# '))).toHaveLength(1);
    const h2 = lines.filter((l) => l.startsWith('## '));
    expect(h2).toEqual(['## Start here', '## Open data', '## Articles', '## Learning paths', '## Debates', '## Licence and citation', '## Optional']);
    // Optional comes last and holds only links.
    const optional = lines.slice(lines.indexOf('## Optional') + 1).filter(Boolean);
    for (const l of optional) expect(l).toMatch(/^- \[[^\]]+\]\(https:\/\/[^)]+\)/);
  });

  it('explains the evidence grades, the Markdown versions, the open data and the licence', () => {
    for (const grade of ['- A, directly attested:', '- D, traditional reckoning:', '- E, speculative or fringe:']) expect(text).toContain(grade);
    expect(text).toContain('`Accept: text/markdown`');
    expect(text).toContain(`for example ${SITE}/archive/person/someone.md`);
    expect(text).toContain(`- [archive.json](${SITE}/data/archive.json):`);
    expect(text).toContain(`- [schema.json](${SITE}/data/schema.json):`);
    expect(text).toContain(`- [entities.csv](${SITE}/data/entities.csv):`);
    expect(text).toContain(`- Translations into Hindi: [event](${SITE}/data/translations/hi/event.json), [source](${SITE}/data/translations/hi/source.json). `);
    expect(text).toMatch(/Translations into Hindi: .* JSON, 6\.0 MB together$/m);
    expect(text).toContain('[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)');
    expect(text).toContain('There is no llms-full.txt: the Markdown of every page together is 14.3 MB');
  });

  it('names every other language, where its pages are and how much is translated', () => {
    expect(text).toContain('### Languages');
    expect(text).toContain(`- Hindi (हिंदी) at ${SITE}/hi: every page's interface, and 0 records, 0 articles, 0 learning paths and 0 source notes translated so far. Search in it at ${SITE}/hi/search?q=.`);
    const hindi = llmsTxt({ graph: i18nFixtureGraph(), manifest, dataSizes, markdownBytes: 1 });
    expect(hindi).toContain(`- Hindi (हिंदी) at ${SITE}/hi: every page's interface, and 1 record, 1 article, 1 learning path and 1 source note translated so far, for example ${SITE}/hi/archive/person/someone.`);
    expect(hindi).toContain('the open data has every translation too, in the files archive.json lists under `translationFiles`');
  });

  it('links content to its Markdown rendition and never names a draft debate', () => {
    expect(text).toContain(`- [Fixture article](${SITE}/history/fixture.md): History. A fixture article`);
    expect(text).toContain(`- [A fixture path](${SITE}/learn/a-path.md): Teen level`);
    expect(text).toContain(`- [An approved debate](${SITE}/debates/approved-one.md): When did the fixture person live?`);
    expect(text).not.toContain('draft-one');
  });

  it('links each epic with content and only the pages of it that are in the sitemap', () => {
    // The base fixture has no story corpus, so it has no epics section (the H2 list above).
    const epic = epicGraph();
    const linked = (g: typeof epic) => [...(llmsTxt({ graph: g, manifest, dataSizes, markdownBytes: 1 }).split('## The epics')[1]?.split('\n## ')[0] ?? '').matchAll(/\]\(https:\/\/www\.thebharatrepo\.com([^)]+)\)/g)].map((m) => m[1]);
    expect(linked(epic)).toEqual(['/mahabharata', '/mahabharata/tree', '/mahabharata/lineages', '/mahabharata/war']);
    const paths = new Set(publicPages(epic).map((p) => p.path));
    for (const path of linked(epic)) expect(paths).toContain(path);
    expect(llmsTxt({ graph: epic, manifest, dataSizes, markdownBytes: 1 })).toContain(`(${SITE}/mahabharata/war): the order of battle, then 1 day with commanders, formations and the fallen`);
    // Without a day or an order of battle the war view is noindex, and is not linked.
    const peace = { ...epic, entities: new Map([...epic.entities].filter(([, e]) => !e.battle)), ordersOfBattle: new Map() };
    expect(linked(peace)).toEqual(['/mahabharata', '/mahabharata/tree', '/mahabharata/lineages']);
  });
});

describe('Markdown content negotiation', () => {
  // The matcher Next.js applies to next.config.ts headers and rewrites.
  const matches = (pattern: string, url: string) => getPathMatch(pattern, { strict: true, removeUnnamedParams: true })(url) !== false;

  it('matches exactly the content pages, never their .md files or other pages', () => {
    const pages = ['/archive/person/ashoka', '/history/maurya-empire', '/sources/thapar-2012-asoka-decline-mauryas', '/learn/how-we-date-ashoka', '/debates/date-of-the-buddha'];
    for (const url of pages) expect(MARKDOWN_PAGE_PATTERNS.filter((p) => matches(p, url)), url).toHaveLength(1);
    // Never a page in another language, or the internal /en form (which redirects): the renditions are English.
    const otherLanguages = LOCALE_CODES.flatMap((l) => pages.map((p) => `/${l}${p}`));
    for (const url of ['/archive/person/ashoka.md', '/learn/how-we-date-ashoka/print', '/archive', '/data/archive.json', '/kaalchakra', '/search', '/notacategory/slug', '/_next/static/x', ...otherLanguages]) {
      expect(MARKDOWN_PAGE_PATTERNS.filter((p) => matches(p, url)), url).toEqual([]);
    }
    for (const url of pages) expect(MARKDOWN_PAGE_PATTERNS.filter((p) => matches(`${p}.md`, `${url}.md`)), url).toHaveLength(1);
    expect(markdownPath('/archive/person/ashoka')).toBe('/archive/person/ashoka.md');
  });

  it('rewrites a page asked for as Markdown to its .md file, and only then', () => {
    const rewrites = markdownRewrites();
    expect(rewrites).toContainEqual({ source: '/archive/:type([a-z]+)/:slug([a-z0-9-]+)', destination: '/archive/:type/:slug.md', has: [ACCEPTS_MARKDOWN] });
    for (const r of rewrites) expect(r.has).toEqual([ACCEPTS_MARKDOWN]);
    const accepts = (value: string) => new RegExp(`^${ACCEPTS_MARKDOWN.value}$`).test(value);
    expect(accepts('text/markdown')).toBe(true);
    expect(accepts('text/markdown, text/html;q=0.9, */*;q=0.8')).toBe(true);
    expect(accepts('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')).toBe(false);
    expect(accepts('*/*')).toBe(false);
  });

  it('advertises the Markdown on the page and points the Markdown back at the page', () => {
    const headers = markdownHeaders();
    const html = headers.find((h) => h.source === '/sources/:slug([a-z0-9-]+)' && h.missing)!;
    expect(html.headers).toContainEqual({ key: 'Link', value: '</sources/:slug.md>; rel="alternate"; type="text/markdown"' });
    const md = headers.find((h) => h.source === '/sources/:slug([a-z0-9-]+).md')!;
    expect(md.headers).toEqual([
      { key: 'Content-Type', value: 'text/markdown; charset=utf-8' },
      { key: 'Link', value: `<${SITE}/sources/:slug>; rel="canonical"` },
      { key: 'Content-Signal', value: 'search=yes, ai-input=yes, ai-train=yes' },
      { key: 'Vary', value: 'Accept' },
    ]);
    const negotiated = headers.find((h) => h.source === '/sources/:slug([a-z0-9-]+)' && h.has)!;
    expect(negotiated.headers).toEqual(md.headers);
  });
});

describe('Agent discovery files', () => {
  it('serves the home page as Markdown when asked, and advertises it, the API catalog and llms.txt otherwise', () => {
    expect(homeMarkdownRewrite()).toEqual({ source: '/', destination: '/home.md', has: [ACCEPTS_MARKDOWN] });
    const headers = discoveryHeaders();
    const html = headers.find((h) => h.source === '/' && 'missing' in h)!;
    const link = html.headers.find((h) => h.key === 'Link')!.value;
    expect(link).toContain('</home.md>; rel="alternate"; type="text/markdown"');
    expect(link).toContain('</.well-known/api-catalog>; rel="api-catalog"');
    expect(link).toContain('</llms.txt>; rel="describedby"');
    const negotiated = headers.find((h) => h.source === '/' && 'has' in h)!;
    const md = headers.find((h) => h.source === '/home.md')!;
    expect(negotiated.headers).toEqual(md.headers);
    expect(md.headers).toContainEqual({ key: 'Content-Type', value: 'text/markdown; charset=utf-8' });
    expect(md.headers).toContainEqual({ key: 'Link', value: `<${SITE}/>; rel="canonical"` });
    const catalog = headers.find((h) => h.source === '/.well-known/api-catalog')!;
    expect(catalog.headers).toContainEqual({ key: 'Content-Type', value: 'application/linkset+json; charset=utf-8' });
  });

  it('writes an RFC 9727 linkset whose every link stays on the site or names the licence', () => {
    const { linkset } = apiCatalog();
    expect(linkset.length).toBeGreaterThanOrEqual(2);
    for (const entry of linkset) {
      expect(entry.anchor.startsWith(SITE)).toBe(true);
      const links: { href: string }[] = [...(('service-desc' in entry && entry['service-desc']) || []), ...entry['service-doc']];
      for (const link of links) expect(link.href.startsWith(SITE), link.href).toBe(true);
    }
  });

  it('puts frontmatter with the canonical URL above the llms.txt guide on the home Markdown', () => {
    const text = homeMarkdown('# The Bharat Repo\n\n> Summary.\n');
    expect(text.startsWith('---\ntitle: The Bharat Repo\n')).toBe(true);
    expect(text).toContain(`url: ${SITE}/`);
    expect(text.endsWith('# The Bharat Repo\n\n> Summary.\n')).toBe(true);
  });

  it('tells agents no authentication is needed and states the content signals', () => {
    const text = authMd();
    // Cloudflare's Agent Readiness scan expects the heading to name the file.
    expect(text.startsWith('# The Bharat Repo auth.md\n')).toBe(true);
    expect(text).toContain('No authentication is needed');
    expect(text).toContain('search=yes, ai-input=yes, ai-train=yes');
    expect(text).toContain(`${SITE}/.well-known/api-catalog`);
  });
});
