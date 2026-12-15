import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { containsPoint } from '../src/lib/geo/projection';
import { onBasemap, regionBounds } from '../src/components/kaalchakra/mapState';
import { expectUrl } from './url';

interface ArchiveEntity {
  id: string;
  type: string;
  names: { en: string };
  location?: { name: string; lat: number; lon: number };
  relations: { kind: string; target: string }[];
  datings: { range: { earliest: number; latest: number } }[];
  extents?: { label?: string; grade: string }[];
  routes?: { label: string; kind: 'trade' | 'pilgrimage'; from?: number; to?: number; grade: string }[];
}

let archive: ArchiveEntity[] | undefined;

/** The open data export written by the build: the same entities the pages are generated from. */
async function entities(request: APIRequestContext): Promise<ArchiveEntity[]> {
  if (!archive) {
    const res = await request.get('/data/archive.json');
    expect(res.ok()).toBe(true);
    archive = ((await res.json()) as { entities: ArchiveEntity[] }).entities;
  }
  return archive;
}

function hrefOf(id: string): string {
  const [type, slug] = id.split('.');
  return `/archive/${type}/${slug}`;
}

/**
 * Entity pages load a Wikimedia Commons photo, whose latency is outside this site's control; the page itself is
 * complete at DOMContentLoaded (static HTML), so waiting for the third-party image only makes the tests flaky.
 */
async function openEntity(page: Page, id: string) {
  await page.goto(hrefOf(id), { waitUntil: 'domcontentloaded' });
}

async function noSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

/** Nothing scrolls sideways, and nothing is silently clipped past the page gutter either. */
async function fitsViewport(page: Page, selector: string) {
  const { overflow, right, width } = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      right: el ? el.getBoundingClientRect().right : -1,
      width: document.documentElement.clientWidth,
    };
  }, selector);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(right).toBeGreaterThan(0);
  expect(right).toBeLessThanOrEqual(width - 8);
}

const status = (page: Page) => page.getByTestId('map-status');

/** A control matched by its whole name: marker names (such as "Later Vedic ...") contain the control names as substrings. */
const scrubberButton = (page: Page, name: string) => page.getByRole('group', { name: 'Time scrubber' }).getByRole('button', { name, exact: true });

/** The selected marker for an entity, which must be drawn inside the map's canvas, not cut off at its edge. */
async function expectSelectedMarkerInView(page: Page, id: string) {
  const mark = page.locator(`.kc-map-svg .kc-mark[data-active="true"][data-id="${id}"]`);
  await expect(mark).toHaveCount(1);
  const svg = (await page.locator('.kc-map-svg').boundingBox())!;
  // The marker's visible dot, not its larger focus ring or hit area.
  const dot = (await mark.locator('circle').nth(2).boundingBox())!;
  expect(dot.x).toBeGreaterThanOrEqual(svg.x);
  expect(dot.y).toBeGreaterThanOrEqual(svg.y);
  expect(dot.x + dot.width).toBeLessThanOrEqual(svg.x + svg.width);
  expect(dot.y + dot.height).toBeLessThanOrEqual(svg.y + svg.height);
}

/** The number of entries the map says it shows. */
async function mapCount(page: Page): Promise<number> {
  const text = (await status(page).locator('span').textContent()) ?? '';
  const m = /^(\d+) entr/.exec(text);
  expect(m, `status reads "${text}"`).not.toBeNull();
  return Number(m![1]);
}

test.describe('Map view', () => {
  test('a deep link restores the moment, window, lens, kinds and region', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/kaalchakra?view=map&t=-268&zoom=millennium&lens=scholarship&kinds=site,event,polity&region=ganga');
    await expect(page.locator('.kc-map-svg')).toBeVisible();
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Map' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Lens' }).getByRole('button', { name: 'Scholarship' })).toHaveAttribute('aria-pressed', 'true');
    await expect(status(page).locator('strong')).toHaveText('269 BCE');
    await expect(status(page)).toContainText('within 500 years of 269 BCE');
    await expect(page.getByLabel('Window')).toHaveValue('millennium');
    await expect(page.getByLabel('Region')).toHaveValue('ganga');
    // On a phone the kind chips sit behind the Filters button, which counts the kind filter as active.
    const toggle = page.locator('.kc-filters-toggle');
    if (await toggle.isVisible()) {
      await expect(toggle).toContainText('1');
      await toggle.click();
    }
    await expect(page.getByRole('group', { name: 'Kinds of entry' }).getByRole('button', { pressed: true })).toHaveCount(3);
    expect(await mapCount(page)).toBeGreaterThan(0);
    // The state survives the debounced URL write unchanged.
    await page.waitForTimeout(500);
    const params = new URL(page.url()).searchParams;
    expect(Object.fromEntries(params)).toMatchObject({ view: 'map', t: '-268', zoom: 'millennium', lens: 'scholarship', kinds: 'polity,site,event', region: 'ganga' });
    expect(errors).toEqual([]);
  });

  test('a deep link to an entity selects its marker and frames it', async ({ page, request }) => {
    const all = await entities(request);
    const placed = all.find((e) => e.location && e.location.lon > 62 && e.location.lon < 96 && e.location.lat > 8 && e.location.lat < 36)!;
    await page.goto(`/kaalchakra?view=map&id=${placed.id}`);
    await expectSelectedMarkerInView(page, placed.id);
    await expect(page.locator('.kc-panel h2')).toHaveText(placed.names.en);
    await expect(page.getByLabel('Region')).toHaveValue('subcontinent');
    // A place west of the default region but on the basemap opens on the wide region when that holds it, else on a view
    // centred on it, instead of being off screen.
    const west = all.filter((e) => e.location && e.location.lon < 55 && onBasemap(e.location));
    const far = [west.find((e) => containsPoint(regionBounds('wide'), e.location!.lon, e.location!.lat)), west.find((e) => !containsPoint(regionBounds('wide'), e.location!.lon, e.location!.lat))];
    test.skip(!far[0] && !far[1], 'no entry on the basemap lies west of the default region');
    for (const e of far) {
      if (!e) continue;
      await page.goto(`/kaalchakra?view=map&id=${e.id}`);
      await expect(page.getByLabel('Region')).toHaveValue(e === far[0] ? 'wide' : 'custom');
      await expectSelectedMarkerInView(page, e.id);
      await expect(page.getByTestId('map-beyond')).toHaveCount(0);
    }
  });

  test('a deep link to a place east of the wide region frames it on the basemap', async ({ page, request }) => {
    const east = (await entities(request)).find((e) => e.location && e.location.lon > regionBounds('wide').east && onBasemap(e.location));
    test.skip(!east, 'no entry on the basemap lies east of the wide region');
    await page.goto(`/kaalchakra?view=map&id=${east!.id}`);
    await expect(page.getByLabel('Region')).toHaveValue('custom');
    await expectSelectedMarkerInView(page, east!.id);
    await expect(page.locator('.kc-panel h2')).toHaveText(east!.names.en);
    // The view it opens on is the canonical one for that link, so the address keeps no region.
    await page.waitForTimeout(500);
    expect(new URL(page.url()).searchParams.get('region')).toBeNull();
  });

  test('a place beyond the basemap is said to be beyond it, on its page and on the map, and never drawn at the edge', async ({ page, request }) => {
    const beyond = (await entities(request)).find((e) => e.location && !onBasemap(e.location));
    test.skip(!beyond, 'no entry lies beyond the basemap');
    // The entity page does not offer a map that cannot show the place.
    await openEntity(page, beyond!.id);
    await expect(page.getByTestId('place-beyond-map')).toHaveText(/lies beyond the Kaalchakra map, which covers 0° to 140°E and 20°S to 62°N/);
    await expect(page.getByRole('link', { name: 'Show on the map', exact: true })).toHaveCount(0);

    // A deep link still selects the entry, keeps the default region, and says why it has no marker.
    await page.goto(`/kaalchakra?view=map&id=${beyond!.id}`);
    await expect(page.locator('.kc-panel h2')).toHaveText(beyond!.names.en);
    await expect(page.getByLabel('Region')).toHaveValue('subcontinent');
    await expect(page.getByTestId('map-beyond')).toContainText(`${beyond!.names.en} is placed at ${beyond!.location!.name}, beyond the edge of this map`);
    await expect(page.locator(`.kc-map-svg [data-id="${beyond!.id}"]`)).toHaveCount(0);

    // It is counted, and counted apart from the entries a pan would bring into view.
    const total = await mapCount(page);
    const note = (await page.locator('.kc-scale-note p').first().textContent()) ?? '';
    const m = /^(\d+) of (\d+) entries are inside this view(?:; (\d+) lies? outside it and (?:is|are) in the list)?; (\d+) (?:is|are) placed beyond the edge of the map/.exec(note);
    expect(m, `the scale note reads "${note}"`).not.toBeNull();
    const [inView, all, outside, far] = [m![1], m![2], m![3] ?? '0', m![4]].map(Number);
    expect(all).toBe(total);
    expect(far).toBeGreaterThanOrEqual(1);
    expect(inView + outside + far).toBe(all);

    // A region in the link is kept, since no region could show the place, and clearing the selection clears the note.
    await page.goto(`/kaalchakra?view=map&id=${beyond!.id}&region=ganga`);
    await expect(page.getByTestId('map-beyond')).toBeVisible();
    await expect(page.getByLabel('Region')).toHaveValue('ganga');
    await page.locator('.kc-canvas').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.kc-panel h2')).toHaveText('Places in time');
    await expect(page.getByTestId('map-beyond')).toHaveCount(0);
  });

  test('the entity page links to its place on the map', async ({ page, request }) => {
    const placed = (await entities(request)).find((e) => e.location && onBasemap(e.location))!;
    await openEntity(page, placed.id);
    await page.getByRole('link', { name: 'Show on the map' }).click();
    await expectUrl(page, /view=map/);
    await expect(page.locator(`.kc-map-svg .kc-mark[data-active="true"][data-id="${placed.id}"]`)).toHaveCount(1);
  });

  test('scrubbing time changes what is shown and is written to the URL', async ({ page }) => {
    await page.goto('/kaalchakra?view=map');
    await expect(status(page).locator('strong')).toHaveText('All time');
    const all = await mapCount(page);
    expect(all).toBeGreaterThan(50);
    await expect(scrubberButton(page, 'All time')).toHaveAttribute('aria-pressed', 'true');

    // Keyboard: each arrow press moves the moment by one window.
    const slider = page.getByRole('slider', { name: 'Moment in time' });
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(status(page).locator('strong')).not.toHaveText('All time');
    await expectUrl(page, /[?&]t=-?\d+/);
    const first = await status(page).locator('strong').textContent();
    expect(await mapCount(page)).toBeLessThan(all);
    await page.keyboard.press('ArrowLeft');
    await expect(status(page).locator('strong')).not.toHaveText(first ?? '');
    await expect(slider).toHaveAttribute('aria-valuetext', /\d/);

    // Buttons do the same for pointer and touch users.
    const before = await status(page).locator('strong').textContent();
    await scrubberButton(page, 'Earlier').click();
    await expect(status(page).locator('strong')).not.toHaveText(before ?? '');
    await scrubberButton(page, 'Later').click();
    await expect(status(page).locator('strong')).toHaveText(before ?? '');

    // A wider window shows at least as much as a narrower one around the same moment.
    const narrow = await mapCount(page);
    await page.getByLabel('Window').selectOption('era');
    await expectUrl(page, /zoom=era/);
    expect(await mapCount(page)).toBeGreaterThanOrEqual(narrow);

    await scrubberButton(page, 'All time').click();
    await expect(status(page).locator('strong')).toHaveText('All time');
    await expectUrl(page, /[?&]t=/, { isNot: true });
    expect(await mapCount(page)).toBe(all);
  });

  test('switching lens changes the entries on the map', async ({ page }) => {
    await page.goto('/kaalchakra?view=map');
    const both = await mapCount(page);
    await page.getByRole('group', { name: 'Lens' }).getByRole('button', { name: 'Tradition' }).click();
    await expectUrl(page, /lens=tradition/);
    const tradition = await mapCount(page);
    expect(tradition).toBeGreaterThan(0);
    expect(tradition).toBeLessThan(both);
    await page.getByRole('group', { name: 'Lens' }).getByRole('button', { name: 'Scholarship' }).click();
    await expectUrl(page, /lens=scholarship/);
    const scholarship = await mapCount(page);
    expect(scholarship).toBeGreaterThan(tradition);
    expect(scholarship).toBeLessThanOrEqual(both);
  });

  test('the list fallback gives every entry on the map and selects from it', async ({ page }) => {
    await page.goto('/kaalchakra?view=map&t=1000&zoom=century');
    const n = await mapCount(page);
    expect(n).toBeGreaterThan(0);
    const list = page.locator('.kc-map-list');
    await expect(list.locator('summary')).toContainText(`List of the ${n} `);
    await list.locator('summary').click();
    const rows = list.locator('li button');
    await expect(rows).toHaveCount(n);
    const row = rows.first();
    await row.click();
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expectUrl(page, /[?&]id=/);
    const id = new URL(page.url()).searchParams.get('id')!;
    await expect(page.locator(`.kc-map-svg .kc-mark[data-active="true"][data-id="${id}"]`)).toHaveCount(1);
    await expect(page.locator('.kc-panel .btn--primary')).toHaveAttribute('href', hrefOf(id));
  });

  test('a moment with nothing placed shows a definitive empty state', async ({ page }) => {
    await page.goto('/kaalchakra?view=map&q=zzzzqqqq');
    await expect(status(page)).toContainText('0 entries on the map');
    await page.locator('.kc-map-list summary').click();
    await expect(page.getByText('0 entries with a recorded place match these filters and this moment.')).toBeVisible();
  });

  test('clusters open: they zoom in, or list their members when zooming cannot separate them', async ({ page }) => {
    await page.goto('/kaalchakra?view=map');
    const clusters = page.locator('.kc-map-svg .kc-map-cluster');
    await expect(clusters.first()).toBeVisible();
    const before = await clusters.count();
    expect(before).toBeGreaterThan(3);
    const members = Number(await clusters.first().getAttribute('data-count'));
    expect(members).toBeGreaterThan(1);
    await clusters.first().locator('circle').last().click({ force: true });
    const open = page.locator('.kc-map-open');
    await expect.poll(async () => /region=/.test(page.url()) || (await open.count()) > 0).toBe(true);
    if (await open.count()) await expect(open.locator('li button')).toHaveCount(members);
    else await expect(page.getByLabel('Region')).toHaveValue('custom');
  });

  test('the map is laid out at its rendered width from the moment its markers appear', async ({ page }) => {
    // Records, as soon as the first cluster is in the DOM, the map's drawing width against the width it is shown at.
    // A map first drawn at a default size and corrected a task later moves every marker under a tap in between.
    await page.addInitScript(() => {
      const w = window as unknown as { firstMapWidths?: { drawn: number; shown: number } };
      const mo = new MutationObserver(() => {
        const svg = document.querySelector<SVGSVGElement>('.kc-map-svg');
        if (!svg?.querySelector('.kc-map-cluster')) return;
        w.firstMapWidths = { drawn: svg.viewBox.baseVal.width, shown: Math.floor(svg.getBoundingClientRect().width) };
        mo.disconnect();
      });
      mo.observe(document, { childList: true, subtree: true });
    });
    await page.goto('/kaalchakra?view=map');
    await expect(page.locator('.kc-map-svg .kc-map-cluster').first()).toBeVisible();
    const widths = await page.evaluate(() => (window as unknown as { firstMapWidths?: { drawn: number; shown: number } }).firstMapWidths);
    expect(widths).toBeDefined();
    expect(widths!.drawn).toBe(widths!.shown);
  });

  test('a link into the Map view goes from the server placeholder to the map without a layout shift', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium reports layout-shift entries');
    // Lighthouse's phone, where the panel under the canvas starts on screen.
    await page.setViewportSize({ width: 412, height: 823 });
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: number[] };
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__shifts.push((e as unknown as { value: number }).value);
      }).observe({ type: 'layout-shift', buffered: true });
    });
    // Every script loads as usual except the map's own chunk (the one that draws .kc-map-svg), which is held back.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let mapRequested = () => {};
    const requested = new Promise<void>((resolve) => (mapRequested = resolve));
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('kc-map-svg')) {
        mapRequested();
        await held;
      }
      await route.fulfill({ response, body });
    });
    await page.goto('/kaalchakra?view=map', { waitUntil: 'commit' });
    await requested;
    // Two frames, so whatever the page shows while the map's code is on its way is painted before it arrives.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    release();
    await expect(page.locator('.kc-map-svg .kc-map-cluster').first()).toBeVisible();
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    expect(await page.evaluate(() => (window as unknown as { __shifts: number[] }).__shifts)).toEqual([]);
  });

  test('zoom, pan and stepping work from the keyboard', async ({ page }) => {
    await page.goto('/kaalchakra?view=map');
    await expect(page.locator('.kc-map-svg')).toBeVisible();
    await page.locator('.kc-canvas').focus();
    await page.keyboard.press('+');
    await expectUrl(page, /region=[\d.]+,[\d.]+,[\d.]+/);
    const zoomed = new URL(page.url()).searchParams.get('region');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => new URL(page.url()).searchParams.get('region')).not.toBe(zoomed);
    const [lonA] = zoomed!.split(',').map(Number);
    const [lonB] = new URL(page.url()).searchParams.get('region')!.split(',').map(Number);
    expect(lonB).toBeGreaterThan(lonA);

    await page.keyboard.press('ArrowRight');
    const first = await page.locator('.kc-panel h2').textContent();
    expect(first).not.toBe('Places in time');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.kc-panel h2')).not.toHaveText(first ?? '');
    // The map follows the selection, so the selected marker is always drawn.
    await expect(page.locator('.kc-map-svg .kc-mark[data-active="true"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.kc-panel h2')).toHaveText('Places in time');

    // The zoom buttons are reachable and reversible.
    await page.getByLabel('Region').selectOption('south');
    await expectUrl(page, /region=south/);
    await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await expect(page.getByLabel('Region')).toHaveValue('custom');
  });

  test('markers and clusters are buttons that open from the keyboard, and focus is never lost', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard access is covered on desktop');
    await page.goto('/kaalchakra?view=map');
    const marks = page.locator('.kc-map-svg .kc-mark');
    await expect(marks.first()).toBeVisible();
    const focused = () =>
      page.evaluate(() => ({
        key: (document.activeElement as HTMLElement | null)?.dataset.key ?? null,
        visible: document.activeElement?.matches(':focus-visible') ?? false,
        mark: document.activeElement?.classList.contains('kc-mark') ?? false,
      }));

    // Tab reaches the markers from the controls above the map, past the skip button and any extents and routes, each
    // of them a keyed button with a visible focus.
    await page.getByRole('button', { name: 'Zoom out', exact: true }).focus();
    await page.keyboard.press('Tab');
    let first = { key: null as string | null, visible: false, mark: false };
    for (let i = 0; i < 60 && !first.mark; i++) {
      await page.keyboard.press('Tab');
      first = await focused();
      expect(first.key, 'every stop on the map is a keyed button').not.toBeNull();
      expect(first.visible).toBe(true);
    }
    expect(first.mark).toBe(true);
    await expect(page.locator('.kc-map-svg [role="button"]:focus .kc-map-focus')).toHaveCSS('opacity', '1');

    // Enter opens a marker; focus stays on it, and the arrow keys carry focus along with the selection.
    const marker = marks.first();
    const id = await marker.getAttribute('data-id');
    const label = await marker.getAttribute('aria-label');
    await marker.focus();
    await expect(page.locator('.kc-tooltip')).toContainText(label!.split(',')[0]);
    await page.keyboard.press('Enter');
    await expectUrl(page, new RegExp(`id=${id!.replace('.', '\\.')}`));
    await expect(page.locator('.kc-panel h2')).not.toHaveText('Places in time');
    expect((await focused()).key).toBe(id);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await focused()).key).not.toBe(id);
    const next = (await focused()).key;
    await expect(page.locator(`.kc-map-svg .kc-mark[data-key="${next}"]`)).toHaveAttribute('data-active', 'true');

    // Space on a cluster zooms in and hands focus to one of its members, or opens its list of members.
    const cluster = page.locator('.kc-map-svg .kc-map-cluster').first();
    await cluster.focus();
    await page.keyboard.press(' ');
    const open = page.locator('.kc-map-open');
    await expect.poll(async () => (await open.count()) > 0 || /region=/.test(page.url())).toBe(true);
    if (await open.count()) await expect(open.locator('li button').first()).toBeFocused();
    else await expect.poll(async () => (await focused()).key).not.toBeNull();
  });

  test('arrow keys carry focus to the new selection even when the old one joins a cluster', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard access is covered on desktop');
    const focusedKey = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.key ?? null);
    // A member of a crowded cluster, selected so that it is drawn on its own until the selection moves on.
    await page.goto('/kaalchakra?view=map');
    const crowded = page.locator('.kc-map-svg .kc-map-cluster');
    await expect(crowded.first()).toBeVisible();
    const keys = await crowded.evaluateAll((els) => els.filter((el) => Number(el.getAttribute('data-count')) >= 3).map((el) => el.getAttribute('data-key')!.slice('cluster:'.length)));
    expect(keys.length).toBeGreaterThan(0);
    const id = keys[0];
    await page.goto(`/kaalchakra?view=map&id=${encodeURIComponent(id)}`);
    const mark = page.locator(`.kc-map-svg .kc-mark[data-key="${id}"]`);
    await expect(mark).toHaveAttribute('data-active', 'true');
    await mark.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator(`.kc-map-svg .kc-mark[data-active="true"]:not([data-key="${id}"])`)).toHaveCount(1);
    const next = await page.locator('.kc-map-svg .kc-mark[data-active="true"]').getAttribute('data-key');
    // The old selection went back into its cluster, so its marker is gone; focus is on the new one, not on that cluster.
    await expect(mark).toHaveCount(0);
    await expect.poll(focusedKey).toBe(next);
  });

  test('an open cluster list closes when the view changes and does not come back', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard access is covered on desktop');
    // Entries a few hundred metres apart never separate, so their cluster opens a list.
    await page.goto('/kaalchakra?view=map&region=68.14,27.33,1.5');
    const cluster = page.locator('.kc-map-svg .kc-map-cluster').first();
    await expect(cluster).toBeVisible();
    const list = page.locator('.kc-map-open');
    await cluster.focus();
    await page.keyboard.press('Enter');
    await expect(list).toHaveCount(1);
    // Pan away and back to exactly the same view: the list stays closed.
    await page.locator('.kc-canvas').focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(list).toHaveCount(0);
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(() => new URL(page.url()).searchParams.get('region')).toBe('68.14,27.33,1.5');
    await page.waitForTimeout(300);
    await expect(list).toHaveCount(0);
  });

  test('Tab offers a way past the markers and never traps focus, and Escape dismisses a marker tooltip', async ({ page, isMobile, browserName }) => {
    test.skip(isMobile, 'keyboard access is covered on desktop');
    test.skip(browserName === 'webkit', 'WebKit does not Tab to buttons by default, so the skip button is not in its Tab order');
    await page.goto('/kaalchakra?view=map');
    const svg = page.locator('.kc-map-svg');
    await expect(svg.locator('.kc-mark').first()).toBeVisible();
    const stops = await svg.locator('[tabindex="0"]').count();
    expect(stops).toBeGreaterThan(1);
    const summary = page.locator('.kc-map-list summary');
    const inSvg = () => page.evaluate(() => !!document.activeElement?.closest('.kc-map-svg'));

    // The first stop after the controls is the skip button: hidden until focused, then drawn over the map, naming the count.
    const skip = page.locator('.kc-map-skip');
    await expect(skip).not.toBeInViewport();
    await page.getByRole('button', { name: 'Zoom out', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toHaveText(`Skip past the ${stops} markers on the map`);
    const frame = (await page.locator('.kc-map-frame').boundingBox())!;
    const box = (await skip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(frame.x);
    expect(box.y).toBeGreaterThanOrEqual(frame.y);
    // Enter jumps to the list that holds the same entries; Shift and Tab goes back into the map.
    await page.keyboard.press('Enter');
    await expect(summary).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await inSvg()).toBe(true);
    // Tab from the last marker leaves the map for the list, so the markers are no trap either way.
    await page.keyboard.press('Tab');
    await expect(summary).toBeFocused();

    // A focused marker shows its tooltip; Escape hides it and leaves focus where it was.
    const marker = svg.locator('.kc-mark').first();
    const key = await marker.getAttribute('data-key');
    await marker.focus();
    await expect(page.locator('.kc-tooltip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.kc-tooltip')).toHaveCount(0);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.key)).toBe(key);
  });

  test('on a touch screen one finger is left to the page and two fingers move the map, in Chromium and WebKit', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch input is a phone concern');
    // The CDP test below drives a real scroll on Chromium only; this one checks the same contract through events both
    // engines accept, so the iPhone project (WebKit) is covered too.
    await page.goto('/kaalchakra?view=map');
    const svg = page.locator('.kc-map-svg');
    await expect(svg.locator('.kc-mark').first()).toBeVisible();
    await svg.evaluate((el) => el.scrollIntoView({ block: 'center' }));

    // The map, and everything around it, leaves vertical panning to the browser.
    const actions = await svg.evaluate((el) => {
      const out: string[] = [];
      for (let n: Element | null = el; n; n = n.parentElement) out.push(getComputedStyle(n).touchAction);
      return out;
    });
    expect(actions[0]).toBe('pan-y');
    for (const a of actions.slice(1)) expect(['auto', 'manipulation'].includes(a) || a.includes('pan-y'), `an ancestor's touch-action is ${a}`).toBe(true);

    // One finger is never cancelled, so the browser scrolls the page; two fingers are, so the page neither scrolls nor zooms.
    const cancelled = await svg.evaluate((el) => {
      const b = el.getBoundingClientRect();
      // WebKit has no Touch constructor and wants TouchLists; Chromium has no document.createTouch.
      const doc = document as Document & { createTouch?: (...a: unknown[]) => Touch; createTouchList?: (...t: Touch[]) => TouchList };
      const touch = (id: number, dx: number) =>
        doc.createTouch ? doc.createTouch(window, el, id, b.left + 100 + dx, b.top + 100 + window.scrollY, 0, 0) : new Touch({ identifier: id, target: el, clientX: b.left + 100 + dx, clientY: b.top + 100 });
      const list = (ts: Touch[]) => (doc.createTouchList ? doc.createTouchList(...ts) : ts) as unknown as Touch[];
      const fire = (type: string, ts: Touch[]) => {
        const ev = new TouchEvent(type, { touches: list(ts), targetTouches: list(ts), changedTouches: list(ts), bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        return ev.defaultPrevented;
      };
      const one = [fire('touchstart', [touch(1, 0)]), fire('touchmove', [touch(1, 0)])];
      fire('touchend', []);
      const two = [fire('touchstart', [touch(1, 0), touch(2, 60)]), fire('touchmove', [touch(1, 0), touch(2, 80)])];
      fire('touchend', []);
      return { one, two };
    });
    expect(cancelled).toEqual({ one: [false, false], two: [true, true] });

    /** Touch pointers dragged together across the map, as the browser reports them. */
    const drag = (fingers: number, dx: number, dy: number) =>
      svg.evaluate(
        (el, { fingers, dx, dy }) => {
          const b = el.getBoundingClientRect();
          const at = (i: number, step: number, buttons: number): PointerEventInit => ({
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 70 + i,
            pointerType: 'touch',
            isPrimary: i === 0,
            clientX: b.left + b.width / 2 - 40 + 80 * i + (dx * step) / 10,
            clientY: b.top + b.height / 2 + (dy * step) / 10,
            buttons,
          });
          for (let i = 0; i < fingers; i++) el.dispatchEvent(new PointerEvent('pointerdown', at(i, 0, 1)));
          for (let s = 1; s <= 10; s++) for (let i = 0; i < fingers; i++) el.dispatchEvent(new PointerEvent('pointermove', at(i, s, 1)));
          for (let i = 0; i < fingers; i++) el.dispatchEvent(new PointerEvent('pointerup', at(i, 10, 0)));
        },
        { fingers, dx, dy },
      );

    // One finger moving up does not move the map, and the hint says how to.
    await drag(1, 0, -120);
    await expect(page.locator('.kc-map-gesture')).toHaveAttribute('data-show', 'true');
    await page.waitForTimeout(400);
    expect(page.url()).not.toMatch(/region=/);
    // Two fingers do.
    await drag(2, 60, 60);
    await expectUrl(page, /region=/);
  });

  test('on a touch screen one finger scrolls the page and two fingers move the map', async ({ page, isMobile, context, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'touch input is driven through the Chromium DevTools protocol');
    await page.goto('/kaalchakra?view=map');
    const svg = page.locator('.kc-map-svg');
    await expect(svg).toBeVisible();
    await expect(page.locator('.kc-map-hint__touch')).toBeVisible();
    await svg.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const centre = async () => {
      const b = (await svg.boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    };
    const drag = async (from: [number, number][], dx: number, dy: number) => {
      await touch('touchStart', from);
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', from.map(([x, y]) => [x + (dx * i) / 10, y + (dy * i) / 10]));
        await page.waitForTimeout(16);
      }
      await touch('touchEnd', []);
    };

    // One finger upward scrolls the page and leaves the map where it was.
    const scrolled = await page.evaluate(() => window.scrollY);
    let [x, y] = await centre();
    await drag([[x, y]], 0, -200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolled + 50);
    await page.waitForTimeout(400);
    expect(page.url()).not.toMatch(/region=/);

    // One finger sideways does not move the map either; the hint says how to.
    [x, y] = await centre();
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[x - i * 20, y]]);
    await expect(page.locator('.kc-map-gesture')).toHaveAttribute('data-show', 'true');
    await touch('touchEnd', []);
    await page.waitForTimeout(400);
    expect(page.url()).not.toMatch(/region=/);

    // Two fingers pan the map without scrolling the page, and spreading them zooms in.
    const still = await page.evaluate(() => window.scrollY);
    [x, y] = await centre();
    await drag([[x - 40, y], [x + 40, y]], 60, 60);
    await expectUrl(page, /region=/);
    expect(await page.evaluate(() => window.scrollY)).toBe(still);
    const panned = new URL(page.url()).searchParams.get('region')!;
    await touch('touchStart', [[x - 30, y], [x + 30, y]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[x - 30 - i * 10, y], [x + 30 + i * 10, y]]);
    await touch('touchEnd', []);
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('region')!.split(',')[2])).toBeLessThan(Number(panned.split(',')[2]));
  });

  test('keyboard zoom and pan never drop focus from the map, and a closed cluster list hands focus back', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard access is covered on desktop');
    const region = () => new URL(page.url()).searchParams.get('region');
    const focusedInMap = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        return { inMap: !!el && el !== document.body && !!el.closest('.kc-canvas'), key: (el as HTMLElement | null)?.dataset.key ?? null, cluster: !!el?.matches('.kc-map-cluster') };
      });
    /** A marker picked in the page: the one farthest from the map's centre, or the one nearest another marker or cluster. */
    const pick = (how: 'farthest' | 'crowded') =>
      page.locator('.kc-map-svg').evaluate((svg, how) => {
        const centre = (el: Element) => {
          const b = el.getBoundingClientRect();
          return [b.left + b.width / 2, b.top + b.height / 2];
        };
        const [cx, cy] = centre(svg);
        const nodes = [...svg.querySelectorAll('[data-key]')];
        let best: string | null = null;
        let bestScore = -Infinity;
        for (const m of svg.querySelectorAll<SVGGElement>('.kc-mark')) {
          const [x, y] = centre(m);
          const score =
            how === 'farthest'
              ? Math.hypot(x - cx, y - cy)
              : -Math.min(...nodes.filter((n) => n !== m).map((n) => Math.hypot(centre(n)[0] - x, centre(n)[1] - y)));
          if (score > bestScore) {
            bestScore = score;
            best = m.dataset.key ?? null;
          }
        }
        return best;
      }, how);

    // Zooming in carries the focused marker out of the view: focus stays with the map, and the keys still move it.
    await page.goto('/kaalchakra?view=map');
    await expect(page.locator('.kc-map-svg .kc-mark').first()).toBeVisible();
    const far = await pick('farthest');
    await page.locator(`.kc-map-svg .kc-mark[data-key="${far}"]`).focus();
    for (let i = 0; i < 5 && (await page.locator(`.kc-map-svg [data-key="${far}"]`).count()); i++) await page.keyboard.press('+');
    await expect(page.locator(`.kc-map-svg [data-key="${far}"]`)).toHaveCount(0);
    expect((await focusedInMap()).inMap).toBe(true);
    const zoomed = region();
    await page.keyboard.press('-');
    await expect.poll(region).not.toBe(zoomed);

    // Zooming out merges the focused marker into a cluster, which takes focus.
    await page.goto('/kaalchakra?view=map');
    await expect(page.locator('.kc-map-svg .kc-mark').first()).toBeVisible();
    const crowded = await pick('crowded');
    await page.locator(`.kc-map-svg .kc-mark[data-key="${crowded}"]`).focus();
    for (let i = 0; i < 3 && (await page.locator(`.kc-map-svg [data-key="${crowded}"]`).count()); i++) await page.keyboard.press('-');
    await expect(page.locator(`.kc-map-svg [data-key="${crowded}"]`)).toHaveCount(0);
    expect(await focusedInMap()).toMatchObject({ inMap: true, cluster: true });

    // Entries a few hundred metres apart never separate, so their cluster opens a list; Escape or Close returns to it.
    await page.goto('/kaalchakra?view=map&region=68.14,27.33,1.5');
    const cluster = page.locator('.kc-map-svg .kc-map-cluster').first();
    await expect(cluster).toBeVisible();
    const key = await cluster.getAttribute('data-key');
    const list = page.locator('.kc-map-open');
    await cluster.focus();
    await page.keyboard.press('Enter');
    await expect(list.locator('li button').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    expect((await focusedInMap()).key).toBe(key);
    await page.keyboard.press('Enter');
    await expect(list.locator('li button').first()).toBeFocused();
    // WebKit does not Tab to buttons by default, so focus moves to Close directly.
    await list.getByRole('button', { name: 'Close', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(list).toHaveCount(0);
    expect((await focusedInMap()).key).toBe(key);
  });

  test('on a touch screen a finger that lifts off the map leaves one-finger scrolling and taps working', async ({ page, isMobile, context, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'touch input is driven through the Chromium DevTools protocol');
    await page.goto('/kaalchakra?view=map');
    const svg = page.locator('.kc-map-svg');
    await expect(svg.locator('.kc-mark').first()).toBeVisible();
    await svg.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    /** A marker whose centre is not covered by another marker or cluster, so a tap there reaches it. */
    const tappable = () =>
      svg.evaluate((el) => {
        for (const m of el.querySelectorAll<SVGGElement>('.kc-mark:not([data-active="true"])')) {
          const b = m.getBoundingClientRect();
          const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
          if (document.elementFromPoint(x, y)?.closest('.kc-mark') === m) return { id: m.dataset.id!, x, y };
        }
        return null;
      });
    const selected = (id: string) => expectUrl(page, new RegExp(`id=${id.replace('.', '\\.')}`));

    // One finger lands on the map, slides sideways off its left edge and lifts there, outside the map.
    const b = (await svg.boundingBox())!;
    const y = b.y + b.height / 2;
    const [from, to] = [b.x + 30, Math.max(1, b.x - 6)];
    expect(to).toBeLessThan(b.x);
    await touch('touchStart', [[from, y]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[from + ((to - from) * i) / 8, y]]);
    await touch('touchEnd', []);
    await page.waitForTimeout(300);

    // The next single finger is still one finger: a sideways drag leaves the map where it was.
    const x = b.x + b.width / 2;
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[x - i * 20, y]]);
    // The finger comes to rest before it lifts. A finger that lifts while still moving starts a fling, and Chromium
    // swallows the click of a tap that stops a running fling, so the tap below would depend on how long it ran.
    await page.waitForTimeout(150);
    await touch('touchEnd', []);
    await page.waitForTimeout(400);
    expect(page.url()).not.toMatch(/region=/);

    // A tap still opens a marker.
    const m = (await tappable())!;
    expect(m).not.toBeNull();
    await page.touchscreen.tap(m.x, m.y);
    await selected(m.id);
  });

  test('on a touch screen a tap that drifts a few pixels, as a finger does, still opens the marker', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'finger taps are a phone concern');
    await page.goto('/kaalchakra?view=map');
    const svg = page.locator('.kc-map-svg');
    await expect(svg.locator('.kc-mark').first()).toBeVisible();
    await svg.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    // WebKit reports every small finger movement, while Chromium holds back moves inside its own tap slop, so the
    // events a drifting tap produces are dispatched as the browser sends them: pointerdown, small moves, pointerup, click.
    const id = await svg.evaluate((el) => {
      for (const m of el.querySelectorAll<SVGGElement>('.kc-mark:not([data-active="true"])')) {
        const b = m.getBoundingClientRect();
        const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
        const target = document.elementFromPoint(x, y);
        if (target?.closest('.kc-mark') !== m) continue;
        const at = (dx: number, buttons: number): PointerEventInit => ({ bubbles: true, cancelable: true, composed: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y, buttons });
        target.dispatchEvent(new PointerEvent('pointerdown', at(0, 1)));
        for (const dx of [3, 5, 7]) target.dispatchEvent(new PointerEvent('pointermove', at(dx, 1)));
        target.dispatchEvent(new PointerEvent('pointerup', at(7, 0)));
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: x + 7, clientY: y }));
        return m.dataset.id!;
      }
      return null;
    });
    expect(id).not.toBeNull();
    await expectUrl(page, new RegExp(`id=${id!.replace('.', '\\.')}`));
  });

  test('on a portrait phone the wide view and the widest zoom show only the basemap, never past its edges', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'portrait phones are the tallest canvases');
    // The generated basemap states the rectangle its land, lakes and rivers cover, in its own projected units.
    const { bounds, scale } = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/basemap/south-asia.json'), 'utf8')) as { bounds: { west: number; east: number; south: number; north: number }; scale: number };
    /** How far each edge of the basemap rectangle lies outside the canvas, in pixels; negative means a gap. */
    const margins = () =>
      page.locator('.kc-map-svg').evaluate(
        (svg, { bounds, scale }) => {
          const m = svg.querySelector<SVGGElement>('.kc-map-base')!.transform.baseVal.consolidate()!.matrix;
          const merc = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
          const nw = new DOMPoint(bounds.west * scale, -merc(bounds.north) * scale).matrixTransform(m);
          const se = new DOMPoint(bounds.east * scale, -merc(bounds.south) * scale).matrixTransform(m);
          const box = (svg as SVGSVGElement).viewBox.baseVal;
          return { west: -nw.x, north: -nw.y, east: se.x - box.width, south: se.y - box.height };
        },
        { bounds, scale },
      );
    const coversCanvas = async () => {
      for (const [edge, px] of Object.entries(await margins())) expect(px, `the basemap's ${edge} edge`).toBeGreaterThanOrEqual(-1);
    };

    await page.goto('/kaalchakra?view=map&region=wide');
    await expect(page.locator('.kc-map-svg')).toBeVisible();
    await coversCanvas();
    const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
    for (let i = 0; i < 8 && (await zoomOut.isEnabled()); i++) await zoomOut.click();
    await expect(zoomOut).toBeDisabled();
    await coversCanvas();
    // At the widest zoom the view fills the basemap on at least one axis, so zooming out stops only where it must.
    const m = await margins();
    expect(Math.min(m.west + m.east, m.north + m.south)).toBeLessThan(2);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`is accessible and fits the viewport in the ${scheme} theme with reduced motion`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto('/kaalchakra?view=map&t=-268&zoom=era');
      await expect(page.locator('.kc-map-svg')).toBeVisible();
      await page.locator('.kc-map-list summary').click();
      await expect(page.locator('.kc-map-list li button').first()).toBeVisible();
      await expect(page.locator('.kc-map-svg')).toHaveAttribute('aria-label', /Map of South Asia and its neighbours\. \d+ entr/);
      await fitsViewport(page, '.kc-canvas');
      await noSeriousA11yViolations(page);
    });
  }

  test('a member of a wheel cluster draws its own journey, dashed, in the tradition lens', async ({ page, request }) => {
    // A cluster gathers its members' marks into one, but a route is a line of the member's own (docs/editorial/STYLE.md
    // section 25: the Map draws journeys dashed). Journeys belong to story events, which clusters gather.
    type CoreItem = { id: string; name: string; cluster?: string; routes?: { kind: string }[] };
    const core = (await (await request.get('/data/kaalchakra.json')).json()) as { items: CoreItem[] };
    const member = core.items.find((i) => i.cluster !== undefined && i.routes?.some((r) => r.kind === 'journey'));
    expect(member, 'the archive has a clustered entry with a journey').toBeDefined();
    const drawn = page.locator(`.kc-map-svg .kc-map-route[data-id="${member!.id}"][data-route="journey"]`);

    await page.goto('/kaalchakra?view=map&lens=tradition&region=wide');
    await expect(drawn).toHaveCount(member!.routes!.filter((r) => r.kind === 'journey').length);
    await expect(drawn.first().locator('.kc-map-route__line')).toHaveCSS('stroke-dasharray', '7px, 5px');
    await drawn.first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.kc-panel h2')).toHaveText(member!.name);

    // A journey is traditional geography (grade D), so the scholarship lens leaves it out.
    await page.goto('/kaalchakra?view=map&lens=scholarship&region=wide');
    await expect(page.locator('.kc-map-svg')).toBeVisible();
    await expect(drawn).toHaveCount(0);
  });

  test('the route of a selected entry is drawn above the others, heavier and named, until the selection is cleared', async ({ page, request }) => {
    // As the Ramayana hub links it: a clustered member's journey, at all time in both lenses, where dozens of extent
    // outlines are dashed too. The cluster's mark stands for the selection, but the emphasis is the member's own.
    type CoreItem = { id: string; cluster?: string; routes?: { kind: string; label: string }[] };
    const core = (await (await request.get('/data/kaalchakra.json')).json()) as { items: CoreItem[] };
    const member = core.items.find((i) => i.cluster !== undefined && i.routes?.some((r) => r.kind === 'journey'));
    expect(member, 'the archive has a clustered entry with a journey').toBeDefined();
    const { id, routes } = member!;
    const svg = page.locator('.kc-map-svg');
    const own = svg.locator(`.kc-map-route[data-id="${id}"]`);
    const top = svg.locator('.kc-map-route-top');
    const note = page.getByTestId('map-selected-route');

    await page.goto(`/kaalchakra?id=${id}&view=map`);
    await expect(own).toHaveCount(routes!.length);
    // Each of the entry's routes stays in place as the selected, named button, and is drawn again on top.
    for (const route of await own.all()) {
      await expect(route).toHaveAttribute('data-emphasis', 'selected');
      await expect(route).toHaveAttribute('aria-current', 'true');
      await expect(route).toHaveAttribute('aria-label', /, selected$/);
    }
    await expect(top).toHaveCount(routes!.length);
    await expect(top.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(top.first()).toHaveAttribute('data-route', routes![0].kind);
    await expect(note).toContainText(routes![0].label);
    // Every other route and outline steps back; the extents at all time are many.
    const others = svg.locator(`.kc-map-route:not([data-id="${id}"])`);
    await expect(svg.locator('.kc-map-route[data-emphasis="muted"]')).toHaveCount(await others.count());
    const extents = svg.locator('.kc-map-extent');
    expect(await extents.count()).toBeGreaterThan(1);
    await expect(svg.locator(`.kc-map-extent:not([data-emphasis="muted"]):not([data-id="${id}"])`)).toHaveCount(0);
    await expect(extents.first()).toHaveCSS('opacity', '0.35');
    // The copy is heavier than an ordinary route and keeps its kind's dashes, so the key still holds.
    const line = top.first().locator('.kc-map-route__line');
    const width = async (loc: typeof line) => parseFloat(await loc.evaluate((el) => getComputedStyle(el).strokeWidth));
    expect(await width(line)).toBeGreaterThan(await width(own.first().locator('.kc-map-route__line')));
    if (routes![0].kind === 'journey') await expect(line).toHaveCSS('stroke-dasharray', '11px, 8px');

    // Escape clears the selection, and the emphasis with it.
    await own.first().focus();
    await page.keyboard.press('Escape');
    await expectUrl(page, /[?&]id=/, { isNot: true });
    await expect(svg.locator('[data-emphasis]')).toHaveCount(0);
    await expect(top).toHaveCount(0);
    await expect(note).toHaveCount(0);
    await expect(own.first()).not.toHaveAttribute('aria-current', 'true');
  });

  test('routes are drawn from sourced data, keyed, filtered by time and lens, and open from the keyboard', async ({ page, request }) => {
    const routed = (await entities(request)).filter((e) => e.routes?.some((r) => r.grade !== 'D' && r.from === undefined));
    expect(routed.length, 'the archive carries at least one route').toBeGreaterThan(0);
    const e = routed[0];
    const routes = e.routes!.filter((r) => r.grade !== 'D');
    const drawn = page.locator(`.kc-map-svg .kc-map-route[data-id="${e.id}"]`);
    const legend = page.getByTestId('map-route-legend');

    // All time: every scholarship route of the entry is a named button, and the key names each kind of line shown.
    await page.goto('/kaalchakra?view=map&lens=scholarship&region=wide');
    await expect(drawn).toHaveCount(routes.length);
    for (const r of routes) await expect(drawn.and(page.locator(`[aria-label="${e.names.en}: ${r.label}, approximate ${r.kind} route"]`))).toHaveCount(1);
    await expect(legend).toContainText(routes[0].kind === 'trade' ? 'Solid lines are trade routes.' : 'Dotted lines are pilgrimage routes.');
    await expect(legend).toContainText('carries its own grade and sources on the entry page');

    // A moment inside the entry's dating keeps its undated routes; a moment long before it draws none, and no key.
    const d = e.datings[0].range;
    await page.goto(`/kaalchakra?view=map&lens=scholarship&region=wide&t=${Math.round((d.earliest + d.latest) / 2)}&zoom=century`);
    await expect(drawn).toHaveCount(routes.filter((r) => r.from === undefined).length);
    await page.goto('/kaalchakra?view=map&lens=scholarship&region=wide&t=-9000&zoom=century');
    await expect(page.locator('.kc-map-svg')).toBeVisible();
    await expect(drawn).toHaveCount(0);
    await expect(legend).toHaveCount(0);

    // A route is a tab stop in the skip button's count, and Enter on it opens its entry.
    await page.goto('/kaalchakra?view=map&lens=scholarship&region=wide');
    const route = drawn.first();
    await expect(route).toHaveAttribute('role', 'button');
    await expect(route).toHaveAttribute('tabindex', '0');
    const stops = await page.locator('.kc-map-svg [tabindex="0"]').count();
    await expect(page.locator('.kc-map-skip')).toHaveText(`Skip past the ${stops} markers on the map`);
    await route.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.kc-panel h2')).toHaveText(e.names.en);
    await expectUrl(page, new RegExp(`[?&]id=${e.id.replace('.', '\\.')}`));
    // The entry page lists each route with its grade and sources.
    await openEntity(page, e.id);
    const section = page.locator('section[aria-labelledby="routes"]');
    await expect(section.locator('h2')).toHaveText('Routes on the map');
    await expect(section.locator('.claims > li')).toHaveCount(e.routes!.length);
    await expect(section.locator('.dating__sources li').first()).toBeVisible();
  });

  test('many extents are outlines that leave the land free, and the selected entry is tinted', async ({ page, request }) => {
    const withExtent = (await entities(request)).filter((e) => e.extents?.length);
    expect(withExtent.length, 'the archive carries several extents').toBeGreaterThan(1);
    await page.goto('/kaalchakra?view=map&lens=scholarship');
    const extents = page.locator('.kc-map-svg .kc-map-extent');
    await expect(extents.first()).toBeVisible();
    expect(await extents.count()).toBeGreaterThan(1);
    await expect(page.locator('.kc-map-svg .kc-map-extent[data-tinted="true"]')).toHaveCount(0);
    await expect(page.locator('.kc-scale-note')).toContainText('Select an entry to shade its extent.');
    // The land inside an untinted outline does not take the pointer.
    const fill = await extents.first().locator('path').first().evaluate((el) => getComputedStyle(el).fill);
    expect(fill).toBe('none');

    const e = withExtent[0];
    await page.goto(`/kaalchakra?view=map&lens=scholarship&id=${e.id}`);
    await expect(page.locator('.kc-panel h2')).toHaveText(e.names.en);
    const own = page.locator(`.kc-map-svg .kc-map-extent[data-id="${e.id}"]`);
    await expect(own.first()).toBeVisible();
    await expect(page.locator(`.kc-map-svg .kc-map-extent[data-id="${e.id}"][data-tinted="true"]`)).toHaveCount(await own.count());
    await expect(page.locator(`.kc-map-svg .kc-map-extent[data-tinted="true"]:not([data-id="${e.id}"])`)).toHaveCount(0);
  });

  test('switching views keeps the shared filters', async ({ page }) => {
    await page.goto('/kaalchakra?view=map&lens=scholarship&kinds=site&t=-2500&zoom=era');
    const onMap = await mapCount(page);
    expect(onMap).toBeGreaterThan(0);
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
    await page.locator('.kc-canvas > .kc-list').waitFor();
    await expectUrl(page, /view=list/);
    await expectUrl(page, /lens=scholarship/);
    await expectUrl(page, /kinds=site/);
    // Map-only parameters leave the URL with the Map view and come back with it.
    await expectUrl(page, /[?&]t=/, { isNot: true });
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Map' }).click();
    await expectUrl(page, /t=-2500/);
    expect(await mapCount(page)).toBe(onMap);
  });
});

test.describe('Relation graph', () => {
  test('shows typed outgoing and incoming relations that link both ways', async ({ page, request }) => {
    const all = await entities(request);
    const inboundTo = new Set(all.flatMap((e) => e.relations.map((r) => r.target)));
    const subject = all.find((e) => e.relations.length >= 2 && inboundTo.has(e.id))!;
    expect(subject).toBeTruthy();
    await openEntity(page, subject.id);
    const graph = page.locator('.relgraph');
    await expect(graph.getByRole('heading', { name: 'Connections' })).toBeVisible();
    await expect(graph.locator('.relgraph__summary')).toHaveText(/^\d+ connections? to other entries: \d+ stated on this record, \d+ stated on other records, \d+ stated on both\.$/);
    await expect(graph.locator('.relgraph__root')).toHaveText(subject.names.en);

    // Every declared target appears as a link to that entity, under a typed branch, and once only within a branch:
    // a fact declared on both records is one connection, so no relation kind may list the same entity twice.
    const links = graph.locator('.relgraph__nodes a');
    const hrefs = await links.evaluateAll((els) => els.map((a) => a.getAttribute('href')));
    expect(hrefs.every(Boolean)).toBe(true);
    const branches = await graph.locator('.relgraph__branch').evaluateAll((els) =>
      els.map((b) => ({ label: b.querySelector('.relgraph__label')?.textContent ?? '', hrefs: [...b.querySelectorAll('.relgraph__nodes a')].map((a) => a.getAttribute('href')) })),
    );
    for (const b of branches) expect(b.hrefs.length, `branch "${b.label}" lists an entity twice`).toBe(new Set(b.hrefs).size);
    for (const target of new Set(subject.relations.map((r) => r.target))) expect(hrefs).toContain(hrefOf(target));
    const directions = await links.evaluateAll((els) => els.map((a) => a.getAttribute('data-direction')));
    for (const d of directions) expect(['out', 'in', 'both']).toContain(d);
    const summary = (await graph.locator('.relgraph__summary').textContent()) ?? '';
    expect(Number(/^(\d+)/.exec(summary)![1])).toBe(hrefs.length);
    expect(await graph.locator('.relgraph__branch .relgraph__label').count()).toBeGreaterThan(0);
    // Each link names its direction for screen readers, not by arrow shape alone.
    await expect(links.first().locator('.visually-hidden')).toHaveText(/stated on (this record|the other record|both records)/);

    // Following an edge reaches a page whose graph links back.
    const target = subject.relations[0].target;
    await graph.locator(`.relgraph__nodes a[href="${hrefOf(target)}"]`).click();
    await expectUrl(page, new RegExp(`${hrefOf(target)}$`));
    // Two entities may be linked by more than one relation kind, so the back-link appears once per kind.
    await expect(page.locator(`.relgraph__nodes a[href="${hrefOf(subject.id)}"]`).first()).toBeVisible();
    await fitsViewport(page, '.relgraph__tree');
    await noSeriousA11yViolations(page);
  });

  test('an entity without relations says so', async ({ page, request }) => {
    const all = await entities(request);
    const inboundTo = new Set(all.flatMap((e) => e.relations.map((r) => r.target)));
    const lonely = all.find((e) => e.relations.length === 0 && !inboundTo.has(e.id));
    test.skip(!lonely, 'every entity has at least one relation');
    await openEntity(page, lonely!.id);
    await expect(page.locator('.relgraph__none')).toHaveText('0 connections: no relation between this entry and another is recorded yet.');
    await expect(page.locator('.relgraph__tree')).toHaveCount(0);
  });

  test('is accessible in the dark theme', async ({ page, request }) => {
    const all = await entities(request);
    const busiest = [...all].sort((a, b) => b.relations.length - a.relations.length)[0];
    await page.emulateMedia({ colorScheme: 'dark' });
    await openEntity(page, busiest.id);
    await expect(page.locator('.relgraph__tree')).toBeVisible();
    await fitsViewport(page, '.relgraph__tree');
    await noSeriousA11yViolations(page);
  });
});

test.describe('Entity pages', () => {
  const TYPES = ['event', 'person', 'text', 'site', 'polity', 'artifact', 'tradition', 'concept', 'cosmology'];

  for (const type of TYPES) {
    test(`a ${type} page shows datings, grades, sources, relations and its place in time`, async ({ page, request }) => {
      const entity = (await entities(request)).find((e) => e.type === type);
      expect(entity, `no entity of type ${type}`).toBeTruthy();
      await openEntity(page, entity!.id);
      await expect(page.locator('h1')).toHaveText(entity!.names.en);
      await expect(page.getByRole('heading', { name: 'When, and how we know' })).toBeVisible();
      await expect(page.locator('.datings .dating').first()).toBeVisible();
      await expect(page.locator('.datings .dating .grade').first()).toBeVisible();
      await expect(page.locator('.datings .dating__sources li').first()).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Connections' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
      expect(await page.locator('.entity-sources li').count()).toBeGreaterThan(0);
      // A labelled section is a region. Matched by its attributes, not with getByRole('region', { name }): the query reads
      // the names of the page's aria-labelledby sections too, and in Playwright's Firefox that and an axe scan crash the
      // page ("Page crashed"). See docs/testing/firefox-axe-crash.md.
      const strip = page.locator('section.kc-strip[aria-label="Place in the Kaalchakra"]');
      await expect(strip).toBeVisible();
      for (const group of ['before', 'during', 'after']) await expect(strip.locator(`[data-neighbours="${group}"]`)).toBeVisible();
      await expect(strip.getByRole('link', { name: 'Open in the Kaalchakra' })).toBeVisible();
      await fitsViewport(page, '.kc-strip');
      // A long DOI must wrap inside its card instead of pushing the card past the gutter.
      await fitsViewport(page, '.datings .dating');
      await fitsViewport(page, '.entity-sources');
      await noSeriousA11yViolations(page);
    });
  }

  test('every entity page in the archive carries all five sections', async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the generated HTML does not depend on the viewport');
    test.setTimeout(120_000);
    const all = await entities(request);
    expect(all.length).toBeGreaterThan(300);
    const required: [string, RegExp][] = [
      ['datings', /class="dating dating--(scholarship|tradition)"/],
      ['grade', /class="grade grade--[A-E]"/],
      ['dating sources', /class="dating__sources"[^>]*><li>/],
      ['relations', /<section class="relgraph"[^>]*>[\s\S]*?(class="relgraph__tree"|class="relgraph__none")/],
      ['sources', /<h2 id="sources">Sources<\/h2>/],
      ['strip', /class="kc-strip"/],
      ['before', /data-neighbours="before"/],
      ['during', /data-neighbours="during"/],
      ['after', /data-neighbours="after"/],
      ['kaalchakra link', /href="\/kaalchakra\?id=[^"]+"/],
    ];
    const missing: string[] = [];
    const byType: Record<string, number> = {};
    for (let i = 0; i < all.length; i += 16) {
      await Promise.all(
        all.slice(i, i + 16).map(async (e) => {
          const res = await request.get(hrefOf(e.id));
          if (!res.ok()) return void missing.push(`${e.id}: HTTP ${res.status()}`);
          const html = await res.text();
          for (const [name, pattern] of required) if (!pattern.test(html)) missing.push(`${e.id}: ${name}`);
          byType[e.type] = (byType[e.type] ?? 0) + 1;
        }),
      );
    }
    expect(missing).toEqual([]);
    expect(Object.keys(byType).sort()).toEqual([...TYPES].sort());
    console.log(`checked ${all.length} entity pages: ${Object.entries(byType).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  });
});
