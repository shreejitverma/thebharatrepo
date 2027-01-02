import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * The epic surfaces over the fictional two-house family of e2e/fixtures/content: the family panel on person pages,
 * the family trees, the lineages and the /ramayana hub. Needs the end-to-end build, which loads the fixture root and
 * puts the fixture persons in the ramayana corpus: `npm run build:e2e` (or `npm run build:cloudflare:e2e` with
 * E2E_TARGET=cloudflare).
 *
 * Every landmark here is matched by its tag and attributes, never by a named role query (docs/testing/firefox-axe-crash.md).
 */

const p = (name: string) => `person.e2e-fixture-${name}`;
const FIRST = 'e2e-fixture-first-telling';
const SECOND = 'e2e-fixture-second-telling';

async function axeClean(page: Page, include: string) {
  const results = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

const node = (page: Page, id: string) => page.locator(`.tree__node[data-id="${id}"]`);

test.describe('family panel', () => {
  test('lists the family with where each link is stated, and links into the tree', async ({ page }) => {
    await page.goto('/archive/person/e2e-fixture-heir');
    const panel = page.locator('section.family');
    await expect(panel.locator('h2')).toHaveText('Family');
    const parents = panel.locator('.family__group', { has: page.locator('dt', { hasText: 'Parents' }) });
    await expect(parents.locator('.kin')).toHaveCount(3);
    await expect(parents.locator('.kin', { hasText: 'the sky deity' })).toContainText('by divine parentage');
    await expect(panel.locator('.family__group', { has: page.locator('dt', { hasText: /^Siblings$/ }) }).locator('.kin')).toHaveText([/the twin prince\s*full sibling/, /the younger prince\s*half-sibling/]);
    // A slaying reads as a phrase before the other person.
    await expect(panel.locator('.family__group', { has: page.locator('dt', { hasText: 'Other bonds' }) }).locator('.kin')).toContainText(/slew\s*Test fixture: the rival lord/);
    // Tap a locator: the telling, the place and the source open below it.
    const cite = parents.locator('.kin', { hasText: 'the elder king' }).locator('details.cite');
    await expect(cite.locator('summary')).toContainText('1.4.1');
    await cite.locator('summary').click();
    await expect(cite.locator('.cite__pop')).toBeVisible();
    await expect(cite.locator('.cite__told')).toHaveText('As told in Test fixture: first telling');
    await expect(cite.locator('.cite__pop')).toContainText('the first recension of a fictional epic');
    await expect(panel.locator('figure.family-mini svg:visible')).toHaveCount(1);
    await expect(panel.locator('.family__tree a')).toHaveAttribute('href', `/ramayana/tree/e2e-fixture-first-house#focus=${p('heir')}`);
    await axeClean(page, 'section.family');
  });

  test('names derived kin as derived, and keeps the drawing readable on a phone', async ({ page }) => {
    const sibling = (pg: Page) => pg.locator('section.family .kin', { hasText: 'the twin prince' }).locator('details.cite summary');
    await page.goto('/archive/person/e2e-fixture-heir');
    await expect(sibling(page)).toHaveText("derived: from the parent links; see the parents\u2019 sources");
    await expect(sibling(page).locator('.cite__loc')).toHaveText('derived');
    for (const width of [360, 390, 768]) {
      await page.setViewportSize({ width, height: 800 });
      // The drawing shown: its labels are drawn at 12.5 px scaled by its width over its viewBox, at least 12 px.
      const scale = await page.locator('figure.family-mini svg').evaluateAll((svgs) =>
        svgs.filter((el) => getComputedStyle(el).display !== 'none').map((el) => (el as SVGSVGElement).getBoundingClientRect().width / (el as SVGSVGElement).viewBox.baseVal.width),
      );
      expect(scale, `${width} px`).toHaveLength(1);
      expect(12.5 * scale[0], `${width} px`).toBeGreaterThanOrEqual(12);
    }
  });

  test('shows the first telling and labels another when it is chosen', async ({ page }) => {
    await page.goto('/archive/person/e2e-fixture-found-princess');
    const panel = page.locator('section.family');
    await expect(panel.locator(`input[value="${FIRST}"]`)).toBeChecked();
    const rival = panel.locator('.kin', { hasText: 'the rival lord' });
    const adoptive = panel.locator('.kin', { hasText: 'the neighbour king' }).first();
    await expect(rival).toBeHidden();
    await expect(adoptive).toBeVisible();
    await panel.locator('label', { hasText: 'second telling' }).click();
    await expect(rival).toBeVisible();
    await expect(rival.locator('.kin__telling')).toHaveText('As told in Test fixture: second telling');
    await expect(adoptive).toBeHidden();
    await panel.locator('label', { hasText: 'All tellings' }).click();
    await expect(rival).toBeVisible();
    await expect(adoptive).toBeVisible();
  });

  test('gives schema.org kinship from the first telling only', async ({ page }) => {
    await page.goto('/archive/person/e2e-fixture-heir');
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const record = blocks.map((b) => JSON.parse(b)).flatMap((d) => d['@graph'] ?? []).find((n: { '@type': string }) => n['@type'] === 'Person');
    expect(record.parent.map((x: { name: string }) => x.name).sort()).toEqual(['Test fixture: the elder king', 'Test fixture: the first queen']);
    expect(record.spouse.map((x: { name: string }) => x.name)).toEqual(['Test fixture: the found princess']);
    expect(record.sibling.map((x: { name: string }) => x.name).sort()).toEqual(['Test fixture: the twin prince', 'Test fixture: the younger prince']);
    const found = JSON.stringify(record);
    expect(found).not.toContain('sky deity');
  });
});

test.describe('family tree', () => {
  test('draws every person and line, and lists them all', async ({ page }) => {
    await page.goto('/ramayana/tree');
    await expect(page.locator('h1')).toHaveText('All houses together');
    // The combined view also draws the archive's own Ramayana families; the fixture family is eleven of its people.
    await expect(page.locator('.tree__node[data-id^="person.e2e-fixture-"]')).toHaveCount(11);
    await expect(page.locator('.tree-list li[data-id^="person.e2e-fixture-"]')).toHaveCount(11);
    // Every line of the drawing has its citation in the list, which the popover reads.
    const edges = await page.locator('.tree__edges [data-e]').evaluateAll((els) => els.map((e) => e.getAttribute('data-e')));
    expect(edges.length).toBeGreaterThan(8);
    // Read in one go: the tree has hundreds of lines, and a round trip for each adds seconds on a busy machine.
    const uncited = await page.evaluate((ids) => ids.filter((e) => document.querySelectorAll(`[id="cite-${e}"]`).length !== 1), edges);
    expect(uncited).toEqual([]);
    // The fixture marriage that joins its two houses is marked (the archive's own families have joining marriages too).
    await expect(page.locator(`.tree__edges .tree__edge--marriage.is-joining[data-t~="${FIRST}"]`)).toHaveCount(1);
    await axeClean(page, '.tree');
  });

  test('pans, zooms, collapses and switches telling', async ({ page, hasTouch }) => {
    await page.goto('/ramayana/tree');
    const frame = page.locator('.tree__frame[data-live]');
    // Not expect(), which holds WebKit's main thread on a page of this size (`drawn` in mahabharata.spec.ts).
    await frame.waitFor();
    // The corpus's own telling (the Valmiki critical edition) is shown first; the fixture family is in its first telling.
    await page.locator('.tree .telling-filter label', { hasText: 'Test fixture: first telling' }).click();
    const svg = page.locator('.tree__svg');
    const viewBox = () => svg.getAttribute('viewBox');
    const start = await viewBox();
    const box = (await frame.boundingBox())!;
    if (hasTouch) {
      // Playwright cannot drag a finger, so a phone gets the pointer events a one-finger drag fires.
      await frame.evaluate((el, b) => {
        const at = (type: string, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
        at('pointerdown', b.x + 40, b.y + 40);
        for (let i = 1; i <= 5; i++) at('pointermove', b.x + 40 + 20 * i, b.y + 40 + 10 * i);
        at('pointerup', b.x + 140, b.y + 90);
      }, box);
    } else {
      await page.mouse.move(box.x + 40, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 140, box.y + 90, { steps: 5 });
      await page.mouse.up();
    }
    const panned = await viewBox();
    expect(panned).not.toBe(start);
    await page.locator('.tree__tool').first().click();
    const zoomed = (await viewBox())!.split(' ').map(Number);
    expect(zoomed[2]).toBeLessThan(panned!.split(' ').map(Number)[2]);
    await page.getByRole('button', { name: 'Fit' }).click();

    // Collapse the elder king: his sons go, the found princess (of the other house) stays. The combined tree (the archive's
    // own families beside the fixture) is wider than a fitted frame, so a #focus= link brings the king into view first.
    await page.evaluate((id) => (window.location.hash = `#focus=${id}`), p('elder-king'));
    await expect(node(page, p('elder-king'))).toHaveAttribute('data-focus', 'true');
    const toggle = node(page, p('elder-king')).locator('[data-toggle]');
    await toggle.click();
    await expect(node(page, p('heir'))).toBeHidden();
    await expect(node(page, p('found-princess'))).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(node(page, p('heir'))).toBeVisible();

    // The second telling: the rival lord's fatherhood appears, the first telling's lines go.
    await expect(node(page, p('rival-lord'))).toBeHidden();
    await page.locator('.tree .telling-filter label', { hasText: 'second telling' }).click();
    await expect(node(page, p('rival-lord'))).toBeVisible();
    await expect(node(page, p('elder-king'))).toBeHidden();
    await expect(page.locator(`.tree__edge.is-variant[data-t~="${SECOND}"]`)).toHaveCount(1);
  });

  test('opens where a line is stated', async ({ page }) => {
    await page.goto('/ramayana/tree');
    await page.locator('.tree__frame[data-live]').waitFor();
    // The fixture's one divine line; the archive's own families (Hanuman and Vayu, among others) draw divine lines too.
    const edge = page.locator(`.tree__edge--divine[data-t~="${FIRST}"] .tree__edge-hit`);
    await edge.dispatchEvent('click', { clientX: 10, clientY: 10, bubbles: true });
    const pop = page.locator('.tree__pop');
    await expect(pop).toBeVisible();
    await expect(pop).toContainText('As told in Test fixture: first telling');
    await expect(pop).toContainText('1.4.3-5');
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
  });

  test('follows a #focus= link to a person', async ({ page }) => {
    await page.goto(`/ramayana/tree/e2e-fixture-first-house#focus=${p('heir')}`);
    await expect(node(page, p('heir'))).toHaveAttribute('data-focus', 'true');
    await page.evaluate(() => (window.location.hash = '#focus=person.e2e-fixture-twin-prince'));
    await expect(node(page, p('twin-prince'))).toHaveAttribute('data-focus', 'true');
    await expect(node(page, p('heir'))).not.toHaveAttribute('data-focus', 'true');
  });

  test('draws the tree when the #focus= of a link cannot be decoded', async ({ page }) => {
    await page.goto('/ramayana/tree/e2e-fixture-first-house#focus=%');
    await page.locator('.tree__frame[data-live] .tree__svg').waitFor();
    await expect(node(page, p('heir'))).toBeVisible();
    await expect(page.locator('.tree__node[data-focus]')).toHaveCount(0);
  });

  test('names the name-only sons of a catalogue without linking them into the archive', async ({ page }) => {
    // lineage.fixture-rival-sons lists three name-only sons of Fixture Ulan; the Mahabharata hub shows the Fixture
    // epic's lineages, so each name links to its line on the catalogue's page there.
    await page.goto('/archive/person/fixture-ulan');
    const panel = page.locator('section.family');
    const children = panel.locator('.family__group', { has: page.locator('dt', { hasText: 'Children' }) });
    const son = children.locator('.kin', { hasText: 'Fixture Second Son' });
    await expect(son).toHaveCount(1);
    await expect(son.locator('> a').first()).toHaveText('Fixture Second Son');
    await expect(son.locator('> a').first()).toHaveAttribute('href', '/mahabharata/lineages/fixture-rival-sons#member-fixture-second-son');
    await expect(son.locator('a[href*="/archive/"]')).toHaveCount(0);
    await expect(panel).not.toContainText('lineage.fixture-rival-sons');
    await expect(panel.locator('a[href*="/archive/lineage"]')).toHaveCount(0);
  });

  test('sets apart what a character says and what the telling denies', async ({ page }) => {
    const group = (title: string) => page.locator('section.family .family__group', { has: page.locator('dt', { hasText: title }) });
    // Fixture Osha: only the god Fixture Jorun says Fixture Calen is his father in law.
    await page.goto('/archive/person/fixture-osha');
    await expect(group('What characters say').locator('.kin', { hasText: 'Fixture Calen' })).toContainText('said by Fixture Jorun');
    await expect(group('Parents').locator('.kin', { hasText: 'Fixture Calen' })).toHaveCount(0);
    // Fixture Xan: the rival king denies that the child is his.
    await page.goto('/archive/person/fixture-xan');
    await expect(group('Denied, conditional or foretold').locator('.kin', { hasText: 'Fixture Ulan' })).toContainText('denied in the telling');
    await axeClean(page, 'section.family');
  });

  test('is a list when motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/ramayana/tree');
    await expect(page.locator('.tree__drawing')).toBeHidden();
    await expect(page.locator('.tree-list')).toBeVisible();
    // The drawing's file is not fetched for a reader who does not see it.
    await expect(page.locator('.tree__svg')).toHaveCount(0);
    await page.locator('.tree__motion-note label').click();
    await expect(page.locator('.tree__drawing')).toBeVisible();
    await expect(page.locator('.tree__svg')).toBeVisible();
  });
});

test.describe('lineages', () => {
  test('shows each recitation and compares them with the gaps', async ({ page }) => {
    await page.goto('/ramayana/lineages/e2e-fixture-second-recitation');
    await expect(page.locator('.lineage-members li')).toHaveCount(5);
    await expect(page.locator('.lineage-members')).toContainText('Fixture Added Ancestor');
    await page.locator('a', { hasText: 'Compare the recitations' }).click();
    await expect(page).toHaveURL(/\/ramayana\/lineages\/compare\/e2e-fixture-first-house$/);
    const rows = page.locator('.lineage-compare tbody tr');
    await expect(rows).toHaveCount(7);
    await expect(page.locator('.lineage-compare td.is-gap')).toHaveCount(4);
    await expect(rows.filter({ hasText: 'Fixture Third Ancestor' })).toContainText('Fixture Third Forebear');
    await axeClean(page, 'main');
  });
});

test.describe('hub', () => {
  test('gathers the corpus in English and Hindi', async ({ page }) => {
    await page.goto('/ramayana');
    await expect(page.locator('h1')).toHaveText('The Ramayana');
    await expect(page.locator('.hub__books > li')).toHaveCount(7);
    await expect(page.locator('#story ~ .hub__note')).toContainText('not historical time');
    await expect(page.locator('.hub__house h3', { hasText: 'Test fixture: the first house' })).toHaveCount(1);
    await expect(page.locator('a[href="/debates/date-of-the-ramayana"]')).toBeVisible();
    await expect(page.locator('a[href="/debates/ram-setu"]')).toBeVisible();
    await expect(page.locator('a[href="/ramayana/tree"]')).toBeVisible();
    // The hub links the wheel cluster of its corpus: the archive's Ramayana cluster, beside which the fixture epic is its own.
    await expect(page.locator('a[href="/kaalchakra?id=cluster.ramayana"]')).toBeVisible();
    await axeClean(page, 'main');
    await page.goto('/hi/ramayana');
    await expect(page.locator('h1')).toHaveText('रामायण');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('a[href="/hi/ramayana/tree"]')).toBeVisible();
  });
});
