import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * The Mahabharata surfaces over the fictional Fixture epic of e2e/fixtures/content, whose entities list the
 * mahabharata corpus second: the /mahabharata hub, a tree with a father in law beside a begetter and a divine father,
 * the line of descent on person pages and in the tree's focus view, and the war view. Needs the end-to-end build,
 * which loads the fixture root: `npm run build:e2e` (or `npm run build:cloudflare:e2e` with E2E_TARGET=cloudflare).
 * The expected names, locators and days are the ones the fixture files write.
 *
 * Every landmark here is matched by its tag and attributes, never by a named role query (docs/testing/firefox-axe-crash.md).
 */

const f = (name: string) => `person.fixture-${name}`;

/** The label of every telling the end-to-end build registers: the real registry and the fixture root's. */
function registeredTellingLabels(): string[] {
  return ['content/tellings.yaml', 'e2e/fixtures/content/tellings.yaml'].flatMap((file) => (parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')) as { label: string }[]).map((row) => row.label));
}

async function axeClean(page: Page, include: string) {
  const results = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

const node = (page: Page, id: string) => page.locator(`.tree__node[data-id="${id}"]`);

test.describe('hub', () => {
  test('gathers the corpus, its war, texts, tellings and debates, and leaves out what has nothing to show', async ({ page }) => {
    await page.goto('/mahabharata');
    await expect(page.locator('h1')).toHaveText('The Mahabharata');
    await expect(page.locator('#story')).toHaveText('The story, parvan by parvan');
    await expect(page.locator('.hub__books > li')).toHaveCount(18);
    await expect(page.locator('.hub__books > li').first()).toContainText('Book of the Beginning');
    // The fixture orders its events in its own corpus, so no parvan has an episode yet: the books and a note, no lists.
    await expect(page.locator('.hub__episodes')).toHaveCount(0);
    await expect(page.locator('#story ~ p.muted')).toHaveText('Episodes are added parvan by parvan.');
    await expect(page.locator('.hub__house h3').first()).toContainText('Fixture Lunar house (test fixture)');
    await expect(page.locator('a[href="/mahabharata/tree"]')).toBeVisible();
    await expect(page.locator('a[href="/mahabharata/lineages/compare/fixture-lunar"]')).toBeVisible();
    await expect(page.locator('#war ~ .hub__cards a[href="/mahabharata/war"]')).toContainText('1 day');
    for (const text of ['mahabharata', 'harivamsha', 'bhagavad-gita']) await expect(page.locator(`#texts ~ .hub__cards a[href="/archive/text/${text}"]`)).toBeVisible();
    // The fixture's tellings are listed among the registry's Mahabharata rows, and every telling listed is a registered one.
    const listed = await page.locator('.hub__tellings > li > .hub__telling-name').allTextContents();
    expect(listed).toEqual(expect.arrayContaining(['Fixture epic, main telling (test fixture)', 'Fixture epic, a regional variant (test fixture)']));
    const registered = new Set(registeredTellingLabels());
    for (const label of listed) expect(registered).toContain(label);
    await expect(page.locator('a[href="/debates/date-of-the-mahabharata-war"]')).toBeVisible();
    await expect(page.locator('a[href="/debates/dwarka-underwater-findings"]')).toBeVisible();
    // The hub links the first cluster of the registry that is its own and gathers something: the real Mahabharata's,
    // which house.lunar fills, ahead of the fixture root's.
    await expect(page.locator('a[href="/kaalchakra?id=cluster.mahabharata"]')).toBeVisible();
    // No route section, and no learning section while no path steps on the epic: neither is in the page or its menu.
    await expect(page.locator('#route, #learning')).toHaveCount(0);
    await expect(page.locator('.hub__nav a')).toHaveText(['The story, parvan by parvan', 'Characters by house', 'Family trees', 'Lineages', 'The war', 'The texts', 'Tellings', 'Debates']);
    // A hub with content is indexed, and names its other language.
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('link[rel="alternate"][hreflang="hi"]')).toHaveAttribute('href', /\/hi\/mahabharata$/);
    await axeClean(page, 'main');
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata');
    await expect(page.locator('h1')).toHaveText('महाभारत');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('#story')).toHaveText('कथा, पर्व दर पर्व');
    await expect(page.locator('.hub__books > li').first()).toContainText('आदि पर्व');
    await expect(page.locator('a[href="/hi/mahabharata/war"]')).toBeVisible();
    await expect(page.locator('a[href="/hi/mahabharata/tree"]')).toBeVisible();
    await axeClean(page, 'main');
  });
});

test.describe('two fathers in the tree', () => {
  test('draws the begetter and the divine father as secondary lines, keyed and named', async ({ page }) => {
    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(page.locator('h1')).toHaveText('Fixture Lunar house (test fixture)');
    // Fixture Garen: the main line from Fixture Calen (his father in law) and Fixture Elin, his begetter Fixture Hesh beside it.
    const begetter = page.locator('.tree__edges .tree__edge--begetter');
    await expect(begetter).toHaveCount(1);
    // The fixture tells its lines in its own telling, which on this hub is not the first: the corpus's default, the
    // critical edition that house.lunar cites, is. So each line names its telling.
    await expect(begetter.locator('title')).toHaveText('Fixture Garen, child of Fixture Hesh, as begetter; As told in Fixture epic, main telling (test fixture)');
    await expect(page.locator('.tree__edges .tree__edge--divine')).toHaveCount(2);
    await expect(page.locator('.tree__edges .tree__edge--birth title', { hasText: 'Fixture Garen, child of Fixture Calen, by law; Fixture Elin' })).toHaveCount(1);
    // A line of another telling is numbered, and the key names the telling of each number. Every line here is of a
    // telling other than the hub's first: the fixture's main telling is 1, and its regional variant, 2, numbers one line.
    const badges = page.locator('.tree__edges .is-variant .tree__badge text');
    await expect(badges.filter({ hasText: /^2$/ })).toHaveCount(1);
    expect(new Set(await badges.allTextContents())).toEqual(new Set(['1', '2']));
    const legend = page.locator('.tree__legend');
    await expect(legend).toContainText('Begotten by one who is not the father in law');
    await expect(legend).toContainText('Divine parentage, a boon or an emanation');
    await expect(legend.locator('.tree__badges li')).toHaveText([/^1\s*Fixture epic, main telling \(test fixture\)$/, /^2\s*Fixture epic, a regional variant \(test fixture\)$/]);
    // The list is the accessible form: every parent with how the bond holds.
    await expect(page.locator('.tree-list li[data-id="person.fixture-garen"] > .tree-list__links')).toContainText('Fixture Hesh (as begetter)');
    await expect(page.locator('.tree-list li[data-id="person.fixture-ivar"] > .tree-list__links')).toContainText('Fixture Jorun (by divine parentage)');
    await axeClean(page, '.tree');
  });

  test('opens where the begetter line is stated', async ({ page }) => {
    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(page.locator('.tree__frame[data-live]')).toBeVisible();
    await page.locator('.tree__edge--begetter .tree__edge-hit').dispatchEvent('click', { clientX: 10, clientY: 10, bubbles: true });
    const pop = page.locator('.tree__pop');
    await expect(pop).toBeVisible();
    await expect(pop).toContainText('As told in Fixture epic, main telling (test fixture)');
    await expect(pop).toContainText('1.1.23');
  });

  test('keeps its zoom and Fit buttons off the drawing on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(page.locator('.tree__frame[data-live]')).toBeVisible();
    await page.getByRole('button', { name: 'Fit' }).click();
    const tools = (await page.locator('.tree__tools').boundingBox())!;
    const frame = (await page.locator('.tree__frame').boundingBox())!;
    // The tools sit above the frame, so no node, wherever the drawing is panned, can lie under them.
    expect(tools.y + tools.height).toBeLessThanOrEqual(frame.y);
    for (const node of await page.locator('.tree__node rect').all()) {
      const box = await node.boundingBox();
      if (!box) continue;
      const overlaps = box.x < tools.x + tools.width && tools.x < box.x + box.width && box.y < tools.y + tools.height && tools.y < box.y + box.height;
      expect(overlaps).toBe(false);
    }
  });

  test('keys the lines in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata/tree/fixture-lunar');
    await expect(page.locator('.tree__legend')).toContainText('विधिक पिता से भिन्न जनक से उत्पन्न');
    await axeClean(page, '.tree');
  });
});

test.describe('line of descent', () => {
  test('climbs each recitation to its root, side by side, the begetter beside the father in law', async ({ page }) => {
    await page.goto('/archive/person/fixture-calen');
    const ladder = page.locator('section.family #ancestry');
    await expect(ladder.locator('h3')).toHaveText('Line of descent');
    const paths = ladder.locator('.ladder__path');
    await expect(paths).toHaveCount(2);
    await expect(paths.nth(0).locator('.ladder__name')).toHaveText(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Beshan', 'Fixture Dovan', 'Fixture Amun']);
    await expect(paths.nth(1).locator('.ladder__name')).toHaveText(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Besh', 'Fixture Amun']);
    // Side by side: the two recitations start on one line.
    const [a, b] = [await paths.nth(0).boundingBox(), await paths.nth(1).boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    expect(b!.x).toBeGreaterThan(a!.x);
    // A name-only member links to its line on the lineage page.
    await expect(paths.nth(0).locator('a.ladder__name', { hasText: 'Fixture Amun' })).toHaveAttribute('href', '/mahabharata/lineages/fixture-lunar-prose#member-fixture-amun');
    await axeClean(page, 'section.family');

    await page.goto('/archive/person/fixture-garen');
    const garen = page.locator('#ancestry .ladder__path');
    await expect(garen).toHaveCount(1);
    await expect(garen.locator('.ladder__step').nth(1)).toContainText('Fixture Calen');
    await expect(garen.locator('.ladder__step').nth(1).locator('.ladder__beside')).toHaveText('begotten by Fixture Hesh');
    await expect(garen.locator('.ladder__step').last()).toContainText('root of the recitation');
  });

  test('stays readable on a phone, the recitations scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/archive/person/fixture-calen');
    const scroller = page.locator('#ancestry .ladder__paths');
    await expect(scroller).toHaveAttribute('tabindex', '0');
    const { client, scroll } = await scroller.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth }));
    expect(scroll).toBeGreaterThan(client);
    // The page itself does not scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('is shown in the focus view of the tree', async ({ page }) => {
    await page.goto(`/mahabharata/tree/fixture-lunar#focus=${f('garen')}`);
    await expect(node(page, f('garen'))).toHaveAttribute('data-focus', 'true');
    const focus = page.locator('.tree__focus');
    await expect(focus.locator('h2')).toHaveText('Line of descent of Fixture Garen');
    await expect(focus.locator('.ladder__path')).toHaveCount(1);
    await expect(focus.locator('.ladder__step').nth(1).locator('.ladder__beside')).toHaveText('begotten by Fixture Hesh');
    await expect(focus.locator('a', { hasText: 'Open the page of Fixture Garen' })).toHaveAttribute('href', '/archive/person/fixture-garen');
    await axeClean(page, '.tree__focus');
    // Another focus replaces it; closing it leaves the drawing.
    await page.evaluate(() => (window.location.hash = '#focus=person.fixture-calen'));
    await expect(focus.locator('h2')).toHaveText('Line of descent of Fixture Calen');
    await expect(focus.locator('.ladder__path')).toHaveCount(2);
    await focus.getByRole('button', { name: 'Close the line of descent' }).click();
    await expect(focus).toHaveCount(0);
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/archive/person/fixture-calen');
    await expect(page.locator('#ancestry h3')).toHaveText('वंश-रेखा');
    await axeClean(page, 'section.family');
  });
});

test.describe('war', () => {
  test('gives the days in order with their commanders, formations, dead and the fate of each warrior', async ({ page }) => {
    await page.goto('/mahabharata/war');
    await expect(page.locator('h1')).toHaveText('The war, day by day');
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('section.war h2')).toContainText('Fixture War');
    const day = page.locator('article#fixture-war-day-01');
    await expect(day.locator('h3')).toContainText('Day 1');
    await expect(day.locator('.war-day__note')).toHaveText('Both commanders are named before the first charge.');
    const lunar = day.locator('.war-side', { has: page.locator('h4', { hasText: 'Fixture Lunar house (test fixture)' }) });
    await expect(lunar.locator('dd').first()).toHaveText('Fixture Garen');
    await expect(lunar).toContainText('Fixture wedge');
    await expect(day.locator('.war-side', { hasText: 'Fixture rival house (test fixture)' })).toContainText('Fixture crescent');
    const fallen = day.locator('.war-day__fallen > ul > li');
    await expect(fallen).toHaveCount(2);
    await expect(fallen.nth(0)).toContainText(/Fixture Osha\s*slain by Fixture Kesh/);
    await expect(fallen.nth(1)).toContainText(/Fixture Tovan\s*slain by Fixture Ivar/);
    // Each death opens where it is told.
    await fallen.nth(1).locator('details.cite summary').click();
    await expect(fallen.nth(1).locator('.cite__pop')).toContainText('1.1.83');
    const fate = (name: string) => page.locator('.war-fate', { has: page.locator('.war-fate__name', { hasText: name }) });
    await expect(page.locator('.war-fate')).toHaveCount(5);
    // The death is told in the fixture's telling, not the hub's first (the critical edition), so it names its telling.
    await expect(fate('Fixture Tovan').locator('.war-fate__end')).toHaveText('Fell on Day 1, slain by Fixture Ivar As told in Fixture epic, main telling (test fixture)');
    await expect(fate('Fixture Tovan')).toContainText('Led the Fixture rival house (test fixture) on Day 1');
    await expect(fate('Fixture Ivar')).toContainText('Slew Fixture Tovan on Day 1');
    await expect(fate('Fixture Garen').locator('.war-fate__end')).toHaveText('No death in the war is recorded.');
    await page.locator('.war__jump a', { hasText: 'Day 1' }).click();
    await expect(page).toHaveURL(/#fixture-war-day-01$/);
    await axeClean(page, 'main');
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata/war');
    await expect(page.locator('h1')).toHaveText('युद्ध, दिन प्रतिदिन');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('article#fixture-war-day-01 h3')).toContainText('दिन 1');
    await axeClean(page, 'main');
  });
});
