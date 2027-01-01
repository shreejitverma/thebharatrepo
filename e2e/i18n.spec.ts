import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { onBasemap } from '../src/components/kaalchakra/mapState';
import { FIXTURE_ARTICLE, FIXTURE_ENTITY, untranslatedEntity } from './i18n-samples';
import { expectMergedDeepLink } from './target';
import { expectUrl } from './url';

/**
 * Languages: Hindi under /hi beside English at the unprefixed URLs (src/i18n/locales.ts, docs/i18n.md).
 * These tests use records the repository translates as its end-to-end sample (content/i18n/hi/) and
 * records it does not, which must show the English original, marked as such. The translated samples are
 * reviewed translations that stay; the untranslated ones are picked from the build under test, because the
 * translation keeps growing (e2e/i18n-samples.ts).
 */
const TRANSLATED_ENTITY = '/archive/person/ashoka';
const TRANSLATED_ARTICLE = '/science/plastic-surgery';
/** A translated entity with an extent and routes, and the source both cite. */
const ROUTES_ENTITY = '/archive/polity/maurya-empire';
const ROUTES_SOURCE = '/sources/schwartzberg-1978-historical-atlas-south-asia';

async function noSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Uncaught errors and console errors, including hydration mismatches. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

/**
 * Every route type in Hindi, as e2e/site.spec.ts has them in English. The light scheme covers them all. The
 * dark scheme uses the same colour tokens in both languages, which site.spec.ts already holds to AA on every
 * route, so in Hindi it covers the routes marked `dark`: those that show what only another language has (the
 * translation notice, text tagged as English inside a Hindi page, Devanagari headings and reading text).
 */
const HINDI_ROUTES: { name: string; path: string | ((request: APIRequestContext) => Promise<string>); ready?: string; dark?: true }[] = [
  { name: 'home', path: '/hi', dark: true },
  { name: 'kaalchakra wheel', path: '/hi/kaalchakra', ready: '.kc-wheel', dark: true },
  { name: 'kaalchakra list', path: '/hi/kaalchakra?view=list', ready: '.kc-list' },
  { name: 'kaalchakra selection', path: '/hi/kaalchakra?view=list&id=person.ashoka', ready: '.kc-panel .dating', dark: true },
  { name: 'translated entity', path: `/hi${TRANSLATED_ENTITY}`, ready: '.dating', dark: true },
  { name: 'entity in the English fallback', path: async (request) => `/hi${(await untranslatedEntity(request)).path}`, ready: '.dating', dark: true },
  { name: 'translated article', path: `/hi${TRANSLATED_ARTICLE}`, ready: '.article-content', dark: true },
  { name: 'article in the English fallback', path: `/hi${FIXTURE_ARTICLE.path}`, ready: '.article-content' },
  { name: 'category', path: '/hi/science', ready: 'a.card' },
  { name: 'archive', path: '/hi/archive', ready: 'a.card' },
  { name: 'archive listing', path: '/hi/archive/person', ready: '.az-list a', dark: true },
  { name: 'archive listing by kind', path: '/hi/archive/by-kind/dharma', ready: '.az-list a' },
  { name: 'sources', path: '/hi/sources', ready: '.biblio a', dark: true },
  { name: 'sources of a type', path: '/hi/sources/by-type/inscription', ready: '.biblio a' },
  { name: 'source record', path: '/hi/sources/babur-1921-memoirs' },
  { name: 'learn', path: '/hi/learn', ready: 'a[href^="/hi/learn/"]' },
  { name: 'learning path', path: '/hi/learn/how-we-date-ashoka', dark: true },
  { name: 'corrections', path: '/hi/corrections', ready: '.correction-list a', dark: true },
  { name: 'corrections of a day', path: '/hi/corrections/2026-12-23', ready: '.correction' },
  { name: 'methodology', path: '/hi/methodology', dark: true },
  { name: 'open data', path: '/hi/data', ready: '.data-file' },
  { name: 'debates', path: '/hi/debates' },
  { name: 'debate', path: '/hi/debates/date-of-the-buddha', dark: true },
  { name: 'search', path: '/hi/search' },
  { name: 'search results', path: '/hi/search?q=Harappa', ready: '.search-result', dark: true },
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme}: Hindi pages render, are accessible and fit the viewport`, () => {
    test.use({ colorScheme });
    for (const r of HINDI_ROUTES.filter((route) => colorScheme === 'light' || route.dark)) {
      test(r.name, async ({ page, request }) => {
        // A full-page axe scan scales with DOM size, and in Hindi most entries of a list carry a lang attribute for axe to
        // check as well. Firefox needs the most time, more so while recording a trace.
        test.setTimeout(180_000);
        const path = typeof r.path === 'string' ? r.path : await r.path(request);
        const errors = collectErrors(page);
        const res = await page.goto(path);
        expect(res?.status()).toBe(200);
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
        await expect(page.locator('h1').first()).toBeVisible();
        await expect(page.locator('.draft-notice')).toContainText('मानव संपादकीय समीक्षा');
        if (r.ready) await expect(page.locator(r.ready).first()).toBeVisible({ timeout: 20_000 });
        await noHorizontalScroll(page);
        await noSeriousA11yViolations(page);
        expect(errors).toEqual([]);
      });
    }
  });
}

test.describe('English URLs are unchanged', () => {
  test('English pages stay at their unprefixed addresses and the internal /en form redirects to them', async ({ request }) => {
    // Plain requests, not page loads: this is about what each address answers, and five full page loads are slow.
    for (const path of ['/', '/history', TRANSLATED_ENTITY, '/kaalchakra', '/search', '/sources/babur-1921-memoirs', '/learn/how-we-date-ashoka']) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(200);
      expect(await res.text(), path).toContain('<html lang="en"');
    }
    for (const [from, to] of [['/en', '/'], ['/en/history', '/history'], [`/en${TRANSLATED_ENTITY}`, TRANSLATED_ENTITY]]) {
      const res = await request.get(from, { maxRedirects: 0 });
      expect(res.status(), from).toBe(308);
      expect(new URL(res.headers().location, 'http://x').pathname, from).toBe(to);
    }
  });

  test('a path that only begins with the letters of a language code is not taken for that language', async ({ page }) => {
    // "/history" starts with "hi": it is the English History category, not a Hindi page.
    await page.goto('/history');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toHaveText('History');
    await page.goto('/hi/history');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('h1')).toHaveText('इतिहास');
  });

  test('static files are served as before, not rewritten into a language', async ({ request }) => {
    for (const path of ['/fonts/v1/noto-sans-normal-devanagari.woff2', '/data/kaalchakra.json', '/data/kaalchakra-wheel.svg', '/data/hi/kaalchakra-names.json', '/data/hi/kaalchakra-search.json', '/data/hi/kaalchakra/person.ashoka.json', '/pagefind/pagefind.js', '/data/manifest.json']) {
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });
});

test.describe('interface language', () => {
  test('the Hindi interface is in Hindi and every link stays in Hindi', async ({ page }) => {
    await page.goto('/hi');
    await expect(page.locator('h1')).toHaveText('हमारा पूरा इतिहास, समय के एक ही चक्र पर');
    const nav = page.locator('nav.site-nav a');
    await expect(nav.first()).toHaveText('कालचक्र');
    const hrefs = await nav.evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(8);
    expect(hrefs.filter((h) => !h?.startsWith('/hi/'))).toEqual([]);
    // Every footer link stays in Hindi but the row that names another language's A to Z listings in that language,
    // marked by hreflang as the language switcher's links are.
    const footer = await page.locator('footer.site-footer a[href^="/"]:not([hreflang])').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(footer.filter((h) => !h?.startsWith('/hi/'))).toEqual([]);
    const elsewhere = page.locator('footer.site-footer .site-footer__elsewhere');
    await expect(elsewhere.locator('ul')).toHaveAttribute('lang', 'en');
    await expect(elsewhere.locator('a')).toHaveCount(9);
    expect(await elsewhere.locator('a').evaluateAll((links) => links.filter((a) => a.getAttribute('hreflang') !== 'en' || !/^\/archive\/[a-z]+$/.test(a.getAttribute('href') ?? '')).length)).toBe(0);
    await expect(page.locator('.search-bar')).toHaveAttribute('action', '/hi/search');
  });

  test('the current section is marked in the Hindi navigation, without a hydration mismatch', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/hi/history');
    await expect(page.locator('nav.site-nav a[aria-current="page"]')).toHaveText('इतिहास');
    await page.goto('/history');
    await expect(page.locator('nav.site-nav a[aria-current="page"]')).toHaveText('History');
    // Leaving a page cancels its link prefetches, which WebKit logs as failed fetches; they are not errors of the page.
    expect(errors.filter((e) => !e.includes('due to access control checks'))).toEqual([]);
  });

  test('dates are written in Hindi on a Hindi page', async ({ page }) => {
    await page.goto(`/hi${TRANSLATED_ENTITY}`);
    await expect(page.locator('.dating__range').first()).toHaveText('लगभग 273 से 232 ईसा पूर्व');
    await page.goto(TRANSLATED_ENTITY);
    await expect(page.locator('.dating__range').first()).toHaveText('c. 273 to 232 BCE');
  });

  test('Devanagari text is set in the self-hosted fonts', async ({ page }) => {
    const fonts: string[] = [];
    page.on('response', (r) => r.url().includes('/fonts/') && fonts.push(new URL(r.url()).pathname));
    await page.goto(`/hi${TRANSLATED_ARTICLE}`);
    await page.evaluate(() => document.fonts.ready);
    // Headings (Tiro Devanagari Hindi), interface text (Noto Sans) and reading text (Noto Serif Devanagari).
    for (const file of ['tiro-devanagari-hindi-normal-devanagari', 'noto-sans-normal-devanagari', 'noto-serif-devanagari-normal-devanagari']) {
      expect(fonts, file).toContain(`/fonts/v1/${file}.woff2`);
    }
    expect(fonts.filter((f) => !f.startsWith('/fonts/v1/'))).toEqual([]);
  });

  test('an English page fetches no Devanagari font for Devanagari in its reading text', async ({ page }) => {
    // Search excerpts quote names in their own script, untagged. On an English page they are set in a system face:
    // fetching Noto Serif Devanagari (50 KB) for them held back the first result's paint (src/app/globals.css).
    const fonts: string[] = [];
    page.on('response', (r) => r.url().includes('/fonts/') && fonts.push(new URL(r.url()).pathname));
    await page.goto('/search?q=Harappa');
    const excerpts = page.locator('.search-result__excerpt');
    await expect(excerpts.first()).toBeVisible({ timeout: 20_000 });
    // The results quote Devanagari, so the page does have the text that used to fetch the font.
    expect((await excerpts.allTextContents()).join(' ')).toMatch(/[ऀ-ॿ]/);
    await page.evaluate(() => document.fonts.ready);
    expect(fonts.filter((f) => /-devanagari\.woff2$/.test(f))).toEqual([]);
  });
});

test.describe('language switcher', () => {
  async function switchTo(page: Page, name: string) {
    await page.locator('.lang-switch summary').click();
    await page.locator('.lang-switch li a', { hasText: name }).click();
  }

  test('keeps the current page when switching language, both ways', async ({ page }) => {
    await page.goto(TRANSLATED_ENTITY);
    await expect(page.locator('.lang-switch summary')).toContainText('English');
    await switchTo(page, 'हिंदी');
    await expectUrl(page, new RegExp(`/hi${TRANSLATED_ENTITY}$`));
    await expect(page.locator('h1')).toHaveText('अशोक');
    await expect(page.locator('.lang-switch li a[aria-current="true"]')).toHaveText('हिंदी');
    await switchTo(page, 'English');
    await expectUrl(page, new RegExp(`${TRANSLATED_ENTITY}$`));
    await expect(page.locator('h1')).toHaveText('Ashoka');
  });

  test('keeps the query string, so a Kaalchakra view survives the switch', async ({ page }) => {
    await page.goto('/kaalchakra?id=person.ashoka&view=list');
    await expect(page.locator('.kc-panel .dating').first()).toBeVisible({ timeout: 20_000 });
    await switchTo(page, 'हिंदी');
    await expectUrl(page, /\/hi\/kaalchakra\?id=person\.ashoka&view=list$/);
    // The interactive Kaalchakra replaces its server placeholder once its code and items have loaded.
    await expect(page.locator('.kc-panel h2').first()).toHaveText('अशोक', { timeout: 20_000 });
  });

  test('each language is named in itself and tagged with its language', async ({ page }) => {
    await page.goto('/hi/learn');
    await page.locator('.lang-switch summary').click();
    const links = await page.locator('.lang-switch li a').evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute('lang'), a.getAttribute('hreflang'), a.getAttribute('href')]));
    expect(links).toEqual([
      ['English', 'en', 'en', '/learn'],
      ['हिंदी', 'hi', 'hi', '/hi/learn'],
    ]);
  });

  test('leaves room for every navigation link where the header is one row', async ({ page, viewport }) => {
    test.skip((viewport?.width ?? 0) < 1280, 'the navigation has its own row, and scrolls on a phone, below 1280 px');
    // Eleven links, the search box and the switcher share one row from 1280 px; none may be cut off in either language.
    for (const path of ['/', '/hi']) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const nav = page.locator('nav.site-nav');
      expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth), path).toBeLessThanOrEqual(0);
      const last = await nav.locator('a').last().boundingBox();
      const switcher = await page.locator('.lang-switch summary').boundingBox();
      expect(last!.x + last!.width, path).toBeLessThan(switcher!.x);
    }
  });

  test('names Hindi on an English page without fetching a Devanagari font', async ({ page }) => {
    const fonts: string[] = [];
    page.on('response', (r) => r.url().includes('/fonts/') && fonts.push(new URL(r.url()).pathname));
    // The home page has no Devanagari of its own, so any Devanagari font it fetches is the switcher's.
    await page.goto('/');
    await page.locator('.lang-switch summary').click();
    const hindi = page.locator('.lang-switch li a[lang="hi"]');
    await expect(hindi).toBeVisible();
    await expect(hindi).toHaveText('हिंदी');
    await page.evaluate(() => document.fonts.ready);
    // A system face: the page's own stacks would fetch the Devanagari reading font for this one word.
    expect(await hindi.evaluate((a) => getComputedStyle(a).fontFamily)).not.toContain('Devanagari');
    expect(fonts.filter((f) => /-devanagari\.woff2$/.test(f))).toEqual([]);
  });

  test('opens and closes with the keyboard', async ({ page }) => {
    await page.goto('/hi');
    const summary = page.locator('.lang-switch summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.lang-switch ul')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.lang-switch ul')).toBeHidden();
    await expect(summary).toBeFocused();
  });
});

test.describe('translated and untranslated content', () => {
  test('a translated entity is shown in Hindi with its translation review status, and keeps its facts', async ({ page }) => {
    await page.goto(`/hi${TRANSLATED_ENTITY}`);
    await expect(page.locator('h1')).toHaveText('अशोक');
    await expect(page.locator('h1')).not.toHaveAttribute('lang');
    await expect(page.locator('.translation-notice')).toHaveCount(0);
    await expect(page.locator('.entity-lede')).toContainText('तीसरे मौर्य सम्राट');
    await expect(page.locator('.claims li').first()).toContainText('मास्की और गुजर्रा');
    await expect(page.locator('.review-note')).toContainText('अनुवाद की समीक्षा स्थिति: मसौदा');
    // Grades and sources are the English record's: the same number of datings, claims and citations.
    const count = async () => ({ datings: await page.locator('.dating').count(), claims: await page.locator('.claims li .grade').count(), sources: await page.locator('.entity-sources li').count() });
    const hindi = await count();
    await page.goto(TRANSLATED_ENTITY);
    expect(await count()).toEqual(hindi);
    expect(hindi.datings).toBeGreaterThan(0);
  });

  test('routes and extents of a translated entity are in Hindi on its page and on the page of the source they cite', async ({ page }) => {
    await page.goto(`/hi${ROUTES_ENTITY}`);
    const routes = page.locator('section[aria-labelledby="routes"]');
    await expect(routes.locator('h2')).toHaveText('मानचित्र पर मार्ग');
    await expect(routes.locator('.claims > li').first()).toContainText('उत्तरापथ, व्यापार मार्ग');
    await expect(routes.locator('.claims > li').first()).toContainText('पड़ावों के बीच सड़क का ठीक-ठीक रास्ता ज्ञात नहीं है');
    await expect(routes.locator('[lang="en"]')).toHaveCount(0);
    await expect(page.locator('section[aria-labelledby="extent"] .claims > li').first()).toContainText('अशोक के समय (260 ईसा पूर्व से 232 ईसा पूर्व)');
    // Paths, grades and sources are the English record's: as many routes, each with its grade and citations.
    const count = async () => ({ routes: await routes.locator('.claims > li').count(), grades: await routes.locator('.grade').count(), sources: await routes.locator('.dating__sources li').count() });
    const hindi = await count();
    expect(hindi.routes).toBeGreaterThan(0);

    await page.goto(`/hi${ROUTES_SOURCE}`);
    await expect(page.locator('.cited-by')).toContainText('मानचित्र पर मार्ग');
    await expect(page.locator('.cited-by')).toContainText('मानचित्र पर विस्तार');

    await page.goto(ROUTES_ENTITY);
    await expect(routes.locator('h2')).toHaveText('Routes on the map');
    await expect(routes.locator('.claims > li').first()).toContainText('Uttarapatha, trade route');
    expect(await count()).toEqual(hindi);
  });

  test('a place beyond the basemap is said to be beyond it in Hindi, with the extent in Hindi', async ({ page, request }) => {
    const res = await request.get('/data/archive.json');
    expect(res.ok()).toBe(true);
    const all = ((await res.json()) as { entities: { id: string; location?: { name: string; lat: number; lon: number } }[] }).entities;
    const beyond = all.find((e) => e.location && !onBasemap(e.location));
    test.skip(!beyond, 'no entry lies beyond the basemap');
    const [type, slug] = beyond!.id.split('.');
    await page.goto(`/hi/archive/${type}/${slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('place-beyond-map')).toHaveText('यह स्थान कालचक्र मानचित्र की सीमा से बाहर है; मानचित्र 0° से 140°पू और 20°द से 62°उ तक का क्षेत्र दिखाता है।');
    await expect(page.getByRole('link', { name: 'मानचित्र पर देखें', exact: true })).toHaveCount(0);
  });

  test('an untranslated entity shows the English original, says so, and tags it as English', async ({ page, request }) => {
    const untranslated = await untranslatedEntity(request);
    await page.goto(`/hi${untranslated.path}`);
    const notice = page.locator('.translation-notice');
    await expect(notice).toHaveAttribute('data-translation', 'fallback');
    await expect(notice).toContainText('हिंदी अनुवाद अभी नहीं हुआ है');
    await expect(notice.locator('a')).toHaveAttribute('href', untranslated.path);
    await expect(page.locator('h1')).toHaveText(untranslated.name);
    await expect(page.locator('h1')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.entity-lede [lang="en"]').first()).toBeVisible();
    // The interface around it is still Hindi.
    await expect(page.locator('.breadcrumbs a').first()).toHaveText('अभिलेखागार');
  });

  test('the e2e fixture entity, the fallback subject once every real entity is translated, is built and shown in the English fallback', async ({ page, request }) => {
    // Proven now, so the fallback tests still have a working subject the day the last real entity is translated.
    const res = await page.goto(`/hi${FIXTURE_ENTITY.path}`);
    expect(res?.status(), 'build with `npm run build:e2e`, which adds e2e/fixtures/content to the content roots').toBe(200);
    await expect(page.locator('.translation-notice')).toHaveAttribute('data-translation', 'fallback');
    await expect(page.locator('h1')).toHaveText(FIXTURE_ENTITY.name);
    await expect(page.locator('h1')).toHaveAttribute('lang', 'en');
    expect((await request.get(`/data/kaalchakra/${FIXTURE_ENTITY.id}.json`)).status()).toBe(200);
    expect((await request.get(`/data/hi/kaalchakra/${FIXTURE_ENTITY.id}.json`)).status()).toBe(404);
    // The open data export is the real content alone, so even this build never exports the fixture.
    const archive = (await (await request.get('/data/archive.json')).json()) as { entities: { id: string }[] };
    expect(archive.entities.map((e) => e.id)).not.toContain(FIXTURE_ENTITY.id);
  });

  test('a translated article keeps every citation of the English article', async ({ page }) => {
    await page.goto(`/hi${TRANSLATED_ARTICLE}`);
    await expect(page.locator('h1')).toHaveText('प्राचीन भारत में प्लास्टिक शल्यचिकित्सा');
    await expect(page.locator('.article-content h2').first()).toHaveText('ग्रंथ और उसके स्तर');
    const hindi = { cites: await page.locator('.article-content sup.cite a').count(), refs: await page.locator('.references ol > li').count() };
    await page.goto(TRANSLATED_ARTICLE);
    expect({ cites: await page.locator('.article-content sup.cite a').count(), refs: await page.locator('.references ol > li').count() }).toEqual(hindi);
    expect(hindi.cites).toBeGreaterThan(3);
  });

  test('an untranslated article shows the English original, marked', async ({ page, request }) => {
    // The e2e fixture article: every real article is translated, and no language translates the fixture.
    const res = await page.goto(`/hi${FIXTURE_ARTICLE.path}`);
    expect(res?.status(), 'build with `npm run build:e2e`, which adds e2e/fixtures/content and its articles to the content roots').toBe(200);
    await expect(page.locator('.translation-notice')).toHaveAttribute('data-translation', 'fallback');
    await expect(page.locator('h1')).toHaveText(FIXTURE_ARTICLE.title);
    await expect(page.locator('.article-content')).toHaveAttribute('lang', 'en');
    // Links inside the English text still lead to Hindi pages; the fixture's body links the site, so this is never vacuous.
    const internal = await page.locator('.article-content a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(internal.length).toBeGreaterThan(0);
    expect(internal.filter((h) => !h?.startsWith('/hi/'))).toEqual([]);
    // The open data export is the real content alone, so even this build never exports the fixture.
    const archive = (await (await request.get('/data/archive.json')).json()) as { articles: { category: string; slug: string }[] };
    expect(archive.articles.map((a) => `${a.category}/${a.slug}`)).not.toContain(FIXTURE_ARTICLE.ref);
  });

  test('lists mix translated and untranslated entries, each tagged with its own language', async ({ page, request }) => {
    const untranslated = await untranslatedEntity(request);
    /** The record's link in its type's list, on whichever page of it the record is. */
    const inList = async (path: string) => {
      const list = `/hi${path.slice(0, path.lastIndexOf('/'))}`;
      const link = page.locator(`.az-list a[href="/hi${path}"]`);
      for (let n = 1; ; n++) {
        const res = await page.goto(n === 1 ? list : `${list}/page/${n}`);
        expect(res?.status(), `${path} is on no page of ${list}`).toBe(200);
        if (await link.count()) return link;
      }
    };
    const translated = await inList(TRANSLATED_ENTITY);
    await expect(translated).toHaveText('अशोक');
    await expect(translated).not.toHaveAttribute('lang');
    await expect(await inList(untranslated.path)).toHaveAttribute('lang', 'en');
  });
});

test.describe('search engines', () => {
  const alternates = (page: Page) => page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => Object.fromEntries(links.map((l) => [l.getAttribute('hreflang'), new URL(l.getAttribute('href')!).pathname])));
  const canonical = async (page: Page) => new URL((await page.locator('link[rel="canonical"]').getAttribute('href'))!).pathname;

  test('a translated page names both languages and is canonical in its own', async ({ page }) => {
    for (const prefix of ['', '/hi']) {
      await page.goto(`${prefix}${TRANSLATED_ENTITY}`);
      expect(await alternates(page)).toEqual({ en: TRANSLATED_ENTITY, hi: `/hi${TRANSLATED_ENTITY}`, 'x-default': TRANSLATED_ENTITY });
      expect(await canonical(page)).toBe(`${prefix}${TRANSLATED_ENTITY}`);
    }
  });

  test('a page shown in the English fallback is not offered as a Hindi page', async ({ page, request }) => {
    const { path } = await untranslatedEntity(request);
    await page.goto(`/hi${path}`);
    expect(await alternates(page)).toEqual({ en: path, 'x-default': path });
    expect(await canonical(page)).toBe(path);
    await page.goto(path);
    expect(await alternates(page)).toEqual({ en: path, 'x-default': path });
  });

  test('a source page is indexable in English only, and only when cited at least twice; no source page names another language', async ({ page, request }) => {
    const robots = page.locator('meta[name="robots"]');
    const records = page.locator('.cited-by a[href^="/archive/"]');
    // Cited by many records: the English page is indexable and lists them.
    await page.goto(ROUTES_SOURCE);
    await expect(robots).toHaveCount(0);
    expect(await alternates(page)).toEqual({});
    expect(await canonical(page)).toBe(ROUTES_SOURCE);
    // Each citing record once, in one list.
    const hrefs = await records.evaluateAll((links) => links.map((l) => l.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(1);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    // The same data under Hindi labels: noindex, still followed, with no English alternate.
    await page.goto(`/hi${ROUTES_SOURCE}`);
    await expect(robots).toHaveAttribute('content', 'noindex, follow');
    expect(await alternates(page)).toEqual({});
    expect(await canonical(page)).toBe(`/hi${ROUTES_SOURCE}`);
    await expect(page.locator('.cited-by a[href^="/hi/archive/"]')).toHaveCount(hrefs.length);
    await expect(page.locator('#cited-by')).toBeVisible();
    // A work cited once, taken from the bibliography, which still links it: noindex, unchanged, and still served as Markdown.
    const thin = (await (await request.get('/sources/by-letter/a')).text()).match(/<a [^>]*href="(\/sources\/[a-z0-9-]+)"[^>]*>source record, cited by 1 item<\/a>/)?.[1];
    expect(thin).toBeDefined();
    await page.goto(thin!);
    await expect(robots).toHaveAttribute('content', 'noindex, follow');
    expect(await alternates(page)).toEqual({});
    expect(await canonical(page)).toBe(thin);
    await expect(page.locator('#cited-by')).toBeVisible();
    await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', new RegExp(`${thin}\\.md$`));
    expect((await request.get(`${thin}.md`)).status()).toBe(200);
  });

  test('interface pages name both languages', async ({ page }) => {
    for (const path of ['/', '/archive', '/kaalchakra', '/learn', '/methodology', '/search']) {
      await page.goto(`/hi${path === '/' ? '' : path}`);
      expect(await alternates(page), path).toEqual({ en: path, hi: path === '/' ? '/hi' : `/hi${path}`, 'x-default': path });
    }
  });
});

test.describe('search in each language', () => {
  async function firstResult(page: Page, path: string) {
    await page.goto(path);
    const first = page.locator('.search-result a').first();
    await expect(first).toBeVisible();
    return first.getAttribute('href');
  }

  test('Hindi search finds Hindi pages by their Hindi names', async ({ page }) => {
    expect(await firstResult(page, `/hi/search?q=${encodeURIComponent('अशोक')}`)).toBe('/hi/archive/person/ashoka');
    expect(await firstResult(page, `/hi/search?q=${encodeURIComponent('सुश्रुत संहिता')}`)).toBe('/hi/archive/text/sushruta-samhita');
  });

  test('Hindi search finds a word whose consonants a commoner word shares, on every page that has it', async ({ page }) => {
    // Pagefind files these with कारण, वरुण and पुराण, which rank higher; the page then showed nothing, or one record.
    for (const word of ['कर्ण', 'वर्ण', 'पूर्ण']) {
      await page.goto(`/hi/search?q=${encodeURIComponent(word)}`);
      await expect(page.locator('.search-result mark').filter({ hasText: word }).first()).toBeVisible();
      expect(await page.locator('.search-result').count(), word).toBeGreaterThan(5);
    }
  });

  test('a misspelt Hindi word shows similar spellings and says so, to screen readers too', async ({ page }) => {
    const status = page.locator('.search-status');
    const word = 'जमदग्नी';
    await page.goto(`/hi/search?q=${encodeURIComponent(word)}`);
    await expect(status).toHaveText(new RegExp(`^“${word}” का सटीक मिलान नहीं मिला। मिलती-जुलती वर्तनियाँ दिखाई जा रही हैं। \\d+ परिणाम।$`));
    // The line is in the live region that announces the result count, not beside it.
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('.search-result mark').filter({ hasText: 'जमदग्नि' }).first()).toBeVisible();
    // Typed over with an exact word, and then with nonsense, the line goes.
    await page.locator('#search-q').fill('कर्ण');
    await expect(status).toHaveText(/^“कर्ण” के लिए \d+ परिणाम।$/);
    await page.locator('#search-q').fill('झझझझटटट');
    await expect(status).toHaveText('“झझझझटटट” के लिए 0 परिणाम।');
    await expect(page.locator('.search-result')).toHaveCount(0);
    // A filter that leaves a similar spelling no result gives the plain empty state; an exact word it excludes is no misspelling.
    for (const q of [word, 'कर्ण']) {
      await page.goto(`/hi/search?q=${encodeURIComponent(q)}&kind=debate`);
      await expect(status).toContainText('0 परिणाम');
      await expect(status).not.toContainText('सटीक मिलान');
    }
    await page.goto(`/search?q=${encodeURIComponent('अर्जून')}`);
    await expect(status).toHaveText(/^No exact match for “अर्जून”\. Showing similar spellings\. \d+ results?\.$/);
  });

  test('Hindi search still finds a translated record by its English name, and stays in Hindi', async ({ page }) => {
    expect(await firstResult(page, '/hi/search?q=Ashoka')).toBe('/hi/archive/person/ashoka');
    const hrefs = await page.locator('.search-result a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.filter((h) => !h?.startsWith('/hi/'))).toEqual([]);
  });

  test('English search is unchanged and never returns a Hindi page', async ({ page }) => {
    expect(await firstResult(page, '/search?q=Ashoka')).toBe('/archive/person/ashoka');
    const hrefs = await page.locator('.search-result a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.filter((h) => h?.startsWith('/hi'))).toEqual([]);
  });

  test('the header search box searches in the current language', async ({ page }) => {
    // From a light page: this is about which language the box searches in, not about a heavy page's hydration.
    await page.goto('/hi/methodology');
    await page.locator('#site-search').fill('Maurya');
    await page.locator('#site-search').press('Enter');
    await expectUrl(page, /\/hi\/search\?q=Maurya$/);
    await expect(page.locator('.search-result').first()).toBeVisible();
  });
});

test.describe('Kaalchakra in Hindi', () => {
  test('shows translated entries, links to Hindi pages and keeps its state under /hi', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/hi/kaalchakra?view=list&id=person.ashoka');
    await expect(page.locator('.kc-panel h2').first()).toHaveText('अशोक', { timeout: 20_000 });
    await expect(page.locator('.kc-panel a.btn--primary')).toHaveAttribute('href', '/hi/archive/person/ashoka');
    // The interactive views are English for now, and say so.
    await expect(page.locator('.kc-page .translation-notice')).toBeVisible();
    await expect(page.locator('.kc-page [lang="en"] .kc-toolbar')).toBeVisible();
    // Changing the view rewrites the address in place, still under /hi.
    await page.locator('.kc-toolbar button', { hasText: 'River' }).click();
    await expectUrl(page, /\/hi\/kaalchakra\?id=person\.ashoka&view=river$/);
    expect(errors).toEqual([]);
  });

  /** The Kaalchakra data files a page asks for, by path. */
  function dataRequests(page: Page): string[] {
    const data: string[] = [];
    page.on('request', (r) => {
      const { pathname } = new URL(r.url());
      if (pathname.startsWith('/data/')) data.push(pathname);
    });
    return data;
  }

  test('the first paint loads the shared core and the Hindi names; text loads when it is used, in Hindi where it is translated', async ({ page }) => {
    const errors = collectErrors(page);
    const data = dataRequests(page);
    await page.goto('/hi/kaalchakra?view=list');
    await page.locator('.kc-list:not([aria-busy])').waitFor({ timeout: 30_000 });
    // The preload hints and the fetches may each show as a request.
    expect([...new Set(data)].sort()).toEqual(['/data/hi/kaalchakra-names.json', '/data/kaalchakra.json']);

    // A translated entry is listed under its Hindi name, tagged as Hindi inside the English interface, and reads the Hindi text file.
    const ashoka = page.locator('.kc-list button', { has: page.locator('span[lang="hi"]', { hasText: /^अशोक$/ }) });
    await ashoka.click();
    await expect(page.locator('.kc-panel h2')).toHaveText('अशोक');
    await expect(page.locator('.kc-panel h2')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('.kc-panel__summary')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('.kc-panel__summary')).toContainText('मौर्य सम्राट');
    expect(data).toContain('/data/hi/kaalchakra/person.ashoka.json');
    expect(data).not.toContain('/data/kaalchakra/person.ashoka.json');
    expect(data).not.toContain('/data/hi/kaalchakra-search.json');

    // The filter reads the Hindi search file, and finds a translated entry by its Hindi name and by its English one.
    const toggle = page.locator('.kc-filters-toggle');
    if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
    const filter = page.getByLabel('Filter entries');
    await filter.focus();
    await expect.poll(() => data.includes('/data/hi/kaalchakra-search.json')).toBe(true);
    expect(data).not.toContain('/data/kaalchakra-search.json');
    for (const word of ['अशोक', 'Ashoka']) {
      await filter.fill(word);
      await expect(ashoka).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('an entry without a translation shows the English text, tagged as English, and links to its Hindi page', async ({ page, request }) => {
    const errors = collectErrors(page);
    const data = dataRequests(page);
    const untranslated = await untranslatedEntity(request);
    const english = await (await request.get(`/data/kaalchakra/${untranslated.id}.json`)).json();
    expect((await request.get(`/data/hi/kaalchakra/${untranslated.id}.json`)).status()).toBe(404);
    await page.goto(`/hi/kaalchakra?view=list&id=${untranslated.id}`);
    await expect(page.locator('.kc-panel__summary')).toHaveText(english.summary, { timeout: 30_000 });
    // Nothing in the panel claims to be Hindi: its English text takes the language of the interface around it.
    await expect(page.locator('.kc-panel h2')).not.toHaveAttribute('lang', /.*/);
    await expect(page.locator('.kc-panel__summary')).not.toHaveAttribute('lang', /.*/);
    expect(await page.locator('.kc-panel__summary').evaluate((el) => el.closest('[lang]')?.getAttribute('lang'))).toBe('en');
    await expect(page.locator('.kc-panel a.btn--primary')).toHaveAttribute('href', `/hi${untranslated.path}`);
    expect(data).toContain(`/data/kaalchakra/${untranslated.id}.json`);
    // Its text is never asked for in Hindi. The text of its Earlier and Later neighbours is requested in advance, in
    // Hindi where they are translated, so only this entry's own file is checked.
    expect(data).not.toContain(`/data/hi/kaalchakra/${untranslated.id}.json`);
    expect(errors).toEqual([]);
  });

  test('a link to a translated entry paints its panel complete in Hindi, with no loading state', async ({ page, request }) => {
    const text = await (await request.get('/data/hi/kaalchakra/person.ashoka.json')).json();
    const core = await (await request.get('/data/kaalchakra.json')).json();
    const names = await (await request.get('/data/hi/kaalchakra-names.json')).json();
    const search = await (await request.get('/data/hi/kaalchakra-search.json')).json();
    // One build wrote them all: text from another build is not shown beside the core.
    expect([names.version, text.version, search.version]).toEqual([core.version, core.version, core.version]);
    await page.goto('/hi/kaalchakra?view=list&id=person.ashoka');
    await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible({ timeout: 30_000 });
    // Read at once, without waiting: the panel arrives in the same commit as the live toolbar.
    expect(await page.locator('.kc-panel__summary').evaluate((el) => el.textContent)).toBe(text.summary);
    expect(await page.locator('.kc-panel h2').evaluate((el) => el.textContent)).toBe(names.names['person.ashoka'].name);
  });

  test('the Map view draws a translated entry with its Hindi route and place names', async ({ page }) => {
    const names = await (await page.request.get('/data/hi/kaalchakra-names.json')).json();
    const maurya = names.names['polity.maurya-empire'];
    await page.goto('/hi/kaalchakra?view=map&id=polity.maurya-empire');
    await expect(page.locator('.kc-panel h2')).toHaveText(maurya.name, { timeout: 30_000 });
    await expect(page.locator(`.kc-map [aria-label*="${maurya.routes[0]}"]`).first()).toBeAttached();
  });

  test('a merged entity keeps its Hindi deep link', async ({ page, request }) => {
    await expectMergedDeepLink(request, '/hi/kaalchakra?id=concept.rigvedic-sarasvati', '/hi/kaalchakra?id=concept.ghaggar-hakra-sarasvati-debate');
    await page.goto('/hi/kaalchakra?id=concept.rigvedic-sarasvati');
    await expectUrl(page, /[?&]id=concept\.ghaggar-hakra-sarasvati-debate(&|$)/);
  });
});

test.describe('not found', () => {
  test('an unknown address in any language is a 404 that speaks every language', async ({ page }) => {
    for (const path of ['/hi/no-such-page', '/hi/archive/person/no-such-person', '/xx/history']) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
      await expect(page.locator('h1')).toHaveText('Page not found');
      await expect(page.locator('section[lang="hi"] h2')).toHaveText('पृष्ठ नहीं मिला');
      await expect(page.locator('section[lang="hi"] a').first()).toHaveAttribute('href', '/hi');
      // There is no page to keep here, so the switcher leads to each language's home page.
      expect(await page.locator('.lang-switch li a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(['/', '/hi']);
    }
    await noSeriousA11yViolations(page);
  });
});
