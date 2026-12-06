/**
 * Build-time artifacts derived from validated content:
 *   public/data/kaalchakra.json         the Kaalchakra index, fetched by the client instead of being inlined in the page
 *   public/data/kaalchakra.<code>.json  the same index in each other language (src/i18n/locales.ts): translated names and
 *                                       summaries where a translation exists, links to that language's pages
 *
 * The open data export in public/data (archive.json and its companions) is written by scripts/data.ts.
 * The full-text search index is built after next build from the rendered pages (scripts/build-search.ts).
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadContentUncached } from '../src/lib/content/load';
import { buildKaalchakraIndex } from '../src/lib/content/kaalchakra';
import { kcItemsUrl } from '../src/lib/content/public-data';
import { localizeGraph } from '../src/lib/content/translations';
import { LOCALE_CODES, localePath } from '../src/i18n/locales';

const g = loadContentUncached();
if (g.errors.length) {
  console.error(`build-content: ${g.errors.length} content problem(s); run npm run content:validate`);
  process.exit(1);
}

const pub = path.join(process.cwd(), 'public');
fs.mkdirSync(path.join(pub, 'data'), { recursive: true });

for (const locale of LOCALE_CODES) {
  const url = kcItemsUrl(locale);
  const kaalchakra = buildKaalchakraIndex(localizeGraph(g, locale), (p) => localePath(locale, p));
  fs.writeFileSync(path.join(pub, url), JSON.stringify(kaalchakra));
  const translated = g.translations.get(locale)?.entities.size;
  console.log(`build-content: ${url.slice(1)} (${kaalchakra.length} items${translated === undefined ? '' : `, ${translated} translated`})`);
}
