import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * A wheel cluster on the Kaalchakra: the fictional epic of e2e/fixtures/content (clusters.yaml), whose eleven persons
 * carry only traditional datings, so the views draw them as one mark. Needs the end-to-end build, which loads the
 * fixture root: `npm run build:e2e` (or `npm run build:cloudflare:e2e` with E2E_TARGET=cloudflare).
 */

const CLUSTER = 'cluster.e2e-fixture-epic';
const NAME = 'Test fixture: a fictional epic';
const MEMBERS = 11;
const HEIR = 'person.e2e-fixture-heir';

async function openKaalchakra(page: Page, query = '') {
  await page.goto(`/kaalchakra${query}`);
  await expect(page.locator('.kc-toolbar:not(.kc-skeleton)')).toBeVisible();
}

async function noSeriousA11yViolations(page: Page, include: string) {
  const results = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

async function expectMemberPanel(page: Page) {
  const panel = page.locator('.kc-panel');
  await expect(panel.locator('h2')).toHaveText(NAME);
  await expect(panel.locator('.kc-panel__members li')).toHaveCount(MEMBERS);
  await expect(panel.locator('.kc-panel__members h3')).toHaveText(`${MEMBERS} entries`);
  await expect(panel.locator('.btn--primary')).toHaveText(`Open the ${NAME} hub`);
  await expect(panel.locator('.btn--primary')).toHaveAttribute('href', '/ramayana');
  await expect(panel.locator(`.kc-panel__members a[href="/archive/person/e2e-fixture-heir"]`)).toHaveText('Test fixture: the heir');
}

test.describe('a wheel cluster', () => {
  test('is one counted mark on the wheel, and selecting it opens its member panel', async ({ page }) => {
    await openKaalchakra(page, '?view=wheel');
    const mark = page.locator(`.kc-wheel .kc-mark[data-cluster][data-id="${CLUSTER}"]`);
    await expect(mark).toHaveCount(1);
    // None of its members has a mark of its own.
    await expect(page.locator(`.kc-wheel .kc-mark[data-id="${HEIR}"]`)).toHaveCount(0);
    // The Fixture epic (e2e/fixtures/content, docs/mahabharata/design.md) is a second cluster with its own badge, so pick
    // this cluster's count among the badges rather than assume it is the only one.
    await expect(page.locator('.kc-wheel__badge', { hasText: new RegExp(`^${MEMBERS}$`) })).toHaveCount(1);
    await mark.locator('circle').first().dispatchEvent('click');
    await expectMemberPanel(page);
    await expect(mark).toHaveAttribute('data-active', 'true');
    await expect(page).toHaveURL(new RegExp(`[?&]id=${CLUSTER.replace('.', '\\.')}`));
    await noSeriousA11yViolations(page, '.kc-panel');
  });

  test('opens from a link, and a member shown from the panel keeps the wheel on the cluster', async ({ page }) => {
    await openKaalchakra(page, `?id=${CLUSTER}`);
    await expectMemberPanel(page);
    await page.locator('.kc-panel__members li').filter({ hasText: 'Test fixture: the heir' }).getByRole('button', { name: 'Show Test fixture: the heir' }).click();
    await expect(page.locator('.kc-panel h2')).toHaveText('Test fixture: the heir');
    // The member is not drawn on its own: the wheel keeps pointing at the cluster, and the panel links back to it.
    await expect(page.locator(`.kc-wheel .kc-mark[data-id="${CLUSTER}"]`)).toHaveAttribute('data-active', 'true');
    await expect(page.locator('.kc-panel')).not.toContainText('Hidden by the current filters');
    await page.locator('.kc-panel__cluster-of button').click();
    await expect(page.locator('.kc-panel h2')).toHaveText(NAME);
  });

  test('is one collapsible group in the List view that unfolds to its members', async ({ page }) => {
    await openKaalchakra(page, '?view=list');
    await page.locator('.kc-list:not([aria-busy])').waitFor();
    // The intro counts entries, not rows: a cluster's group stands for its members and is not an entry of its own.
    const entries = (await page.getByText(/entries from the archive, each placed in time/).textContent())!.match(/(\d+) entries/)![1];
    await expect(page.locator('.kc-panel')).toContainText(`${entries} entries currently shown`);
    const group = page.locator(`.kc-list__group[data-cluster="${CLUSTER}"]`);
    await expect(group).toHaveCount(1);
    const toggle = group.locator('.kc-list__toggle');
    const members = group.locator('.kc-list__members');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(members).toBeHidden();
    await expect(members.locator('li')).toHaveCount(MEMBERS);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(members).toBeVisible();
    await members.getByRole('button', { name: /the heir/ }).click();
    await expect(page.locator('.kc-panel h2')).toHaveText('Test fixture: the heir');
    await toggle.click();
    await expect(members).toBeHidden();
    // The group's own row selects the cluster.
    await group.locator('> button').first().click();
    await expectMemberPanel(page);
    // The group alone: a scan of the whole list grows with the archive and took 18 s on a loaded Firefox runner.
    await noSeriousA11yViolations(page, `.kc-list__group[data-cluster="${CLUSTER}"]`);
  });

  test('a member linked in the List view unfolds its group', async ({ page }) => {
    await openKaalchakra(page, `?view=list&id=${HEIR}`);
    const group = page.locator(`.kc-list__group[data-cluster="${CLUSTER}"]`);
    await expect(group.locator('.kc-list__toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(group.locator('.kc-list__members button[aria-current="true"]')).toContainText('the heir');
  });

  test('is one mark in the River', async ({ page }) => {
    await openKaalchakra(page, '?view=river&win=0.2885,0.2900');
    // Other clusters share this window, each one mark: at least the Fixture epic's, and the real Mahabharata's, whose
    // traditional span grows with its content. River marks carry no id, so find this cluster's by its tooltip, which
    // names the cluster and counts its entries, and count how many marks name it: exactly one.
    const clusters = page.locator(`.kc-river .kc-mark[data-cluster]`);
    // The two fictional families are always in the window; wait for both before counting the marks.
    await expect.poll(() => clusters.count()).toBeGreaterThanOrEqual(2);
    const marks = await clusters.count();
    // On a phone the marks overlap, so a real pointer reaches only the one on top: hover each mark by sending the
    // pointer event to it directly (React derives onPointerEnter from pointerover), as the click below does.
    const hover = (i: number) => clusters.nth(i).locator('rect').last().dispatchEvent('pointerover');
    const tooltip = page.locator('.kc-tooltip');
    const tooltipText = async () => ((await tooltip.count()) ? ((await tooltip.textContent()) ?? '') : '');
    // pointerover is a continuous event, so React may render the tooltip a frame after the dispatch returns: wait for
    // the tooltip to show the hovered mark (its text changes from the previous mark's) before reading it.
    const found: number[] = [];
    let previous = '';
    for (let i = 0; i < marks; i++) {
      await hover(i);
      await expect.poll(tooltipText).not.toBe(previous);
      previous = await tooltipText();
      if (previous.includes(NAME)) found.push(i);
    }
    expect(found).toHaveLength(1);
    const [index] = found;
    const mark = clusters.nth(index);
    // Traditional reckonings carry no lane label; the tooltip names the cluster and counts its entries.
    await hover(index);
    await expect(page.locator('.kc-tooltip')).toContainText(`${NAME}${MEMBERS} entries`);
    await mark.locator('circle').last().dispatchEvent('click');
    await expectMemberPanel(page);
  });
});
