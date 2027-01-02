import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { formatCount } from '../src/lib/content/open-data';
import { untranslatedEntity } from './i18n-samples';
import { CLOUDFLARE, cancelledLoad, rscPayload } from './target';
import { expectUrl } from './url';

/** Stable pages, also measured by Lighthouse CI (lighthouserc.js). */
const ENTITY = '/archive/artifact/ashoka-major-rock-edict-xiii';
const ARTICLE_WITH_TABLE = '/music/the-72-melakartas';

async function firstEntityHref(page: Page): Promise<string> {
  await page.goto('/archive');
  const href = await page.locator('a.card[href^="/archive/"]').first().getAttribute('href');
  expect(href).toBeTruthy();
  return href!;
}

async function noSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Collects uncaught errors and console errors; assert on the array at the end of a test. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

/** Opens the Kaalchakra and waits until the interactive views (not the server fallback) are on screen. */
async function openKaalchakra(page: Page, query = '') {
  await page.goto(`/kaalchakra${query}`);
  await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible();
}

/** On a phone the text filter and kind chips sit behind the Filters button; elsewhere it is hidden and they always show. */
async function showFilters(page: Page) {
  const toggle = page.locator('.kc-filters-toggle');
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}

function viewButton(page: Page, name: 'Wheel' | 'River' | 'List') {
  return page.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });
}

function lensButton(page: Page, name: 'Both lenses' | 'Scholarship' | 'Tradition') {
  return page.getByRole('group', { name: 'Lens' }).getByRole('button', { name, exact: true });
}

/**
 * Waits for the List view to be complete: it renders the first screenful, then the rest, aria-busy until done.
 * waitFor rather than expect().toBeVisible(): every failed toBeVisible check takes an accessibility snapshot of the
 * whole page in the page's own thread, which with the archive listed holds Firefox for a second or more each time
 * and starves the very rendering it waits for.
 */
async function listComplete(page: Page) {
  await page.locator('.kc-list:not([aria-busy])').waitFor();
}

/** Entries the list shows: a wheel cluster's own row is a group around its members, not an entry. */
async function listCount(page: Page): Promise<number> {
  await listComplete(page);
  return page.locator('.kc-list li:not(.kc-list__group)').count();
}

/** The address bar follows the state after a short debounce. */
async function settledUrl(page: Page, pattern: RegExp): Promise<URL> {
  await expectUrl(page, pattern);
  return new URL(page.url());
}

// Every route type, in both colour schemes; the desktop and mobile projects double this.
const ROUTES: { name: string; path: string; ready?: string }[] = [
  { name: 'home', path: '/' },
  { name: 'kaalchakra wheel', path: '/kaalchakra', ready: '.kc-wheel' },
  { name: 'kaalchakra wheel spun to a tradition entry', path: '/kaalchakra?id=cosmology.kali-yuga', ready: '.kc-hub__tag:visible' },
  { name: 'kaalchakra river', path: '/kaalchakra?view=river', ready: '.kc-river' },
  { name: 'kaalchakra list', path: '/kaalchakra?view=list', ready: '.kc-list:not([aria-busy])' },
  { name: 'kaalchakra selection', path: `/kaalchakra?view=list&id=artifact.ashoka-major-rock-edict-xiii`, ready: '.kc-panel .dating' },
  { name: 'entity', path: ENTITY, ready: '.dating' },
  { name: 'article with a table', path: ARTICLE_WITH_TABLE, ready: '.article-content table' },
  { name: 'category', path: '/history', ready: 'a.card' },
  { name: 'archive', path: '/archive', ready: 'a.card' },
  { name: 'archive listing', path: '/archive/event/page/2', ready: '.az-list a' },
  { name: 'archive listing by kind', path: '/archive/by-kind/person', ready: '.az-list a' },
  { name: 'sources', path: '/sources', ready: '.biblio a' },
  { name: 'sources under a letter', path: '/sources/by-letter/a', ready: '.biblio a' },
  { name: 'corrections', path: '/corrections', ready: '.correction-list a' },
  { name: 'corrections of a day', path: '/corrections/2026-11-22', ready: '.correction' },
  { name: 'methodology', path: '/methodology' },
  { name: 'open data', path: '/data', ready: '.data-file' },
  { name: 'search', path: '/search' },
  { name: 'search results', path: '/search?q=Harappa', ready: '.search-result' },
  { name: 'not found', path: '/no-such-page' },
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme}: pages render, are accessible and fit the viewport`, () => {
    test.use({ colorScheme });
    for (const r of ROUTES) {
      test(r.name, async ({ page }) => {
        // A full-page axe scan scales with DOM size, and the largest lists exceed the default 30s budget under parallel load.
        test.slow();
        const errors = collectErrors(page);
        const res = await page.goto(r.path);
        expect(res?.status()).toBe(r.name === 'not found' ? 404 : 200);
        await expect(page.locator('h1').first()).toBeVisible();
        await expect(page.locator('.draft-notice')).toContainText('awaiting human editorial review');
        // waitFor, for the reason given at listComplete: on the List view a failed toBeVisible check stalls Firefox.
        if (r.ready) await page.locator(r.ready).first().waitFor();
        await noHorizontalScroll(page);
        await noSeriousA11yViolations(page);
        // The browser logs the 404 document itself as a failed resource.
        expect(errors.filter((e) => !(r.name === 'not found' && e.includes('404')))).toEqual([]);
      });
    }
  });
}

test.describe('content pages', () => {
  test('every record type has a static A to Z listing, reached from the footer, that links its records', async ({ page, request }) => {
    // Plain HTML first, as a crawler reads it: the records are <a href> links in the served page, not added by a script.
    const html = await (await request.get('/archive/event')).text();
    const records = new Set([...html.matchAll(/<a [^>]*href="(\/archive\/event\/[a-z0-9-]+)"/g)].map((m) => m[1]));
    expect(records.size).toBeGreaterThan(100);
    expect(html).toContain('href="/archive/event/page/2"');
    expect(html).toContain('<link rel="canonical" href="https://www.thebharatrepo.com/archive/event"/>');
    // The footer links every language's listings, so a Hindi record is three clicks from / as well as from /hi.
    expect(await (await request.get('/')).text()).toMatch(/<a href="\/hi\/archive\/event" hrefLang="hi">/i);

    const errors = collectErrors(page);
    await page.goto('/');
    await page.locator('.site-footer').getByRole('link', { name: 'Events' }).click();
    await expectUrl(page, /\/archive\/event$/);
    await expect(page.locator('h1')).toHaveText('Events, A to Z');
    await expect(page.getByRole('navigation', { name: 'Record types' }).locator('[aria-current="page"]')).toContainText('Events');
    const pager = page.getByRole('navigation', { name: 'Pages' }).first();
    await expect(pager.locator('[aria-current="page"] .pager__num')).toHaveText('1');
    await pager.locator('a.pager__page').first().click();
    await expectUrl(page, /\/archive\/event\/page\/2$/);
    await expect(page.getByRole('navigation', { name: 'Pages' }).first().locator('[aria-current="page"] .pager__num')).toHaveText('2');
    const first = page.locator('.az-list a').first();
    const name = (await first.textContent())!.trim();
    await first.click();
    await expectUrl(page, /\/archive\/event\/[a-z0-9-]+$/);
    await expect(page.locator('h1')).toHaveText(name);
    // The record's breadcrumb leads back to its type's listing.
    await expect(page.locator('.breadcrumbs a').nth(1)).toHaveAttribute('href', '/archive/event');
    expect(errors).toEqual([]);
  });

  test('a record page links related records beyond its own connections', async ({ page }) => {
    await page.goto('/archive/person/ashoka');
    const related = page.locator('section[aria-labelledby="related"]');
    await expect(related.getByRole('heading', { name: 'Related records' })).toBeVisible();
    const links = related.locator('a[href^="/archive/"]');
    await expect(links).toHaveCount(8);
    const hrefs = await links.evaluateAll((list) => list.map((a) => a.getAttribute('href')));
    const connections = await page.locator('.relgraph a[href^="/archive/"]').evaluateAll((list) => list.map((a) => a.getAttribute('href')));
    expect(hrefs.filter((h) => connections.includes(h) || h === '/archive/person/ashoka')).toEqual([]);
  });

  test('entity page shows datings with grades and sources, and its place in time', async ({ page }) => {
    const href = await firstEntityHref(page);
    await page.goto(href);
    await expect(page.getByRole('heading', { name: 'When, and how we know' })).toBeVisible();
    await expect(page.locator('.dating').first()).toBeVisible();
    await expect(page.locator('.dating__sources li').first()).toBeVisible();
    await expect(page.locator('.kc-strip')).toBeVisible();
  });

  test('a tradition-only entity is marked as tradition in its Kaalchakra strip, among traditional neighbours', async ({ page }) => {
    await page.goto('/archive/cosmology/kali-yuga');
    await expect(page.locator('.kc-strip__head')).toContainText('(tradition)');
    await page.goto('/archive/cosmology/kalpa');
    const strip = page.locator('.kc-strip');
    await expect(strip.locator('.kc-strip__head')).toContainText('(tradition)');
    await expect(strip.locator('a[href="/archive/event/indian-plate-asia-collision"]')).toHaveCount(0);
    await expect(strip.locator('a[href="/archive/concept/siwalik-fossil-record"]')).toHaveCount(0);
    expect(await strip.locator('.kc-strip__nb a[href^="/archive/cosmology/"]').count()).toBeGreaterThan(0);
    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
  });

  test('article tables render as tables', async ({ page }) => {
    await page.goto(ARTICLE_WITH_TABLE);
    await expect(page.locator('.article-content table th').first()).toBeVisible();
    await expect(page.locator('.article-content')).not.toContainText('| ---');
  });

  test('article header shows every dating with its sources', async ({ page }) => {
    await page.goto('/philosophy/mandukya-upanishad');
    const datings = page.locator('.article-header .dating');
    await expect(datings).toHaveCount(2);
    await expect(page.locator('.article-header .dating--tradition')).toContainText('Vedanta sampradaya');
    const flood = page.locator('.article-header .dating__sources a[href="https://doi.org/10.1111/b.9780631215356.2005.00005.x"]');
    await expect(flood).toBeVisible();
    await expect(flood).toContainText('The Blackwell Companion to Hinduism');
    // Two sources cited in the text and one cited only for a dating: all three are numbered references.
    // The labelled aside is matched by its attributes, not getByRole('complementary'): in Playwright's Firefox a named
    // role query that resolves an aria-labelledby name, before or after an axe scan, crashes the page (docs/testing/firefox-axe-crash.md).
    await expect(page.locator('aside.evidence-summary[aria-labelledby="evidence-summary-title"]').getByRole('link', { name: '3 references' })).toBeVisible();
    await expect(page.locator('#evidence-summary-title')).toHaveText('Evidence at a glance');
    await expect(page.locator('.references ol > li')).toHaveCount(3);
    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
  });

  test('article page renders numbered citations, references and share links', async ({ page }) => {
    await page.goto('/history');
    await page.locator('a.card').first().click();
    await expect(page.locator('sup.cite a').first()).toBeVisible();
    expect(await page.locator('.references li').count()).toBeGreaterThan(0);
    const share = page.locator('.share-buttons');
    await expect(share.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
    await expect(share.getByRole('link', { name: 'Share on X' })).toHaveAttribute('target', '_blank');
    await expect(share.getByRole('button', { name: 'Copy link' })).toBeVisible();
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`share links take a visible focus ring and keep their brand discs in the ${colorScheme} theme`, async ({ page, browserName }) => {
      test.skip(browserName === 'webkit', 'WebKit does not Tab to links by default');
      await page.emulateMedia({ colorScheme });
      await page.goto(ARTICLE_WITH_TABLE);
      const x = page.locator('.share-buttons').getByRole('link', { name: 'Share on X' });
      await x.scrollIntoViewIfNeeded();
      // Keyboard focus, so :focus-visible applies: Tab from the link before it.
      await page.locator('.share-buttons').getByRole('link', { name: 'Share on Facebook' }).focus();
      await page.keyboard.press('Tab');
      await expect(x).toBeFocused();
      const ring = await x.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, focus: getComputedStyle(document.documentElement).getPropertyValue('--focus').trim() };
      });
      expect(ring.style).toBe('solid');
      expect(ring.width).toBe('2px');
      const hex = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
      expect(hex(ring.color)).toBe(ring.focus);
      // X's mark is black on a light page and white on a dark one.
      const disc = await x.locator('.share-icon__disc').evaluate((el) => getComputedStyle(el).fill);
      expect(disc).toBe(colorScheme === 'light' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
    });
  }

  test('search finds entities and articles, and says so when nothing matches', async ({ page }) => {
    await page.goto('/search?q=Harappa');
    await expect(page.locator('.search-result').first()).toBeVisible();
    await expect(page.locator('.search-status')).toHaveText(/^\d+ results? for “Harappa”\.$/);
    await page.goto('/search?q=zzzzqqqq');
    await expect(page.locator('.search-status')).toContainText('0 results for');
  });

  test('the header search box opens results', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Search the archive' }).fill('Ashoka');
    await page.getByRole('searchbox', { name: 'Search the archive' }).press('Enter');
    await expectUrl(page, /\/search\?q=Ashoka/);
    await expect(page.locator('.search-result').first()).toBeVisible();
  });
});

test.describe('navigation', () => {
  test('the main navigation reaches every section and marks the current one', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });

    await nav.getByRole('link', { name: 'Kaalchakra' }).click();
    await expectUrl(page, /\/kaalchakra$/);
    await expect(page.locator('h1')).toHaveText('The wheel of time');
    await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Kaalchakra' })).toHaveAttribute('aria-current', 'page');

    await nav.getByRole('link', { name: 'Archive' }).click();
    await expectUrl(page, /\/archive$/);
    await expect(nav.getByRole('link', { name: 'Archive' })).toHaveAttribute('aria-current', 'page');

    await nav.getByRole('link', { name: 'History' }).click();
    await expectUrl(page, /\/history$/);
    const article = page.locator('a.card').first();
    const title = (await article.locator('h2, h3').first().textContent())!.trim();
    await article.click();
    await expect(page.locator('h1')).toHaveText(title);
    // An article stays under its section in the navigation.
    await expect(nav.getByRole('link', { name: 'History' })).toHaveAttribute('aria-current', 'page');

    await page.goBack();
    await expectUrl(page, /\/history$/);
    await page.getByRole('link', { name: 'The Bharat Repo, home' }).click();
    await expectUrl(page, /\/$/);
    expect(errors).toEqual([]);
  });

  /**
   * Prefetching and soft navigation fetch RSC payload files that the Cloudflare build lays out and trims
   * (scripts/build-cloudflare.ts removes the `__next._full.txt` copies no browser asks for). A file the router wants
   * and the host lacks is a 404 here, and a soft navigation that fell back to a full page load loses the marker.
   */
  test('soft navigation and link prefetching ask only for files the host serves', async ({ page, baseURL }) => {
    const errors = collectErrors(page);
    const failed: string[] = [];
    const payloads: string[] = [];
    const prefetchedRecords: string[] = [];
    page.on('request', (r) => {
      const { pathname } = new URL(r.url());
      if (/^\/(?:hi\/)?(?:archive|sources|corrections|methodology|data)(?:\/|$)/.test(pathname) && (r.method() === 'HEAD' || pathname.includes('/__next.') || r.headers()['next-router-prefetch'])) prefetchedRecords.push(`${r.method()} ${pathname}`);
    });
    page.on('response', (r) => {
      const url = new URL(r.url());
      if (url.origin !== new URL(baseURL!).origin) return;
      if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${url.pathname}`);
      if (url.pathname.endsWith('.txt')) payloads.push(decodeURIComponent(url.pathname));
    });
    // Prefetches that a navigation made needless are cancelled, and images cut short, which the
    // browsers log as errors (cancelledLoad in ./target); every response the host gave, and so every missing file, is in `failed`.
    const hostErrors = () => errors.filter((e) => !cancelledLoad(e));
    const settle = async () => {
      // Links prefetch as they scroll into view.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForLoadState('networkidle');
    };
    const softNavigated = () => page.evaluate(() => (window as unknown as { __softNav?: boolean }).__softNav === true);

    for (const [home, history] of [
      ['/', '/history'],
      ['/hi', '/hi/history'],
    ] as const) {
      await page.goto(home);
      await page.evaluate(() => ((window as unknown as { __softNav?: boolean }).__softNav = true));
      await settle();
      await page.locator(`header a[href="${history}"]`).first().click();
      await expectUrl(page, new RegExp(`${history}$`));
      await settle();
      const article = page.locator(`main a.card[href^="${history}/"]`).first();
      const title = (await article.locator('h2, h3').first().textContent())!.trim();
      await article.click();
      await expect(page.locator('h1')).toHaveText(title);
      await settle();
      const prefix = home === '/' ? '' : home;
      await page.locator(`main a[href^="${prefix}/archive/"]`).first().click();
      await expectUrl(page, new RegExp(`${prefix}/archive/[a-z-]+/[a-z0-9-]+$`));
      await settle();
      // From the record to a connected record, to one of its sources, then back twice and forward once.
      const visited = [page.url()];
      for (const link of ['.relgraph__nodes a', 'main a.source-record']) {
        const heading = await page.locator('h1').first().textContent();
        await page.locator(link).first().click();
        await expect(page.locator('h1').first()).not.toHaveText(heading!);
        await settle();
        visited.push(page.url());
      }
      expect(new URL(visited[2]).pathname).toMatch(new RegExp(`^${prefix}/sources/`));
      await page.goBack();
      await expect(page).toHaveURL(visited[1]);
      await page.goBack();
      await expect(page).toHaveURL(visited[0]);
      await page.goForward();
      await expect(page).toHaveURL(visited[1]);
      await page.goBack();
      await expect(page).toHaveURL(visited[0]);
      await page.goBack();
      await expectUrl(page, new RegExp(`${history}/[a-z0-9-]+$`));
      expect(await softNavigated(), `${home}: every navigation stayed in the page`).toBe(true);
    }

    // The links the Kaalchakra's panel renders in the browser, which the build cannot check in a payload.
    await page.goto('/kaalchakra?id=person.rama');
    await page.evaluate(() => ((window as unknown as { __softNav?: boolean }).__softNav = true));
    await page.waitForLoadState('networkidle');
    await page.locator('.kc-panel a.btn--primary').click();
    await expectUrl(page, /\/archive\/person\/rama$/);
    await settle();
    expect(await softNavigated()).toBe(true);

    await page.waitForLoadState('networkidle');
    expect(failed).toEqual([]);
    expect(hostErrors()).toEqual([]);
    // No link prefetches an archive or source page or a page every page links, whose segment files the Cloudflare build leaves out
    // (removeUnprefetchedSegments in scripts/build-cloudflare.ts). `next start` serves a prefetch from the page's own URL.
    expect(prefetchedRecords).toEqual([]);
    if (CLOUDFLARE) {
      // The export's router fetches the route tree and segment files to prefetch, never the whole-page copy.
      expect(payloads.some((p) => p.endsWith('/__next._tree.txt'))).toBe(true);
      expect(payloads.some((p) => p.endsWith('.__PAGE__.txt'))).toBe(true);
      expect(payloads.filter((p) => p.endsWith('/__next._full.txt'))).toEqual([]);
    }
  });

  test('a page payload the host does not have falls back to a full page load', async ({ page }) => {
    await page.goto('/archive/person/rama');
    await page.waitForLoadState('networkidle');
    const link = page.locator('.relgraph__nodes a').first();
    const target = new URL((await link.getAttribute('href'))!, page.url()).pathname;
    // As after a deployment that dropped the page's payload: the router's own request finds nothing.
    await page.route(
      (url) => url.pathname === `${target}.txt` || url.pathname === target,
      (route) => (route.request().resourceType() === 'fetch' ? route.fulfill({ status: 404, contentType: 'text/html', body: '<!DOCTYPE html>' }) : route.continue()),
    );
    await page.evaluate(() => ((window as unknown as { __softNav?: boolean }).__softNav = true));
    await link.click();
    await page.waitForFunction(() => !(window as unknown as { __softNav?: boolean }).__softNav);
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.contentType)).toBe('text/html');
  });

  test('every main navigation link is shown whole, on one row from a 768 px tablet up', async ({ page }) => {
    // On phone and touch projects this measures the touch sizes (44 px targets), on desktop ones the mouse sizes.
    for (const width of [768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const nav = page.getByRole('navigation', { name: 'Main' });
      await expect(nav.getByRole('link', { name: 'Debates' })).toBeVisible();
      const fit = await nav.evaluate((el) => {
        const links = [...el.querySelectorAll('a')];
        return { overflow: el.scrollWidth - el.clientWidth, rows: new Set(links.map((a) => Math.round(a.getBoundingClientRect().top))).size, links: links.length };
      });
      expect(fit, `at ${width} px`).toEqual({ overflow: 0, rows: 1, links: 11 });
    }
  });

  test('the footer links to the evidence pages', async ({ page }) => {
    await page.goto('/');
    const footer = page.locator('footer');
    for (const [name, path] of [
      ['Methodology and evidence grades', '/methodology'],
      ['Bibliography', '/sources'],
      ['Corrections log', '/corrections'],
    ] as const) {
      await footer.getByRole('link', { name }).click();
      await expectUrl(page, new RegExp(`${path}$`));
      await expect(page.locator('h1')).toBeVisible();
    }
  });

  test('the skip link moves focus to the main content', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'keyboard focus order is checked in Chromium');
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectUrl(page, /#main$/);
  });

  test('an entity page opens the Kaalchakra focused on it', async ({ page }) => {
    await page.goto(ENTITY);
    const name = (await page.locator('h1').textContent())!.trim();
    await page.locator('.kc-strip').getByRole('link', { name: 'Open in the Kaalchakra' }).click();
    await expect(page.locator('.kc-river')).toBeVisible();
    await expect(viewButton(page, 'River')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.kc-panel h2')).toHaveText(name);
    await expect(page.locator('.kc-river .kc-mark[data-active="true"]')).toHaveCount(1);
  });

  test('a record in the Kaalchakra links to its entity page', async ({ page }) => {
    await openKaalchakra(page, '?view=list');
    await page.locator('.kc-list button').first().click();
    const name = (await page.locator('.kc-panel h2').textContent())!.trim();
    await page.locator('.kc-panel .btn--primary').click();
    await expectUrl(page, /\/archive\//);
    await expect(page.locator('h1')).toHaveText(name);
  });
});

test.describe('Kaalchakra server placeholder', () => {
  /** The blocks of the Kaalchakra, as page coordinates rounded to a tenth of a pixel; null for a hidden block. */
  const layout = (page: Page) =>
    page.evaluate(() =>
      Object.fromEntries(
        ['.kc-toolbar', '.kc-toolbar .segmented', '.kc-toolbar .select', '.kc-kinds--filter', '.kc-canvas', '.kc-canvas .kc-wheel', '.kc-scale-note', '.kc-panel'].map((sel) => {
          const el = document.querySelector(sel);
          const r = el?.getBoundingClientRect();
          const round = (n: number) => Math.round(n * 10) / 10;
          return [sel, r && r.height > 0 ? [round(r.left + scrollX), round(r.top + scrollY), round(r.width), round(r.height)] : null];
        }),
      ),
    );

  for (const width of [360, 1280]) {
    test(`swapping the placeholder for the interactive wheel moves nothing at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => {
        const w = window as unknown as { __shifts: number[] };
        w.__shifts = [];
        if (PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) w.__shifts.push((e as unknown as { value: number }).value);
          }).observe({ type: 'layout-shift', buffered: true });
        }
      });
      // Hold the scripts back, so the server-rendered placeholder is what the reader sees first.
      let release = () => {};
      const scripts = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (route) => {
        await scripts;
        await route.continue();
      });
      await page.goto('/kaalchakra', { waitUntil: 'commit' });
      await expect(page.locator('.kc-toolbar.kc-skeleton')).toBeVisible();
      // Not document.fonts.ready: WebKit settles it only once the document has loaded, which the held scripts prevent.
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      const placeholder = await layout(page);
      // The compact phone toolbar (view and lens rows, calendar beside Filters) and the desktop one both have a skeleton.
      expect(placeholder['.kc-toolbar']).not.toBeNull();
      expect(placeholder['.kc-kinds--filter'] === null).toBe(width < 720);

      release();
      await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible();
      await expect(page.locator('.kc-canvas .kc-wheel')).toBeVisible();
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      expect(await layout(page)).toEqual(placeholder);
      expect(await page.evaluate(() => (window as unknown as { __shifts: number[] }).__shifts)).toEqual([]);
    });
  }

  test('the skeleton is inert and hidden from assistive technology', async ({ page }) => {
    let release = () => {};
    const scripts = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (route) => {
      await scripts;
      await route.continue();
    });
    await page.goto('/kaalchakra', { waitUntil: 'commit' });
    await expect(page.locator('.kc-toolbar.kc-skeleton')).toBeVisible();
    await expect(page.locator('.kc-toolbar.kc-skeleton')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.kc-toolbar.kc-skeleton')).toHaveAttribute('inert', '');
    await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0);
    release();
    await expect(page.getByRole('group', { name: 'View' })).toBeVisible();
  });

  test('the RSC payload carries the placeholder, not the items, so a soft navigation stays small', async ({ request }) => {
    // A soft navigation to /kaalchakra downloads this payload before the router commits the URL. It holds the
    // placeholder (about 37 KB), which does not grow with the archive; when the placeholder drew every mark it was
    // 944 KB. The items load on the client from KC_ITEMS_URL.
    const res = await rscPayload(request, '/kaalchakra');
    expect(res.status()).toBe(200);
    // A static export serves the payload as a plain text file; the router accepts either type.
    expect(res.headers()['content-type']).toContain(CLOUDFLARE ? 'text/plain' : 'text/x-component');
    const body = await res.body();
    expect(body.toString('utf8')).toContain('kc-skeleton');
    expect(body.toString('utf8')).not.toContain('kc-mark');
    expect(body.length).toBeLessThan(64 * 1024);
  });
});

test.describe('Kaalchakra', () => {
  test('selecting a point opens its record and is reflected in the URL', async ({ page }) => {
    await openKaalchakra(page);
    // Click a mark's dedicated hit target: an arc's bounding-box centre can fall on the era sector beneath.
    const mark = page.locator('.kc-canvas .kc-wheel .kc-mark circle[fill="transparent"]').nth(5);
    await mark.click({ force: true });
    const heading = page.locator('.kc-panel h2');
    await expect(heading).not.toHaveText('One wheel, two lenses');
    await expectUrl(page, /[?&]id=/);
    await expect(page.locator('.kc-panel .dating').first()).toBeVisible();
  });

  test('list rows mark traditional reckonings in the default lens', async ({ page }) => {
    await page.goto('/kaalchakra?view=list&id=cosmology.kali-yuga');
    await expect(page.locator('.kc-list button[aria-current="true"] .kc-list__date')).toHaveText('3102 BCE to 2026 CE (tradition)');
    await page.goto('/kaalchakra?view=list&id=person.ashoka');
    await expect(page.locator('.kc-list button[aria-current="true"] .kc-list__date')).not.toContainText('(tradition)');
  });

  test('keyboard arrows step through entries in time order and Escape clears the selection', async ({ page }) => {
    await openKaalchakra(page);
    await page.locator('.kc-canvas').focus();
    await page.keyboard.press('ArrowRight');
    const first = await page.locator('.kc-panel h2').textContent();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.kc-panel h2')).not.toHaveText(first ?? '');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.kc-panel h2')).toHaveText(first ?? '');
    await page.keyboard.press('Escape');
    await expect(page.locator('.kc-panel h2')).toHaveText('One wheel, two lenses');
  });

  test('on a phone the top of the wheel and its indicator are on the first screen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the compact toolbar is for phones');
    for (const viewport of [
      { width: 360, height: 640 },
      { width: 390, height: 664 },
      { width: 412, height: 839 },
    ]) {
      await page.setViewportSize(viewport);
      await openKaalchakra(page);
      const pin = page.locator('.kc-wheel__indicator').first();
      await expect(pin).toBeVisible();
      const box = (await pin.boundingBox())!;
      expect(box.y + box.height, `${viewport.width} x ${viewport.height}`).toBeLessThan(viewport.height - 24);
      await noHorizontalScroll(page);
    }
  });

  test('on a phone the filters fold behind a Filters button that counts them', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the compact toolbar is for phones');
    await openKaalchakra(page, '?view=list');
    const toggle = page.getByRole('button', { name: /^Filters/ });
    const input = page.getByLabel('Filter entries');
    const kinds = page.getByRole('group', { name: 'Kinds of entry' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName('Filters');
    await expect(input).toBeHidden();
    await expect(kinds).toBeHidden();
    // Every control in the toolbar is a 44 px target.
    for (const el of [toggle, page.getByLabel('Calendar'), page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Wheel' }), page.getByRole('group', { name: 'Lens' }).getByRole('button', { name: 'Tradition' })]) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await input.fill('Ashoka');
    await kinds.getByRole('button', { name: 'People' }).click();
    await expect(toggle).toHaveAccessibleName('Filters 2 active');
    await toggle.click();
    await expect(input).toBeHidden();
    // Folded away, the filters still apply, and the button still says how many are in force.
    await expect(toggle).toHaveAccessibleName('Filters 2 active');
    await expect(page.locator('.kc-list__kind', { hasText: /^People$/ })).toHaveCount(0);
    await noSeriousA11yViolations(page);
  });

  test('on a wide screen the filters are always shown and there is no Filters button', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones fold the filters');
    await openKaalchakra(page);
    await expect(page.getByLabel('Filter entries')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Kinds of entry' })).toBeVisible();
    await expect(page.locator('.kc-filters-toggle')).toBeHidden();
  });

  test('filtering by text shows a definitive empty state', async ({ page }) => {
    await openKaalchakra(page, '?view=list');
    await showFilters(page);
    await page.getByLabel('Filter entries').fill('zzzzqqqq');
    await page.getByText('0 entries match these filters.').waitFor();
  });

  test('kind filters narrow every view and are reflected in the URL', async ({ page }) => {
    await openKaalchakra(page, '?view=list');
    const all = await listCount(page);
    await showFilters(page);
    const kinds = page.getByRole('group', { name: 'Kinds of entry' });
    await kinds.getByRole('button', { name: 'People' }).click();
    await expect(kinds.getByRole('button', { name: 'People' })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => listCount(page)).toBeLessThan(all);
    await expect(page.locator('.kc-list__kind', { hasText: /^People$/ })).toHaveCount(0);
    const url = await settledUrl(page, /kinds=/);
    expect(url.searchParams.get('kinds')!.split(',')).not.toContain('person');
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`river labels at whole-axis zoom never cover a mark or each other in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await openKaalchakra(page, '?view=river');
      await expect(page.locator('.kc-river .kc-river__label').first()).toBeVisible();
      // Measured from the rendered glyphs, so the layout's width estimate is checked against the real font.
      const clashes = await page.locator('.kc-river').evaluate((svg) => {
        const box = (el: SVGGraphicsElement) => {
          const b = el.getBBox();
          return { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, name: el.textContent ?? el.tagName };
        };
        const hit = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
        const labels = [...svg.querySelectorAll<SVGTextElement>('.kc-river__label')].map(box);
        const shapes = [...svg.querySelectorAll<SVGGraphicsElement>('.kc-river__shape')].map(box);
        const out: string[] = [];
        labels.forEach((l, i) => {
          for (const m of labels.slice(i + 1)) if (hit(l, m)) out.push(`${l.name} overlaps label ${m.name}`);
          for (const m of shapes) if (hit(l, m)) out.push(`${l.name} covers a mark at x=${m.x0.toFixed(0)}`);
        });
        return out;
      });
      expect(clashes).toEqual([]);
    });
  }

  test.describe('zoom', () => {
    test('the zoom buttons narrow and widen the river window', async ({ page }) => {
      await openKaalchakra(page, '?view=river');
      const range = page.locator('.kc-river-controls span');
      const whole = (await range.textContent())!;
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(range).not.toHaveText(whole);
      // The window is written after a debounce, so the URL may show one zoom before it shows both.
      await expect
        .poll(() => {
          const win = new URL(page.url()).searchParams.get('win');
          if (!win) return null;
          const [a, b] = win.split(',').map(Number);
          return b - a;
        })
        .toBeCloseTo(0.25, 2);
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await expect(range).toHaveText(whole);
      // The whole axis is the default, so it leaves the URL.
      await expectUrl(page, /win=/, { isNot: true });
    });

    test('the keyboard zooms and pans the river', async ({ page }) => {
      await openKaalchakra(page, '?view=river');
      const range = page.locator('.kc-river-controls span');
      const whole = (await range.textContent())!;
      await page.locator('.kc-canvas').focus();
      await page.keyboard.press('+');
      await expect(range).not.toHaveText(whole);
      const zoomed = (await range.textContent())!;
      await page.keyboard.press('Shift+ArrowLeft');
      await expect(range).not.toHaveText(zoomed);
      await page.keyboard.press('-');
      await page.getByRole('button', { name: 'Whole wheel' }).click();
      await expect(range).toHaveText(whole);
    });

    test('tapping an era on the wheel zooms the river into it', async ({ page }) => {
      await openKaalchakra(page);
      await page.getByRole('group', { name: 'Zoom into an era' }).getByRole('button', { name: 'Classical' }).click();
      await expect(page.locator('.kc-river')).toBeVisible();
      await expect(viewButton(page, 'River')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.kc-river-controls span')).toContainText('BCE');
      await expectUrl(page, /view=river/);
    });
  });

  test.describe('lenses', () => {
    test('each lens shows only its own datings, and Both shows everything', async ({ page }) => {
      await openKaalchakra(page, '?view=list');
      const all = await listCount(page);

      await lensButton(page, 'Tradition').click();
      await expect(lensButton(page, 'Tradition')).toHaveAttribute('aria-pressed', 'true');
      await expectUrl(page, /lens=tradition/);
      await expect.poll(() => listCount(page)).toBeLessThan(all);
      const trad = await listCount(page);
      expect(trad).toBeGreaterThan(0);

      await lensButton(page, 'Scholarship').click();
      await expectUrl(page, /lens=scholarship/);
      await expect.poll(() => listCount(page)).toBeLessThan(all);
      const schol = await listCount(page);
      expect(schol).toBeGreaterThan(trad);
      // Some entries carry both kinds of dating, so the lenses overlap but never exceed the whole.
      expect(schol + trad).toBeGreaterThanOrEqual(all);

      await lensButton(page, 'Both lenses').click();
      await expect.poll(() => listCount(page)).toBe(all);
      await expectUrl(page, /lens=/, { isNot: true });
    });

    test('the selected record shows only the datings of the current lens', async ({ page }) => {
      await openKaalchakra(page, '?view=list&lens=tradition');
      await page.locator('.kc-list button').first().click();
      await expect(page.locator('.kc-panel .dating').first()).toBeVisible();
      await expect(page.locator('.kc-panel .dating--scholarship')).toHaveCount(0);
      expect(await page.locator('.kc-panel .dating--tradition').count()).toBeGreaterThan(0);
    });

    test('the wheel redraws for the lens', async ({ page }) => {
      await openKaalchakra(page);
      const marks = page.locator('.kc-canvas .kc-wheel .kc-mark');
      const both = await marks.count();
      await lensButton(page, 'Tradition').click();
      await expect.poll(() => marks.count()).toBeLessThan(both);
    });
  });

  test.describe('deep links', () => {
    test('every piece of state survives a round trip through the URL', async ({ page, context }) => {
      await openKaalchakra(page);
      await viewButton(page, 'River').click();
      await lensButton(page, 'Scholarship').click();
      await page.getByLabel('Calendar').selectOption('vs');
      await showFilters(page);
      await page.getByRole('group', { name: 'Kinds of entry' }).getByRole('button', { name: 'People' }).click();
      await page.getByLabel('Filter entries').fill('India');
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await page.locator('.kc-canvas').focus();
      await page.keyboard.press('ArrowRight');
      await page.getByRole('group', { name: 'Reading level' }).getByRole('button', { name: /teen/i }).click();
      const heading = (await page.locator('.kc-panel h2').textContent())!;
      const range = (await page.locator('.kc-river-controls span').textContent())!;

      const url = await settledUrl(page, /level=teen/);
      for (const key of ['view', 'lens', 'cal', 'kinds', 'q', 'id', 'win', 'level']) expect(url.searchParams.has(key), key).toBe(true);

      const fresh = await context.newPage();
      await openKaalchakra(fresh, url.search);
      await expect(viewButton(fresh, 'River')).toHaveAttribute('aria-pressed', 'true');
      await expect(lensButton(fresh, 'Scholarship')).toHaveAttribute('aria-pressed', 'true');
      await expect(fresh.getByLabel('Calendar')).toHaveValue('vs');
      await showFilters(fresh);
      await expect(fresh.getByRole('group', { name: 'Kinds of entry' }).getByRole('button', { name: 'People' })).toHaveAttribute('aria-pressed', 'false');
      await expect(fresh.getByLabel('Filter entries')).toHaveValue('India');
      await expect(fresh.locator('.kc-river-controls span')).toHaveText(range);
      await expect(fresh.locator('.kc-panel h2')).toHaveText(heading);
      await expect(fresh.getByRole('group', { name: 'Reading level' }).getByRole('button', { name: /teen/i })).toHaveAttribute('aria-pressed', 'true');
      // Restoring a link does not rewrite it.
      await fresh.waitForTimeout(400);
      expect(new URL(fresh.url()).search).toBe(url.search);
    });

    test('a deep link restores view and selection', async ({ page }) => {
      const href = await firstEntityHref(page);
      const [, , type, slug] = href.split('/');
      await openKaalchakra(page, `?view=list&id=${type}.${slug}`);
      await page.locator('.kc-list').waitFor();
      await expect(page.locator('.kc-list button[aria-current="true"]')).toHaveCount(1);
      await expect(page.locator('.kc-panel .btn--primary')).toHaveAttribute('href', href);
    });

    // Search Console counted the Kaalchakra links of archive pages as redirects: the client rewrote them on load into
    // another parameter order. Every link a record page renders is now the exact URL the Kaalchakra writes itself.
    test('a deep link from an archive page is canonical: loading it never changes the address', async ({ page }) => {
      // Every history write that names a URL, so a rewrite is caught however briefly it lasts. The router's own
      // replaceState on hydration passes the current URL and is ignored below.
      await page.addInitScript(() => {
        const writes: string[] = [];
        (window as unknown as { __writes: string[] }).__writes = writes;
        for (const method of ['pushState', 'replaceState'] as const) {
          const original = history[method].bind(history);
          history[method] = (data: unknown, unused: string, url?: string | URL | null) => {
            if (url != null) writes.push(new URL(url, location.href).href);
            original(data, unused, url);
          };
        }
      });
      for (const record of [ENTITY, '/hi/archive/person/ashoka']) {
        await page.goto(record);
        const hrefs = [...new Set(await page.locator('a[href*="/kaalchakra?"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!)))];
        // The strip's River link and the map link, at least.
        expect(hrefs.filter((h) => /[?&]view=river&win=/.test(h)).length, record).toBeGreaterThan(0);
        for (const href of hrefs) {
          const expected = new URL(href, page.url()).href;
          await page.goto(href);
          await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible({ timeout: 20_000 });
          // A rewrite lands at once (a new view or selection) or after a 250 ms debounce: watch well past both.
          for (let i = 0; i < 10; i++) {
            expect(page.url(), href).toBe(expected);
            await page.waitForTimeout(250);
          }
          const writes = await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes);
          expect(writes.filter((w) => w !== expected), href).toEqual([]);
        }
      }
    });

    test('Back and Forward restore earlier states', async ({ page }) => {
      await openKaalchakra(page, '?view=list&lens=tradition');
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Archive' }).click();
      await expectUrl(page, /\/archive$/);
      await page.goBack();
      await page.locator('.kc-list').waitFor();
      await expect(lensButton(page, 'Tradition')).toHaveAttribute('aria-pressed', 'true');
      await page.goForward();
      await expectUrl(page, /\/archive$/);
    });

    test('malformed parameters fall back to the defaults without errors', async ({ page }) => {
      const errors = collectErrors(page);
      await openKaalchakra(page, '?view=bogus&lens=none&cal=x&kinds=nope&win=5,9&id=missing.entry&level=old');
      await expect(page.locator('.kc-wheel').first()).toBeVisible();
      await expect(viewButton(page, 'Wheel')).toHaveAttribute('aria-pressed', 'true');
      await expect(lensButton(page, 'Both lenses')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByLabel('Calendar')).toHaveValue('ce');
      await showFilters(page);
      await expect(page.getByRole('group', { name: 'Kinds of entry' }).getByRole('button')).toHaveCount(11);
      await expect(page.getByRole('group', { name: 'Kinds of entry' }).locator('button[aria-pressed="false"]')).toHaveCount(0);
      await expect(page.locator('.kc-panel h2')).toHaveText('One wheel, two lenses');
      expect(errors).toEqual([]);
    });
  });

  test.describe('list fallback', () => {
    test('the wheel is the default view', async ({ page }) => {
      await openKaalchakra(page);
      await expect(viewButton(page, 'Wheel')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.kc-canvas .kc-wheel')).toBeVisible();
    });

    test('the list holds every entry once complete, and its box keeps its place and size as the rows arrive', async ({ page }) => {
      await openKaalchakra(page, '?view=list');
      const total = Number((await page.locator('.kc-intro').textContent())!.match(/^(\d+) entries/)![1]);
      const list = page.locator('.kc-canvas > .kc-list');
      await list.waitFor();
      const first = await list.boundingBox();
      await listComplete(page);
      // Every entry once; a wheel cluster's own row (the e2e build's fixture cluster) is a group around its members, not an entry.
      await expect(list.locator('li:not(.kc-list__group)')).toHaveCount(total);
      expect(await list.boundingBox()).toEqual(first);
    });

    test('the list is keyboard complete', async ({ page, isMobile, browserName }) => {
      test.skip(isMobile, 'hardware keyboard navigation');
      test.skip(browserName === 'webkit', 'WebKit moves Tab focus to links only, by default, as Safari does');
      await openKaalchakra(page, '?view=list');
      const first = page.locator('.kc-list button').first();
      await first.focus();
      await page.keyboard.press('Enter');
      await expect(first).toHaveAttribute('aria-current', 'true');
      const name = await page.locator('.kc-panel h2').textContent();
      expect(name).not.toBe('One wheel, two lenses');
      await expect(first).toContainText(name!);
      await page.keyboard.press('Tab');
      await expect(page.locator('.kc-list button').nth(1)).toBeFocused();
    });

    test('without JavaScript the page still shows the wheel and a way into the archive', async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto('/kaalchakra');
      await expect(page.locator('h1')).toHaveText('The wheel of time');
      await expect(page.locator('.kc-wheel')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Browse every entry in the archive' })).toHaveAttribute('href', '/archive');
      await context.close();
    });

    test.describe('with reduced motion', () => {
      test.use({ reducedMotion: 'reduce' });

      test('the list is the default view, and links say so', async ({ page }) => {
        await openKaalchakra(page);
        await page.locator('.kc-list').waitFor();
        await expect(viewButton(page, 'List')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.kc-canvas .kc-wheel')).toHaveCount(0);
        // A shared link must open the list for everyone, not only for readers who prefer reduced motion.
        await settledUrl(page, /view=list/);
      });

      test('an explicit view in the URL still wins', async ({ page }) => {
        await openKaalchakra(page, '?view=wheel');
        await expect(viewButton(page, 'Wheel')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.kc-canvas .kc-wheel')).toBeVisible();
        await page.waitForTimeout(400);
        expect(new URL(page.url()).searchParams.get('view')).toBe('wheel');
      });
    });
  });
});

test.describe('Kaalchakra data files', () => {
  const ASHOKA = 'artifact.ashoka-major-rock-edict-xiii';

  test('the first paint loads only the core; an entry and the filter load their text when used', async ({ page }) => {
    const data: string[] = [];
    page.on('request', (r) => {
      const { pathname } = new URL(r.url());
      if (pathname.startsWith('/data/')) data.push(pathname);
    });
    await openKaalchakra(page, '?view=list');
    await listComplete(page);
    // The preload hint and the fetch may each show as a request for the core.
    expect([...new Set(data)]).toEqual(['/data/kaalchakra.json']);

    await page.locator('.kc-list button').first().click();
    await expect(page.locator('.kc-panel h2')).not.toHaveText('One wheel, two lenses');
    await expect(page.locator('.kc-panel__summary')).not.toHaveText('Loading the summary.');
    expect(data.some((p) => p.startsWith('/data/kaalchakra/'))).toBe(true);
    expect(data).not.toContain('/data/kaalchakra-search.json');

    await showFilters(page);
    await page.getByLabel('Filter entries').focus();
    await expect.poll(() => data.includes('/data/kaalchakra-search.json')).toBe(true);
  });

  test('a link to an entry paints its panel complete, with no loading state', async ({ page, request }) => {
    const text = await (await request.get(`/data/kaalchakra/${ASHOKA}.json`)).json();
    await openKaalchakra(page, `?view=list&id=${ASHOKA}`);
    // Read at once, without waiting: the panel arrives in the same commit as the live toolbar.
    expect(await page.locator('.kc-panel__summary').evaluate((el) => el.textContent)).toBe(text.summary);
    expect(await page.locator('.kc-panel .name-iast').evaluate((el) => el.textContent)).toBe(text.iast);
  });

  test('a filter link matches summaries, not only names, from its first paint', async ({ page, request }) => {
    const core = await (await request.get('/data/kaalchakra.json')).json();
    const search = await (await request.get('/data/kaalchakra-search.json')).json();
    expect(search.version).toBe(core.version);
    const items = core.items as { id: string; name: string; datings: unknown[] }[];
    const hay = (i: { id: string; name: string }) => `${i.name} ${search.text[i.id]}`.toLowerCase();
    // A word that appears in some summaries but in no entry's name, so only the search text can match it.
    const names = items.map((i) => i.name.toLowerCase()).join(' ');
    const counts = new Map<string, number>();
    for (const i of items) for (const w of new Set(String(search.text[i.id]).toLowerCase().match(/[a-z]{8,}/g))) counts.set(w, (counts.get(w) ?? 0) + 1);
    const word = [...counts].find(([w, n]) => n >= 3 && n <= 12 && !names.includes(w))![0];
    // Entries only: a cluster's synthetic item (cluster.<id>) is shown as a group row, which listCount leaves out.
    const expected = items.filter((i) => !i.id.startsWith('cluster.') && i.datings.length > 0 && hay(i).includes(word)).length;

    await openKaalchakra(page, `?view=list&q=${word}`);
    expect(await listCount(page)).toBe(expected);
  });
});

test.describe('merged entities keep their old URLs', () => {
  const OLD = '/archive/concept/rigvedic-sarasvati';
  const NEW = '/archive/concept/ghaggar-hakra-sarasvati-debate';

  test('an old archive URL redirects permanently to the surviving entity', async ({ page, request }) => {
    const res = await request.get(OLD, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(new URL(res.headers()['location'], 'http://x').pathname).toBe(NEW);
    await page.goto(OLD);
    await expectUrl(page, NEW);
    await expect(page.locator('h1')).toHaveText('Ghaggar-Hakra Palaeochannel and the Sarasvati Identification');
  });

  test('an old Kaalchakra deep link selects the surviving entity', async ({ page, request }) => {
    const res = await request.get('/kaalchakra?view=list&id=event.dholavira-unesco-inscription', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    const loc = new URL(res.headers()['location'], 'http://x');
    expect(loc.searchParams.get('id')).toBe('site.dholavira');
    expect(loc.searchParams.get('view')).toBe('list');
    await page.goto('/kaalchakra?view=list&id=event.dholavira-unesco-inscription');
    await expect(page.locator('.kc-list button[aria-current="true"]')).toHaveCount(1);
    await expect(page.locator('.kc-panel .btn--primary')).toHaveAttribute('href', '/archive/site/dholavira');
    await expectUrl(page, /[?&]id=site\.dholavira(&|$)/);
  });
});

test.describe('renamed sources keep their old URLs', () => {
  for (const [old, now, title] of [
    ['/sources/steinkellner-1999-tabo-renovation', '/sources/petech-luczanits-1999-tabo-inscriptions', 'Inscriptions from the Tabo Main Temple: Texts and Translations'],
    ['/sources/asi-1906-annual-report-1904-05', '/sources/asi-1908-annual-report-1904-05', 'Archaeological Survey Of India Annual Reports 1904 05'],
  ]) {
    test(`${old} redirects permanently to ${now}`, async ({ page, request }) => {
      const res = await request.get(old, { maxRedirects: 0 });
      expect(res.status()).toBe(308);
      expect(new URL(res.headers()['location'], 'http://x').pathname).toBe(now);
      await page.goto(old);
      await expectUrl(page, now);
      await expect(page.locator('h1')).toHaveText(title);
    });
  }
});

test.describe('files for search engines and AI agents', () => {
  const SITE = 'https://www.thebharatrepo.com';

  test('robots.txt allows every crawler, keeps Kaalchakra state URLs out, states the content signals and names the sitemap', async ({ request }) => {
    const res = await request.get('/robots.txt');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^text\/plain/);
    const text = await res.text();
    expect(text).toContain('User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nDisallow: /kaalchakra?\nDisallow: /hi/kaalchakra?\nAllow: /\n');
    expect(text.match(/^Disallow:.*$/gm)).toEqual(['Disallow: /kaalchakra?', 'Disallow: /hi/kaalchakra?']);
    expect(text).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });

  /** The sitemap index and the text of each child it names, by file name (archive-en, articles-hi and so on). */
  async function sitemaps(request: APIRequestContext): Promise<Record<string, string>> {
    const index = await (await request.get('/sitemap.xml')).text();
    const children = [...index.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    const texts: Record<string, string> = {};
    for (const loc of children) {
      expect(loc.startsWith(`${SITE}/sitemaps/`), loc).toBe(true);
      const res = await request.get(loc.slice(SITE.length));
      expect(res.status(), loc).toBe(200);
      expect(res.headers()['content-type'], loc).toMatch(/^(application|text)\/xml/);
      texts[loc.slice(`${SITE}/sitemaps/`.length, -'.xml'.length)] = await res.text();
    }
    return texts;
  }
  const listed = (xml: string) => [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({ loc: m[1].match(/<loc>(.*?)<\/loc>/)![1], body: m[1] }));

  test('sitemap.xml is an index of one sitemap per section and language, listing the site pages and content pages, and no search or printable page', async ({ request }) => {
    const res = await request.get('/sitemap.xml');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^(application|text)\/xml/);
    expect(await res.text()).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">\n {2}<sitemap>\n {4}<loc>https:\/\/www\.thebharatrepo\.com\/sitemaps\/archive-en\.xml<\/loc>/);
    const files = await sitemaps(request);
    expect(Object.keys(files)).toEqual(['archive-en', 'archive-hi', 'articles-en', 'articles-hi', 'sources-en']);
    for (const [name, xml] of Object.entries(files)) expect(xml, name).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9"/);
    const inFile = (name: string) => listed(files[name]).map((u) => u.loc.slice(SITE.length));
    for (const path of ['/', '/kaalchakra', '/methodology', '/data', '/sources', ARTICLE_WITH_TABLE, '/learn/how-we-date-ashoka']) expect(inFile('articles-en'), path).toContain(path);
    for (const path of ['/archive', ENTITY]) expect(inFile('archive-en'), path).toContain(path);
    expect(inFile('sources-en')).toContain('/sources/thapar-2012-asoka-decline-mauryas');
    // Each file holds its own section and language only; the lists of the bibliography are site pages, as its index is.
    expect(inFile('archive-en').filter((p) => !/^\/archive(\/|$)/.test(p))).toEqual([]);
    expect(inFile('archive-hi').filter((p) => !/^\/hi\/archive(\/|$)/.test(p))).toEqual([]);
    expect(inFile('sources-en').filter((p) => !/^\/sources\/[a-z0-9-]+$/.test(p))).toEqual([]);
    expect(inFile('articles-hi').filter((p) => !/^\/hi(\/|$)/.test(p) || /^\/hi\/(archive|sources\/[^/]+$)/.test(p))).toEqual([]);
    expect(inFile('articles-en').filter((p) => /^\/(hi|archive)(\/|$)|^\/sources\/[^/]+$/.test(p))).toEqual([]);
    // Canonical, indexable pages only: no search page, printable pack, Markdown rendition or address with a query string.
    const all = Object.keys(files).flatMap(inFile);
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((p) => /\/search$|\/print$|\.md$|[?#]/.test(p))).toEqual([]);
    // A last-modified date is a content date (an article's own, or its last commit), in W3C form.
    const lastmods = Object.values(files).flatMap((xml) => [...xml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((m) => m[1]));
    expect(lastmods.filter((d) => !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/.test(d))).toEqual([]);
  });

  test('the sitemaps list the Hindi pages that exist in Hindi, with their alternates, and never a page in the English fallback or a noindex source page', async ({ request }) => {
    test.slow();
    const files = await sitemaps(request);
    const urls = Object.values(files).flatMap(listed);
    const ashoka = listed(files['archive-hi']).find((u) => u.loc === `${SITE}/hi/archive/person/ashoka`);
    expect(ashoka).toBeDefined();
    const alternates = [['en', `${SITE}/archive/person/ashoka`], ['hi', `${SITE}/hi/archive/person/ashoka`], ['x-default', `${SITE}/archive/person/ashoka`]].map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`);
    for (const link of alternates) expect(ashoka!.body).toContain(link);
    // Reciprocal: the English page, in the English file, carries the same three.
    const english = listed(files['archive-en']).find((u) => u.loc === `${SITE}/archive/person/ashoka`)!;
    for (const link of alternates) expect(english.body).toContain(link);
    for (const path of ['/hi', '/hi/archive', '/hi/methodology', '/hi/sources']) expect(urls.map((u) => u.loc)).toContain(`${SITE}${path}`);
    // A source page is indexable in English only (src/lib/seo/indexing.ts): no Hindi source page is listed, and the English one names no alternate.
    expect(urls.filter((u) => /\/hi\/sources\/[^/]+$/.test(u.loc))).toEqual([]);
    expect(files['sources-en']).not.toContain('xhtml:link');
    // A work cited once, taken from the bibliography: its page is noindex, so no sitemap lists it.
    const thin = (await (await request.get('/sources/by-letter/a')).text()).match(/<a [^>]*href="(\/sources\/[a-z0-9-]+)"[^>]*>source record, cited by 1 item<\/a>/)?.[1];
    expect(thin).toBeDefined();
    expect(urls.map((u) => u.loc)).not.toContain(`${SITE}${thin}`);
    // An entity with no Hindi translation, chosen from the build because translation keeps growing (e2e/i18n-samples.ts),
    // and a debate (debates are not translated): English only, with no alternates.
    for (const path of [(await untranslatedEntity(request)).path, '/debates/date-of-the-buddha']) {
      expect(urls.map((u) => u.loc)).not.toContain(`${SITE}/hi${path}`);
      expect(urls.find((u) => u.loc === `${SITE}${path}`)!.body).not.toContain('xhtml:link');
    }
    // Every Hindi URL listed is a page of its own: served, and canonical to itself.
    const hindi = urls.filter((u) => u.loc.startsWith(`${SITE}/hi/archive/`) || u.loc.startsWith(`${SITE}/hi/learn/`) || u.loc.startsWith(`${SITE}/hi/science/`));
    expect(hindi.length).toBeGreaterThan(0);
    // Thousands of pages, and the count grows with each translation wave: one request at a time ran close to the
    // timeout on WebKit, so a few lanes share the list, each lane fetching its pages in turn.
    const LANES = 8;
    await Promise.all(
      Array.from({ length: LANES }, async (_, lane) => {
        for (let i = lane; i < hindi.length; i += LANES) {
          const { loc } = hindi[i];
          const res = await request.get(loc.slice(SITE.length));
          expect(res.status(), loc).toBe(200);
          expect(await res.text(), loc).toContain(`<link rel="canonical" href="${loc}"/>`);
        }
      }),
    );
  });

  test('llms.txt is the reading guide, linking Markdown pages and the open data', async ({ request }) => {
    const res = await request.get('/llms.txt');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^text\/plain/);
    const text = await res.text();
    expect(text.split('\n')[0]).toBe('# The Bharat Repo');
    expect(text).toContain(`(${SITE}${ARTICLE_WITH_TABLE}.md)`);
    expect(text).toContain(`(${SITE}/data/archive.json)`);
    expect(text).toContain(`(${SITE}/data/translations/hi/event.json)`);
  });

  for (const path of [ENTITY, ARTICLE_WITH_TABLE, '/sources/thapar-2012-asoka-decline-mauryas', '/learn/how-we-date-ashoka', '/debates/date-of-the-buddha']) {
    test(`${path} has a Markdown version, advertised by the page and served for Accept: text/markdown`, async ({ request, page }) => {
      // Three requests and a full page load; a loaded Firefox runner took 22 s for the set.
      test.slow();
      const md = await request.get(`${path}.md`);
      expect(md.status()).toBe(200);
      expect(md.headers()['content-type']).toBe('text/markdown; charset=utf-8');
      expect(md.headers().link).toBe(`<${SITE}${path}>; rel="canonical"`);
      const text = await md.text();
      expect(text).toMatch(new RegExp(`^---\\ntitle: .+\\nurl: ${SITE}${path}\\n`));
      expect(text).toContain(`- Canonical page: ${SITE}${path}`);

      const negotiated = await request.get(path, { headers: { Accept: 'text/markdown, text/html;q=0.8' } });
      expect(negotiated.status()).toBe(200);
      expect(negotiated.headers()['content-type']).toBe('text/markdown; charset=utf-8');
      expect(await negotiated.text()).toBe(text);

      const html = await page.goto(path);
      expect(html?.headers()['content-type']).toMatch(/^text\/html/);
      expect(html?.headers().link).toContain(`<${path}.md>; rel="alternate"; type="text/markdown"`);
      await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', `${SITE}${path}.md`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}${path}`);
    });
  }

  test('a Hindi page is HTML in Hindi, with Hindi structured data and no Markdown alternate', async ({ request }) => {
    const path = '/archive/person/ashoka';
    // Markdown negotiation is for the English URLs only: the Hindi URL stays HTML whatever the Accept header.
    for (const accept of ['text/html', 'text/markdown']) {
      const res = await request.get(`/hi${path}`, { headers: { Accept: accept } });
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toMatch(/^text\/html/);
      expect(res.headers().link ?? '').not.toContain('text/markdown');
      const html = await res.text();
      expect(html).toMatch(/<html lang="hi"/);
      expect(html).not.toContain('type="text/markdown"');
      const data = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
      const webPage = data.flatMap((b) => b['@graph'] ?? [b]).find((n: { '@type': string }) => n['@type'] === 'WebPage');
      expect(webPage).toMatchObject({ '@id': `${SITE}/hi${path}`, url: `${SITE}/hi${path}`, inLanguage: 'hi' });
    }
  });

  test('pages carry schema.org structured data', async ({ request }) => {
    // Read from the served HTML, as a crawler does, without rendering seven pages in the browser.
    const types = async (path: string) => {
      const html = await (await request.get(path)).text();
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
      return blocks.flatMap((b) => (b['@graph'] ?? [b]).map((n: { '@type': string }) => n['@type']));
    };
    expect(await types('/')).toEqual(['WebSite', 'Organization']);
    // Every content page also carries its breadcrumb trail.
    expect(await types(ENTITY)).toEqual(['WebPage', 'CreativeWork', 'BreadcrumbList']);
    expect(await types('/archive/person/ashoka')).toEqual(['WebPage', 'Person', 'BreadcrumbList']);
    expect(await types(ARTICLE_WITH_TABLE)).toEqual(['Article', 'BreadcrumbList']);
    expect(await types('/sources/thapar-2012-asoka-decline-mauryas')).toEqual(['Book', 'BreadcrumbList']);
    expect(await types('/learn/how-we-date-ashoka')).toEqual(['Course', 'BreadcrumbList']);
    expect(await types('/history')).toEqual(['BreadcrumbList']);
    expect(await types('/data')).toEqual(['Dataset']);
  });

  test('pages name a large social image that is served, and the language\'s Atom feed', async ({ request }) => {
    for (const path of ['/', ARTICLE_WITH_TABLE, '/archive/person/ashoka', '/hi/history/maurya-empire']) {
      const html = await (await request.get(path)).text();
      expect(html, path).toContain('<meta name="twitter:card" content="summary_large_image"/>');
      const image = /<meta property="og:image" content="([^"]*)"/.exec(html)?.[1];
      expect(image, path).toMatch(new RegExp(`^${SITE}/og/(en|hi)/.+\\.png$`));
      expect(html, path).toMatch(/<meta property="og:image:alt" content="[^"]+"/);
      const png = await request.get(image!.slice(SITE.length));
      expect(png.status(), image).toBe(200);
      expect(png.headers()['content-type']).toBe('image/png');
      expect((await png.body()).length).toBeLessThan(80 * 1024);
      const feed = path.startsWith('/hi') ? '/hi/feed.xml' : '/feed.xml';
      expect(html, path).toMatch(new RegExp(`<link rel="alternate" type="application/atom\\+xml" title="[^"]+" href="${feed.replace(/[.]/g, '\\.')}"/>`));
    }
    for (const feed of ['/feed.xml', '/hi/feed.xml', '/history/feed.xml']) {
      const response = await request.get(feed);
      expect(response.status(), feed).toBe(200);
      expect(await response.text()).toMatch(/^<\?xml version="1\.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/);
    }
  });
});

test('open data page links every export file, each matching its manifest checksum', async ({ page, request }) => {
  await page.goto('/data');
  await expect(page.getByRole('heading', { level: 1, name: 'Download the archive' })).toBeVisible();
  const manifest = await (await request.get('/data/manifest.json')).json();
  const downloads = page.locator('.data-file a[download]');
  const hrefs = await downloads.evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  expect(hrefs.sort()).toEqual([...Object.keys(manifest.sha256), 'manifest.json'].map((name) => `/data/${name}`).sort());
  for (const [name, sha256] of Object.entries(manifest.sha256)) {
    const response = await request.get(`/data/${name}`);
    expect(response.status()).toBe(200);
    expect(createHash('sha256').update(await response.body()).digest('hex')).toBe(sha256);
    expect((await response.body()).length, name).toBe(manifest.bytes[name]);
    // A file has a card of its own; the translation files of a language share one, each with its checksum.
    const listed = name.startsWith('translations/') ? page.locator('.data-file__list > li', { hasText: name }) : page.locator('.data-file', { hasText: `Download ${name}` });
    await expect(listed.locator('code')).toHaveText(sha256 as string);
  }
  // Compared as the page writes it ("1,027"), through the page's own formatter.
  const entities = page.locator('.data-counts > div').filter({ has: page.locator('dt', { hasText: /^entities$/ }) });
  await expect(entities.locator('dd')).toHaveText(formatCount(manifest.counts.entities));
  await expect(page.locator('.site-footer').getByRole('link', { name: 'Open data' })).toHaveAttribute('href', '/data');
});
