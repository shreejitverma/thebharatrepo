/**
 * The Cloudflare deployment's routing, generated from the same sources next.config.ts routes Vercel from, so the
 * two hosts cannot drift: the `_redirects` and `_headers` files of the static assets, the data the Worker reads
 * (./worker.ts), and the paths the Worker must see before the asset layer (`run_worker_first` in wrangler.jsonc).
 *
 * Build-time only. scripts/build-cloudflare.ts writes the files; docs/deploy/cloudflare.md explains the design.
 *
 * Limits (https://developers.cloudflare.com/workers/platform/limits/#static-assets, read 2026-12-06), enforced
 * here so a build fails rather than deploy a file Cloudflare would silently truncate:
 *   _redirects   2,000 static and 100 dynamic rules, 1,000 characters each
 *   _headers     100 rules, 2,000 characters a line
 *   run_worker_first   100 entries
 *   files        100,000 per Worker version on Workers Paid (20,000 on Free), 25 MiB each
 */

import { DEFAULT_LOCALE, LOCALE_CODES, localePath } from '../../i18n/locales';
import { WORKER_ENDPOINTS } from '../agents/endpoints';
import { ACCEPTS_MARKDOWN, MARKDOWN_PAGE_PATTERNS, discoveryHeaders, homeMarkdownRewrite } from '../agents/negotiation';
import { contentSignalValue } from '../agents/robots';
import { entityHref, sourceHref } from '../content/hrefs';
import { SITE_URL } from '../content/site-url';
import { sourceIdentifiers } from '../content/verification';
import type { Source } from '../content/schema';
import type { AgentData } from '../mcp/worker';
import type { IdentifierKind } from '../mcp/archive';
import { switches, type Switches } from './switches';
import type { NegotiatedPage, WorkerRoutes } from './worker';
import { markdownSections } from './zone-rules';

export const LIMITS = {
  staticRedirects: 2000,
  dynamicRedirects: 100,
  redirectCharacters: 1000,
  headerRules: 100,
  headerLineCharacters: 2000,
  workerFirstEntries: 100,
  files: 100_000,
  fileBytes: 25 * 1024 * 1024,
} as const;

/**
 * The share of LIMITS.files a build may use. Above it the build fails, in the pull request's production-export job
 * and again in the deploy job before anything is uploaded, so growing content is stopped in review while the live
 * site keeps serving the previous version, instead of a deploy failing at Cloudflare's hard limit. Above
 * FILE_WARNING_SHARE the build passes and says how much room is left. docs/deploy/cloudflare.md, "File count and limits".
 */
export const FILE_BUDGET_SHARE = 0.9;
export const FILE_WARNING_SHARE = 0.8;

export interface FileCountCheck {
  level: 'ok' | 'warning' | 'error';
  /** One line for the build log, with the count, the budget and the limit. */
  message: string;
}

/** How a static export of `files` files stands against the file budget and Cloudflare's limit. */
export function fileCountCheck(files: number): FileCountCheck {
  const budget = Math.floor(LIMITS.files * FILE_BUDGET_SHARE);
  const percent = `${((files / LIMITS.files) * 100).toFixed(1)}%`;
  const count = `${files.toLocaleString('en-US')} static asset files, ${percent} of the ${LIMITS.files.toLocaleString('en-US')} Cloudflare allows per Worker version on Workers Paid`;
  if (files > budget) {
    return {
      level: 'error',
      message:
        `${count}: over the build's budget of ${budget.toLocaleString('en-US')} (${FILE_BUDGET_SHARE * 100}%). ` +
        `Nothing is deployed from this build, so production keeps its current version. Reduce the file count before adding content ` +
        `(docs/deploy/cloudflare.md, "File count and limits", lists what to trim).`,
    };
  }
  const room = `${(budget - files).toLocaleString('en-US')} below the ${FILE_BUDGET_SHARE * 100}% budget at which the build fails`;
  if (files > LIMITS.files * FILE_WARNING_SHARE) {
    return { level: 'warning', message: `${count}, ${room}. Plan a reduction now (docs/deploy/cloudflare.md, "File count and limits").` };
  }
  return { level: 'ok', message: `${count}, ${room}.` };
}

/** Above this share of LIMITS.fileBytes a file is named in a warning; above the limit itself the build fails. */
export const FILE_SIZE_WARNING_SHARE = 0.8;

/**
 * How one static asset stands against Cloudflare's limit on a file: null while it is within 80% of it. `file` is its
 * path in the site, such as data/archive.json.
 */
export function fileSizeCheck(file: string, bytes: number): { level: 'warning' | 'error'; message: string } | null {
  if (bytes <= LIMITS.fileBytes * FILE_SIZE_WARNING_SHARE) return null;
  const mib = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MiB`;
  const size = `${file} is ${mib(bytes)}, ${((bytes / LIMITS.fileBytes) * 100).toFixed(1)}% of the ${mib(LIMITS.fileBytes)} Cloudflare allows a file`;
  if (bytes > LIMITS.fileBytes) return { level: 'error', message: `${size}: it cannot be deployed. Split it (docs/deploy/cloudflare.md, "File count and limits").` };
  return { level: 'warning', message: `${size}. Plan a split now (docs/deploy/cloudflare.md, "File count and limits").` };
}

/** Sent with every response. Vercel adds both to everything it serves, so the open data stays readable cross-origin. */
export const SITE_HEADERS: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=63072000',
  'Access-Control-Allow-Origin': '*',
};

/**
 * The Worker's own addresses, <name>.<account>.workers.dev and each preview version's <alias>-<name>.<account>.workers.dev,
 * serve a copy of the site. Search engines are told not to index it.
 */
export const WORKERS_DEV_SUFFIX = '.workers.dev';
const WORKERS_DEV_HOSTS = `https://:worker.:account${WORKERS_DEV_SUFFIX}/*`;

export const IMMUTABLE = 'public, max-age=31536000, immutable';

/**
 * Directories whose files never change under one URL: Pagefind names its index, filter and fragment chunks by
 * content hash, and fonts sit in a versioned directory (public/fonts/v1) and are never edited in place. A segment
 * starting with ":" stands for any one directory name. next.config.ts builds its header rules from this list too.
 */
export const IMMUTABLE_DIRECTORIES: readonly string[] = [...['/pagefind', '/:lang/pagefind'].flatMap((dir) => [`${dir}/fragment`, `${dir}/index`, `${dir}/filter`]), '/fonts/:version'];

/** Next.js serves its own hashed build output as immutable without being told; a static host has to be told. */
const NEXT_STATIC = '/_next/static';

/** The 404 page as the export writes it (out/404.html). The Worker serves it, with status 404, for every address that matches no file. */
export const NOT_FOUND_PAGE = '/404';

/**
 * Pagefind's index files have extensions no host knows, and Cloudflare sends a file of unknown type with no
 * Content-Type at all. They are binary; say so, as Vercel does.
 */
export const BINARY_FILES: readonly string[] = ['/pagefind', '/:lang/pagefind'].flatMap((dir) => [`${dir}/*.pf_meta`, `${dir}/*.pagefind`, `${dir}/fragment/*.pf_fragment`, `${dir}/index/*.pf_index`, `${dir}/filter/*.pf_filter`]);

export interface Aliases {
  /** Entity id of a merged entity to the id of the survivor (ContentGraph.aliases). */
  entities: ReadonlyMap<string, string>;
  /** Former source id to its current id (ContentGraph.sourceAliases). */
  sources: ReadonlyMap<string, string>;
}

function sorted(map: ReadonlyMap<string, string>): [string, string][] {
  return [...map].sort(([a], [b]) => a.localeCompare(b));
}

/** Old page path to new page path, in the default language, for merged entities and renamed sources. */
export function aliasPagePaths({ entities, sources }: Aliases): [string, string][] {
  return [
    ...sorted(entities).map(([from, to]) => [entityHref(from), entityHref(to)] as [string, string]),
    ...sorted(sources).map(([from, to]) => [sourceHref(from), sourceHref(to)] as [string, string]),
  ];
}

/**
 * One regular expression source for MARKDOWN_PAGE_PATTERNS, which are written for path-to-regexp:
 * "/sources/:slug([a-z0-9-]+)" becomes "/sources/[a-z0-9-]+". Every parameter there carries its own pattern.
 */
export function markdownPagesPattern(patterns: readonly string[] = MARKDOWN_PAGE_PATTERNS): string {
  return patterns
    .map((p) => {
      const source = p.replace(/:[A-Za-z]\w*\(([^()]*)\)/g, '($1)');
      if (/[:*?]/.test(source)) throw new Error(`Markdown page pattern ${p} has a parameter without a pattern of its own, which cannot be turned into a regular expression`);
      return source;
    })
    .join('|');
}

/**
 * The agent discovery rules of next.config.ts (discoveryHeaders and homeMarkdownRewrite in
 * src/lib/agents/negotiation.ts), split by who applies each on Cloudflare:
 *
 * - a rule that depends on the Accept header belongs to a page negotiated at one exact path, which the Worker serves:
 *   its Markdown file comes from the rewrite, the `has` rule gives the Markdown's headers and the `missing` rule the
 *   HTML page's;
 * - a rule with no condition is a file the asset layer serves, so it becomes a `_headers` rule. A header that every
 *   file already gets (SITE_HEADERS) is left out, because `_headers` would join the two values into one.
 *
 * It throws on a rule of any other shape, so a rule added to next.config.ts cannot be silently missing here.
 */
export function discoveryRouting(): { negotiated: Record<string, NegotiatedPage>; files: [string, Record<string, string>][] } {
  const rewrites = [homeMarkdownRewrite()];
  const negotiated: Record<string, { markdown: string; markdownHeaders: Record<string, string>; pageHeaders: Record<string, string> }> = {};
  const files: [string, Record<string, string>][] = [];
  const record = (headers: readonly { key: string; value: string }[]) => Object.fromEntries(headers.map((h) => [h.key, h.value]));
  for (const rule of discoveryHeaders()) {
    if (/[:*(]/.test(rule.source)) throw new Error(`discovery header rule ${rule.source} is a pattern; the Cloudflare routing only takes exact paths`);
    const has = 'has' in rule ? rule.has : undefined;
    const missing = 'missing' in rule ? rule.missing : undefined;
    const condition = has ?? missing;
    if (!condition) {
      files.push([rule.source, Object.fromEntries(Object.entries(record(rule.headers)).filter(([name, value]) => SITE_HEADERS[name] !== value))]);
      continue;
    }
    const rewrite = rewrites.find((r) => r.source === rule.source);
    if ((has && missing) || condition.length !== 1 || condition[0] !== ACCEPTS_MARKDOWN || !rewrite) {
      throw new Error(`discovery header rule for ${rule.source} has a condition the Cloudflare Worker does not implement`);
    }
    const page = (negotiated[rule.source] ??= { markdown: rewrite.destination, markdownHeaders: {}, pageHeaders: {} });
    Object.assign(has ? page.markdownHeaders : page.pageHeaders, record(rule.headers));
  }
  for (const rewrite of rewrites) {
    if (rewrite.has.length !== 1 || rewrite.has[0] !== ACCEPTS_MARKDOWN) throw new Error(`the rewrite of ${rewrite.source} has a condition the Cloudflare Worker does not implement`);
    negotiated[rewrite.source] ??= { markdown: rewrite.destination, markdownHeaders: {}, pageHeaders: {} };
  }
  return { negotiated, files };
}

export function workerRoutes(aliases: Aliases): WorkerRoutes {
  return {
    markdownPages: markdownPagesPattern(),
    negotiated: discoveryRouting().negotiated,
    kaalchakraPaths: LOCALE_CODES.map((locale) => localePath(locale, '/kaalchakra')),
    kaalchakraAliases: Object.fromEntries(sorted(aliases.entities)),
    pathRedirects: Object.fromEntries(aliasPagePaths(aliases)),
    notFoundPage: NOT_FOUND_PAGE,
    siteUrl: SITE_URL,
    contentSignal: contentSignalValue(),
    headers: SITE_HEADERS,
    noindexHostSuffix: WORKERS_DEV_SUFFIX,
  };
}

/**
 * Data the Worker's agent endpoints (src/lib/mcp/worker.ts) need that the open data export does not hold: which
 * identifiers of each source passed the verification gate (content/verification.json), so `get_source` links only
 * those, as the source pages do. Sources with no verified identifier are left out.
 */
export function agentData(sources: Iterable<Source>): AgentData {
  const verifiedIdentifiers: Record<string, IdentifierKind[]> = {};
  for (const s of sources) {
    const kinds = sourceIdentifiers(s).filter((i) => i.href).map((i) => i.kind);
    if (kinds.length) verifiedIdentifiers[s.id] = kinds;
  }
  return { verifiedIdentifiers };
}

/**
 * The paths the Worker runs for before the asset layer, for `assets.run_worker_first` in wrangler.jsonc. A static
 * file cannot be generated from here (Wrangler reads its configuration as it is), so src/lib/hosting/cloudflare.test.ts
 * fails when the two differ.
 *
 * - The home page, which is served as Markdown to a request that asks for it (discoveryRouting).
 * - The Kaalchakra page in every language, for the deep links of merged entities.
 * - Every first path segment of an English page with a Markdown rendition, for content negotiation and the old
 *   pages of merged records. "/*" matches any depth below it.
 * - The 404 page's own address, which the asset layer would serve with status 200.
 * - The agent endpoints the Worker answers in code (WORKER_ENDPOINTS: the MCP server, Search for Agents). No file
 *   exists there, so they would reach the Worker anyway; listing them keeps POST and OPTIONS away from the asset layer.
 * - Not the React Server Component payloads beside each page (".txt", fetched on every in-site navigation and
 *   prefetch): they need nothing from the Worker.
 *
 * With `staticPages` on, only the last two kinds are left (the 404 page's address and the endpoints): the zone's rewrite
 * rules answer a request for Markdown (./zone-rules.ts), `_headers` carries the Link headers (pageHeaderRules), `_redirects` the old
 * pages, and the Kaalchakra resolves the id of a merged entity in the browser (src/components/kaalchakra/urlState.ts).
 */
export function workerFirstPatterns({ staticPages }: Pick<Switches, 'staticPages'> = switches()): string[] {
  const pages = staticPages
    ? []
    : [...Object.keys(discoveryRouting().negotiated), ...LOCALE_CODES.map((locale) => localePath(locale, '/kaalchakra')), ...markdownSections().map((segment) => `/${segment}/*`)];
  // "!/*.txt" only takes paths out of the page patterns; with none of those it would have nothing to do.
  const patterns = [...pages, NOT_FOUND_PAGE, ...WORKER_ENDPOINTS, ...(pages.length ? ['!/*.txt'] : [])];
  if (patterns.length > LIMITS.workerFirstEntries) throw new Error(`run_worker_first would have ${patterns.length} entries; Cloudflare allows ${LIMITS.workerFirstEntries}`);
  return patterns;
}

const PERMANENT = 308;

/**
 * The `_redirects` file: the redirects next.config.ts gives Vercel, less the ones that depend on the query string
 * (the Worker's). Static rules first, as Cloudflare requires. Cloudflare keeps the request's query string.
 *
 * Left out on purpose: thebharatrepo.com to www.thebharatrepo.com is a redirect between hosts, which this file
 * cannot express; it is a Cloudflare zone rule (docs/deploy/cloudflare.md).
 */
export function redirectsFile(aliases: Aliases): string {
  const pages = aliasPagePaths(aliases);
  const statics = [
    ...LOCALE_CODES.flatMap((locale) => pages.map(([from, to]) => [localePath(locale, from), localePath(locale, to)])),
    // The default language has one public URL per page, the unprefixed one; its internal /en form redirects there.
    [`/${DEFAULT_LOCALE}`, '/'],
  ];
  const dynamics = [
    // A trailing slash redirects to the path without it, whether or not the path exists, as Next.js does. Left to
    // itself the asset layer answers 307, and only for a page that exists.
    ['/*/', '/:splat'],
    [`/${DEFAULT_LOCALE}/*`, '/:splat'],
  ];
  if (statics.length > LIMITS.staticRedirects || dynamics.length > LIMITS.dynamicRedirects) {
    throw new Error(
      `_redirects would hold ${statics.length} static and ${dynamics.length} dynamic rules; Cloudflare allows ${LIMITS.staticRedirects} and ${LIMITS.dynamicRedirects}. ` +
        'Move the alias redirects into the Worker (pathRedirects in src/lib/hosting/worker.ts already holds the English ones) or into Bulk Redirects.',
    );
  }
  const lines = [...statics, ...dynamics].map(([from, to]) => `${from} ${to} ${PERMANENT}`);
  const long = lines.find((l) => l.length > LIMITS.redirectCharacters);
  if (long) throw new Error(`_redirects rule is longer than ${LIMITS.redirectCharacters} characters: ${long.slice(0, 120)}...`);
  const seen = new Set<string>();
  for (const [from] of [...statics, ...dynamics]) {
    if (/[\s#]/.test(from) || seen.has(from)) throw new Error(`_redirects source ${JSON.stringify(from)} is repeated or cannot be written in the file`);
    seen.add(from);
  }
  return [
    '# Generated by scripts/build-cloudflare.ts from src/lib/hosting/cloudflare.ts. Do not edit.',
    `# ${statics.length} static rules (limit ${LIMITS.staticRedirects}), ${dynamics.length} dynamic (limit ${LIMITS.dynamicRedirects}).`,
    ...lines,
    '',
  ].join('\n');
}

/** The attribute of a Link header that names a page's Markdown. */
const markdownLink = (page: string) => `<${page}.md>; rel="alternate"; type="text/markdown"`;

/**
 * The `_headers` rules that give a page served as a static asset what the Worker gives it otherwise: its Link to its Markdown, the
 * home page's Link to the discovery files, `Vary: Accept` on every address that has a Markdown answer, and the headers
 * of the .md files. Cloudflare applies every rule that matches, in the byte order of their patterns, so the rule for
 * "/learn/:slug.md" runs after the one for "/learn/:slug", which matches the file too, and first takes back what that one set ("! Link").
 * A page whose address looks like a content page but has no Markdown must be taken back as well: see NO_MARKDOWN. The
 * build checks the result against the files (assertPageHeaders in scripts/build-cloudflare.ts).
 */
export function pageHeaderRules(): [string, string[]][] {
  const line = (headers: Readonly<Record<string, string>>) => Object.entries(headers).map(([name, value]) => `${name}: ${value}`);
  const takeBack = ['! Link', '! Vary'];
  const rules: [string, string[]][] = Object.entries(discoveryRouting().negotiated).map(([page, { pageHeaders }]) => [page, line({ ...pageHeaders, Vary: 'Accept' })]);
  for (const section of markdownSections()) {
    const page = section === 'archive' ? '/archive/:type/:slug' : `/${section}/:slug`;
    rules.push(
      [page, line({ Link: markdownLink(page), Vary: 'Accept' })],
      [`${page}.md`, [...takeBack, ...line({ 'Content-Type': 'text/markdown; charset=utf-8', Link: `<${SITE_URL}${page}>; rel="canonical"`, 'Content-Signal': contentSignalValue(), Vary: 'Accept' })]],
      [`${page}.txt`, takeBack],
    );
  }
  for (const pages of NO_MARKDOWN) rules.push([pages, takeBack]);
  return rules;
}

/** Listing pages at addresses shaped like a content page's. */
const NO_MARKDOWN: readonly string[] = ['/archive/by-kind/:kind'];

/**
 * The `_headers` file, for the responses the asset layer serves on its own. The Worker sets the headers of the
 * responses it handles, where these rules do not apply: the Markdown renditions, the English content pages and the home
 * page, unless `staticPages` is on, when those are static assets too and their rules are here (pageHeaderRules). The agent
 * discovery files (the home page's Markdown, auth.md, the API catalog) are plain files, so their headers are always here.
 */
export function headersFile({ staticPages }: Pick<Switches, 'staticPages'> = switches()): string {
  const rules: [string, string[]][] = [
    ...(
      [
        ['/*', SITE_HEADERS],
        [WORKERS_DEV_HOSTS, { 'X-Robots-Tag': 'noindex' }],
        ...[NEXT_STATIC, ...IMMUTABLE_DIRECTORIES].map((dir) => [`${dir}/*`, { 'Cache-Control': IMMUTABLE }] as [string, Record<string, string>]),
        ...BINARY_FILES.map((files) => [files, { 'Content-Type': 'application/octet-stream' }] as [string, Record<string, string>]),
        ...discoveryRouting().files,
      ] as [string, Record<string, string>][]
    ).map(([path, headers]): [string, string[]] => [path, Object.entries(headers).map(([name, value]) => `${name}: ${value}`)]),
    ...(staticPages ? pageHeaderRules() : []),
  ];
  if (rules.length > LIMITS.headerRules) throw new Error(`_headers would hold ${rules.length} rules; Cloudflare allows ${LIMITS.headerRules}`);
  const lines = ['# Generated by scripts/build-cloudflare.ts from src/lib/hosting/cloudflare.ts. Do not edit.'];
  for (const [path, headers] of rules) lines.push(path, ...headers.map((header) => `  ${header}`));
  const long = lines.find((l) => l.length > LIMITS.headerLineCharacters);
  if (long) throw new Error(`_headers line is longer than ${LIMITS.headerLineCharacters} characters: ${long.slice(0, 120)}...`);
  return `${lines.join('\n')}\n`;
}

/**
 * The Wrangler configuration a build is served and deployed with: wrangler.jsonc, which is the configuration with every switch off, with
 * what the switches of this build change. Written to build/cloudflare/wrangler.json, so its paths are made relative
 * to that directory.
 */
export function wranglerConfig(base: WranglerConfig, on: Switches = switches()): WranglerConfig {
  const fromBuild = (file: string) => `../../${file.replace(/^\.\//, '')}`;
  return {
    ...base,
    $schema: fromBuild(base.$schema),
    main: fromBuild(base.main),
    assets: { ...base.assets, directory: fromBuild(base.assets.directory), run_worker_first: workerFirstPatterns(on) },
  };
}

/** The fields of a Wrangler configuration this repository reads or changes; the rest are passed on as they are. */
export interface WranglerConfig {
  $schema: string;
  name: string;
  main: string;
  assets: { directory: string; binding: string; html_handling: string; not_found_handling?: string; run_worker_first: string[] };
  [field: string]: unknown;
}

/** A .jsonc file whose comments are whole lines, as wrangler.jsonc's are; no value in it starts a line with "//". */
export function parseJsonc(text: string): unknown {
  return JSON.parse(
    text
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n'),
  );
}
