import { expect, test, type Page } from '@playwright/test';

/**
 * The epic hubs are reachable from every page: the home page has a card for each hub whose corpus has content, the
 * footer links each one, and the Ramayana hub's route section opens the exile's record and the Map view that draws it.
 * Needs the end-to-end build (`npm run build:e2e`), whose fixture root fills both corpora.
 *
 * Every landmark here is matched by its tag and attributes, never by a named role query (docs/testing/firefox-axe-crash.md).
 */

const HUBS = [
  { path: '/ramayana', en: { name: 'Ramayana', title: 'The Ramayana' }, hi: { name: 'रामायण', title: 'रामायण' } },
  { path: '/mahabharata', en: { name: 'Mahabharata', title: 'The Mahabharata' }, hi: { name: 'महाभारत', title: 'महाभारत' } },
] as const;

const at = (lang: 'en' | 'hi', path: string) => (lang === 'en' ? path : `/hi${path}`);

/** The number a card's count line gives before a word, such as 26 in "26 characters". */
function countOf(meta: string, word: RegExp): number | undefined {
  const m = meta.match(new RegExp(`(\\d+) ${word.source}`));
  return m ? Number(m[1]) : undefined;
}

async function characterAndEpisodeCounts(page: Page, path: string) {
  await page.goto(path);
  return { characters: await page.locator('.hub__house .hub__people > li').count(), episodes: await page.locator('.hub__episodes > li').count() };
}

test.describe('epic hubs', () => {
  for (const lang of ['en', 'hi'] as const) {
    test(`the home page has a card for each hub, in ${lang}`, async ({ page }) => {
      await page.goto(at(lang, '/'));
      const section = page.locator('main section[aria-labelledby="epics"]');
      // The epics come after the grading strip, which says how sure each claim is, and before the reading categories.
      const order = await page.locator('main section[aria-labelledby]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-labelledby')));
      expect(order.indexOf('epics')).toBe(order.indexOf('how') + 1);
      expect(order.indexOf('read')).toBe(order.indexOf('epics') + 1);
      for (const hub of HUBS) {
        const card = section.locator(`a.card[href="${at(lang, hub.path)}"]`);
        await expect(card).toHaveCount(1);
        await expect(card.locator('h3')).toHaveText(hub[lang].title);
        await expect(card.locator('.card__meta')).toHaveText(/\d/);
      }
      await section.locator(`a.card[href="${at(lang, '/ramayana')}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${at(lang, '/ramayana')}$`));
      await expect(page.locator('h1')).toHaveText(HUBS[0][lang].title);
    });

    test(`the footer links each hub, in ${lang}`, async ({ page }) => {
      await page.goto(at(lang, '/methodology'));
      const footer = page.locator('footer.site-footer');
      for (const hub of HUBS) await expect(footer.locator(`a[href="${at(lang, hub.path)}"]`)).toHaveText(hub[lang].name);
      await footer.locator(`a[href="${at(lang, '/mahabharata')}"]`).click();
      await expect(page.locator('h1')).toHaveText(HUBS[1][lang].title);
    });
  }

  test("a card counts the characters and episodes its hub lists", async ({ page }) => {
    await page.goto('/');
    const metas = Object.fromEntries(await Promise.all(HUBS.map(async (hub) => [hub.path, await page.locator(`section[aria-labelledby="epics"] a.card[href="${hub.path}"] .card__meta`).innerText()] as const)));
    for (const hub of HUBS) {
      const listed = await characterAndEpisodeCounts(page, hub.path);
      const meta = metas[hub.path];
      // A count of none is left out of the card.
      expect(countOf(meta, /characters?/) ?? 0, `${hub.path}: ${meta}`).toBe(listed.characters);
      expect(countOf(meta, /episodes?/) ?? 0, `${hub.path}: ${meta}`).toBe(listed.episodes);
    }
  });

  for (const lang of ['en', 'hi'] as const) {
    test(`the route section opens the exile's record and the map that draws it, in ${lang}`, async ({ page }) => {
      await page.goto(at(lang, '/ramayana'));
      const section = page.locator('section[aria-labelledby="route"]');
      const toMap = section.locator(`a.btn[href^="${at(lang, '/kaalchakra?')}"]`);
      await expect(toMap).toHaveCount(1);
      const query = new URL((await toMap.getAttribute('href'))!, 'http://x').searchParams;
      expect(query.get('view')).toBe('map');
      const id = query.get('id')!;
      expect(id).toMatch(/^[a-z]+\.[a-z0-9-]+$/);

      // The card opens the record of the entry the map link selects.
      const [type, slug] = id.split('.');
      const record = section.locator(`a.card[href="${at(lang, `/archive/${type}/${slug}`)}"]`);
      await expect(record).toHaveCount(1);
      const name = (await record.locator('h3').innerText()).trim();

      await record.click();
      await expect(page.locator('h1')).toHaveText(name);
      await page.goBack();

      // The Map view opens with the entry selected and draws its journey.
      await section.locator('a.btn[href*="view=map"]').click();
      await expect(page.locator(`.kc-map-svg .kc-map-route[data-id="${id}"][data-route="journey"]`).first()).toBeVisible();
      await expect(page.locator('.kc-panel h2')).toHaveText(name);
    });
  }
});
