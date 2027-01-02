/**
 * Build-time artifacts derived from validated content: the Kaalchakra's files, fetched by the client instead of being
 * inlined in the page (see src/lib/content/kaalchakra-files.ts):
 *   public/data/kaalchakra.json          the core, every entry with what the views draw from; shared by every language
 *   public/data/kaalchakra/<pack>.json   the text of the entries of one pack, read when the panel opens one of them
 *   public/data/kaalchakra-search.json   the text the filter matches besides names
 *   public/data/kaalchakra-wheel.svg     the marks of the home page's static wheel, drawn there with <use>
 * and, for each other language (src/i18n/locales.ts), under public/data/<code>/:
 *   kaalchakra-names.json                the names of the translated entries, laid over the core
 *   kaalchakra/<pack>.json               the text of the translated entries of one pack
 *   kaalchakra-search.json               the filter's text for every entry in that language
 *
 * The open data export in public/data (archive.json and its companions) is written by scripts/data.ts.
 * The full-text search index is built after next build from the rendered pages (scripts/build-search.ts).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadContentUncached } from '../src/lib/content/load';
import { buildKaalchakraIndex, drawnItems, type KcItem } from '../src/lib/content/kaalchakra';
import { encodeCore, encodeNames, encodeSearch, packEntries } from '../src/lib/content/kaalchakra-files';
import { KC_ITEMS_URL, KC_WHEEL_MARKS_URL, kcEntryDir, kcNamesUrl, kcSearchUrl } from '../src/lib/content/public-data';
import { localizeGraph } from '../src/lib/content/translations';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, type Locale } from '../src/i18n/locales';
import { KINDS } from '../src/lib/content/labels';
import { orderedItems, toPlacedItem } from '../src/components/kaalchakra/shared';
import { STATIC_WHEEL_LENS, wheelMarksDocument } from '../src/components/kaalchakra/wheelMarks';

const g = loadContentUncached();
if (g.errors.length) {
  console.error(`build-content: content has ${g.errors.length} validation error(s); run "npm run content:validate"`);
  process.exit(1);
}

const pub = path.join(process.cwd(), 'public');
const file = (url: string) => path.join(pub, ...url.split('/'));
fs.mkdirSync(path.join(pub, 'data'), { recursive: true });

const items = buildKaalchakraIndex(g);
// A pure function of the English content, so the English files are byte-identical across builds of the same content
// whatever is translated. A translation's files carry the version of the core they were built beside.
const version = createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 16);

/** Writes a language's packs to a staging directory and swaps it in, so no stale file survives. */
function writeEntries(locale: Locale, entries: readonly KcItem[]): void {
  const entryDir = file(kcEntryDir(locale));
  const staging = `${entryDir}.staging`;
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  for (const [name, pack] of packEntries(entries)) fs.writeFileSync(path.join(staging, `${name}.json`), JSON.stringify(pack));
  fs.rmSync(entryDir, { recursive: true, force: true });
  fs.renameSync(staging, entryDir);
}

// Remove only the previous layout's generated wheel files.
for (const locale of LOCALE_CODES) {
  for (const name of ['kaalchakra', 'kaalchakra-names.json', 'kaalchakra-search.json']) {
    fs.rmSync(path.join(pub, locale, 'data', name), { recursive: true, force: true });
  }
}

// Every language's text first and the core last: a reader that sees the new core finds the files of the same version already in place.
for (const locale of LOCALE_CODES) {
  if (locale === DEFAULT_LOCALE) continue;
  const lg = localizeGraph(g, locale);
  const localized = buildKaalchakraIndex(lg);
  // A stale translation that still fits is shown; one that is set aside, like a missing one, leaves the entry in English.
  const translated = localized.filter((i) => lg.state(i.id) !== 'fallback');
  writeEntries(locale, translated);
  const translatedIds = new Set(translated.map((i) => i.id));
  const englishNames = new Map(items.filter((i) => translatedIds.has(i.id)).map((i) => [i.id, i.name]));
  fs.writeFileSync(file(kcSearchUrl(locale)), JSON.stringify(encodeSearch(localized, version, englishNames)));
  const namesUrl = kcNamesUrl(locale)!;
  fs.writeFileSync(file(namesUrl), JSON.stringify(encodeNames(items, translated, version, LOCALES[locale].htmlLang)));
  console.log(`build-content: ${namesUrl.slice(1)}, ${kcSearchUrl(locale).slice(1)} and ${translated.length} translated of ${items.length} in ${kcEntryDir(locale).slice(1)}/`);
}

writeEntries(DEFAULT_LOCALE, items);
fs.writeFileSync(file(kcSearchUrl()), JSON.stringify(encodeSearch(items, version)));
fs.writeFileSync(file(KC_WHEEL_MARKS_URL), wheelMarksDocument(orderedItems(drawnItems(items), STATIC_WHEEL_LENS).map(toPlacedItem), KINDS, STATIC_WHEEL_LENS));
fs.writeFileSync(file(KC_ITEMS_URL), JSON.stringify(encodeCore(items, version)));

console.log(`build-content: ${KC_ITEMS_URL.slice(1)}, ${kcSearchUrl().slice(1)}, ${KC_WHEEL_MARKS_URL.slice(1)} and ${items.length} entries in ${kcEntryDir().slice(1)}/ (version ${version})`);
