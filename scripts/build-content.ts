/**
 * Build-time artifacts derived from validated content: the Kaalchakra's files, fetched by the client instead of being
 * inlined in the page (see src/lib/content/kaalchakra-files.ts):
 *   public/data/kaalchakra.json          the core, every entry with what the views draw from
 *   public/data/kaalchakra/<id>.json     one entry's text, read when the panel opens it
 *   public/data/kaalchakra-search.json   the text the filter matches besides names
 *
 * The open data export in public/data (archive.json and its companions) is written by scripts/data.ts.
 * The full-text search index is built after next build from the rendered pages (scripts/build-search.ts).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadContentUncached } from '../src/lib/content/load';
import { buildKaalchakraIndex } from '../src/lib/content/kaalchakra';
import { encodeCore, encodeEntryText, encodeSearch } from '../src/lib/content/kaalchakra-files';
import { KC_ENTRY_DIR, KC_ITEMS_URL, KC_SEARCH_URL, kcEntryTextUrl } from '../src/lib/content/public-data';

const g = loadContentUncached();
if (g.errors.length) {
  console.error(`build-content: ${g.errors.length} content problem(s); run npm run content:validate`);
  process.exit(1);
}

const pub = path.join(process.cwd(), 'public');
const file = (url: string) => path.join(pub, ...url.split('/'));
fs.mkdirSync(path.join(pub, 'data'), { recursive: true });

const items = buildKaalchakraIndex(g);
// A pure function of the content, so the files are byte-identical across builds of the same content.
const version = createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 16);

// The entry files are written to a staging directory and swapped in, so no stale entry (a deleted or renamed one) survives.
const entryDir = file(KC_ENTRY_DIR);
const staging = `${entryDir}.staging`;
fs.rmSync(staging, { recursive: true, force: true });
fs.mkdirSync(staging);
for (const item of items) {
  fs.writeFileSync(path.join(staging, path.basename(kcEntryTextUrl(item.id))), JSON.stringify(encodeEntryText(item, version)));
}
fs.rmSync(entryDir, { recursive: true, force: true });
fs.renameSync(staging, entryDir);

fs.writeFileSync(file(KC_SEARCH_URL), JSON.stringify(encodeSearch(items, version)));
// The core last: a reader that sees the new core finds the text files of the same version already in place.
fs.writeFileSync(file(KC_ITEMS_URL), JSON.stringify(encodeCore(items, version)));

console.log(`build-content: ${KC_ITEMS_URL.slice(1)}, ${KC_SEARCH_URL.slice(1)} and ${items.length} files in ${KC_ENTRY_DIR.slice(1)}/ (version ${version})`);
