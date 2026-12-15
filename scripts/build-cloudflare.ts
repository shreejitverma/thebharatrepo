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
 *    /_not-found route is removed so that it is not a page.
 * 4. Routing: out/_redirects and out/_headers, and build/cloudflare/routes.json for the Worker; and
 *    build/cloudflare/mcp.json, the verified source identifiers its MCP server reports (src/lib/mcp/).
 * 5. Limits: the file count and the largest file are checked against Cloudflare's limits and reported with the
 *    room left.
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
import { LIMITS, agentData, headersFile, redirectsFile, workerRoutes } from '../src/lib/hosting/cloudflare';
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
  walkAssets((file, size) => {
    const name = path.basename(file);
    files += 1;
    bytes += size;
    if (size > largest.size) largest = { file, size };
    const kind = name.startsWith('__next.') ? 'segment .txt' : path.extname(name) || name;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  });
  if (largest.size > LIMITS.fileBytes) fail(`${largest.file} is ${mib(largest.size)}; Cloudflare allows ${mib(LIMITS.fileBytes)} a file`);
  if (files > LIMITS.files) fail(`the export has ${files} files; Cloudflare allows ${LIMITS.files} per Worker version on Workers Paid (docs/deploy/cloudflare.md, "File count")`);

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
      `${((files / LIMITS.files) * 100).toFixed(1)}% of the ${LIMITS.files} files a Worker version may hold, ${LIMITS.files - files} to spare; ` +
      `${rules} redirects; ${stamp.deployable ? 'deployable' : `not deployable (${reason})`}; ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  if (files > LIMITS.files * 0.9) console.log('warning: the export is within 10% of the file limit; see "File count" in docs/deploy/cloudflare.md for what to trim.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    main();
  } catch (error) {
    console.log(`error: build-cloudflare: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
