/**
 * The index pages, /archive, /sources and /corrections: each opens with a search box, shows a few entries of every
 * group and links the full lists, within the page budget (src/lib/hosting/page-weight.ts). What they listed before
 * they were indexes must still be reachable by plain links, and their old fragment links must still lead somewhere.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { CATEGORIES, KINDS } from '../src/lib/content/labels';
import { PAGE_BUDGET, overWeight, weighPage } from '../src/lib/hosting/page-weight';
import { exportedEntities } from './i18n-samples';
import { expectUrl } from './url';

const LANGUAGES = [
  { prefix: '', lang: 'en' },
  { prefix: '/hi', lang: 'hi' },
] as const;

const INDEXES = ['/archive', '/sources', '/corrections'] as const;

const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
const linksTo = async (request: APIRequestContext, path: string, pattern: RegExp) => [...new Set(hrefs(await (await request.get(path)).text()).filter((h) => pattern.test(h)))];

/** Every link matching `item` on every page matching `list` that `index` links, read from the HTML as it is served. */
async function listed(request: APIRequestContext, index: string, list: RegExp, item: RegExp): Promise<string[]> {
  const pages = new Set(await linksTo(request, index, list));
  // A list's own pages link each other: an index links the first one at least.
  for (const page of pages) for (const other of await linksTo(request, page, list)) pages.add(other);
  const found: string[] = [];
  for (const page of pages) found.push(...(await linksTo(request, page, item)));
  return found;
}

test.describe('index pages', () => {
  for (const { prefix, lang } of LANGUAGES) {
    test(`open with a search box, show every group and stay light (${lang})`, async ({ page, request }) => {
      for (const path of INDEXES) {
        const html = await (await request.get(`${prefix}${path}`)).body();
        expect(overWeight(weighPage(html), path === '/archive' ? { ...PAGE_BUDGET, compressed: 60_000 } : PAGE_BUDGET), path).toBeNull();

        await page.goto(`${prefix}${path}`);
        const form = page.locator('main form[role="search"]');
        await expect(form).toBeInViewport();
        await expect(form).toHaveAttribute('action', `${prefix}/search`);
        // Each group says how many it holds, shows some of them and leads to them all.
        const groups = page.locator('.index-group');
        const count = await groups.count();
        expect(count, path).toBeGreaterThan(0);
        await expect(groups.locator('> h2').filter({ hasText: /\(\d+\)$/ })).toHaveCount(count);
        await expect(groups.locator('.index-group__all a')).toHaveCount(count);
      }
    });
  }

  test('the search box of each index finds what the index holds', async ({ page }) => {
    await page.goto('/archive');
    await page.getByRole('searchbox', { name: 'Find an entry' }).fill('Ashoka');
    await page.getByRole('searchbox', { name: 'Find an entry' }).press('Enter');
    await expectUrl(page, /\/search\?q=Ashoka$/);
    await expect(page.locator('.search-result').first()).toBeVisible();

    await page.goto('/sources');
    await page.getByRole('searchbox', { name: 'Find a work in the bibliography' }).fill('Thapar');
    await page.locator('main form[role="search"] button').click();
    await expectUrl(page, /\/search\?q=Thapar&kind=source$/);
    await expect(page.locator('.search-result a[href^="/sources/"]').first()).toBeVisible();
  });

  test('lead by plain links to every record, source and correction', async ({ request }) => {
    test.slow();
    const data = (await (await request.get('/data/archive.json')).json()) as { sources: { id: string }[]; corrections: unknown[] };
    const entities = await exportedEntities<{ id: string }>(request);
    for (const { prefix } of LANGUAGES) {
      // At least the records of the open data: the build under test may hold fixtures the export never does.
      const records = new Set(await listed(request, `${prefix}/archive`, new RegExp(`^${prefix}/archive/by-kind/`), new RegExp(`^${prefix}/archive/[a-z]+/[a-z0-9-]+$`)));
      expect(entities.filter((e) => !records.has(`${prefix}/archive/${e.id.replace('.', '/')}`)).map((e) => e.id)).toEqual([]);
      for (const list of ['by-letter', 'by-type']) {
        const sources = new Set(await listed(request, `${prefix}/sources`, new RegExp(`^${prefix}/sources/${list}/`), new RegExp(`^${prefix}/sources/[a-z0-9-]+$`)));
        expect(data.sources.filter((s) => !sources.has(`${prefix}/sources/${s.id.replace('src.', '')}`)).map((s) => s.id), list).toEqual([]);
      }
      const days = new Set(await linksTo(request, `${prefix}/corrections`, new RegExp(`^${prefix}/corrections/[\\d-]+$`)));
      const pages = new Set(days);
      for (const day of days) for (const next of await linksTo(request, day, new RegExp(`^${day}/page/\\d+$`))) pages.add(next);
      let corrections = 0;
      for (const path of pages) corrections += (await (await request.get(path)).text()).match(/<section id="correction-/g)?.length ?? 0;
      expect(corrections).toBe(data.corrections.length);
    }
  });
});

test.describe('fragment links from before the indexes had lists', () => {
  const settled = async (page: Page, hash: string) => expect(page.locator(`[id="${hash}"]`)).toBeInViewport();

  for (const { prefix, lang } of LANGUAGES) {
    test(`reach the same kind, source and correction (${lang})`, async ({ page, request }) => {
      for (const kind of [KINDS[0], KINDS[KINDS.length - 1]]) {
        await page.goto(`${prefix}/archive#${kind}`);
        await settled(page, kind);
        await expect(page.locator(`[id="${kind}"] .index-group__all a`)).toHaveAttribute('href', `${prefix}/archive/by-kind/${kind}`);
      }

      await page.goto(`${prefix}/sources#src.thapar-2012-asoka-decline-mauryas`);
      await expectUrl(page, new RegExp(`${prefix}/sources/thapar-2012-asoka-decline-mauryas$`));
      await expect(page.locator('#cited-by')).toBeVisible();

      // The last correction of the day with the most pages, which is on none of the pages a wrong guess would give.
      const days = await linksTo(request, `${prefix}/corrections`, new RegExp(`^${prefix}/corrections/[\\d-]+$`));
      const counts = await Promise.all(days.map((day) => linksTo(request, day, new RegExp(`^${day}/page/\\d+$`))));
      const last = Math.max(...counts.map((c) => c.length));
      const day = days[counts.findIndex((c) => c.length === last)];
      const shownOn = last ? `${day}/page/${last + 1}` : day;
      const anchor = [...(await (await request.get(shownOn)).text()).matchAll(/<section id="(correction-[^"]+)"/g)].at(-1)![1];
      await page.goto(`${prefix}/corrections#${anchor}`);
      await expectUrl(page, new RegExp(`${shownOn}#${anchor}$`));
      await settled(page, anchor);
      // Back leaves the log: the old address is not in the history.
      await page.goBack();
      await expectUrl(page, /\/sources\//);
    });
  }

  test('without JavaScript an old link still opens its index, and a kind opens at its section', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto('/archive#person');
    await settled(page, 'person');
    for (const path of ['/sources#src.thapar-2012-asoka-decline-mauryas', '/corrections#correction-2026-11-21-x-abc123']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeInViewport();
      await expect(page.locator('main form[role="search"]')).toBeVisible();
    }
    await context.close();
  });
});

test.describe('what every page fetches', () => {
  // An article's related reading is prefetched; nothing else on these pages is.
  const article = new RegExp(`^(?:/hi)?/(?:${CATEGORIES.join('|')})/(?!__next\\.)[^/]+`);

  for (const path of LANGUAGES.flatMap(({ prefix }) => [`${prefix}/sources`, prefix || '/', `${prefix}/search`, `${prefix}/history/maurya-empire`])) {
    test(`${path} prefetches no category page and no page its header and footer link`, async ({ page }) => {
      const fetched: string[] = [];
      page.on('request', (r) => {
        const { pathname } = new URL(r.url());
        if ((r.method() === 'HEAD' || pathname.includes('/__next.') || r.headers()['next-router-prefetch']) && !article.test(pathname)) fetched.push(`${r.method()} ${pathname}`);
      });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      // Step by step: a link prefetches once it comes into view, and a jump to the end passes over those between.
      await page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      });
      await page.waitForTimeout(500);
      await page.waitForLoadState('networkidle');
      expect(fetched).toEqual([]);
    });
  }
});
