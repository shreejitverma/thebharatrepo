/**
 * Pagefind index, built by `npm run build` right after `next build` (part of the build script itself, not a
 * lifecycle hook, so no package manager setting can skip it).
 *
 * Reads the prerendered HTML that `next build` writes (see prerenderedPages), indexes every entity, article,
 * source, learning path and published debate page under its real route (Next serves /archive/event/x, not /archive/event/x.html), and
 * writes the browser index to public/pagefind and, for each other language, public/<code>/pagefind.
 *
 * One index per language, in a directory of its own under the language's prefix: every page is prerendered once per language
 * (src/i18n/locales.ts), and the search page of a language loads the index of that language. So /search finds English
 * pages at their unprefixed URLs and /hi/search finds the /hi/... pages, including the ones still shown in the English
 * fallback. Beside Pagefind's files each has the name index (src/lib/search/names.ts): who bears exactly a name, which Search uses to
 * put a named record first. The build fails unless every language's index holds every page. The Vercel Next.js builder collects public/ after the build
 * command exits (vercel.json pins that command to `npm run build`), and `next start` serves it, so the
 * index ships with the deployment without a static export.
 *
 * Besides pages it indexes the name-only members of lineages, which have no page, as records of their own
 * (src/lib/search/lineage-names.ts).
 *
 * What is indexed, and with which filters, is declared on the pages themselves (data-pagefind-body and
 * SearchIndexMeta). The build fails if any expected page is missing, unmarked or fails to index, so a
 * stale or partial index can never ship silently. It also fails if the exact values a page declares (hashes of its
 * normalised title and alternate names) do not match that page's title and names, or if two distinct names ever share a hash.
 *
 * Owner rule, checked on the build output itself: outside a DEBATES_PREVIEW build the build also fails if any
 * unpublished debate has a prerendered page. It then records which debates the build loaded in
 * .next/debates-build.json (not served), so the e2e suite can confirm that its fixture draft was in the build
 * it is testing (npm run build:e2e) before it proves the draft is unreachable.
 */

import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { contentRoots, loadContentUncached } from '../src/lib/content/load';
import { debateHref, debateSearchHrefs, debatesPreview } from '../src/lib/content/debates';
import { entityHref, sourceHref } from '../src/lib/content/kaalchakra';
import { learningSearchHrefs } from '../src/lib/content/learning';
import { lineageNameRecords } from '../src/lib/search/lineage-names';
import { NAMES_DIRECTORY, packNames, startOf, type NamedRecord } from '../src/lib/search/names';
import { EXACT_ATTRIBUTE, SPELLING_MARKS, exactHash, exactKeys, exactValues, sharedNames } from '../src/lib/search/normalise';
import { pagefindDirectory } from '../src/lib/search/pagefind';
import { localizeGraph } from '../src/lib/content/translations';
import { LOCALES, LOCALE_CODES, localePath, type Locale } from '../src/i18n/locales';

const ROOT = process.cwd();
const SERVER_DIR = path.join(ROOT, '.next', 'server');
/** A language's index: public/pagefind, public/hi/pagefind. */
const outDir = (locale: Locale) => path.join(ROOT, 'public', ...pagefindDirectory(locale).split('/').filter(Boolean));
/**
 * The most fragment files of a language (Pagefind's own option: with more pages than this it puts several fragments in one file). A fragment
 * is one page's text, read for each result shown, about 1 KB compressed. At 10,000 records and their sources a file holds four or five,
 * so the first six results are some 20 KB more than with a file each: about 0.1 s on slow 4G, for 13,000 files fewer a language.
 */
const MAX_FRAGMENTS = 4000;
const DEBATES_BUILD = path.join(ROOT, '.next', 'debates-build.json');
const EXACT_VALUES = new RegExp(`${EXACT_ATTRIBUTE}="([^"]*)"`);

function fail(message: string): never {
  console.error(`build-search: ${message}`);
  process.exit(1);
}

/**
 * Every prerendered app page, by route. Without a deployment adapter `next build` writes a page to
 * .next/server/app/<route>.html. With one, as on Vercel (which sets NEXT_ADAPTER_PATH), Next 16.4 writes it to
 * .next/server/route-cache/APP_PAGE/<hash of the source route>/$/<route>.html instead, and nothing to app/.
 * A route found in both is stale output from another build and fails the build.
 */
function prerenderedPages(): Map<string, string> {
  const roots = [path.join(SERVER_DIR, 'app')];
  const cache = path.join(SERVER_DIR, 'route-cache', 'APP_PAGE');
  if (fs.existsSync(cache)) for (const hash of fs.readdirSync(cache)) roots.push(path.join(cache, hash, '$'));
  const pages = new Map<string, string>();
  const walk = (root: string, dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(root, p);
      else if (e.name.endsWith('.html')) {
        const route = `/${path.relative(root, p).slice(0, -'.html'.length).split(path.sep).join('/')}`;
        const url = route === '/index' ? '/' : route;
        const prior = pages.get(url);
        if (prior) fail(`${url} is prerendered twice, at ${path.relative(ROOT, prior)} and ${path.relative(ROOT, p)}; run next build again`);
        pages.set(url, p);
      }
    }
  };
  for (const root of roots) walk(root, root);
  return pages;
}

function dirSize(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const s = dirSize(p);
      files += s.files;
      bytes += s.bytes;
    } else {
      files++;
      bytes += fs.statSync(p).size;
    }
  }
  return { files, bytes };
}

interface Fragment { url: string; content: string; filters: Record<string, string[]>; meta: Record<string, string> }

/** What Pagefind wrote for each page, by the id its browser code gives the page's results: the fragment's hash, alone in a file or one of a group in it. */
function writtenFragments(dir: string): Map<string, Fragment> {
  const fragments = new Map<string, Fragment>();
  for (const name of fs.readdirSync(path.join(dir, 'fragment'))) {
    const text = gunzipSync(fs.readFileSync(path.join(dir, 'fragment', name))).toString('utf8');
    const start = text.indexOf('{');
    if (!text.startsWith('pagefind_dcd') || start === -1) fail(`${name} is not a Pagefind fragment as this script knows it; look at the file format of the installed version`);
    const parsed = JSON.parse(text.slice(start)) as Fragment | Record<string, Fragment>;
    if (typeof parsed.url === 'string') fragments.set(name.slice(0, -'.pf_fragment'.length), parsed as Fragment);
    else for (const [id, fragment] of Object.entries(parsed as Record<string, Fragment>)) fragments.set(id, fragment);
  }
  return fragments;
}

// pagefind is ESM-only and this script runs as CommonJS under tsx, so load it with a dynamic import.
type PagefindModule = typeof import('pagefind');
let pagefind: PagefindModule | undefined;

async function main() {
  pagefind = await import('pagefind');
  const pages = prerenderedPages();
  if (!pages.size) fail(`no prerendered pages under ${path.relative(ROOT, SERVER_DIR)}; run next build first`);
  const g = loadContentUncached();
  if (g.errors.length) fail(`${g.errors.length} content problem(s); run npm run content:validate`);

  // Every route is prerendered under its language segment: /en/archive/x (served at /archive/x) and /hi/archive/x.
  const prerendered = (locale: string, href: string) => `/${locale}${href === '/' ? '' : href}`;

  const preview = debatesPreview();
  if (!preview) {
    const leaked = g.debates
      .filter((d) => !d.published)
      .flatMap((d) => LOCALE_CODES.map((locale) => prerendered(locale, debateHref(d))).flatMap((route) => [...pages].filter(([url]) => url === route || url.startsWith(`${route}/`)).map(([, file]) => `${path.relative(ROOT, file)} (${d.id})`)));
    if (leaked.length) fail(`unpublished debate output in a public build, which must never ship:\n  ${leaked.join('\n  ')}`);
  }

  type PageType = 'entity' | 'article' | 'source' | 'learning' | 'debate';
  /** Locale-free path -> page type, for every page that belongs in the index. */
  const expected = new Map<string, PageType>();
  for (const id of g.entities.keys()) expected.set(entityHref(id), 'entity');
  for (const a of g.articles) expected.set(`/${a.category}/${a.slug}`, 'article');
  for (const id of g.sources.keys()) expected.set(sourceHref(id), 'source');
  for (const href of learningSearchHrefs(g)) expected.set(href, 'learning');
  // Published debates only: a draft is never indexed, even when a DEBATES_PREVIEW build has rendered it.
  for (const href of debateSearchHrefs(g)) expected.set(href, 'debate');

  const counts: Record<PageType, number> = { entity: 0, article: 0, source: 0, learning: 0, debate: 0 };
  const exactNames: Record<string, number> = {};
  const lineageNames: Record<string, number> = {};
  const problems: string[] = [];
  const sizes: { files: number; bytes: number; filters: number }[] = [];
  for (const locale of LOCALE_CODES) {
    // No forced language: Pagefind reads each page's <html lang>, and a page of another language would show as a second index below.
    // Indic words are indexed as they are spelled (SPELLING_MARKS), which the search page relies on (prepareQuery).
    const { index, errors } = await pagefind.createIndex({ includeCharacters: SPELLING_MARKS, maxFragments: MAX_FRAGMENTS });
    if (!index || errors.length) fail(`could not create the index: ${errors.join('; ')}`);
    /** URL of each record -> its exact values, for the name index. */
    const values = new Map<string, readonly string[]>();
    const lg = localizeGraph(g, locale);
    // Alternate names an entity or debate page adds to its title among its exact values; other pages use their title alone.
    // Taken from the graph in this language: a translated entity is titled in the language and keeps its English name as an alternate.
    type PageNames = { names: (string | undefined)[]; shared?: string[] };
    const pageNames = new Map<string, PageNames>([
      ...[...lg.entities.values()].map((e): [string, PageNames] => [entityHref(e.id), { names: [e.names.iast, ...(e.names.alternates ?? [])], shared: sharedNames(e.names.en, e.names.shared) }]),
      ...lg.debates.map((d): [string, PageNames] => [debateHref(d), { names: d.alternates ?? [] }]),
    ]);
    // Each language has its own filter index, so a hash need only be unique within one language.
    const keyByHash = new Map<string, string>();
    for (const [href, type] of expected) {
      const url = localePath(locale, href);
      const file = pages.get(prerendered(locale, href));
      if (!file) {
        problems.push(`${url}: no prerendered HTML under ${path.relative(ROOT, SERVER_DIR)}`);
        continue;
      }
      const content = fs.readFileSync(file, 'utf8');
      if (!content.includes('data-pagefind-body')) {
        problems.push(`${url}: page has no data-pagefind-body`);
        continue;
      }
      // Match the lang attribute wherever it sits in the <html> tag: Vercel's build adds data-dpl-id (its
      // deployment id) before it, so a literal `<html lang="en"` check failed every page on Vercel (6 Dec 2026).
      if (!new RegExp(`<html\\b[^>]*\\slang="${LOCALES[locale].htmlLang}"`).test(content)) {
        problems.push(
          `${url}: page is not marked <html lang="${LOCALES[locale].htmlLang}">, so it would land in another language's index` +
            (problems.length === 0 ? ` (file ${path.relative(ROOT, file)} begins: ${JSON.stringify(content.slice(0, 240))})` : ''),
        );
        continue;
      }
      const res = await index.addHTMLFile({ url, content });
      if (res.errors.length) problems.push(`${url}: ${res.errors.join('; ')}`);
      else if (!res.file.meta.title || !res.file.meta.kind) problems.push(`${url}: indexed without title or kind metadata`);
      else {
        const { names, shared = [] } = pageNames.get(href) ?? { names: [] };
        const keys = exactKeys([res.file.meta.title, ...names, ...shared]);
        const want = exactValues(res.file.meta.title, names, { titleIsAlias: type === 'source', shared });
        const got = EXACT_VALUES.exec(content)?.[1] ?? '';
        if (got !== want.join(' ')) problems.push(`${url}: declares the exact values [${got}], and its title and names give [${want.join(' ')}]`);
        values.set(url, want);
        for (const k of keys) {
          const h = exactHash(k);
          const prior = keyByHash.get(h);
          if (prior !== undefined && prior !== k) problems.push(`${url}: exact-name hash ${h} is shared by "${prior}" and "${k}"; widen exactHash in src/lib/search/normalise.ts`);
          keyByHash.set(h, k);
        }
        if (locale === LOCALE_CODES[0]) counts[type]++;
      }
    }
    // Figures a lineage only names have no page: each is a record of its own that opens its line on the lineage's page.
    const members = lineageNameRecords(lg);
    for (const { keys, values: named, ...record } of members) {
      const page = record.url.split('#')[0];
      const html = pages.get(prerendered(locale, locale === LOCALE_CODES[0] ? page : page.slice(`/${locale}`.length)));
      if (!html || !fs.readFileSync(html, 'utf8').includes(`id="${record.url.split('#')[1]}"`)) problems.push(`${record.url}: no such line in the prerendered lineage page`);
      const res = await index.addCustomRecord({ ...record, language: LOCALES[locale].htmlLang });
      if (res.errors.length) problems.push(`${record.url}: ${res.errors.join('; ')}`);
      values.set(record.url, named);
      for (const k of keys) {
        const h = exactHash(k);
        const prior = keyByHash.get(h);
        if (prior !== undefined && prior !== k) problems.push(`${record.url}: exact-name hash ${h} is shared by "${prior}" and "${k}"; widen exactHash in src/lib/search/normalise.ts`);
        keyByHash.set(h, k);
      }
    }
    lineageNames[locale] = members.length;
    exactNames[locale] = keyByHash.size;
    if (problems.length) {
      await pagefind.close();
      fail(`${problems.length} page(s) failed to index:\n  ${problems.slice(0, 30).join('\n  ')}${problems.length > 30 ? `\n  ...and ${problems.length - 30} more` : ''}`);
    }

    const dir = outDir(locale);
    fs.rmSync(dir, { recursive: true, force: true });
    const written = await index.writeFiles({ outputPath: dir });
    await index.deleteIndex();
    if (written.errors.length) fail(`writing the index failed: ${written.errors.join('; ')}`);
    if (!fs.existsSync(path.join(dir, 'pagefind.js'))) fail('pagefind.js was not written');
    // Every page under the language it was read for, and every page there, or a language would search a partial site.
    const entry = JSON.parse(fs.readFileSync(path.join(dir, 'pagefind-entry.json'), 'utf8')) as { languages: Record<string, { page_count: number }> };
    const found = Object.entries(entry.languages).map(([lang, { page_count }]) => `${lang} ${page_count}`).join(', ');
    const want = `${LOCALES[locale].htmlLang} ${expected.size + lineageNames[locale]}`;
    if (found !== want) fail(`the index of ${locale} holds [${found}] records, expected [${want}]`);

    // The name index, with the ids Pagefind gave the pages.
    const named: { record: NamedRecord; values: readonly string[] }[] = [];
    for (const [id, { url, meta, filters, content }] of writtenFragments(dir)) {
      const own = values.get(url);
      if (!own) fail(`Pagefind wrote a fragment for ${url}, which was not indexed`);
      values.delete(url);
      named.push({ record: { id, url, meta, filters, start: startOf(content) }, values: own });
    }
    if (values.size) fail(`Pagefind wrote no fragment for ${values.size} record(s): ${[...values.keys()].slice(0, 5).join(', ')}`);
    named.sort((a, b) => (a.record.url < b.record.url ? -1 : 1));
    fs.mkdirSync(path.join(dir, NAMES_DIRECTORY));
    for (const [name, pack] of packNames(named)) fs.writeFileSync(path.join(dir, NAMES_DIRECTORY, `${name}.json`), JSON.stringify(pack));
    sizes.push({ ...dirSize(dir), filters: dirSize(path.join(dir, 'filter')).bytes });
  }
  await pagefind.close();

  const debates = { preview, roots: contentRoots().map((r) => path.relative(ROOT, r)), published: g.debates.filter((d) => d.published).map((d) => d.id), unpublished: g.debates.filter((d) => !d.published).map((d) => d.id) };
  fs.writeFileSync(DEBATES_BUILD, `${JSON.stringify(debates, null, 2)}\n`);

  console.log(
    `build-search: indexed ${counts.entity} entities, ${counts.article} articles, ${counts.source} sources, ${counts.learning} learning paths, ${counts.debate} published debates and ${lineageNames[LOCALE_CODES[0]]} name-only members of lineages ` +
      `in each of ${LOCALE_CODES.length} languages; ` +
      LOCALE_CODES.map((l, i) => `${path.relative(ROOT, outDir(l))}: ${sizes[i].files} files, ${(sizes[i].bytes / 1024).toFixed(0)} KiB, ${exactNames[l]} exact names, filters loaded by every search ${(sizes[i].filters / 1024).toFixed(1)} KiB`).join('; '),
  );
}

main().catch(async (e) => {
  await pagefind?.close().catch(() => undefined);
  fail((e as Error).stack ?? String(e));
});
