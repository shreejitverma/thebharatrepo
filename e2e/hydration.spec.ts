import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { cancelledPrefetch } from './target';

/**
 * Entity pages load without an uncaught error or a console error, above all React's hydration mismatch (error #418),
 * which the production build reports only as a minified pageerror and then rebuilds the page on the client.
 *
 * A mismatch comes from markup the browser's HTML parser does not keep as React wrote it (a <details> inside a <p>
 * closed the <p> on every person page whose line of descent cites a parent link: /archive/person/hanuman and 27
 * others) or from text that differs between server and client. Either depends on what a record holds, so this
 * loads, from the build's open data export (/data/archive.json), every entity with an image, every entity with a
 * bond (the family panel and its line of descent), and the first entity of each type, plus the e2e fixture persons
 * whose lines of descent climb by cited parent links. Needs `npm run build:e2e` for the fixture persons.
 */

interface Archive {
  entities: { id: string; type: string; image?: unknown; bonds?: unknown[] }[];
}

/** Fixture persons (e2e/fixtures/content) whose line of descent has a rung reached by a cited parent link. */
const FIXTURE_LADDERS = ['/archive/person/fixture-osha'];

/**
 * The pages are split over this many tests, so they spread over the workers and each stays well inside its timeout.
 * The page list grows with the content (every image and every bond adds a page, loaded in English and Hindi): at 8 tests
 * a WebKit sample took about 90 s, its whole slow-test budget, and timed out with no hydration error.
 */
const SHARDS = 32;

const entityPath = (id: string) => `/archive/${id.replace('.', '/')}`;
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

let sample: string[] | undefined;

async function entityPages(request: APIRequestContext): Promise<string[]> {
  if (sample) return sample;
  const res = await request.get('/data/archive.json');
  expect(res.ok(), '/data/archive.json').toBe(true);
  const { entities } = (await res.json()) as Archive;
  const sorted = [...entities].sort((a, b) => byKey(a.id, b.id));
  const firstOfType = new Map<string, string>();
  for (const e of sorted) if (!firstOfType.has(e.type)) firstOfType.set(e.type, e.id);
  const ids = new Set([...firstOfType.values(), ...sorted.filter((e) => e.image || e.bonds?.length).map((e) => e.id)]);
  return (sample = [...[...ids].sort(byKey).map(entityPath), ...FIXTURE_LADDERS]);
}

/**
 * Loads a page and waits until React has hydrated it: the header search box, on every page in every language, has its props.
 * A page hydrates in about 150 ms, but a busy machine can stall a renderer for seconds, which the default 5 s poll
 * turned into a failure somewhere in a loop of hundreds of loads; the budget is the 20 s other specs give a page to be ready.
 */
async function loadHydrated(page: Page, path: string, errors: string[]): Promise<void> {
  const res = await page.goto(path);
  expect(res?.status(), path).toBe(200);
  await expect
    .poll(() => page.locator('#site-search').evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps$'))), { message: path, timeout: 20_000 })
    .toBe(true);
  // A recoverable hydration error is reported after the commit that ends hydration: give it a task to arrive.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(errors, path).toEqual([]);
}

test.describe('entity pages hydrate without a mismatch', () => {
  test('the fixture lines of descent cite their parent links inside the link line', async ({ page }) => {
    // Keeps the fixture subjects meaningful: each has the markup that broke hydration.
    for (const path of FIXTURE_LADDERS) {
      await page.goto(path);
      await expect(page.locator('#ancestry .ladder__via details.cite').first(), path).toBeAttached();
    }
  });

  for (let shard = 0; shard < SHARDS; shard++) {
    test(`sample ${shard + 1} of ${SHARDS}, in English and Hindi`, async ({ page, request }) => {
      test.slow();
      const errors: string[] = [];
      // WebKit reports each prefetch that the next navigation cancels as a load failed "due to access control checks"
      // (cancelledPrefetch in ./target): the browser describing its own cancellation, not an error on the page.
      // Firefox likewise logs each image or font download that the next navigation cuts short: an image as "corrupt or
      // truncated" (the same image decodes when its page is left to load), a font as failed with NS_BINDING_ABORTED.
      const cancelledLoad = (text: string) =>
        cancelledPrefetch(text) ||
        /^\[JavaScript Error: "Image corrupt or truncated\." \{file: "https?:/.test(text) ||
        /downloadable font: download failed .*status=2152398850\b/.test(text);
      page.on('pageerror', (e) => !cancelledLoad(e.message) && errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !cancelledLoad(m.text()) && errors.push(m.text()));
      const pages = (await entityPages(request)).filter((_, i) => i % SHARDS === shard);
      expect(pages.length).toBeGreaterThan(0);
      for (const path of pages) {
        for (const localized of [path, `/hi${path}`]) await loadHydrated(page, localized, errors);
      }
    });
  }
});
