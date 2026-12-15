/**
 * Fails the build when an indexable archive record is more than MAX_RECORD_DEPTH static-link clicks from the site's
 * home page (/) or from the home page of its own language (/hi for a Hindi record), measured on the static export in
 * out/ (after scripts/build-cloudflare.ts has laid it out at its public paths). A crawler enters at /, so a Hindi
 * record must be close to it too: the footer links every language's listings (src/components/Footer.tsx).
 *
 *   npx tsx scripts/check-click-depth.ts
 *
 * An indexable record is a record page (/archive/<type>/<slug>, in any language) without noindex whose canonical URL
 * is its own: a Hindi page shown in the English fallback is canonical to the English page, which is the one checked.
 *
 * It measures twice: over every page, and again with the whole-archive index (/archive in each language) left out, so
 * the record type listings (src/lib/content/listing.ts) reach every record on their own however that one page
 * changes. Both must stay within the limit.
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { DEFAULT_LOCALE, LOCALE_CODES, localePath } from '../src/i18n/locales';
import { readHead } from '../src/lib/seo/audit';
import { MAX_RECORD_DEPTH, clickDepths, followedLinks } from '../src/lib/seo/click-depth';

const OUT_DIR = path.join(ROOT, 'out');
const RECORD = /^(?:\/[a-z]{2})?\/archive\/[a-z]+\/[a-z0-9-]+$/;

function fail(message: string): never {
  console.log(`error: check-click-depth: ${message}`);
  process.exit(1);
}

/** The built file of a public path: /x is out/x.html, the home page out/index.html. */
function fileOf(page: string): string {
  return path.join(OUT_DIR, page === '/' ? 'index.html' : `${page}.html`);
}

/** Every record page in out/, by public path. */
function recordPages(): string[] {
  const pages: string[] = [];
  for (const locale of LOCALE_CODES) {
    const base = locale === DEFAULT_LOCALE ? path.join(OUT_DIR, 'archive') : path.join(OUT_DIR, locale, 'archive');
    if (!fs.existsSync(base)) continue;
    for (const type of fs.readdirSync(base, { withFileTypes: true })) {
      if (!type.isDirectory() || !/^[a-z]+$/.test(type.name)) continue;
      for (const file of fs.readdirSync(path.join(base, type.name))) {
        if (!file.endsWith('.html')) continue;
        const page = localePath(locale, `/archive/${type.name}/${file.slice(0, -'.html'.length)}`);
        if (RECORD.test(page)) pages.push(page);
      }
    }
  }
  return pages.sort();
}

function main() {
  const started = performance.now();
  if (!fs.existsSync(fileOf('/'))) fail('out/index.html is missing: run `npm run build:cloudflare` first');
  const cache = new Map<string, string[] | null>();
  const links = (page: string): string[] | undefined => {
    let found = cache.get(page);
    if (found === undefined) {
      const file = fileOf(page);
      found = fs.existsSync(file) ? followedLinks(fs.readFileSync(file, 'utf8'), SITE_URL) : null;
      cache.set(page, found);
    }
    return found ?? undefined;
  };

  const records = recordPages();
  const indexable = records.filter((page) => {
    const head = readHead(`${SITE_URL}${page}`, fs.readFileSync(fileOf(page), 'utf8'));
    return !head.noindex && head.canonical === `${SITE_URL}${page}`;
  });
  if (!indexable.length) fail('found no indexable record pages in out/');

  const wholeArchive = new Set(LOCALE_CODES.map((l) => localePath(l, '/archive')));
  const withoutIndex = (page: string) => (wholeArchive.has(page) ? undefined : links(page));
  /** Depths from each language's home page; a record is measured from / and from the home page of its own language. */
  const fromHomes = (follow: typeof links) => new Map(LOCALE_CODES.map((l) => [localePath(l, '/'), clickDepths(localePath(l, '/'), follow)]));
  const homeOf = (page: string) => localePath(LOCALE_CODES.find((l) => l !== DEFAULT_LOCALE && page.startsWith(`/${l}/`)) ?? DEFAULT_LOCALE, '/');
  const siteHome = localePath(DEFAULT_LOCALE, '/');
  /** The deeper of the two measures, or undefined when either home page cannot reach the record. */
  const depthOf = (depths: Map<string, Map<string, number>>, page: string): number | undefined => {
    const found = [...new Set([siteHome, homeOf(page)])].map((home) => depths.get(home)!.get(page));
    return found.some((d) => d === undefined) ? undefined : Math.max(...(found as number[]));
  };
  const runs = [
    { name: 'every page', depths: fromHomes(links) },
    { name: 'without the whole-archive index', depths: fromHomes(withoutIndex) },
  ];
  const problems: string[] = [];
  for (const run of runs) {
    const histogram = new Map<number, number>();
    let deepest = 0;
    for (const page of indexable) {
      const d = depthOf(run.depths, page);
      if (d === undefined || d > MAX_RECORD_DEPTH) problems.push(`${page} is ${d === undefined ? 'unreachable' : `${d} clicks deep`} (${run.name})`);
      if (d !== undefined) {
        histogram.set(d, (histogram.get(d) ?? 0) + 1);
        deepest = Math.max(deepest, d);
      }
    }
    const spread = [...histogram].sort((a, b) => a[0] - b[0]).map(([d, n]) => `${n} at ${d}`).join(', ');
    console.log(`check-click-depth: ${run.name}: ${indexable.length} indexable records, deepest ${deepest} click(s) from / and from their language's home page; ${spread}`);
  }
  if (problems.length) {
    for (const p of problems.slice(0, 20)) console.log(`  ${p}`);
    fail(`${problems.length} indexable record(s) deeper than ${MAX_RECORD_DEPTH} clicks from a home page`);
  }
  console.log(`check-click-depth: ${records.length - indexable.length} record pages are not indexable (fallback copies); ${cache.size} pages read; ${((performance.now() - started) / 1000).toFixed(1)} s`);
}

main();
