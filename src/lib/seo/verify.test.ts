import { describe, expect, it } from 'vitest';
import { buildSitemaps, LOCALES } from '../agents/sitemap';
import { parseSitemap, readIndexing, redirectMatcher, verifyIndexing, type IndexingInput, type PageIndexing } from './verify';

const SITE = 'https://www.thebharatrepo.com';
const [en, hi] = LOCALES;

/** A page as the site writes it: its own canonical URL, and the hreflang set of the languages it is indexable in. */
function page(path: string, { langs = ['en'], noindex = false, canonical = path as string | null }: { langs?: string[]; noindex?: boolean; canonical?: string | null } = {}): PageIndexing {
  const base = path.replace(/^\/hi(?=\/|$)/, '') || '/';
  const url = (lang: string) => `${SITE}${lang === 'hi' ? (base === '/' ? '/hi' : `/hi${base}`) : base}`;
  return {
    url: `${SITE}${path}`,
    noindex,
    canonicals: canonical === null ? [] : [`${SITE}${canonical}`],
    hreflang: langs.length ? [...langs.map((l) => [l, url(l)] as [string, string]), ['x-default', url('en')]] : [],
  };
}

/** A small site that passes: a translated record, an English-only one with its Hindi fallback, sources and a printable pack. */
function site(): IndexingInput {
  const pages = [
    page('/', { langs: ['en', 'hi'] }),
    page('/hi', { langs: ['en', 'hi'] }),
    page('/archive/person/ashoka', { langs: ['en', 'hi'] }),
    page('/hi/archive/person/ashoka', { langs: ['en', 'hi'] }),
    page('/archive/person/untranslated'),
    // The English fallback: canonical to the English page, which is the only one its hreflang names.
    page('/hi/archive/person/untranslated', { canonical: '/archive/person/untranslated' }),
    page('/sources/cited', { langs: [] }),
    page('/hi/sources/cited', { langs: [], noindex: true }),
    page('/sources/thin', { langs: [], noindex: true }),
    page('/learn/a-path/print', { langs: [], noindex: true, canonical: null }),
    page('/search', { langs: ['en'] }),
  ];
  const both = (path: string) => ({ path, versions: [en, hi].map((locale) => ({ locale, lastModified: '2026-11-21' })) });
  const sitemaps = buildSitemaps([both('/'), both('/archive/person/ashoka'), { path: '/archive/person/untranslated', versions: [{ locale: en, lastModified: null }] }, { path: '/sources/cited', versions: [{ locale: en, lastModified: '2026-12-01T10:00:00.000Z' }] }]);
  return {
    site: SITE,
    defaultHreflang: 'en',
    pages,
    sitemaps: new Map(Object.entries(sitemaps).map(([name, text]) => [`/${name}`, text])),
    redirects: redirectMatcher('# generated\n/archive/person/old /archive/person/ashoka 308\n/en / 308\n/*/ /:splat 308\n/en/* /:splat 308\n', { '/sources/renamed': '/sources/cited' }),
  };
}

/** The problems of the small site after one change to it. */
function problems(change: (input: { pages: PageIndexing[]; sitemaps: Map<string, string> }) => void): string[] {
  const input = site();
  const mutable = { pages: [...input.pages], sitemaps: new Map(input.sitemaps) };
  change(mutable);
  return verifyIndexing({ ...input, ...mutable }).problems.map((p) => `${p.where.replace(SITE, '')}: ${p.problem.replaceAll(SITE, '')}`);
}

const replacePage = (pages: PageIndexing[], next: PageIndexing) => pages.splice(pages.findIndex((p) => p.url === next.url), 1, next);
const edit = (sitemaps: Map<string, string>, file: string, change: (xml: string) => string) => sitemaps.set(file, change(sitemaps.get(file)!));
const url = (path: string, extra = '') => `  <url>\n    <loc>${SITE}${path}</loc>\n${extra}  </url>\n</urlset>`;

describe('reading a built page', () => {
  it('reads every canonical URL, the hreflang alternates and the robots meta, and no other link', () => {
    const html =
      '<html lang="en"><head><title>x</title><meta name="robots" content="noindex, follow"/>' +
      `<link rel="canonical" href="${SITE}/a?b=1&amp;c=2"/><link rel="canonical" href="${SITE}/other"/>` +
      `<link rel="alternate" hrefLang="en" href="${SITE}/a"/><link rel="alternate" hrefLang="x-default" href="${SITE}/a"/>` +
      `<link rel="alternate" type="text/markdown" href="${SITE}/a.md"/><link rel="alternate" type="application/atom+xml" href="${SITE}/feed.xml"/>` +
      '<link rel="stylesheet" href="/x.css"/></head><body><h1>x</h1></body></html>';
    expect(readIndexing(`${SITE}/a`, html)).toEqual({
      url: `${SITE}/a`,
      noindex: true,
      canonicals: [`${SITE}/a?b=1&c=2`, `${SITE}/other`],
      hreflang: [['en', `${SITE}/a`], ['x-default', `${SITE}/a`]],
    });
    expect(readIndexing(`${SITE}/b`, '<html><head><title>x</title></head><body></body></html>')).toEqual({ url: `${SITE}/b`, noindex: false, canonicals: [], hreflang: [] });
  });
});

describe('reading a sitemap', () => {
  it('reads an index and a urlset as the site writes them', () => {
    const files = site().sitemaps;
    const index = parseSitemap(files.get('/sitemap.xml')!);
    expect(index.kind).toBe('index');
    expect(index.urls.map((u) => u.loc)).toEqual(['archive-en', 'archive-hi', 'articles-en', 'articles-hi', 'sources-en'].map((name) => `${SITE}/sitemaps/${name}.xml`));
    const archive = parseSitemap(files.get('/sitemaps/archive-hi.xml')!);
    expect(archive).toEqual({
      kind: 'urlset',
      urls: [{ loc: `${SITE}/hi/archive/person/ashoka`, lastmod: '2026-11-21', alternates: [['en', `${SITE}/archive/person/ashoka`], ['hi', `${SITE}/hi/archive/person/ashoka`], ['x-default', `${SITE}/archive/person/ashoka`]] }],
    });
    expect(parseSitemap('<html></html>').kind).toBe('unknown');
  });
});

describe('redirect sources', () => {
  it('matches the exact sources of _redirects and of the Worker, and a splat as any text in its place', () => {
    const { redirects } = site();
    for (const path of ['/archive/person/old', '/sources/renamed', '/en', '/en/history', '/history/', '/hi/archive/']) expect(redirects(path), path).toBe(true);
    for (const path of ['/', '/archive/person/ashoka', '/sources/cited', '/english', '/hi']) expect(redirects(path), path).toBe(false);
  });
});

describe('the indexing checks', () => {
  it('pass a site whose sitemaps, canonical URLs and hreflang agree, and count what they read', () => {
    const report = verifyIndexing(site());
    expect(report.problems).toEqual([]);
    expect(report).toMatchObject({
      pages: 11,
      noindex: 3,
      // Every page but the three noindex ones and the Hindi fallback, which is canonical to the English page.
      indexable: 7,
      sitemapUrls: { '/sitemaps/archive-en.xml': 2, '/sitemaps/archive-hi.xml': 1, '/sitemaps/articles-en.xml': 1, '/sitemaps/articles-hi.xml': 1, '/sitemaps/sources-en.xml': 1 },
    });
  });

  it('take the home page as one URL, written with its slash or without', () => {
    const bare = (set: [string, string][]) => set.map(([lang, href]) => [lang, href === `${SITE}/` ? SITE : href] as [string, string]);
    const input = site();
    // As Next.js writes them: the canonical URL and the hreflang of the home page have no slash; the sitemap's <loc> has.
    const pages = input.pages.map((p) => ({ ...p, canonicals: p.canonicals.map((c) => (c === `${SITE}/` ? SITE : c)), hreflang: bare(p.hreflang) }));
    expect(pages[0].canonicals).toEqual([SITE]);
    expect(verifyIndexing({ ...input, pages }).problems).toEqual([]);
  });

  it('fail a sitemap URL that is noindex, has a query string, is printable, redirects, or was not built', () => {
    const add = (path: string) => problems(({ sitemaps }) => edit(sitemaps, '/sitemaps/sources-en.xml', (xml) => xml.replace('</urlset>', url(path))));
    expect(add('/sources/thin')).toEqual(['/sitemaps/sources-en.xml: /sources/thin is a noindex page']);
    expect(add('/hi/sources/cited')).toEqual(['/sitemaps/sources-en.xml: /hi/sources/cited is a noindex page']);
    expect(add('/search?q=ashoka')).toEqual(['/sitemaps/sources-en.xml: /search?q=ashoka has a query string or a fragment', '/sitemaps/sources-en.xml: /search?q=ashoka is not a built page']);
    expect(add('/learn/a-path/print')).toEqual([
      '/sitemaps/sources-en.xml: /learn/a-path/print is a printable page',
      '/sitemaps/sources-en.xml: /learn/a-path/print is a noindex page',
      '/sitemaps/sources-en.xml: /learn/a-path/print is not its own canonical URL (none)',
    ]);
    expect(add('/sources/renamed')).toEqual(['/sitemaps/sources-en.xml: /sources/renamed is the source of a redirect', '/sitemaps/sources-en.xml: /sources/renamed is not a built page']);
    expect(add('/sources/cited.md')).toEqual(['/sitemaps/sources-en.xml: /sources/cited.md is a Markdown rendition', '/sitemaps/sources-en.xml: /sources/cited.md is not a built page']);
    expect(add('/sources/no-such-source')).toEqual(['/sitemaps/sources-en.xml: /sources/no-such-source is not a built page']);
    // A fallback page is built and indexable, but it is not its own canonical URL.
    expect(add('/hi/archive/person/untranslated')).toEqual(['/sitemaps/sources-en.xml: /hi/archive/person/untranslated is not its own canonical URL (/archive/person/untranslated)']);
    expect(add('/sources/cited')).toEqual(['/sitemaps/sources-en.xml: /sources/cited is listed twice (also in /sitemaps/sources-en.xml)']);
    expect(problems(({ sitemaps }) => edit(sitemaps, '/sitemaps/sources-en.xml', (xml) => xml.replace('2026-12-01T10:00:00Z', '1 December 2026')))).toEqual([
      '/sitemaps/sources-en.xml: /sources/cited has the lastmod 1 December 2026, which is not a W3C date',
    ]);
  });

  it('fail an index that is not one, or that disagrees with the files beside it', () => {
    expect(problems(({ sitemaps }) => sitemaps.delete('/sitemap.xml'))).toContain('/sitemap.xml: the sitemap index is missing');
    expect(problems(({ sitemaps }) => sitemaps.set('/sitemap.xml', sitemaps.get('/sitemaps/sources-en.xml')!))).toContain('/sitemap.xml: not a <sitemapindex>');
    expect(problems(({ sitemaps }) => sitemaps.delete('/sitemaps/sources-en.xml'))).toEqual(['/sitemap.xml: child /sitemaps/sources-en.xml does not exist in the build']);
    expect(problems(({ sitemaps }) => sitemaps.set('/sitemaps/1.xml', sitemaps.get('/sitemaps/sources-en.xml')!))).toEqual(['/sitemaps/1.xml: a sitemap file the index does not name']);
    expect(problems(({ sitemaps }) => edit(sitemaps, '/sitemap.xml', (xml) => xml.replace(`${SITE}/sitemaps/sources-en.xml`, 'https://elsewhere.example/sitemaps/sources-en.xml')))).toEqual([
      '/sitemap.xml: child https://elsewhere.example/sitemaps/sources-en.xml is not a file of ',
      '/sitemaps/sources-en.xml: a sitemap file the index does not name',
    ]);
    expect(problems(({ sitemaps }) => edit(sitemaps, '/sitemaps/sources-en.xml', (xml) => xml.replace(/ {2}<url>[\s\S]*<\/url>\n/, '')))).toEqual(['/sitemaps/sources-en.xml: lists no URL']);
  });

  it('fail a page with no canonical URL, with two, or with one that names a noindex page or a chain', () => {
    expect(problems(({ pages }) => replacePage(pages, page('/search', { langs: ['en'], canonical: null })))).toEqual(['/search: an indexable page with no canonical URL']);
    expect(problems(({ pages }) => replacePage(pages, { ...page('/search'), canonicals: [`${SITE}/search`, `${SITE}/search`] }))).toEqual(['/search: 2 canonical URLs: /search, /search']);
    // A noindex page may have none (a printable pack) or name itself (a thin source page), never another noindex page.
    expect(problems(({ pages }) => replacePage(pages, page('/learn/a-path/print', { langs: [], noindex: true })))).toEqual([]);
    expect(problems(({ pages }) => replacePage(pages, page('/hi/sources/cited', { langs: [], noindex: true, canonical: '/sources/thin' })))).toEqual(['/hi/sources/cited: canonical URL /sources/thin is a noindex page']);
    expect(problems(({ pages }) => replacePage(pages, page('/search', { canonical: '/sources/thin' })))).toEqual(['/search: canonical URL /sources/thin is a noindex page']);
    expect(problems(({ pages }) => replacePage(pages, page('/search', { canonical: '/no-such-page' })))).toEqual(['/search: canonical URL /no-such-page is not a built page']);
    expect(problems(({ pages }) => replacePage(pages, page('/search', { canonical: '/hi/archive/person/untranslated' })))).toEqual(['/search: canonical URL /hi/archive/person/untranslated is not its own canonical URL']);
  });

  it('fail hreflang that is one-sided, names a noindex page, sits on a noindex page or has the wrong x-default', () => {
    // The English source page names a Hindi version that is noindex and names nothing back.
    expect(problems(({ pages }) => replacePage(pages, page('/sources/cited', { langs: ['en', 'hi'] })))).toEqual(['/sources/cited: hreflang hi names /hi/sources/cited, a noindex page']);
    expect(problems(({ pages }) => replacePage(pages, page('/learn/a-path/print', { langs: ['en'], noindex: true, canonical: null })))).toEqual(['/learn/a-path/print: a noindex page with hreflang alternates']);
    expect(problems(({ pages }) => replacePage(pages, page('/archive/person/untranslated', { langs: ['en', 'hi'] })))).toEqual([
      '/archive/person/untranslated: hreflang hi names /hi/archive/person/untranslated, which does not carry the same set back',
      // The fallback page names the English page, whose set is no longer the fallback's.
      '/hi/archive/person/untranslated: hreflang en names /archive/person/untranslated, which does not carry the same set back',
    ]);
    expect(problems(({ pages }) => replacePage(pages, { ...page('/search'), hreflang: [['en', `${SITE}/search`], ['hi', `${SITE}/hi/search`], ['x-default', `${SITE}/search`]] }))).toEqual([
      '/search: hreflang hi names /hi/search, which is not a built page',
    ]);
    const hindiDefault = (p: PageIndexing): PageIndexing => ({ ...p, hreflang: p.hreflang.map(([lang, href]) => [lang, lang === 'x-default' ? `${SITE}/hi/archive/person/ashoka` : href]) });
    expect(
      problems(({ pages }) => {
        for (const path of ['/archive/person/ashoka', '/hi/archive/person/ashoka']) replacePage(pages, hindiDefault(page(path, { langs: ['en', 'hi'] })));
      }).filter((p) => !p.startsWith('/sitemaps/')),
    ).toEqual([
      '/archive/person/ashoka: hreflang x-default is /hi/archive/person/ashoka, not the en page /archive/person/ashoka',
      '/hi/archive/person/ashoka: hreflang x-default is /hi/archive/person/ashoka, not the en page /archive/person/ashoka',
    ]);
    expect(problems(({ pages }) => replacePage(pages, { ...page('/search'), hreflang: [['en', `${SITE}/`], ['x-default', `${SITE}/`]] }))).toEqual([
      '/search: the hreflang set does not name the page itself',
      '/search: hreflang en names /, which does not carry the same set back',
    ]);
  });

  it('fail sitemap alternates that are one-sided, name an unlisted page or differ from the page', () => {
    const alternates = (langs: [string, string][]) => langs.map(([lang, path]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${SITE}${path}"/>\n`).join('');
    // The English source page listed with a Hindi alternate, as before Hindi source pages became noindex.
    expect(
      problems(({ sitemaps }) =>
        edit(sitemaps, '/sitemaps/sources-en.xml', (xml) => xml.replace(`<loc>${SITE}/sources/cited</loc>\n`, `<loc>${SITE}/sources/cited</loc>\n${alternates([['en', '/sources/cited'], ['hi', '/hi/sources/cited'], ['x-default', '/sources/cited']])}`)),
      ),
    ).toEqual([
      '/sitemaps/sources-en.xml: /sources/cited has sitemap alternates that differ from the hreflang set of the page',
      '/sitemaps/sources-en.xml: /sources/cited names /hi/sources/cited as its hi alternate, which no sitemap lists',
      '/sitemaps/sources-en.xml: /sources/cited names /hi/sources/cited as its hi alternate, a noindex page',
    ]);
    // The Hindi record drops its alternates: the English one is no longer answered.
    expect(problems(({ sitemaps }) => edit(sitemaps, '/sitemaps/archive-hi.xml', (xml) => xml.replace(/ {4}<xhtml:link[^\n]*\n/g, '')))).toEqual([
      '/sitemaps/archive-en.xml: /archive/person/ashoka names /hi/archive/person/ashoka as its hi alternate, which does not carry the same set back',
    ]);
    expect(problems(({ sitemaps }) => edit(sitemaps, '/sitemaps/archive-hi.xml', (xml) => xml.replace(`hreflang="x-default" href="${SITE}/archive/person/ashoka"`, `hreflang="x-default" href="${SITE}/hi/archive/person/ashoka"`)))).toEqual([
      '/sitemaps/archive-en.xml: /archive/person/ashoka names /hi/archive/person/ashoka as its hi alternate, which does not carry the same set back',
      '/sitemaps/archive-hi.xml: /hi/archive/person/ashoka in the sitemap: hreflang x-default is /hi/archive/person/ashoka, not the en page /archive/person/ashoka',
      '/sitemaps/archive-hi.xml: /hi/archive/person/ashoka has sitemap alternates that differ from the hreflang set of the page',
      '/sitemaps/archive-hi.xml: /hi/archive/person/ashoka names /archive/person/ashoka as its en alternate, which does not carry the same set back',
    ]);
  });
});
