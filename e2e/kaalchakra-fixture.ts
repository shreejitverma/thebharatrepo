import type { APIRequestContext, Page } from '@playwright/test';
import type { Locale } from '../src/i18n/locales';
import type { KcItem } from '../src/lib/content/kaalchakra';
import { encodeCore, encodeSearch, packEntries, type KcEntryFile, type KcEntryPack } from '../src/lib/content/kaalchakra-files';
import { KC_ENTRY_DIR, KC_ITEMS_URL, KC_SEARCH_URL, kcEntryPackUrl } from '../src/lib/content/public-data';

/**
 * Serves a fixed set of Kaalchakra items in place of the build's files: the core, each entry's text and the search
 * text, encoded as scripts/build-content.ts encodes them. The fixtures keep the full item format (KcItem), so they
 * read as archive records and do not change when the file encoding does.
 */
export async function routeKaalchakraFixture(page: Page, fixtureJson: string): Promise<void> {
  const items = JSON.parse(fixtureJson) as KcItem[];
  const version = 'fixture';
  const packs = packEntries(items);
  const json = (body: unknown) => ({ contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(`**${KC_ITEMS_URL}`, (route) => route.fulfill(json(encodeCore(items, version))));
  await page.route(`**${KC_SEARCH_URL}`, (route) => route.fulfill(json(encodeSearch(items, version))));
  await page.route(`**${KC_ENTRY_DIR}/*.json`, (route) => {
    const pack = packs.get(new URL(route.request().url()).pathname.split('/').pop()!.replace(/\.json$/, ''));
    return pack ? route.fulfill(json(pack)) : route.fulfill({ status: 404, body: 'no such pack' });
  });
}

/** One entry's text as the page reads it from its pack, or undefined when the language has none for it. */
export async function entryText(request: APIRequestContext, id: string, locale?: Locale): Promise<KcEntryFile | undefined> {
  const url = kcEntryPackUrl(id, locale);
  const response = await request.get(url);
  if (!response.ok()) throw new Error(`${url} answered ${response.status()}`);
  return ((await response.json()) as KcEntryPack)[id];
}
