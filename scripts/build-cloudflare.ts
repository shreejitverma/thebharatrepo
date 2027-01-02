/**
 * Lays the static export (out/, written by `next build` with BUILD_TARGET or DEPLOY_TARGET=cloudflare) out as the
 * static assets of the Cloudflare Worker (wrangler.jsonc). Runs last in `npm run build:cloudflare`, after the
 * search index. Design and runbook: docs/deploy/cloudflare.md.
 *
 * 1. Search index: the export copied public/ before scripts/build-search.ts wrote public/pagefind, so out/pagefind,
 *    and out/<language>/pagefind, are replaced with the fresh indexes.
 * 2. English at the unprefixed URLs: every route is under app/[lang], so the export has out/en.html and out/en/.
 *    They move to out/index.html and out/, beside the public files, which is the address Vercel serves them at
 *    through a rewrite. Other languages stay under their code (out/hi.html, out/hi/). The React Server Component
 *    payloads (.txt) move with their pages: the browser asks for them at the page's public URL.
 * 3. The 404 page: out/404.html stays (the Worker serves it for every path that matches no file); the export's internal
 *    /_not-found route is removed so that it is not a page. The whole-page segment copies no browser asks for
 *    (`__next._full.txt`, one per page) are removed too; see removeUnrequestedPayloadCopies. So are the segment files of
 *    the pages no link prefetches (UNPREFETCHED_SECTIONS); see removeUnprefetchedSegments. What is left gets its build id,
 *    a hash of the client code, so that an unchanged page is an unchanged file (src/lib/hosting/build-id.ts).
 * 4. Routing: out/_redirects and out/_headers, build/cloudflare/routes.json for the Worker, and the configuration
 *    of every Worker of the build (wrangler.jsonc and the switches of src/lib/hosting/switches.ts), with the files of each; and
 *    build/cloudflare/mcp.json, the verified source identifiers its MCP server reports (src/lib/mcp/).
 * 5. Limits: every file is checked against Cloudflare's limit on a file, with a warning above 80% of it (fileSizeCheck in
 *    src/lib/hosting/cloudflare.ts), and the file count against the build's budget,
 *    90% of Cloudflare's (fileCountCheck in src/lib/hosting/cloudflare.ts). Every build prints the count and the
 *    room left; in GitHub Actions it is also an annotation on the run, a warning above 80% and an error above 90%.
 * 6. Indexing: the sitemaps, canonical URLs and hreflang alternates of the laid-out export are checked together
 *    (scripts/seo-verify.ts, src/lib/seo/verify.ts); any problem fails the build before it is stamped.
 * 7. Click depth: every indexable archive record, source and correction must be within MAX_RECORD_DEPTH static-link clicks
 *    of the home pages (scripts/check-click-depth.ts); one deeper fails the build before it is stamped.
 * 8. Page weight: every page must be within the budget of src/lib/hosting/page-weight.ts (scripts/check-page-weight.ts); a
 *    page over it fails a build made for deployment before it is stamped, and is only reported on any other.
 * 9. Stamp: build/cloudflare/build.json records whether this output may be deployed. Only a build made with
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
import { stampBuildId } from '../src/lib/hosting/build-id';
import { LIMITS, agentData, fileCountCheck, fileSizeCheck, headersFile, redirectsFile, workerRoutes } from '../src/lib/hosting/cloudflare';
import { deployments, parseJsonc, type WranglerConfig } from '../src/lib/hosting/deployments';
import { headerRules } from '../src/lib/hosting/headers-file';
import { languageAssets } from '../src/lib/hosting/language-binding';
import { switchedOn, switches, type Switches } from '../src/lib/hosting/switches';
import { cloudflareBuild, deploymentHost } from '../src/lib/hosting/target';
import { HOME_MARKDOWN_PATH } from '../src/lib/agents/discovery';
import { MAX_RECORD_DEPTH } from '../src/lib/seo/click-depth';
import { pagefindDirectory } from '../src/lib/search/pagefind';
import { checkClickDepth } from './check-click-depth';
import { layOutAgentAssets, layOutLanguageAssets, walk, walkAssets, writeAssetsIgnore } from './cloudflare-assets';
import { checkPageWeight } from './check-page-weight';
import { reportLines, verifyExport } from './seo-verify';

export const OUT_DIR = path.join(ROOT, 'out');
export const BUILD_DIR = path.join(ROOT, 'build', 'cloudflare');
export const STAMP_FILE = path.join(BUILD_DIR, 'build.json');

/** The configurations of this build's Workers, in the order they are deployed (src/lib/hosting/deployments.ts). */
export function buildDeployments(on: Switches) {
  const read = (file: string) => parseJsonc(fs.readFileSync(path.join(ROOT, file), 'utf8')) as WranglerConfig;
  return deployments({ site: read('wrangler.jsonc'), agents: read('wrangler.agents.jsonc'), monitor: read('wrangler.monitor.jsonc') }, on);
}

/** The assets directory of a Worker of this build, and the languages in it that another one serves; null for the monitor, which serves nothing. */
export function assetsOf(id: string, on: Pick<Switches, 'languageWorkers'>): { dir: string; without: readonly string[] } | null {
  if (id === 'monitor') return null;
  if (id === 'site') return { dir: OUT_DIR, without: on.languageWorkers };
  return { dir: path.join(BUILD_DIR, id === 'agents' ? 'agents-assets' : languageAssets(id)), without: [] };
}

export interface BuildStamp {
  /** True only for a build made with DEPLOY_TARGET=cloudflare, the one the deploy guards ran for. */
  deployable: boolean;
  /** Why not, when it is not. */
  reason: string | null;
  /** The commit the build was made from, or null when the checkout cannot say. */
  commit: string | null;
  contentRoots: string[];
  /** The switches that were on (switchedOn in src/lib/hosting/switches.ts). */
  switches: string[];
  /** The Workers of the build in the order they are deployed, and the files each is uploaded with. */
  workers: { id: string; config: string; files: number }[];
  /** Files and bytes of the whole export. */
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

/** The file name prefix of a page's per-segment payloads, which the router asks for only to prefetch a link. */
const SEGMENT_PREFIX = '__next.';

/**
 * The sections whose pages no link prefetches: the archive (every record, the listings and the index), the sources and
 * their lists, which are nearly every page of the site, and the pages every page links in its header or footer that few
 * readers open next (the corrections log, the methodology, the open data). Every <Link> to one of them says `prefetch={false}`, so the
 * router fetches the page's `<page>.txt` on a click and never asks for its segment files, three per page.
 * docs/deploy/cloudflare.md, "Which links prefetch", has the reasons and the measurements.
 */
export const UNPREFETCHED_SECTIONS: readonly string[] = ['archive', 'sources', 'corrections', 'methodology', 'data'];

function isUnprefetched(route: string): boolean {
  const [first, second] = route.split(/[?#]/)[0].split('/').filter(Boolean);
  return UNPREFETCHED_SECTIONS.includes(first !== DEFAULT_LOCALE && (LOCALE_CODES as readonly string[]).includes(first) ? second : first);
}

export interface PayloadLink {
  href: string;
  /** False where the link says `prefetch={false}`. */
  prefetch: boolean;
}

/**
 * The site-relative links a page's RSC payload renders with a client component, which on this site is next/link.
 * A payload is a sequence of rows, `<id>:<JSON>` up to a newline or `<id>:T<hex byte length>,<text>` with none after
 * it, and an element in it is `["$", "$L<id>" for a client component, key, props]`.
 */
export function payloadLinks(payload: Buffer): PayloadLink[] {
  const links: PayloadLink[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      const [mark, type, , props] = value as [unknown, unknown, unknown, { href?: unknown; prefetch?: unknown } | null];
      if (mark === '$' && typeof type === 'string' && type.startsWith('$L') && typeof props?.href === 'string' && props.href.startsWith('/')) {
        links.push({ href: props.href, prefetch: props.prefetch !== false });
      }
      value.forEach(visit);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(visit);
    }
  };
  for (let at = 0; at < payload.length; ) {
    const colon = payload.indexOf(':', at);
    if (colon === -1) break;
    if (payload[colon + 1] === 'T'.charCodeAt(0)) {
      const comma = payload.indexOf(',', colon);
      at = comma + 1 + Number.parseInt(payload.toString('latin1', colon + 2, comma), 16);
      continue;
    }
    const newline = payload.indexOf('\n', colon);
    const end = newline === -1 ? payload.length : newline;
    // A module, hint or marker row has a letter before its value; only a row that is a bare JSON value holds elements.
    if (payload[colon + 1] === '['.charCodeAt(0) || payload[colon + 1] === '{'.charCodeAt(0)) visit(JSON.parse(payload.toString('utf8', colon + 1, end)));
    at = end + 1;
  }
  return links;
}

/**
 * Removes the segment files of every page in UNPREFETCHED_SECTIONS, and returns how many. Without them a prefetch of
 * such a page would only be a wasted request answered 404 (the click still works, from `<page>.txt`), so first every
 * page's payload is read, and a link that would prefetch one fails the build with nothing removed. Links that a client
 * component renders in the browser are not in a payload: e2e/site.spec.ts follows one and fails on any 404.
 */
export function removeUnprefetchedSegments(outDir: string): number {
  const prefetching = new Map<string, string>();
  const segments: string[] = [];
  let unprefetched = 0;
  walk(outDir, (file) => {
    if (!file.endsWith('.txt')) return;
    const relative = path.relative(outDir, file).split(path.sep).join('/');
    if (path.basename(file).startsWith(SEGMENT_PREFIX)) {
      if (isUnprefetched(relative)) segments.push(file);
      return;
    }
    // A page's payload is beside its HTML; any other .txt (robots.txt, llms.txt) is a public file.
    if (!fs.existsSync(`${file.slice(0, -'.txt'.length)}.html`)) return;
    for (const link of payloadLinks(fs.readFileSync(file))) {
      if (!isUnprefetched(link.href)) continue;
      if (link.prefetch) prefetching.set(link.href, relative);
      else unprefetched += 1;
    }
  });
  if (prefetching.size) {
    const examples = [...prefetching].slice(0, 5).map(([href, page]) => `${href} in ${page}`);
    fail(`${prefetching.size} page(s) of ${UNPREFETCHED_SECTIONS.join(' and ')} are linked without prefetch={false}, so the browser would ask for segment files this build removes: ${examples.join(', ')}. Add prefetch={false} to the <Link>`);
  }
  // Every page links to these sections, so finding no link means the payload format changed and nothing was checked.
  if (segments.length && !unprefetched) fail('no link to an archive or source page was found in any RSC payload; payloadLinks in scripts/build-cloudflare.ts no longer reads what Next.js writes');
  for (const file of segments) fs.rmSync(file);
  // The directory of a page with no page below it held only its segments. Wrangler reads every directory it is given.
  for (const dir of new Set(segments.map((file) => path.dirname(file)))) if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
  return segments.length;
}

/**
 * With `staticPages` on, a page's Link to its Markdown comes from a few `_headers` patterns and not from the Worker, which looked at the
 * page. So every page of the export is checked against them: a page must name its Markdown where that file exists, and nothing else may name any.
 */
export function pageHeaderProblems(outDir: string, headers: string): string[] {
  const headersOf = headerRules(headers);
  const problems: string[] = [];
  const markdownIn = (link: string | undefined) => /<([^>]+)>; rel="alternate"; type="text\/markdown"/.exec(link ?? '')?.[1] ?? null;
  walk(outDir, (file) => {
    if (!file.endsWith('.html')) {
      const address = `/${path.relative(outDir, file).split(path.sep).join('/')}`;
      const named = markdownIn(headersOf(address).get('link'));
      if (named) problems.push(`${address} is not a page, and its Link header would name ${named}`);
      return;
    }
    const page = `/${path.relative(outDir, file).split(path.sep).join('/').slice(0, -'.html'.length)}`;
    const address = page === '/index' ? '/' : page;
    const markdown = address === '/' ? HOME_MARKDOWN_PATH : `${address}.md`;
    const named = markdownIn(headersOf(address).get('link'));
    const exists = fs.existsSync(path.join(outDir, markdown));
    if (named !== (exists ? markdown : null)) problems.push(`${address}: its Link header would name ${named ?? 'no Markdown'}, and ${markdown} ${exists ? 'exists' : 'does not exist'}`);
  });
  return problems;
}

export function inspectUpload(id: string, assets: ReturnType<typeof assetsOf>) {
  let files = 0;
  const oversize: NonNullable<ReturnType<typeof fileSizeCheck>>[] = [];
  if (assets) walkAssets(assets.dir, (file, size) => {
    files += 1;
    const check = fileSizeCheck(`${id}: ${file}`, size);
    if (check) oversize.push(check);
  }, assets.without);
  return { files, oversize };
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
  const on = switches();
  const headers = headersFile(on);
  const workers = buildDeployments(on);
  const routes = workerRoutes(aliases, on);
  const agents = agentData(g.sources.values());
  // Each language's index, by its place in public/ and in the export: pagefind, hi/pagefind.
  const indexes = LOCALE_CODES.map((locale) => path.join(...pagefindDirectory(locale).split('/').filter(Boolean)));
  for (const index of indexes) if (!fs.existsSync(path.join(ROOT, 'public', index, 'pagefind.js'))) fail(`public/${index} has no search index: scripts/build-search.ts must run before this script`);

  // 1. The search index, built after the export copied public/.
  for (const index of indexes) {
    fs.rmSync(path.join(OUT_DIR, index), { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'public', index), path.join(OUT_DIR, index), { recursive: true });
  }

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
  const unprefetched = removeUnprefetchedSegments(OUT_DIR);
  const buildId = stampBuildId(OUT_DIR);

  for (const file of ['index.html', 'index.txt', '404.html', ...LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE).map((l) => `${l}.html`)]) {
    if (!fs.existsSync(path.join(OUT_DIR, file))) fail(`out/${file} is missing from the export`);
  }

  // 4. Routing.
  fs.writeFileSync(path.join(OUT_DIR, '_redirects'), redirects);
  fs.writeFileSync(path.join(OUT_DIR, '_headers'), headers);
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.writeFileSync(path.join(BUILD_DIR, 'routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
  fs.writeFileSync(path.join(BUILD_DIR, 'mcp.json'), `${JSON.stringify(agents)}\n`);

  for (const { file, config } of workers) fs.writeFileSync(path.join(BUILD_DIR, file), `${JSON.stringify(config, null, 2)}\n`);
  if (on.staticPages) {
    const wrong = pageHeaderProblems(OUT_DIR, headers);
    if (wrong.length) fail(`${wrong.length} page(s) would not name their Markdown correctly (pageHeaderRules in src/lib/hosting/cloudflare.ts): ${wrong.slice(0, 5).join('; ')}`);
  }

  // The Workers beside the site's, each with the files it serves (scripts/cloudflare-assets.ts).
  writeAssetsIgnore(OUT_DIR, on.languageWorkers);
  layOutAgentAssets(OUT_DIR, BUILD_DIR, on.agentsWorker);
  for (const locale of on.languageWorkers) layOutLanguageAssets(OUT_DIR, BUILD_DIR, locale);

  // 5. Limits: on a file, and on the files of each Worker.
  let files = 0;
  let bytes = 0;
  let largest = { file: '', size: 0 };
  const kinds = new Map<string, number>();
  const oversize: NonNullable<ReturnType<typeof fileSizeCheck>>[] = [];
  walkAssets(OUT_DIR, (file, size) => {
    const name = path.basename(file);
    files += 1;
    bytes += size;
    if (size > largest.size) largest = { file, size };
    const kind = name.startsWith('__next.') ? 'segment .txt' : path.extname(name) || name;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  });
  const counted = workers.map(({ id, file }) => {
    const upload = inspectUpload(id, assetsOf(id, on));
    oversize.push(...upload.oversize);
    return { id, config: file, files: upload.files };
  });
  for (const { level, message } of oversize) {
    console.log(`build-cloudflare: ${level}: ${message}`);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::${level} title=Cloudflare static asset size::${message}`);
  }
  const tooLarge = oversize.filter((check) => check.level === 'error');
  if (tooLarge.length) fail(tooLarge.map((check) => check.message).join(' '));
  const overBudget: string[] = [];
  for (const { id, files: own } of counted) {
    if (!assetsOf(id, on)) continue;
    const { level, message } = fileCountCheck(own);
    const line = counted.length > 1 ? `${id}: ${message}` : message;
    console.log(`build-cloudflare: ${line}`);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::${level === 'ok' ? 'notice' : level} title=Cloudflare static asset files::${line}`);
    if (level === 'error') overBudget.push(line);
  }
  if (overBudget.length) fail(overBudget.join(' '));

  // 6. Indexing: what the sitemaps, canonical URLs and hreflang of the export say together.
  const indexing = verifyExport();
  for (const line of reportLines(indexing)) console.log(line);
  if (indexing.problems.length) fail(`the export has ${indexing.problems.length} indexing problem(s), listed above (src/lib/seo/verify.ts says what each rule is for)`);

  // 7. Click depth: how far each indexable record is from the home pages over static links.
  const depth = checkClickDepth();
  for (const line of depth.lines) console.log(line);
  if (depth.problems.length) fail(`${depth.problems.length} page(s) deeper than ${MAX_RECORD_DEPTH} clicks from a home page, listed above`);

  // 8. Page weight: what each page costs a phone to download, unpack and lay out. Only reported on a build that is not for
  // deployment: the end-to-end fixtures add persons to the epic trees, which are held to their real size.
  const weight = checkPageWeight();
  for (const line of weight.lines) console.log(line);
  if (weight.problems.length && deploymentHost() === 'Cloudflare') fail(`${weight.problems.length} page(s) over the weight budget, listed above (src/lib/hosting/page-weight.ts)`);

  // 9. The stamp.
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
    switches: switchedOn(on),
    workers: counted,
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
      `${unrequested} unrequested ${FULL_PAGE_SEGMENT} and ${unprefetched} unprefetched segment files removed; build id ${buildId.id}; ${rules} redirects; switched on: ${stamp.switches.join(', ') || 'nothing'}; ${stamp.deployable ? 'deployable' : `not deployable (${reason})`}; ${((performance.now() - started) / 1000).toFixed(1)} s`,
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
