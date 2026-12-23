/**
 * Pagefind index, built by `npm run build` right after `next build` (part of the build script itself, not a
 * lifecycle hook, so no package manager setting can skip it).
 *
 * Reads the prerendered HTML that `next build` writes (see prerenderedPages), indexes every entity, article,
 * source, learning path and published debate page under its real route (Next serves /archive/event/x, not /archive/event/x.html), and
 * writes the browser index to public/pagefind.
 *
 * One index per language: every page is prerendered once per language (src/i18n/locales.ts), Pagefind files each
 * page under the language of its <html lang>, and its browser runtime loads only the index of the page it runs on.
 * So /search finds English pages at their unprefixed URLs and /hi/search finds the /hi/... pages, including the
 * ones still shown in the English fallback. The build fails unless every language's index holds every page. The Vercel Next.js builder collects public/ after the build
 * command exits (vercel.json pins that command to `npm run build`), and `next start` serves it, so the
 * index ships with the deployment without a static export.
 *
 * Besides pages it indexes the name-only members of lineages, which have no page, as records of their own
 * (src/lib/search/lineage-names.ts).
 *
 * What is indexed, and with which filters, is declared on the pages themselves (data-pagefind-body and
 * SearchIndexMeta). The build fails if any expected page is missing, unmarked or fails to index, so a
 * stale or partial index can never ship silently. It also fails if a page's `exact` filter (hashes of its
 * normalised title and alternate names, which Search uses to pin a named record first) does not match that
 * page's title and names, or if two distinct names ever share a hash.
 *
 * Owner rule, checked on the build output itself: outside a DEBATES_PREVIEW build the build also fails if any
 * unpublished debate has a prerendered page. It then records which debates the build loaded in
 * .next/debates-build.json (not served), so the e2e suite can confirm that its fixture draft was in the build
 * it is testing (npm run build:e2e) before it proves the draft is unreachable.
 */

import fs from 'node:fs';
import path from 'node:path';
import { contentRoots, loadContentUncached } from '../src/lib/content/load';
import { debateHref, debateSearchHrefs, debatesPreview } from '../src/lib/content/debates';
import { entityHref, sourceHref } from '../src/lib/content/kaalchakra';
import { learningSearchHrefs } from '../src/lib/content/learning';
import { lineageNameRecords } from '../src/lib/search/lineage-names';
import { EXACT_FILTER, SPELLING_MARKS, exactFilterValues, exactHash, exactKeys, sharedNames } from '../src/lib/search/normalise';
import { localizeGraph } from '../src/lib/content/translations';
import { LOCALES, LOCALE_CODES, localePath } from '../src/i18n/locales';

const ROOT = process.cwd();
const SERVER_DIR = path.join(ROOT, '.next', 'server');
const OUT_DIR = path.join(ROOT, 'public', 'pagefind');
const DEBATES_BUILD = path.join(ROOT, '.next', 'debates-build.json');
const EXACT_VALUE = new RegExp(`data-pagefind-filter="${EXACT_FILTER}\\[data-v\\]" data-v="([^"]*)"`, 'g');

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

  // No forced language: Pagefind reads each page's <html lang> and keeps one index per language.
  // Indic words are indexed as they are spelled (SPELLING_MARKS), which the search page relies on (prepareQuery).
  const { index, errors } = await pagefind.createIndex({ includeCharacters: SPELLING_MARKS });
  if (!index || errors.length) fail(`could not create the index: ${errors.join('; ')}`);

  const counts: Record<PageType, number> = { entity: 0, article: 0, source: 0, learning: 0, debate: 0 };
  const exactNames: Record<string, number> = {};
  const lineageNames: Record<string, number> = {};
  const problems: string[] = [];
  for (const locale of LOCALE_CODES) {
    const lg = localizeGraph(g, locale);
    // Alternate names an entity or debate page adds to its title in the `exact` filter; other pages use their title alone.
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
        const want = [...new Set(exactFilterValues(res.file.meta.title, names, { titleIsAlias: type === 'source', shared }))].sort().join(' ');
        const got = [...new Set([...content.matchAll(EXACT_VALUE)].map((m) => m[1]))].sort().join(' ');
        if (got !== want) problems.push(`${url}: exact-name filter [${got}] does not match its title and names [${want}]`);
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
    for (const { keys, ...record } of members) {
      const page = record.url.split('#')[0];
      const html = pages.get(prerendered(locale, locale === LOCALE_CODES[0] ? page : page.slice(`/${locale}`.length)));
      if (!html || !fs.readFileSync(html, 'utf8').includes(`id="${record.url.split('#')[1]}"`)) problems.push(`${record.url}: no such line in the prerendered lineage page`);
      const res = await index.addCustomRecord({ ...record, language: LOCALES[locale].htmlLang });
      if (res.errors.length) problems.push(`${record.url}: ${res.errors.join('; ')}`);
      for (const k of keys) {
        const h = exactHash(k);
        const prior = keyByHash.get(h);
        if (prior !== undefined && prior !== k) problems.push(`${record.url}: exact-name hash ${h} is shared by "${prior}" and "${k}"; widen exactHash in src/lib/search/normalise.ts`);
        keyByHash.set(h, k);
      }
    }
    lineageNames[locale] = members.length;
    exactNames[locale] = keyByHash.size;
  }
  if (problems.length) {
    await pagefind.close();
    fail(`${problems.length} page(s) failed to index:\n  ${problems.slice(0, 30).join('\n  ')}${problems.length > 30 ? `\n  ...and ${problems.length - 30} more` : ''}`);
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  const written = await index.writeFiles({ outputPath: OUT_DIR });
  await pagefind.close();
  if (written.errors.length) fail(`writing the index failed: ${written.errors.join('; ')}`);
  if (!fs.existsSync(path.join(OUT_DIR, 'pagefind.js'))) fail('pagefind.js was not written');
  // Pagefind records one index per language it found; each must hold every page, or a language would search a partial site.
  const entry = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'pagefind-entry.json'), 'utf8')) as { languages: Record<string, { page_count: number }> };
  for (const locale of LOCALE_CODES) {
    const got = entry.languages[LOCALES[locale].htmlLang]?.page_count ?? 0;
    const want = expected.size + lineageNames[locale];
    if (got !== want) fail(`the ${LOCALES[locale].htmlLang} index holds ${got} records, expected ${want}`);
  }
  const stray = Object.keys(entry.languages).filter((l) => !LOCALE_CODES.some((c) => LOCALES[c].htmlLang === l));
  if (stray.length) fail(`the index has languages the site does not define: ${stray.join(', ')}`);

  const debates = { preview, roots: contentRoots().map((r) => path.relative(ROOT, r)), published: g.debates.filter((d) => d.published).map((d) => d.id), unpublished: g.debates.filter((d) => !d.published).map((d) => d.id) };
  fs.writeFileSync(DEBATES_BUILD, `${JSON.stringify(debates, null, 2)}\n`);

  const size = dirSize(OUT_DIR);
  const filters = dirSize(path.join(OUT_DIR, 'filter'));
  console.log(
    `build-search: indexed ${counts.entity} entities, ${counts.article} articles, ${counts.source} sources, ${counts.learning} learning paths, ${counts.debate} published debates and ${lineageNames[LOCALE_CODES[0]]} name-only members of lineages ` +
      `in each of ${LOCALE_CODES.length} languages (exact names: ${LOCALE_CODES.map((l) => `${l} ${exactNames[l]}`).join(', ')}); ${path.relative(ROOT, OUT_DIR)} has ${size.files} files, ${(size.bytes / 1024).toFixed(0)} KiB total, ` +
      `of which the filter indexes (one per language, loaded by every search in it) are ${(filters.bytes / 1024).toFixed(1)} KiB`,
  );
}

main().catch(async (e) => {
  await pagefind?.close().catch(() => undefined);
  fail((e as Error).stack ?? String(e));
});
