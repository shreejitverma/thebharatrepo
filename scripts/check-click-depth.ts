/**
 * Finds every page of record that is too many clicks deep: archive records, source pages and the corrections log.
 *
 * Archive records: every indexable one more than MAX_RECORD_DEPTH static-link clicks from the site's home page (/) or
 * from the home page of its own language (/hi for a Hindi record), measured on the static export in out/ as
 * scripts/build-cloudflare.ts lays it out at its public paths. A crawler enters at /, so a Hindi record must be close
 * to it too: the footer links every language's listings (src/components/Footer.tsx).
 *
 * scripts/build-cloudflare.ts runs checkClickDepth() before it stamps the build as deployable, so a build with a
 * record too deep fails and cannot be deployed. To run it again on a finished build:
 *
 *   npx tsx scripts/check-click-depth.ts
 *
 * An indexable record is a record page (/archive/<type>/<slug>, in any language) without noindex whose canonical URL
 * is its own: a Hindi page shown in the English fallback is canonical to the English page, which is the one checked.
 *
 * It measures them twice: over every page, and again with the archive's index page (/archive in each language) left out,
 * so the record type listings (src/lib/content/listing.ts) reach every record on their own however that one page
 * changes. Both must stay within the limit.
 *
 * Sources and corrections: every source page, indexable or not, and every page of the corrections log, within the same
 * limit of the home page of its own language, over the links of the home page, the bibliography's index and lists and
 * the log alone. Records link sources too, but a source must not depend on a record to be found.
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { DEFAULT_LOCALE, LOCALE_CODES, localePath, type Locale } from '../src/i18n/locales';
import { readHead } from '../src/lib/seo/audit';
import { MAX_RECORD_DEPTH, clickDepths, followedLinks } from '../src/lib/seo/click-depth';

const OUT_DIR = path.join(ROOT, 'out');
/** What a reader looking for a source or a correction follows: the home page, /sources with its lists, /corrections with its days. */
const INDEX_PAGE = /^(?:\/[a-z]{2})?(?:\/|\/sources(?:\/by-[a-z]+\/.+)?|\/corrections(?:\/.+)?)?$/;
const RECORD = /^(?:\/[a-z]{2})?\/archive\/[a-z]+\/[a-z0-9-]+$/;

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

/** Every source page and every page of the corrections log in out/, in a language, by public path. */
function sourceAndCorrectionPages(locale: Locale): string[] {
  const base = locale === DEFAULT_LOCALE ? OUT_DIR : path.join(OUT_DIR, locale);
  const html = (dir: string, recursive: boolean) =>
    fs.existsSync(path.join(base, dir)) ? (fs.readdirSync(path.join(base, dir), { recursive }) as string[]).filter((f) => f.endsWith('.html')).map((f) => localePath(locale, `/${dir}/${f.slice(0, -'.html'.length).split(path.sep).join('/')}`)) : [];
  return [...html('sources', false), ...html('corrections', true)].sort();
}

export interface ClickDepthReport {
  /** The counts of each measure, the first problems, and the time taken, to print. */
  lines: string[];
  /** Every page deeper than MAX_RECORD_DEPTH or unreachable, once per measure. */
  problems: string[];
}

/** Measures out/, laid out by scripts/build-cloudflare.ts (English at the unprefixed URLs). */
export function checkClickDepth(): ClickDepthReport {
  const started = performance.now();
  if (!fs.existsSync(fileOf('/'))) throw new Error('out/index.html is missing: run `npm run build:cloudflare` first');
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
  if (!indexable.length) throw new Error('found no indexable record pages in out/');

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
  const lines: string[] = [];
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
    lines.push(`check-click-depth: ${run.name}: ${indexable.length} indexable records, deepest ${deepest} click(s) from / and from their language's home page; ${spread}`);
  }
  for (const locale of LOCALE_CODES) {
    const home = localePath(locale, '/');
    const pages = sourceAndCorrectionPages(locale);
    // A page outside the indexes is an end: reaching it counts, its own links are not followed.
    const depths = clickDepths(home, (page) => (INDEX_PAGE.test(page) ? links(page) : fs.existsSync(fileOf(page)) ? [] : undefined));
    for (const page of pages) {
      const d = depths.get(page);
      if (d === undefined || d > MAX_RECORD_DEPTH) problems.push(`${page} is ${d === undefined ? 'unreachable' : `${d} clicks deep`} (from the indexes of sources and corrections)`);
    }
    lines.push(`check-click-depth: ${pages.length} source and corrections pages in ${locale}, deepest ${Math.max(0, ...pages.map((p) => depths.get(p) ?? 0))} click(s) from ${home} over the indexes alone`);
  }
  for (const p of problems.slice(0, 20)) lines.push(`  ${p}`);
  if (problems.length > 20) lines.push(`  and ${problems.length - 20} more`);
  lines.push(`check-click-depth: ${records.length - indexable.length} record pages are not indexable (fallback copies); ${cache.size} pages read; ${((performance.now() - started) / 1000).toFixed(1)} s`);
  return { lines, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const report = checkClickDepth();
    for (const line of report.lines) console.log(line);
    if (report.problems.length) {
      console.log(`error: check-click-depth: ${report.problems.length} page(s) deeper than ${MAX_RECORD_DEPTH} clicks from a home page`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.log(`error: check-click-depth: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
