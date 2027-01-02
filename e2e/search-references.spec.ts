import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { expectUrl } from './url';

async function noSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const status = (page: Page) => page.getByRole('status').filter({ hasText: /results?|records indexed|Loading|Searching/ });
const results = (page: Page) => page.locator('.search-results > li');

/** On narrow viewports the filters sit behind a disclosure button. */
async function openFilters(page: Page) {
  const toggle = page.locator('.search-filters-toggle');
  if (await toggle.isVisible()) {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
}

test.describe('search', () => {
  test('a ?q= link runs the query and shows excerpts with highlights', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/search?q=Harappa');
    await expect(status(page)).toHaveText(/^\d+ results? for “Harappa”\.$/);
    await expect(results(page).first()).toBeVisible();
    await expect(page.getByLabel('Search entities, articles and sources')).toHaveValue('Harappa');
    await expect(results(page).first().locator('.search-result__excerpt mark').first()).toBeVisible();
    const href = await results(page).first().locator('a[data-result]').getAttribute('href');
    expect(href).toMatch(/^\/(archive\/[a-z]+|sources|[a-z-]+)\/[a-z0-9-]+$/);
    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
    expect(errors).toEqual([]);
  });

  for (const { path, query, entry, message } of [
    { path: '/search', query: ['Ashok', 'Ashoka'], entry: '/archive/person/ashoka', message: 'The archive was updated a moment ago. Load the page again to search it.' },
    { path: '/hi/search', query: ['अशो', 'अशोक'], entry: '/hi/archive/person/ashoka', message: 'संग्रह अभी-अभी अद्यतन हुआ है। खोजने के लिए पृष्ठ फिर से लोड करें।' },
  ]) test(`an open tab on ${path} whose index was replaced asks for a reload in the page language`, async ({ page }) => {
    await page.goto(`${path}?q=${encodeURIComponent(query[0])}`);
    await expect(results(page).first()).toBeVisible();
    await page.route('**/pagefind/names/**', async (route) => {
      const response = await route.fetch();
      const pack = await response.json();
      const ashoka = pack.records.find((r: { url: string }) => r.url === entry);
      if (ashoka) ashoka.id = 'different-build';
      await route.fulfill({ response, json: pack });
    });
    await page.locator('#search-q').fill(query[1]);
    await expect(page.locator('.search-status')).toHaveText(message);
    await expect(results(page).locator(`a[href="${entry}"]`)).toHaveCount(0);
  });

  for (const { path, message } of [
    { path: '/search', message: 'Search is unavailable: the search failed.' },
    { path: '/hi/search', message: 'खोज उपलब्ध नहीं है: खोज विफल रही।' },
  ]) test(`a failed exact name lookup on ${path} retries once and shows the search error in the page language`, async ({ page }) => {
    let requests = 0;
    await page.route('**/pagefind/names/**', (route) => {
      requests += 1;
      return route.fulfill({ status: 503 });
    });
    await page.goto(`${path}?q=Ashoka`);
    await expect(page.locator('.search-status')).toHaveText(message);
    expect(requests).toBe(2);
    await expect(results(page)).toHaveCount(0);
  });

  test('a failed search does not outlive the next search that succeeds', async ({ page }) => {
    // Result fragments are fetched per search; the first search's fail, as on a brief network drop.
    await page.route('**/pagefind/fragment/**', (route) => route.abort());
    await page.goto('/search?q=Harappa');
    const unavailable = page.getByText(/^Search is unavailable:/);
    await expect(unavailable).toBeVisible();
    await page.unroute('**/pagefind/fragment/**');
    await page.getByLabel('Search entities, articles and sources').fill('Rigveda');
    await expect(status(page)).toHaveText(/results? for “Rigveda”/);
    await expect(unavailable).toHaveCount(0);
    await expect(results(page).first()).toBeVisible();
  });

  test('typing searches as you type and keeps the URL in sync', async ({ page }) => {
    await page.goto('/search');
    await expect(status(page)).toContainText('records indexed');
    await page.getByLabel('Search entities, articles and sources').fill('Rigveda');
    await expect(status(page)).toHaveText(/results? for “Rigveda”/);
    await expectUrl(page, /\/search\?q=Rigveda$/);
    await expect(results(page).first()).toBeVisible();
  });

  test('the header search box goes to the search page', async ({ page }) => {
    await page.goto('/archive');
    const box = page.getByRole('search', { name: 'Site' }).getByRole('searchbox');
    await box.fill('Chola');
    await box.press('Enter');
    await expectUrl(page, /\/search\?q=Chola$/);
    await expect(status(page)).toHaveText(/results? for “Chola”/);
  });

  test('a query typed in the header box before the page hydrates is still searched', async ({ page }) => {
    // Hold the scripts so the text goes into the server-rendered box, then submit once React has hydrated it.
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/_next/static/chunks/**/*.js', async (route) => {
      await released;
      await route.continue();
    });
    await page.goto('/archive', { waitUntil: 'domcontentloaded' });
    const box = page.getByRole('search', { name: 'Site' }).getByRole('searchbox');
    await box.fill('Chola');
    release();
    await expect.poll(() => box.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps$')))).toBe(true);
    await box.press('Enter');
    await expectUrl(page, /\/search\?q=Chola$/);
    await expect(status(page)).toHaveText(/results? for “Chola”/);
  });

  test('kind, category, grade and lens filters narrow results and are reflected in the URL', async ({ page }) => {
    await page.goto('/search?q=ashoka');
    await expect(status(page)).toHaveText(/results? for “ashoka”\.$/);
    const all = Number((await status(page).textContent())!.match(/^(\d+)/)![1]);

    await openFilters(page);
    await page.getByRole('group', { name: 'Kind' }).getByLabel(/^Articles/).check();
    await expectUrl(page, /kind=article/);
    await expect(status(page)).toHaveText(/results? for “ashoka” with 1 filter\./);
    const articles = Number((await status(page).textContent())!.match(/^(\d+)/)![1]);
    expect(articles).toBeGreaterThan(0);
    expect(articles).toBeLessThan(all);
    for (const kind of await results(page).locator('.search-result__kind').allTextContents()) expect(kind).toBe('Articles');

    // Another option in the same facet stays available (OR within a facet).
    await expect(page.getByRole('group', { name: 'Kind' }).getByLabel(/^People/)).toBeVisible();

    await page.getByRole('group', { name: 'Article category' }).getByLabel(/^History/).check();
    await expectUrl(page, /kind=article&category=history/);
    await expect(status(page)).toHaveText(/with 2 filters\./);
    for (const href of await results(page).locator('a[data-result]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) expect(href).toMatch(/^\/history\//);

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expectUrl(page, /\/search\?q=ashoka$/);
    await expect(status(page)).toHaveText(`${all} results for “ashoka”.`);
  });

  test('filters alone browse the archive, and deep links restore them', async ({ page }) => {
    await page.goto('/search?grade=E&lens=scholarship');
    await expect(status(page)).toHaveText(/^\d+ results? match these filters\.$/);
    await openFilters(page);
    await expect(page.getByRole('group', { name: 'Evidence grade' }).getByRole('checkbox', { name: /Grade E/ })).toBeChecked();
    await expect(page.getByRole('group', { name: 'Lens' }).getByRole('checkbox', { name: /Scholarship/ })).toBeChecked();
    const n = await results(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) await expect(results(page).nth(i).locator('.grade--E')).toHaveCount(1);
    await noSeriousA11yViolations(page);

    await page.goto('/search?lens=tradition');
    await expect(status(page)).toHaveText(/match these filters/);
    await expect(results(page).first()).toBeVisible();
  });

  test('keyboard: arrows move between the box and results, Enter opens one', async ({ page }) => {
    await page.goto('/search');
    const box = page.getByLabel('Search entities, articles and sources');
    await page.locator('h1').click();
    await page.keyboard.press('/');
    await expect(box).toBeFocused();
    await page.keyboard.type('maurya');
    await expect(status(page)).toHaveText(/results? for “maurya”/);
    // The first six results render before the rest of the page is fetched; wait for the whole page, so End
    // means the last result of the page rather than the last of the first batch.
    await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
    const links = results(page).locator('a[data-result]');
    expect(await links.count()).toBeGreaterThan(1);

    await page.keyboard.press('ArrowDown');
    await expect(links.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(links.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(links.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(box).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(box).toBeFocused();

    await page.keyboard.press('ArrowDown');
    const href = await links.nth(0).getAttribute('href');
    await page.keyboard.press('Enter');
    await expectUrl(page, new RegExp(`${href}$`));
  });

  test('the reading-level audience labels are not indexed, so "ages" never matches them', async ({ page }) => {
    await page.goto('/search?q=ages');
    await expect(status(page)).toHaveText(/results? for “ages”/);
    await expect(results(page).first()).toBeVisible();
    // Every leveled entity page carries the labels "Ages 13 to 17" and "Ages 8 to 12"; an indexed label shows in its excerpt.
    const excerpts = await page.locator('.search-result__excerpt').allTextContents();
    expect(excerpts.length).toBeGreaterThan(0);
    for (const text of excerpts) expect(text).not.toMatch(/Ages (13 to 17|8 to 12)/);
  });

  test('a name query puts the record with that exact title first', async ({ page }) => {
    for (const [q, title] of [
      ['ashoka', 'Ashoka'],
      ['buddha', 'Gautama Buddha'],
      ['aryabhata', 'Aryabhata'],
      ['mahavira', 'Mahavira'],
      // Two-word exact titles that longer titles containing both words outrank.
      ['maurya empire', 'Maurya Empire'],
      ['Elephanta Caves', 'Elephanta Caves'],
    ]) {
      await page.goto(`/search?q=${encodeURIComponent(q)}`);
      await expect(status(page)).toHaveText(new RegExp(`results? for “${q}”`));
      await expect(results(page).first().locator('a[data-result]')).toHaveText(title);
    }
  });

  test('everything that bears exactly the queried name comes before partial matches: titled, then shared, then only named by a lineage', async ({ page }) => {
    const record = (id: string) => fs.existsSync(path.join(__dirname, '..', 'content', 'entities', `${id}.yaml`));
    for (const [prefix, q, bearers] of [
      ['', 'nala', ['person/nala', 'person/nala-of-nishadha']],
      ['', 'shuka', ['person/shuka', 'person/shuka-son-of-vyasa']],
      ['', 'hidimba', ['person/hidimba', 'person/hidimba-rakshasa']],
      ['', 'chitraratha', ['person/angaraparna']],
      ['/hi', 'नल', ['person/nala', 'person/nala-of-nishadha']],
    ] as const) {
      await page.goto(`${prefix}/search?q=${encodeURIComponent(q)}`);
      await expect(results(page).first()).toBeVisible();
      await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
      const links = await results(page).locator('a[data-result]').evaluateAll((as) => as.map((el) => el.getAttribute('href')!));
      // A bearer the archive does not hold is left out, so the order is tested whatever content the build has.
      const expected = bearers.filter(record).map((b) => `${prefix}/archive/${b}`);
      expect([...links.slice(0, expected.length)].sort(), q).toEqual([...expected].sort());
      // Names only a lineage gives follow the records at once: none stands after a partial match.
      const named = links.map((l) => l.includes('/lineages/'));
      expect(named.lastIndexOf(true), q).toBeLessThan(bearers.length + named.filter(Boolean).length);
    }
  });

  test('an IAST name, with or without its diacritics, puts that record first', async ({ page }) => {
    for (const q of ['aśoka', 'asoka']) {
      await page.goto(`/search?q=${encodeURIComponent(q)}`);
      await expect(status(page)).toHaveText(new RegExp(`results? for “${q}”`));
      const top = results(page).first().locator('a[data-result]');
      await expect(top).toHaveText('Ashoka');
      await expect(top).toHaveAttribute('href', '/archive/person/ashoka');
      // Pinned once: the record is not repeated further down the page.
      await expect(results(page).locator('a[data-result][href="/archive/person/ashoka"]')).toHaveCount(1);
    }
  });

  test('a record titled with the query comes before one that has it only as an alternate name', async ({ page }) => {
    // site.elephanta-caves is titled Elephanta Caves. The bibliography entry src.unesco-1987-elephanta-caves has the
    // same title, which search files as an alternate name: the entry records a work, not the place the reader named.
    await page.goto('/search?q=elephanta%20caves');
    await expect(status(page)).toHaveText(/results? for “elephanta caves”/);
    await expect(results(page).nth(0).locator('a[data-result]')).toHaveAttribute('href', '/archive/site/elephanta-caves');
    await expect(results(page).nth(1).locator('a[data-result]')).toHaveAttribute('href', '/sources/unesco-1987-elephanta-caves');
  });

  test('the exact-name lookup is not a facet and leaves the facet counts alone', async ({ page }) => {
    await page.goto('/search?q=ashoka');
    await expect(results(page).first().locator('a[data-result]')).toHaveText('Ashoka');
    await openFilters(page);
    const legends = await page.locator('.search-facet legend').allTextContents();
    expect(legends.length).toBeGreaterThan(0);
    for (const l of legends) expect(['Kind', 'Article category', 'Evidence grade', 'Lens']).toContain(l);
    // The kind counts add up to the result total: the pinned record is counted once, as itself.
    const total = Number((await status(page).textContent())!.match(/^(\d+)/)![1]);
    const kindCounts = await page.getByRole('group', { name: 'Kind' }).locator('.search-facet__count').allTextContents();
    expect(kindCounts.reduce((n, c) => n + Number(c.match(/\d+/)![0]), 0)).toBe(total);
  });

  test('an exact name within a filter that excludes its record is not pinned', async ({ page }) => {
    await page.goto('/search?q=ashoka&kind=source');
    await expect(status(page)).toHaveText(/results? for “ashoka” with 1 filter\./);
    await expect(results(page).first()).toBeVisible();
    await expect(results(page).locator('a[data-result][href="/archive/person/ashoka"]')).toHaveCount(0);
  });

  test('a result is dated by its primary dating, and a traditional reckoning says so', async ({ page }) => {
    await page.goto('/search?q=kali%20yuga');
    const first = results(page).first();
    await expect(first.locator('a[data-result]')).toHaveText('Kali Yuga');
    await expect(first.locator('.search-result__meta > span').first()).toHaveText(/\(tradition\)$/);
    // The Mahabharata has a traditional and a scholarly dating; the scholarly one stands for it, unmarked.
    await page.goto('/search?q=mahabharata');
    const epic = results(page).first();
    await expect(epic.locator('a[data-result]')).toHaveText('Mahabharata');
    await expect(epic.locator('.search-result__meta > span').first()).toHaveText(/ CE$/);
  });

  test('results fill a page of twenty, then page on with a focus move', async ({ page }) => {
    await page.goto('/search?q=Harappa');
    await expect(status(page)).toHaveText(/^\d+ results for “Harappa”\.$/);
    const total = Number((await status(page).textContent())!.match(/^(\d+)/)![1]);
    expect(total).toBeGreaterThan(40);
    await expect(results(page)).toHaveCount(20);
    const more = page.getByRole('button', { name: `Show 20 more of ${total - 20} remaining` });
    await more.click();
    await expect(results(page)).toHaveCount(40);
    await expect(results(page).nth(20).locator('a[data-result]')).toBeFocused();
    // Every result is distinct across pages.
    const hrefs = await results(page).locator('a[data-result]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(40);
  });

  test('a hard load of results does not shift the page as they arrive', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { cls: number }).cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/search?q=Harappa');
    await expect(results(page).first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBeLessThan(0.1);
  });

  test('on a phone, the filter panel closes onto the updated results', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the filter panel is a disclosure only on narrow screens');
    await page.goto('/search?q=veda');
    await expect(status(page)).toHaveText(/results? for “veda”\./);
    await openFilters(page);
    await page.getByRole('group', { name: 'Kind' }).getByLabel(/^Texts/).check();
    await expect(status(page)).toHaveText(/results? for “veda” with 1 filter\./);
    const show = page.getByRole('button', { name: /^Show \d+ results?$/ });
    await expect(show).toBeVisible();
    const n = (await show.textContent())!.match(/\d+/)![0];
    await show.click();
    await expect(page.locator('.search-filters-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#search-filters')).toBeHidden();
    await expect(status(page)).toHaveText(`${n} results for “veda” with 1 filter.`);
    await expect(status(page)).toBeFocused();
  });

  test('no match shows an explicit 0 results state', async ({ page }) => {
    await page.goto('/search?q=xyzzyplugh');
    await expect(status(page)).toHaveText('0 results for “xyzzyplugh”.');
    await expect(results(page)).toHaveCount(0);
    await expect(page.getByText('Try a shorter or more general term')).toBeVisible();
    await noSeriousA11yViolations(page);

    // With a filter, nonsense still yields 0 and offers no misleading option counts.
    await page.goto('/search?q=xyzzyplugh&kind=text');
    await expect(status(page)).toHaveText('0 results for “xyzzyplugh” with 1 filter.');
    await openFilters(page);
    await expect(page.locator('.search-facet__option')).toHaveCount(1);
    await expect(page.locator('.search-facet__count')).toHaveText(' (0)');
  });

  test('without JavaScript the page explains itself and offers browsing', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/search?q=Harappa');
    await expect(page.getByText('Search needs JavaScript')).toBeVisible();
    await expect(page.locator('.search-noscript a[href="/archive"]')).toBeVisible();
    await expect(page.locator('.search-loading')).toBeHidden();
    await context.close();
  });
});

test.describe('references', () => {
  test('an article shows its evidence summary and numbered, deduplicated references', async ({ page }) => {
    await page.goto('/history/maurya-empire');
    // The labelled aside is matched by its attributes, not getByRole('complementary'): in Playwright's Firefox a named
    // role query that resolves an aria-labelledby name, before or after an axe scan, crashes the page (docs/testing/firefox-axe-crash.md).
    const summary = page.locator('aside.evidence-summary[aria-labelledby="evidence-summary-title"]');
    await expect(page.locator('#evidence-summary-title')).toHaveText('Evidence at a glance');
    await expect(summary).toBeVisible();
    await expect(summary.locator('.grade').first()).toBeVisible();

    const refs = page.locator('.references ol > li');
    const n = await refs.count();
    expect(n).toBeGreaterThan(0);
    await expect(summary.getByRole('link', { name: `${n} references` })).toHaveAttribute('href', '#refs');
    // Numbered 1..n, one entry per source, and every in-text number points at an existing entry.
    expect(await refs.evaluateAll((lis) => lis.map((li) => li.id))).toEqual(Array.from({ length: n }, (_, i) => `ref-${i + 1}`));
    const records = await refs.locator('a.source-record').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(new Set(records).size).toBe(n);
    const targets = await page.locator('sup.cite a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    for (const t of new Set(targets)) await expect(page.locator(t!)).toHaveCount(1);

    // A citation jumps to its reference, and the reference links back to that citation.
    const cite = page.locator('sup.cite a').first();
    const citeId = await cite.getAttribute('id');
    await cite.click();
    await expectUrl(page, /#ref-\d+$/);
    await expect(page.locator(`.references a.references__back[href="#${citeId}"]`)).toHaveCount(1);

    // Fragment targets land below the sticky header, not under it.
    for (const link of [summary.getByRole('link', { name: `${n} references` }), page.locator('.references a.references__back').first()]) {
      await link.click();
      const hash = await page.evaluate(() => location.hash);
      const [targetTop, headerBottom] = await page.evaluate((h) => [document.querySelector(h)!.getBoundingClientRect().top, document.querySelector('.site-header')!.getBoundingClientRect().bottom], hash);
      expect(targetTop).toBeGreaterThanOrEqual(headerBottom);
    }

    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
  });

  test('the Mauryan Empire article links its archive records and grades them in its summary', async ({ page }) => {
    await page.goto('/history/maurya-empire');
    const summary = page.locator('aside.evidence-summary');
    await expect(summary.locator('.evidence-summary__lead')).toHaveText(/^\d+ graded datings and claims across the \d+ archive records this article covers:$/);
    await expect(summary.locator('.grade-counts li').first()).toBeVisible();
    // The body links its people, texts and inscriptions on first mention, and the same records are listed below it.
    const body = page.locator('.article-content');
    for (const [name, href] of [
      ['Ashoka', '/archive/person/ashoka'],
      ['Chandragupta', '/archive/person/chandragupta-maurya'],
      ['Major Rock Edict XIII', '/archive/artifact/ashoka-major-rock-edict-xiii'],
      ['Arthashastra', '/archive/text/arthashastra'],
    ]) {
      await expect(body.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
      await expect(page.locator(`.relations a[href="${href}"]`)).toHaveCount(1);
    }
  });

  test('a source record lists the article, entities and corrections that cite it', async ({ page }) => {
    await page.goto('/history/maurya-empire');
    const title = await page.locator('h1').textContent();
    await page.locator('.references a.source-record').first().click();
    await expectUrl(page, /\/sources\/[a-z0-9-]+$/);
    await expect(page.getByRole('heading', { name: 'Cited in the archive' })).toBeVisible();
    await expect(page.locator('.cited-by__summary')).toHaveText(/^Cited by \d+ articles?, \d+ archive records?,? (and )?\d+ corrections?(,? (and )?\d+ learning-path quiz(zes)?)?(,? (and )?\d+ debates?)?\.$/);
    await expect(page.locator('.cited-by').getByRole('link', { name: title!, exact: true })).toHaveAttribute('href', '/history/maurya-empire');
    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
  });

  test('a source record lists the learning-path quizzes that cite it, with the questions', async ({ page }) => {
    await page.goto('/sources/cousins-1996-dating-historical-buddha');
    const quizzes = page.getByRole('heading', { name: /^Learning-path quizzes \(\d+\)$/ });
    await expect(quizzes).toBeVisible();
    await expect(page.locator('.cited-by__summary')).toContainText(/\d+ learning-path quiz(zes)?/);
    const link = page.locator('.cited-by a[href="/learn/how-we-date-ashoka#quiz"]');
    await expect(link).toHaveText('How do we know when Ashoka lived?');
    await expect(link.locator('xpath=..').locator('.cited-by__contexts li').first()).toContainText('Question');
    // The published debate that cites it is listed beside the quizzes; the e2e fixture draft never is.
    await expect(page.locator('.cited-by a[href="/debates/date-of-the-buddha"]').first()).toBeVisible();
    await expect(page.locator('.cited-by a[href*="e2e-unpublished-fixture"]')).toHaveCount(0);
    await noHorizontalScroll(page);
    await noSeriousA11yViolations(page);
  });

  test('a correction cited by a source links to its anchor in the log', async ({ page }) => {
    await page.goto('/corrections');
    await page.locator('.index-group__all a').first().click();
    await expectUrl(page, /\/corrections\/\d{4}-\d\d-\d\d$/);
    const record = page.locator('.correction a.source-record').first();
    await record.click();
    await expectUrl(page, /\/sources\//);
    const link = page.locator('.cited-by a[href^="/corrections/"]').first();
    const href = await link.getAttribute('href');
    await link.click();
    await expectUrl(page, new RegExp(`${href}$`));
    await expect(page.locator(href!.slice(href!.indexOf('#')))).toBeInViewport();
  });

  test('a list of the bibliography links every source to its record', async ({ page }) => {
    await page.goto('/sources/by-letter/a');
    const items = page.locator('.biblio > li');
    const n = await items.count();
    expect(n).toBeGreaterThan(0);
    await expect(items.locator('a[href^="/sources/"]')).toHaveCount(n);
  });

  test('an entity page links its sources to their records', async ({ page }) => {
    await page.goto('/archive');
    await page.locator('a.card[href^="/archive/"]').first().click();
    const record = page.locator('.dating__sources a.source-record').first();
    await expect(record).toBeVisible();
    const entity = await page.locator('h1').textContent();
    await record.click();
    // A long group of records is closed at first, so the link may be folded away: it is there either way.
    await expect(page.locator('.cited-by a', { hasText: entity! }).first()).toBeAttached();
  });
});
