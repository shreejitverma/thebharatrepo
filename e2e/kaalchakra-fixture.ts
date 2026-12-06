import type { Page } from '@playwright/test';
import type { KcItem } from '../src/lib/content/kaalchakra';
import { encodeCore, encodeEntryText, encodeSearch } from '../src/lib/content/kaalchakra-files';
import { KC_ENTRY_DIR, KC_ITEMS_URL, KC_SEARCH_URL } from '../src/lib/content/public-data';

/**
 * Serves a fixed set of Kaalchakra items in place of the build's files: the core, each entry's text and the search
 * text, encoded as scripts/build-content.ts encodes them. The fixtures keep the full item format (KcItem), so they
 * read as archive records and do not change when the file encoding does.
 */
export async function routeKaalchakraFixture(page: Page, fixtureJson: string): Promise<void> {
  const items = JSON.parse(fixtureJson) as KcItem[];
  const version = 'fixture';
  const byId = new Map(items.map((i) => [i.id, i]));
  const json = (body: unknown) => ({ contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(`**${KC_ITEMS_URL}`, (route) => route.fulfill(json(encodeCore(items, version))));
  await page.route(`**${KC_SEARCH_URL}`, (route) => route.fulfill(json(encodeSearch(items, version))));
  await page.route(`**${KC_ENTRY_DIR}/*.json`, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!.replace(/\.json$/, ''));
    const item = byId.get(id);
    return item ? route.fulfill(json(encodeEntryText(item, version))) : route.fulfill({ status: 404, body: 'not in the fixture' });
  });
}
