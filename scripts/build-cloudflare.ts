/**
 * Lays the static export (out/, written by `next build` with BUILD_TARGET or DEPLOY_TARGET=cloudflare) out as the
 * static assets of the Cloudflare Worker (wrangler.jsonc). Runs last in `npm run build:cloudflare`, after the
 * search index. Design and runbook: docs/deploy/cloudflare.md.
 *
 * 1. Search index: the export copied public/ before scripts/build-search.ts wrote public/pagefind, so out/pagefind
 *    is replaced with the fresh index.
 * 2. English at the unprefixed URLs: every route is under app/[lang], so the export has out/en.html and out/en/.
 *    They move to out/index.html and out/, beside the public files, which is the address Vercel serves them at
 *    through a rewrite. Other languages stay under their code (out/hi.html, out/hi/). The React Server Component
 *    payloads (.txt) move with their pages: the browser asks for them at the page's public URL.
 * 3. The 404 page: out/404.html stays (the Worker serves it for every path that matches no file); the export's internal
 *    /_not-found route is removed so that it is not a page. The whole-page segment copies no browser asks for
 *    (`__next._full.txt`, one per page) are removed too; see removeUnrequestedPayloadCopies.
 * 4. Routing: out/_redirects and out/_headers, and build/cloudflare/routes.json for the Worker; and
 *    build/cloudflare/mcp.json, the verified source identifiers its MCP server reports (src/lib/mcp/).
 * 5. Limits: every file is checked against Cloudflare's limit on a file, with a warning above 80% of it (fileSizeCheck in
 *    src/lib/hosting/cloudflare.ts), and the file count against the build's budget,
 *    90% of Cloudflare's (fileCountCheck in src/lib/hosting/cloudflare.ts). Every build prints the count and the
 *    room left; in GitHub Actions it is also an annotation on the run, a warning above 80% and an error above 90%.
 * 6. Indexing: the sitemaps, canonical URLs and hreflang alternates of the laid-out export are checked together
 *    (scripts/seo-verify.ts, src/lib/seo/verify.ts); any problem fails the build before it is stamped.
 * 7. Click depth: every indexable archive record must be within MAX_RECORD_DEPTH static-link clicks of the home pages
 *    (scripts/check-click-depth.ts); a record deeper fails the build before it is stamped.
 * 8. Stamp: build/cloudflare/build.json records whether this output may be deployed. Only a build made with
 *    DEPLOY_TARGET=cloudflare may: that is the build next.config.ts guarded against the e2e fixture content and
 *    the debates preview, and scripts/cloudflare-deploy.ts refuses any other. As a second check the output itself
 *    must hold no page of an e2e fixture record or of an unpublished debate.
 *
 * Every step is skipped where it is already done, so the script can be run again on the same out/ (after a change
 * to the routing, or after it was interrupted).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { DEFAULT_LOCALE, LOCALE_CODES } from '../src/i18n/locales';
import { assertPreviewNotDeployed, debateHref, debatesPreview } from '../src/lib/content/debates';
import { E2E_FIXTURE_ARTICLES, E2E_FIXTURE_ROOT, ROOT, assertFixturesNotDeployed, contentRoots, loadContentUncached } from '../src/lib/content/load';
import { LIMITS, agentData, fileCountCheck, fileSizeCheck, headersFile, redirectsFile, workerRoutes } from '../src/lib/hosting/cloudflare';
import { cloudflareBuild, deploymentHost } from '../src/lib/hosting/target';
import { MAX_RECORD_DEPTH } from '../src/lib/seo/click-depth';
import { checkClickDepth } from './check-click-depth';
import { reportLines, verifyExport } from './seo-verify';

export const OUT_DIR = path.join(ROOT, 'out');
export const BUILD_DIR = path.join(ROOT, 'build', 'cloudflare');
export const STAMP_FILE = path.join(BUILD_DIR, 'build.json');

export interface BuildStamp {
  /** True only for a build made with DEPLOY_TARGET=cloudflare, the one the deploy guards ran for. */
  deployable: boolean;
  /** Why not, when it is not. */
  reason: string | null;
  /** The commit the build was made from, or null when the checkout cannot say. */
  commit: string | null;
  contentRoots: string[];
  files: number;
  bytes: number;
  builtAt: string;
}

function fail(message: string): never {
  throw new Error(message);
}

/** Moves `from` to `to`; where both are directories their contents are merged. A file is never overwritten. */
function mergeMove(from: string, to: string): void {
  if (!fs.existsSync(to)) return fs.renameSync(from, to);
  if (!fs.statSync(from).isDirectory() || !fs.statSync(to).isDirectory()) {
    fail(`${path.relative(ROOT, from)} and ${path.relative(ROOT, to)} would be served at one address: an English page and a public file collide`);
  }
  for (const name of fs.readdirSync(from)) mergeMove(path.join(from, name), path.join(to, name));
  fs.rmdirSync(from);
}

function walk(dir: string, visit: (file: string, size: number) => void): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, visit);
    else visit(p, fs.statSync(p).size);
  }
}

/** Every file Wrangler uploads from out/: all of it but the two routing files, which Cloudflare reads as configuration. */
export function walkAssets(visit: (file: string, size: number) => void): void {
  walk(OUT_DIR, (file, size) => {
    const name = path.basename(file);
    if (path.dirname(file) === OUT_DIR && (name === '_redirects' || name === '_headers')) return;
    visit(path.relative(OUT_DIR, file), size);
  });
}

export function headCommit(): string | null {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/** Page paths of the e2e fixture records, from their file names: they must be absent from an output that will be deployed. */
function fixturePages(): string[] {
  const pages: string[] = [];
  const entities = path.join(E2E_FIXTURE_ROOT, 'entities');
  if (fs.existsSync(entities)) {
    for (const type of fs.readdirSync(entities)) {
      for (const f of fs.readdirSync(path.join(entities, type))) if (f.endsWith('.yaml')) pages.push(`archive/${type}/${f.slice(0, -'.yaml'.length)}`);
    }
  }
  if (fs.existsSync(E2E_FIXTURE_ARTICLES)) {
    for (const category of fs.readdirSync(E2E_FIXTURE_ARTICLES)) {
      for (const f of fs.readdirSync(path.join(E2E_FIXTURE_ARTICLES, category))) if (f.endsWith('.md')) pages.push(`${category}/${f.slice(0, -'.md'.length)}`);
    }
  }
  const debates = path.join(E2E_FIXTURE_ROOT, 'debates');
  if (fs.existsSync(debates)) for (const f of fs.readdirSync(debates)) if (f.endsWith('.yaml')) pages.push(`debates/${f.slice(0, -'.yaml'.length)}`);
  const sources = path.join(E2E_FIXTURE_ROOT, 'sources');
  if (fs.existsSync(sources)) for (const f of fs.readdirSync(sources)) if (f.endsWith('.yaml')) pages.push(`sources/${f.slice(0, -'.yaml'.length)}`);
  return pages;
}

/** The file name the export gives a page's "/_full" segment. */
export const FULL_PAGE_SEGMENT = '__next._full.txt';

/**
 * Removes the export's `__next._full.txt` files, one beside every page's segment payloads, and returns how many.
 *
 * Next.js writes each page's whole RSC payload as the "/_full" segment (next/dist/server/app-render/collect-segment-data.js)
 * and the export copies it to `<page>/__next._full.txt`, byte for byte the same file as `<page>.txt`. The router in
 * the browser never asks for it: it prefetches a route's `__next._tree.txt` and per-segment files and navigates with
 * `<page>.txt` (next/dist/client/components/segment-cache/cache.js, router-reducer/fetch-server-response.js). The only
 * code that names the segment is Next.js's instant-navigation test bootstrap, which sends it as a request header to a
 * server, and an export has none. Checked in a browser on the Cloudflare build (soft navigations and prefetching in both
 * languages, docs/deploy/cloudflare.md, "File count and limits"), and in every run of the e2e suite against it.
 *
 * Should a later Next.js client name the segment, the shipped client code says so, and the build fails here rather
 * than deploy a site whose browsers would get 404s.
 */
export function removeUnrequestedPayloadCopies(outDir: string): number {
  const clientCode = path.join(outDir, '_next', 'static');
  walk(clientCode, (file) => {
    if (file.endsWith('.js') && /\b_full\b/.test(fs.readFileSync(file, 'utf8'))) {
      fail(`${path.relative(outDir, file)} names the "_full" RSC segment, so the browser may now ask for ${FULL_PAGE_SEGMENT}; stop removing those files (removeUnrequestedPayloadCopies in scripts/build-cloudflare.ts)`);
    }
  });
  let removed = 0;
  walk(outDir, (file) => {
    if (path.basename(file) !== FULL_PAGE_SEGMENT) return;
    fs.rmSync(file);
    removed += 1;
  });
  return removed;
}

function mib(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function main() {
  const started = performance.now();
  // Whatever happens below, the stamp of an earlier build no longer describes out/.
  fs.rmSync(STAMP_FILE, { force: true });
  if (!cloudflareBuild()) fail('not a Cloudflare build: run `npm run build:cloudflare`, which sets DEPLOY_TARGET=cloudflare for every step');
  assertPreviewNotDeployed();
  assertFixturesNotDeployed();

  if (!fs.existsSync(path.join(OUT_DIR, `${DEFAULT_LOCALE}.html`)) && !fs.existsSync(path.join(OUT_DIR, 'index.html'))) {
    fail('out/ holds no static export: `next build` must run first with DEPLOY_TARGET=cloudflare (`npm run build:cloudflare`)');
  }
  // The routing files are worked out before out/ is touched, so a failure here leaves the export as it was.
  const g = loadContentUncached();
  if (g.errors.length) fail(`${g.errors.length} content problem(s); run npm run content:validate`);
  const aliases = { entities: g.aliases, sources: g.sourceAliases };
  const redirects = redirectsFile(aliases);
  const headers = headersFile();
  const routes = workerRoutes(aliases);
  const agents = agentData(g.sources.values());
  const pagefind = path.join(ROOT, 'public', 'pagefind');
  if (!fs.existsSync(path.join(pagefind, 'pagefind.js'))) fail('public/pagefind has no search index: scripts/build-search.ts must run before this script');

  // 1. The search index, built after the export copied public/.
  fs.rmSync(path.join(OUT_DIR, 'pagefind'), { recursive: true, force: true });
  fs.cpSync(pagefind, path.join(OUT_DIR, 'pagefind'), { recursive: true });

  // 2. English to the unprefixed URLs. Each move happens only if it is still to do, so the script can be run again
  // on an output it has already laid out (after changing the routing, or after it was interrupted).
  for (const ext of ['html', 'txt']) {
    const from = path.join(OUT_DIR, `${DEFAULT_LOCALE}.${ext}`);
    const index = path.join(OUT_DIR, `index.${ext}`);
    if (!fs.existsSync(from)) continue;
    if (fs.existsSync(index)) fail(`out/index.${ext} exists before the English home page is moved there`);
    fs.renameSync(from, index);
  }
  if (fs.existsSync(path.join(OUT_DIR, DEFAULT_LOCALE))) mergeMove(path.join(OUT_DIR, DEFAULT_LOCALE), OUT_DIR);

  // 3. The export's internal not-found route; 404.html is the page the asset layer serves.
  for (const name of ['_not-found.html', '_not-found.txt', '_not-found']) fs.rmSync(path.join(OUT_DIR, name), { recursive: true, force: true });
  const unrequested = removeUnrequestedPayloadCopies(OUT_DIR);

  for (const file of ['index.html', 'index.txt', '404.html', ...LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE).map((l) => `${l}.html`)]) {
    if (!fs.existsSync(path.join(OUT_DIR, file))) fail(`out/${file} is missing from the export`);
  }

  // 4. Routing.
  fs.writeFileSync(path.join(OUT_DIR, '_redirects'), redirects);
  fs.writeFileSync(path.join(OUT_DIR, '_headers'), headers);
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.writeFileSync(path.join(BUILD_DIR, 'routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
  fs.writeFileSync(path.join(BUILD_DIR, 'mcp.json'), `${JSON.stringify(agents)}\n`);

  // 5. Limits.
  let files = 0;
  let bytes = 0;
  let largest = { file: '', size: 0 };
  const kinds = new Map<string, number>();
  const oversize: NonNullable<ReturnType<typeof fileSizeCheck>>[] = [];
  walkAssets((file, size) => {
    const name = path.basename(file);
    files += 1;
    bytes += size;
    if (size > largest.size) largest = { file, size };
    const check = fileSizeCheck(file, size);
    if (check) oversize.push(check);
    const kind = name.startsWith('__next.') ? 'segment .txt' : path.extname(name) || name;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  });
  for (const { level, message } of oversize) {
    console.log(`build-cloudflare: ${level}: ${message}`);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::${level} title=Cloudflare static asset size::${message}`);
  }
  const tooLarge = oversize.filter((check) => check.level === 'error');
  if (tooLarge.length) fail(tooLarge.map((check) => check.message).join(' '));
  const fileCount = fileCountCheck(files);
  console.log(`build-cloudflare: ${fileCount.message}`);
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::${fileCount.level === 'ok' ? 'notice' : fileCount.level} title=Cloudflare static asset files::${fileCount.message}`);
  }
  if (fileCount.level === 'error') fail(fileCount.message);

  // 6. Indexing: what the sitemaps, canonical URLs and hreflang of the export say together.
  const indexing = verifyExport();
  for (const line of reportLines(indexing)) console.log(line);
  if (indexing.problems.length) fail(`the export has ${indexing.problems.length} indexing problem(s), listed above (src/lib/seo/verify.ts says what each rule is for)`);

  // 7. Click depth: how far each indexable record is from the home pages over static links.
  const depth = checkClickDepth();
  for (const line of depth.lines) console.log(line);
  if (depth.problems.length) fail(`${depth.problems.length} indexable record(s) deeper than ${MAX_RECORD_DEPTH} clicks from a home page, listed above`);

  // 8. The stamp.
  const host = deploymentHost();
  let reason: string | null = host === 'Cloudflare' ? null : 'built without DEPLOY_TARGET=cloudflare, so the deploy guards did not run (an end-to-end or local build)';
  if (!reason && debatesPreview()) reason = 'built with DEBATES_PREVIEW=1';
  if (!reason) {
    const leaked = fixturePages().filter((page) => fs.existsSync(path.join(OUT_DIR, `${page}.html`)));
    if (leaked.length) fail(`the output holds e2e fixture pages, which must never be deployed: ${leaked.join(', ')}. The export was built with CONTENT_ROOTS naming e2e/fixtures/content; run \`npm run build:cloudflare\` from the start.`);
    const drafts = g.debates.filter((d) => !d.published).map((d) => debateHref(d).slice(1)).filter((page) => fs.existsSync(path.join(OUT_DIR, `${page}.html`)) || fs.existsSync(path.join(OUT_DIR, `${page}.md`)));
    if (drafts.length) fail(`the output holds unpublished debates, which must never be deployed: ${drafts.join(', ')}. The export was built with DEBATES_PREVIEW=1; run \`npm run build:cloudflare\` from the start.`);
  }
  const stamp: BuildStamp = {
    deployable: reason === null,
    reason,
    commit: headCommit(),
    contentRoots: contentRoots().map((r) => path.relative(ROOT, r)),
    files,
    bytes,
    builtAt: new Date().toISOString(),
  };
  fs.writeFileSync(STAMP_FILE, `${JSON.stringify(stamp, null, 2)}\n`);

  const top = [...kinds]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([kind, n]) => `${kind} ${n}`)
    .join(', ');
  const rules = redirects.split('\n').filter((l) => l && !l.startsWith('#')).length;
  console.log(
    `build-cloudflare: out/ has ${files} files, ${mib(bytes)} (${top}); largest ${largest.file} ${mib(largest.size)} of ${mib(LIMITS.fileBytes)}; ` +
      `${unrequested} unrequested ${FULL_PAGE_SEGMENT} removed; ${rules} redirects; ${stamp.deployable ? 'deployable' : `not deployable (${reason})`}; ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    main();
  } catch (error) {
    console.log(`error: build-cloudflare: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
