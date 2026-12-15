/**
 * Build-time artifacts derived from validated content: the Kaalchakra's files, fetched by the client instead of being
 * inlined in the page (see src/lib/content/kaalchakra-files.ts):
 *   public/data/kaalchakra.json          the core, every entry with what the views draw from; shared by every language
 *   public/data/kaalchakra/<id>.json     one entry's text, read when the panel opens it
 *   public/data/kaalchakra-search.json   the text the filter matches besides names
 *   public/data/kaalchakra-wheel.svg     the marks of the home page's static wheel, drawn there with <use>
 * and, for each other language (src/i18n/locales.ts), under public/data/<code>/:
 *   kaalchakra-names.json                the names of the translated entries, laid over the core
 *   kaalchakra/<id>.json                 the text of each translated entry
 *   kaalchakra-search.json               the filter's text for every entry in that language
 *
 *   public/data/trees/<hub>/<tree>.json  each epic hub's laid-out family trees (src/lib/epics), `all` and one per house
 *
 * The open data export in public/data (archive.json and its companions) is written by scripts/data.ts.
 * The full-text search index is built after next build from the rendered pages (scripts/build-search.ts).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadContentUncached } from '../src/lib/content/load';
import { buildKaalchakraIndex, drawnItems, type KcItem } from '../src/lib/content/kaalchakra';
import { encodeCore, encodeEntryText, encodeNames, encodeSearch } from '../src/lib/content/kaalchakra-files';
import { KC_ITEMS_URL, KC_WHEEL_MARKS_URL, kcEntryDir, kcEntryTextUrl, kcNamesUrl, kcSearchUrl } from '../src/lib/content/public-data';
import { localizeGraph } from '../src/lib/content/translations';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, type Locale } from '../src/i18n/locales';
import { KINDS } from '../src/lib/content/labels';
import { HUBS, slugOf } from '../src/lib/epics/hubs';
import { hubData } from '../src/lib/epics/hub-data';
import { treeDataUrl } from '../src/lib/content/public-data';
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

/** Writes a language's entry files to a staging directory and swaps it in, so no stale entry (a deleted, renamed or no longer translated one) survives. */
function writeEntries(locale: Locale, entries: readonly KcItem[]): void {
  const entryDir = file(kcEntryDir(locale));
  const staging = `${entryDir}.staging`;
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  for (const item of entries) {
    fs.writeFileSync(path.join(staging, path.basename(kcEntryTextUrl(item.id, locale))), JSON.stringify(encodeEntryText(item, version)));
  }
  fs.rmSync(entryDir, { recursive: true, force: true });
  fs.renameSync(staging, entryDir);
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

// Family trees: the same layout the pages draw, as data, replaced whole on every run.
fs.rmSync(path.join(pub, 'data', 'trees'), { recursive: true, force: true });
for (const hub of HUBS) {
  const d = hubData(g, hub);
  if (!d.combined.nodes.length) continue;
  const trees = [['all', d.combined] as const, ...[...d.trees].map(([house, model]) => [slugOf(house), model] as const)];
  for (const [name, model] of trees) {
    const target = file(treeDataUrl(hub.id, name));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify({ hub: hub.id, tree: name, ...model }));
  }
  console.log(`build-content: ${trees.length} family trees in data/trees/${hub.id}/`);
}

console.log(`build-content: ${KC_ITEMS_URL.slice(1)}, ${kcSearchUrl().slice(1)}, ${KC_WHEEL_MARKS_URL.slice(1)} and ${items.length} files in ${kcEntryDir().slice(1)}/ (version ${version})`);
