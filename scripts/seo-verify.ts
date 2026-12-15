/**
 * The indexing checks of the Cloudflare export (src/lib/seo/verify.ts): the sitemap index and its children, the
 * canonical URL and the hreflang alternates of every built page, read from the files in out/ as they will be served.
 *
 * scripts/build-cloudflare.ts runs verifyExport() as its last check, before it stamps the build as deployable, so a
 * build with any problem fails and cannot be deployed. To run it again on a finished build:
 *
 *   npm run seo:verify                  the export in out/ (after npm run build:cloudflare)
 *
 * It prints the counts and every problem, and exits 1 when there is one.
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { DEFAULT_LOCALE, LOCALES } from '../src/i18n/locales';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { SITEMAP_CHUNK_DIR, SITEMAP_INDEX } from '../src/lib/agents/sitemap';
import { readIndexing, redirectMatcher, verifyIndexing, type IndexingReport, type PageIndexing } from '../src/lib/seo/verify';

const OUT_DIR = path.join(ROOT, 'out');
const ROUTES_FILE = path.join(ROOT, 'build', 'cloudflare', 'routes.json');

/**
 * Every page of the export as its public URL and file. The 404 page is not at an address of its own (the Worker
 * serves it for every path that matches no file), and public/pagefind holds no page.
 */
function builtPages(): [string, string][] {
  const pages: [string, string][] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('_') || e.name.startsWith('.')) continue;
      const file = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (rel === '' && e.name === 'pagefind') continue;
        walk(file, `${rel}/${e.name}`);
      } else if (e.name.endsWith('.html')) {
        const page = `${rel}/${e.name.slice(0, -'.html'.length)}`;
        if (page === '/404') continue;
        pages.push([page === '/index' ? `${SITE_URL}/` : `${SITE_URL}${page}`, file]);
      }
    }
  };
  walk(OUT_DIR, '');
  return pages;
}

function sitemapFiles(): Map<string, string> {
  const files = new Map<string, string>();
  const index = path.join(OUT_DIR, SITEMAP_INDEX);
  if (fs.existsSync(index)) files.set(`/${SITEMAP_INDEX}`, fs.readFileSync(index, 'utf8'));
  const dir = path.join(OUT_DIR, SITEMAP_CHUNK_DIR);
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir).sort()) files.set(`/${SITEMAP_CHUNK_DIR}/${name}`, fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  return files;
}

/** Runs the checks on out/, laid out by scripts/build-cloudflare.ts (English at the unprefixed URLs, _redirects written). */
export function verifyExport(): IndexingReport {
  const redirectsFile = path.join(OUT_DIR, '_redirects');
  if (!fs.existsSync(path.join(OUT_DIR, 'index.html')) || !fs.existsSync(redirectsFile) || !fs.existsSync(ROUTES_FILE)) {
    throw new Error('out/ is not a finished Cloudflare export: run `npm run build:cloudflare` first');
  }
  const routes = JSON.parse(fs.readFileSync(ROUTES_FILE, 'utf8')) as { pathRedirects?: Record<string, string> };
  const pages: PageIndexing[] = builtPages().map(([url, file]) => readIndexing(url, fs.readFileSync(file, 'utf8')));
  if (!pages.length) throw new Error('out/ holds no page');
  return verifyIndexing({
    site: SITE_URL,
    defaultHreflang: LOCALES[DEFAULT_LOCALE].htmlLang,
    pages,
    sitemaps: sitemapFiles(),
    redirects: redirectMatcher(fs.readFileSync(redirectsFile, 'utf8'), routes.pathRedirects),
  });
}

/** One line of counts, then every problem (the first `limit` of each file or page are enough to find the cause). */
export function reportLines(report: IndexingReport, limit = 40): string[] {
  const children = Object.entries(report.sitemapUrls);
  const lines = [
    `seo-verify: ${report.pages} pages (${report.indexable} indexable and their own canonical URL, ${report.noindex} noindex); ` +
      `${children.reduce((n, [, urls]) => n + urls, 0)} sitemap URLs in ${children.length} sitemaps (${children.map(([file, urls]) => `${path.basename(file, '.xml')} ${urls}`).join(', ')}); ` +
      `${report.problems.length} problem(s)`,
  ];
  for (const { where, problem } of report.problems.slice(0, limit)) lines.push(`  ${where.startsWith(SITE_URL) ? where.slice(SITE_URL.length) || '/' : where}: ${problem}`);
  if (report.problems.length > limit) lines.push(`  and ${report.problems.length - limit} more`);
  return lines;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const started = performance.now();
    const report = verifyExport();
    for (const line of reportLines(report)) console.log(line);
    console.log(`seo-verify: ${((performance.now() - started) / 1000).toFixed(1)} s`);
    if (report.problems.length) process.exitCode = 1;
  } catch (error) {
    console.log(`error: seo-verify: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
