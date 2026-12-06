import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { CATEGORIES } from '../content/labels';
import type { Manifest } from '../content/open-data';
import { robotsTxt } from './robots';
import { buildSitemaps, LOCALES, type SitemapEntry } from './sitemap';
import { AGENT_FILE_ROOTS, markdownPath, pageLastModified, publicPages, type PublicPage } from './pages';
import { llmsTxt } from './llms';
import { ACCEPTS_MARKDOWN, MARKDOWN_PAGE_PATTERNS, markdownHeaders, markdownRewrites } from './negotiation';
import { fixtureGraph } from './__fixtures__/graph';

// The completeness test loads the whole corpus, which takes seconds on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

const SITE = 'https://www.thebharatrepo.com';

describe('robots.txt', () => {
  const robots = robotsTxt();

  it('allows every crawler, leaves training to Cloudflare and points at the sitemap', () => {
    expect(robots).toContain('\nUser-agent: *\n');
    expect(robots).toContain('\nAllow: /\n');
    expect(robots).not.toMatch(/^Disallow:/m);
    // Exactly one group: no crawler is singled out here. Cloudflare blocks or charges training crawlers at its edge.
    expect(robots.match(/^User-agent:/gm)).toHaveLength(1);
    expect(robots).toContain('\n# AI training access is governed by Cloudflare, not by this file');
    expect(robots).toContain('\n# prepends its managed bot rules above this file.\n');
    expect(robots).toMatch(/\nSitemap: https:\/\/www\.thebharatrepo\.com\/sitemap\.xml\n$/);
  });

  it('states the Content Signals inside the group they apply to, with the standard policy text', () => {
    const group = robots.slice(robots.indexOf('User-agent: *')).split('\n\n')[0].split('\n');
    expect(group).toEqual(['User-agent: *', 'Content-Signal: search=yes, ai-input=yes, ai-train=no', 'Allow: /']);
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
    for (const line of robots.split('\n').filter(Boolean)) expect(line).toMatch(/^(#|User-agent: |Content-Signal: |Allow: |Sitemap: )/);
  });
});

describe('public pages', () => {
  it('lists every published page of a fixture graph, and no draft debate, search page or printable pack', () => {
    const paths = publicPages(fixtureGraph()).map((p) => p.path);
    expect(paths).toEqual([
      '/',
      '/kaalchakra',
      '/archive',
      '/sources',
      '/learn',
      '/debates',
      '/methodology',
      '/data',
      '/corrections',
      ...CATEGORIES.map((c) => `/${c}`),
      '/archive/event/thing',
      '/archive/person/someone',
      '/debates/approved-one',
      '/history/fixture',
      '/learn/a-path',
      '/sources/doe-2001-a-book',
    ]);
  });

  it('dates a page by the latest change among its files, and the archive pages by the archive', () => {
    const page = (files: string[], wholeArchive = false): PublicPage => ({ path: '/x', kind: 'index', files, wholeArchive, markdown: false });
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
  });

  it('keeps the files the build owns in public/ out of git', () => {
    const ignored = fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8').split('\n');
    for (const root of AGENT_FILE_ROOTS) expect(ignored, root).toContain(root.includes('.') ? `/public/${root}` : `/public/${root}/`);
  });
});

describe('sitemap.xml', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const entries: SitemapEntry[] = [
    { path: '/', lastModified: '2026-12-01T10:00:00.000Z' },
    { path: '/archive/person/ashoka', lastModified: null },
    { path: '/search?q=a&b', lastModified: '2026-11-01T00:00:00.000Z' },
  ];

  it('writes one urlset with absolute URLs, escaped, and a last-modified date only where known', () => {
    const files = buildSitemaps(entries);
    expect(Object.keys(files)).toEqual(['sitemap.xml']);
    expect(files['sitemap.xml']).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        `  <url>\n    <loc>${SITE}/</loc>\n    <lastmod>2026-12-01T10:00:00Z</lastmod>\n  </url>\n` +
        `  <url>\n    <loc>${SITE}/archive/person/ashoka</loc>\n  </url>\n` +
        `  <url>\n    <loc>${SITE}/search?q=a&amp;b</loc>\n    <lastmod>2026-11-01T00:00:00Z</lastmod>\n  </url>\n` +
        '</urlset>\n',
    );
    expect(LOCALES).toEqual([{ hreflang: 'en', prefix: '' }]);
  });

  it('splits into a sitemap index past the URL or byte limit, never splitting a page', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ path: `/archive/person/p${i}`, lastModified: `2026-11-0${i + 1}T00:00:00.000Z` }));
    const files = buildSitemaps(many, { limits: { maxUrls: 2, maxBytes: 1e6 } });
    expect(Object.keys(files)).toEqual(['sitemap.xml', 'sitemaps/1.xml', 'sitemaps/2.xml', 'sitemaps/3.xml']);
    expect(files['sitemap.xml']).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(files['sitemap.xml']).toContain(`<loc>${SITE}/sitemaps/2.xml</loc>\n    <lastmod>2026-11-04T00:00:00Z</lastmod>`);
    expect(files['sitemaps/3.xml'].match(/<url>/g)).toHaveLength(1);
    const all = Object.entries(files).filter(([name]) => name !== 'sitemap.xml').flatMap(([, xml]) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));
    expect(all).toEqual(many.map((e) => `${SITE}${e.path}`));
    // The byte limit splits the same way.
    const bySize = buildSitemaps(many, { limits: { maxUrls: 50_000, maxBytes: 400 } });
    expect(Object.keys(bySize).length).toBeGreaterThan(2);
    for (const [name, xml] of Object.entries(bySize)) if (name !== 'sitemap.xml') expect(Buffer.byteLength(xml)).toBeLessThanOrEqual(400);
    expect(() => buildSitemaps(many, { limits: { maxUrls: 50_000, maxBytes: 150 } })).toThrow('alone exceeds');
  });

  it('adds every language version and x-default once a second language is published', () => {
    const locales = [
      { hreflang: 'en', prefix: '' },
      { hreflang: 'hi', prefix: '/hi' },
    ];
    const xml = buildSitemaps([{ path: '/', lastModified: null }, { path: '/archive/person/ashoka', lastModified: null }], { locales })['sitemap.xml'];
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual([`${SITE}/`, `${SITE}/hi`, `${SITE}/archive/person/ashoka`, `${SITE}/hi/archive/person/ashoka`]);
    const ashoka = xml.slice(xml.indexOf(`<loc>${SITE}/hi/archive/person/ashoka</loc>`));
    expect(ashoka).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${SITE}/archive/person/ashoka"/>`);
    expect(ashoka).toContain(`<xhtml:link rel="alternate" hreflang="hi" href="${SITE}/hi/archive/person/ashoka"/>`);
    expect(ashoka).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/archive/person/ashoka"/>`);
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

    // Every page each dynamic route prerenders: the routes' own generateStaticParams.
    const entity = await import('../../app/archive/[type]/[slug]/page');
    const article = await import('../../app/[category]/[slug]/page');
    const category = await import('../../app/[category]/page');
    const source = await import('../../app/sources/[slug]/page');
    const learning = await import('../../app/learn/[slug]/page');
    const debate = await import('../../app/debates/[slug]/page');
    const built = [
      ...entity.generateStaticParams().map((p) => `/archive/${p.type}/${p.slug}`),
      ...article.generateStaticParams().map((p) => `/${p.category}/${p.slug}`),
      ...category.generateStaticParams().map((p) => `/${p.category}`),
      ...source.generateStaticParams().map((p) => `/sources/${p.slug}`),
      ...learning.generateStaticParams().map((p) => `/learn/${p.slug}`),
      ...debate.generateStaticParams().map((p) => `/debates/${p.slug}`),
    ];
    const missing = built.filter((p) => !paths.has(p));
    expect(missing).toEqual([]);
    expect(built.length).toBe(g.entities.size + g.articles.length + CATEGORIES.length + g.sources.size + g.learningPaths.length + g.debates.filter((d) => d.published).length);
    // The site's static pages, and nothing that is noindex or a draft.
    for (const p of ['/', '/kaalchakra', '/archive', '/sources', '/learn', '/debates', '/methodology', '/data', '/corrections']) expect(paths).toContain(p);
    const drafts = g.debates.filter((d) => !d.published);
    expect(drafts.map((d) => d.slug)).toContain('e2e-unpublished-fixture');
    for (const d of drafts) expect(paths).not.toContain(`/debates/${d.slug}`);
    expect([...paths].filter((p) => /^\/search|\/print$/.test(p))).toEqual([]);
    // Markdown renditions exist for exactly the content pages.
    expect(pages.filter((p) => p.markdown).length).toBe(g.entities.size + g.articles.length + g.sources.size + g.learningPaths.length + g.debates.filter((d) => d.published).length);
    expect(Buffer.byteLength(buildSitemaps(pages.map((p) => ({ path: p.path, lastModified: null })))['sitemap.xml'])).toBeLessThan(50 * 1024 * 1024);
  });
});

describe('llms.txt', () => {
  const manifest: Manifest = {
    schemaVersion: 1,
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    contentCommitDate: '2026-12-01T00:00:00.000Z',
    contentCommitDateNote: null,
    counts: { entities: 2, sources: 1, articles: 1, corrections: 0, datings: 2, debates: 1, learningPaths: 1 },
    sha256: { 'archive.json': 'a'.repeat(64), 'entities.csv': 'b'.repeat(64), 'datings.csv': 'c'.repeat(64), 'schema.json': 'd'.repeat(64) },
  };
  const text = llmsTxt({
    graph: fixtureGraph(),
    manifest,
    dataSizes: { 'archive.json': 8_000_000, 'entities.csv': 800_000, 'datings.csv': 820_000, 'schema.json': 49_000, 'manifest.json': 900 },
    markdownBytes: 15_000_000,
  });
  const lines = text.split('\n');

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
    expect(text).toContain('[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)');
    expect(text).toContain('There is no llms-full.txt: the Markdown of every page together is 14.3 MB');
  });

  it('links content to its Markdown rendition and never names a draft debate', () => {
    expect(text).toContain(`- [Fixture article](${SITE}/history/fixture.md): History. A fixture article`);
    expect(text).toContain(`- [A fixture path](${SITE}/learn/a-path.md): Teen level`);
    expect(text).toContain(`- [An approved debate](${SITE}/debates/approved-one.md): When did the fixture person live?`);
    expect(text).not.toContain('draft-one');
  });
});

describe('Markdown content negotiation', () => {
  // The matcher Next.js applies to next.config.ts headers and rewrites.
  const matches = (pattern: string, url: string) => getPathMatch(pattern, { strict: true, removeUnnamedParams: true })(url) !== false;

  it('matches exactly the content pages, never their .md files or other pages', () => {
    const pages = ['/archive/person/ashoka', '/history/maurya-empire', '/sources/thapar-2012-asoka-decline-mauryas', '/learn/how-we-date-ashoka', '/debates/date-of-the-buddha'];
    for (const url of pages) expect(MARKDOWN_PAGE_PATTERNS.filter((p) => matches(p, url)), url).toHaveLength(1);
    for (const url of ['/archive/person/ashoka.md', '/learn/how-we-date-ashoka/print', '/archive', '/data/archive.json', '/kaalchakra', '/search', '/notacategory/slug', '/_next/static/x']) {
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
      { key: 'Content-Signal', value: 'search=yes, ai-input=yes, ai-train=no' },
      { key: 'Vary', value: 'Accept' },
    ]);
    const negotiated = headers.find((h) => h.source === '/sources/:slug([a-z0-9-]+)' && h.has)!;
    expect(negotiated.headers).toEqual(md.headers);
  });
});
