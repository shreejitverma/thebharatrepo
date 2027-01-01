/**
 * Compares what two servers of the same build answer, URL by URL: the status, the redirect target, the content
 * type, the Link, Content-Signal and immutable Cache-Control headers, and the body (byte for byte for files; the
 * language, title, canonical link and h1 for pages, whose script names differ between builds).
 *
 * It was written for the move from Vercel to Cloudflare (docs/deploy/cloudflare.md): `next start` is the reference and
 * the Cloudflare build must answer the same, except for the differences listed in DOCUMENTED below, each with its
 * reason. Any other difference fails the run.
 *
 *   npm run build:cloudflare:e2e && npm run build:e2e        (the export first: both builds share .next)
 *   npx next start -p 4717 &  npx tsx scripts/cloudflare-serve.ts --port 8787 &
 *   CONTENT_ROOTS=content:e2e/fixtures/content npx tsx scripts/compare-hosts.ts http://localhost:4717 http://localhost:8787
 *
 * The same command checks a deployed Worker, before a hostname is attached to it: pass its workers.dev URL as the
 * second address.
 *
 * The sample is drawn from the content the command loads (CONTENT_ROOTS as the builds had it) with a fixed seed, so
 * two runs ask for the same URLs: every site page in every language, every redirect of a merged or renamed record
 * (path and Kaalchakra deep link, in every language), and a sample of each content kind as a page, as its .md, and
 * negotiated; trailing slashes, the internal /en form, unknown addresses, the open data, the search index, fonts,
 * every Atom feed and Open Graph image, and each server's own scripts and styles. A page is compared by its language,
 * title, description, og:image, feed link, canonical and hreflang links, h1, Markdown link and robots. `--sample <n>` sets the size of each content sample (default 24), and
 * `--wait <seconds>` waits that long for both servers to answer before it starts, for a job that has just started them.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LOCALE, LOCALE_CODES, localePath } from '../src/i18n/locales';
import {
  AGENT_CARD_PATH, AGENT_SKILLS_INDEX_PATH, AI_CATALOG_PATH, ARD_PATH, RESEARCH_SKILL, SEARCH_PATH, SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH, WORKER_ENDPOINTS, agentSkillPath,
} from '../src/lib/agents/endpoints';
import { publicPages, type PageKind } from '../src/lib/agents/pages';
import { E2E_FIXTURE_ROOT, ROOT, loadContentUncached } from '../src/lib/content/load';
import { aliasPagePaths } from '../src/lib/hosting/cloudflare';
import { switches } from '../src/lib/hosting/switches';
import { feedPath, feeds } from '../src/lib/agents/feed';
import { SITEMAP_CHUNK_DIR } from '../src/lib/agents/sitemap';
import { pagefindDirectory } from '../src/lib/search/pagefind';
import { OG_DIR } from '../src/lib/seo/og';

interface Probe {
  /** What the URL is an example of, for the summary. */
  kind: string;
  path: string;
  headers?: Record<string, string>;
}

interface Answer {
  status: number;
  location: string | null;
  contentType: string | null;
  link: string | null;
  contentSignal: string | null;
  vary: string | null;
  immutable: boolean;
  cors: string | null;
  /** A digest of the body of a file, or the identifying parts of a page. */
  body: string;
}

type Field = keyof Answer;

interface Documented {
  id: string;
  reason: string;
  /** True when this difference in `field` between the reference `a` and the candidate `b` is the documented one. */
  matches(field: Field, a: Answer, b: Answer, probe: Probe): boolean;
}

const MARKDOWN_ALTERNATE = /rel="alternate"; type="text\/markdown"/;

/** The differences between `next start` and the Cloudflare build that are known, explained, and accepted. */
/** The static agent discovery files added beside the API catalog (src/lib/agents/discovery.ts). */
const AGENT_FILES = [SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH, AI_CATALOG_PATH, ARD_PATH, AGENT_CARD_PATH, AGENT_SKILLS_INDEX_PATH, agentSkillPath(RESEARCH_SKILL)];

const DOCUMENTED: Documented[] = [
  {
    id: 'worker-endpoint',
    reason:
      'The agent endpoints (src/lib/agents/endpoints.ts: MCP, A2A, Search for Agents, OAuth, the signed bot key directory) are answered by the Cloudflare Worker in code. `next start` and Vercel have no route there and answer 404 (docs/deploy/cloudflare.md, "Agent endpoints before the cutover").',
    matches: (_field, a, b, probe) => probe.kind === 'worker endpoint' && a.status === 404 && b.status !== 404,
  },
  {
    id: 'vary',
    reason:
      'Next.js sets its own Vary (rsc, next-router-...) on pages and none on public files except the Markdown. The Worker sets Vary: Accept on every response that depends on Accept (English content pages and their Markdown), and the asset layer sets none.',
    matches: (field) => field === 'vary',
  },
  {
    id: 'cors',
    reason: 'Access-Control-Allow-Origin: * is added by Vercel, not by `next start`. The Cloudflare build sends it on everything, as Vercel does on files and pages.',
    matches: (field, a, b) => field === 'cors' && a.cors === null && b.cors === '*',
  },
  {
    id: 'charset',
    reason: 'The same media type with a different charset parameter: Cloudflare labels text types (JavaScript, CSS, plain text) utf-8 and leaves JSON and SVG bare; `next start` does the reverse for some. All are UTF-8.',
    matches: (field, a, b) => field === 'contentType' && mediaType(a.contentType) === mediaType(b.contentType),
  },
  {
    id: 'javascript-type',
    reason: 'JavaScript is application/javascript from `next start` and text/javascript from Cloudflare; browsers treat them alike.',
    matches: (field, a, b) => field === 'contentType' && isJavaScript(a.contentType) && isJavaScript(b.contentType),
  },
  {
    id: 'redirect-content-type',
    reason: 'A redirect has no body on Cloudflare and so no content type; `next start` sends the target as text/plain.',
    matches: (field, a, b) => field === 'contentType' && a.status >= 300 && a.status < 400 && a.status === b.status && b.contentType === null,
  },
  {
    id: 'link-on-non-page',
    reason: 'Next.js adds the Link to a Markdown rendition by path pattern, so also on a redirect and on a 404 for a record that does not exist, where no such rendition exists. The Worker adds it only to a page it serves.',
    matches: (field, a, b) => field === 'link' && a.status !== 200 && b.link === null && MARKDOWN_ALTERNATE.test(a.link ?? ''),
  },
  {
    id: 'markdown-headers-on-404',
    reason:
      'Asked for as Markdown, a record with no rendition is the 404 page with status 404 on both. Next.js still labels it by path pattern: the HTML of the 404 page goes out as text/markdown with a canonical Link and Content-Signal. The Worker sends it as the HTML it is, without them.',
    matches: (field, a, b) => ['link', 'contentSignal', 'contentType', 'body'].includes(field) && a.status === 404 && b.status === 404 && mediaType(a.contentType) === 'text/markdown' && mediaType(b.contentType) === 'text/html',
  },
  {
    id: 'type-header-on-404',
    reason:
      'A discovery file that the build did not write (the bot key directory, while no key is published) is the 404 page with status 404 on both. Next.js still applies the header rule of that path, so the HTML goes out labelled with the file\'s media type. Cloudflare sends it as the HTML it is.',
    matches: (field, a, b) => ['contentType', 'body'].includes(field) && a.status === 404 && b.status === 404 && mediaType(a.contentType) !== 'text/html' && mediaType(b.contentType) === 'text/html',
  },
  {
    id: 'icon-type',
    reason: 'favicon.ico is image/x-icon from `next start` and image/vnd.microsoft.icon, its registered name, from Cloudflare and from Vercel today.',
    matches: (field, a, b) => field === 'contentType' && mediaType(a.contentType) === 'image/x-icon' && mediaType(b.contentType) === 'image/vnd.microsoft.icon',
  },
  {
    id: 'rsc-header',
    reason: 'A static export has no server to read the RSC request header: the browser asks for the payload at <page>.txt instead (Next.js does this itself in an export), and the header is ignored.',
    matches: (_field, _a, _b, probe) => probe.kind === 'rsc header',
  },
  // Only for a build with pages as static assets (SITE_SWITCHES=staticPages here as in the build, src/lib/hosting/switches.ts).
  ...(switches().staticPages
    ? [
        {
          id: 'link-on-redirect',
          reason: 'The headers of a static page come from its address (`_headers`), which the asset layer also gives the redirect of an old page, or of a page asked for with .html, at such an address. Browsers ignore it, and the page redirected to names its own Markdown.',
          matches: (field: Field, a: Answer, b: Answer) => field === 'link' && b.status >= 300 && b.status < 400 && a.link === null && MARKDOWN_ALTERNATE.test(b.link ?? ''),
        },
        {
          id: 'kaalchakra-id-in-the-browser',
          reason: 'With pages as static assets no server reads the query string: the page is served, and the Kaalchakra itself resolves the id of a merged entity (src/components/kaalchakra/urlState.ts). The page is the same for every id, and its canonical URL has none.',
          matches: (_field: Field, a: Answer, b: Answer, probe: Probe) => probe.kind === 'kaalchakra alias redirect' && a.status === 308 && b.status === 200,
        },
      ]
    : []),
  {
    id: 'html-extension',
    reason: 'The asset layer redirects <page>.html to <page>; Next.js has no such address and answers 404. Nothing links to the .html form.',
    matches: (field, a, b, probe) => probe.kind === 'html extension' && a.status === 404 && b.status === 307 && (field === 'status' || field === 'location' || field === 'contentType' || field === 'body'),
  },
];

function mediaType(value: string | null): string | null {
  return value === null ? null : value.split(';')[0].trim().toLowerCase();
}

function isJavaScript(value: string | null): boolean {
  return ['application/javascript', 'text/javascript'].includes(mediaType(value) ?? '');
}

/** A small seeded generator (mulberry32), so the sample is the same on every run. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sample<T>(items: readonly T[], n: number, rand: () => number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
}

function buildProbes(size: number): Probe[] {
  const rand = random(20261206);
  const g = loadContentUncached();
  if (g.errors.length) throw new Error(`${g.errors.length} content problem(s); run npm run content:validate`);
  const pages = publicPages(g);
  const probes: Probe[] = [];
  const add = (kind: string, p: string, headers?: Record<string, string>) => probes.push({ kind, path: p, headers });
  const others = LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE);
  const MARKDOWN = { Accept: 'text/markdown, text/html;q=0.8' };

  // Every site page (home, indexes, categories) in every language, plus the pages the sitemap leaves out.
  const sitePages = [...pages.filter((p) => !p.markdown).map((p) => p.path), '/search', '/debates'];
  for (const p of new Set(sitePages)) {
    for (const locale of LOCALE_CODES) add('site page', localePath(locale, p));
    add('trailing slash', p === '/' ? '/hi/' : `${p}/`);
    add('internal /en form', p === '/' ? `/${DEFAULT_LOCALE}` : `/${DEFAULT_LOCALE}${p}`);
  }
  add('internal /en form', `/${DEFAULT_LOCALE}/`);
  add('internal /en form', `/${DEFAULT_LOCALE}/kaalchakra?view=map&id=person.ashoka`);
  add('query string', '/kaalchakra?view=map');
  add('query string', '/hi/kaalchakra?view=list&id=person.ashoka');
  add('query string', '/search?q=Harappa');

  // The home page as Markdown and the agent discovery files (src/lib/agents/discovery.ts).
  for (const accept of ['text/markdown', 'text/markdown, text/html;q=0.8', 'text/html;q=0.9, text/markdown;q=0.5']) add('home markdown negotiated', '/', { Accept: accept });
  add('home markdown negotiated', '/?from=compare', MARKDOWN);
  add('home page for a browser', '/', { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' });
  for (const p of ['/home.md', '/auth.md', '/.well-known/api-catalog', ...AGENT_FILES]) {
    add('agent discovery file', p);
    add('agent discovery file', p, MARKDOWN);
  }
  // The endpoints the Worker answers in code: 404 from `next start` (and from Vercel), answered on Cloudflare.
  for (const p of WORKER_ENDPOINTS) add('worker endpoint', p);
  add('worker endpoint', `${SEARCH_PATH}?q=ashoka`);
  for (const locale of others) {
    add(`markdown never negotiated (${locale})`, localePath(locale, '/'), MARKDOWN);
    for (const p of ['/home.md', '/auth.md', '/.well-known/api-catalog']) add('not found', `/${locale}${p}`);
  }
  add('not found', '/.well-known/no-such-file');

  // A sample of each content kind: the page in every language, its Markdown, and the page negotiated.
  const kinds: PageKind[] = ['entity', 'article', 'source', 'learning', 'debate'];
  for (const kind of kinds) {
    for (const page of sample(pages.filter((p) => p.kind === kind), size, rand)) {
      add(`${kind} page`, page.path);
      for (const locale of others) add(`${kind} page (${locale})`, localePath(locale, page.path));
      add('markdown file', `${page.path}.md`);
      add('markdown negotiated', page.path, MARKDOWN);
      for (const locale of others) add(`markdown never negotiated (${locale})`, localePath(locale, page.path), MARKDOWN);
    }
  }
  for (const page of sample(pages.filter((p) => p.markdown), size, rand)) {
    add('trailing slash', `${page.path}/`);
    add('internal /en form', `/${DEFAULT_LOCALE}${page.path}`);
    add('html extension', `${page.path}.html`);
    add('rsc header', page.path, { RSC: '1' });
    for (const locale of others) add('markdown file in another language', `${localePath(locale, page.path)}.md`);
  }
  for (const p of g.learningPaths) add('printable pack', `/learn/${p.id.replace(/^learn\./, '')}/print`);

  // Every redirect of a merged entity or renamed source: its page and its Kaalchakra deep link, in every language.
  for (const [from] of aliasPagePaths({ entities: g.aliases, sources: g.sourceAliases })) {
    for (const locale of LOCALE_CODES) add('alias redirect', localePath(locale, from));
    add('alias redirect', `${from}?from=compare`);
    add('alias redirect', from, MARKDOWN);
  }
  for (const from of g.aliases.keys()) {
    for (const locale of LOCALE_CODES) add('kaalchakra alias redirect', `${localePath(locale, '/kaalchakra')}?view=list&id=${encodeURIComponent(from)}`);
  }

  // Addresses that do not exist.
  const fixtureDebates = listFiles(path.join(E2E_FIXTURE_ROOT, 'debates')).map((f) => `/debates/${f.replace(/\.yaml$/, '')}`);
  for (const p of ['/no-such-page', '/hi/no-such-page', '/xx/history', '/archive/person/no-such-person', '/hi/archive/person/no-such-person', '/sources/no-such-source', '/music/no-such-article', '/learn/no-such-path', '/debates/no-such-debate', '/data/no-such.json', '/pagefind/fragment/no-such.pf_fragment', '/_next/static/no-such.js', '/no-such-page/', '/hi/no-such-page/', '/archive', '/archive/person', '/404', '/_not-found', ...fixtureDebates]) {
    add('not found', p);
  }
  for (const p of ['/archive/person/no-such-person', '/debates/no-such-debate', ...fixtureDebates]) {
    add('not found', `${p}.md`);
    add('not found', p, MARKDOWN);
  }

  // Files: crawler files, the open data, the search index, fonts.
  for (const p of ['/robots.txt', '/llms.txt', '/sitemap.xml', '/favicon.ico', '/icon.svg']) add('crawler and site file', p);
  // The children of the sitemap index, as scripts/build-agent-files.ts wrote them.
  for (const f of listFiles(path.join(ROOT, 'public', SITEMAP_CHUNK_DIR))) add('crawler and site file', `/${SITEMAP_CHUNK_DIR}/${f}`);
  // Every Atom feed (src/lib/agents/feed.ts), and the Open Graph images: every one that is not an entity kind's, and those.
  for (const f of feeds(g)) add('atom feed', feedPath(f.locale, f.category));
  for (const locale of others) add('not found', `/${locale}/no-such-category/feed.xml`);
  const og = path.join(ROOT, 'public', OG_DIR);
  const ogFiles = (dir: string): string[] =>
    fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? ogFiles(path.join(dir, e.name)) : [path.join(dir, e.name)])) : [];
  for (const f of ogFiles(og)) add('open graph image', `/${OG_DIR}/${path.relative(og, f).split(path.sep).join('/')}`);
  const data = path.join(ROOT, 'public', 'data');
  for (const f of listFiles(data)) add('open data', `/data/${f}`);
  for (const f of sample(listFiles(path.join(data, 'kaalchakra')), size, rand)) add('kaalchakra data', `/data/kaalchakra/${f}`);
  for (const locale of others) {
    const own = path.join(ROOT, 'public', locale, 'data');
    for (const f of listFiles(own)) add('kaalchakra data', `/${locale}/data/${f}`);
    for (const f of sample(listFiles(path.join(own, 'kaalchakra')), size, rand)) add('kaalchakra data', `/${locale}/data/kaalchakra/${f}`);
  }
  for (const locale of LOCALE_CODES) {
    const url = pagefindDirectory(locale);
    const dir = path.join(ROOT, 'public', url);
    for (const f of listFiles(dir)) add('search index', `${url}${f}`);
    for (const f of sample(listFiles(path.join(dir, 'names')), Math.ceil(size / 2), rand)) add('search index', `${url}names/${f}`);
    for (const kind of ['fragment', 'index', 'filter']) for (const f of sample(listFiles(path.join(dir, kind)), Math.ceil(size / 2), rand)) add('search index (immutable)', `${url}${kind}/${f}`);
  }
  for (const version of fs.readdirSync(path.join(ROOT, 'public', 'fonts'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    for (const f of sample(listFiles(path.join(ROOT, 'public', 'fonts', version)), Math.ceil(size / 2), rand)) add('font (immutable)', `/fonts/${version}/${f}`);
  }
  return probes;
}

function pageIdentity(html: string): string {
  const pick = (re: RegExp) => re.exec(html)?.[1] ?? '';
  const h1 = pick(/<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, '');
  const hreflang = (html.match(/<link rel="alternate" hrefLang=/gi) ?? []).length;
  const markdown = pick(/<link rel="alternate" type="text\/markdown" href="([^"]*)"/);
  const feed = pick(/<link rel="alternate" type="application\/atom\+xml"[^>]* href="([^"]*)"/);
  const og = pick(/<meta property="og:image" content="([^"]*)"/);
  const description = createHash('sha256').update(pick(/<meta name="description" content="([^"]*)"/)).digest('hex').slice(0, 12);
  return `lang=${pick(/<html[^>]* lang="([^"]*)"/)} title=${pick(/<title>([^<]*)<\/title>/)} description=${description} og:image=${og} feed=${feed} canonical=${pick(/<link rel="canonical" href="([^"]*)"/)} h1=${h1} hreflang=${hreflang} markdown=${markdown} robots=${pick(/<meta name="robots" content="([^"]*)"/)}`;
}

async function ask(base: string, probe: Probe, method = 'GET'): Promise<Answer> {
  const response = await fetch(new URL(probe.path, base), { method, redirect: 'manual', headers: probe.headers });
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get('content-type');
  const location = response.headers.get('location');
  return {
    status: response.status,
    // A redirect target as the browser would resolve it, without the host, which differs between the two servers.
    location: location === null ? null : ((u) => `${u.pathname}${u.search}`)(new URL(location, new URL(probe.path, base))),
    contentType,
    link: response.headers.get('link'),
    contentSignal: response.headers.get('content-signal'),
    vary: response.headers.get('vary'),
    immutable: /\bimmutable\b/.test(response.headers.get('cache-control') ?? ''),
    cors: response.headers.get('access-control-allow-origin'),
    body: response.status >= 300 && response.status < 400 ? '' : mediaType(contentType) === 'text/html' ? pageIdentity(bytes.toString('utf8')) : `sha256:${createHash('sha256').update(bytes).digest('hex').slice(0, 16)} (${bytes.length} bytes)`,
  };
}

/** Each server's own scripts, styles and fonts, named by its build: compared by position in its home page. */
async function buildAssets(base: string): Promise<string[]> {
  const html = await (await fetch(new URL('/', base))).text();
  return [...new Set(html.match(/\/_next\/static\/[^"'\\ )]+\.(?:js|css|woff2)/g) ?? [])].sort();
}

async function pool<T, R>(items: readonly T[], width: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i], i);
      }
    }),
  );
  return out;
}

const FIELDS: Field[] = ['status', 'location', 'contentType', 'link', 'contentSignal', 'vary', 'immutable', 'cors', 'body'];

/** Resolves once the server answers a request, or throws after `seconds`. */
async function ready(base: string, seconds: number): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    try {
      await fetch(new URL('/robots.txt', base), { signal: AbortSignal.timeout(5000) });
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw new Error(`${base} did not answer${seconds ? ` within ${seconds} s` : ''}: is the server running?`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const options = { '--sample': 24, '--wait': 0 };
  const urls: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] in options) options[args[i] as keyof typeof options] = Number(args[++i]);
    else urls.push(args[i]);
  }
  const [reference, candidate] = urls;
  const size = options['--sample'];
  const wait = options['--wait'];
  if (urls.length !== 2 || urls.some((u) => !/^https?:\/\//.test(u)) || !Number.isInteger(size) || size < 1 || !Number.isFinite(wait) || wait < 0) {
    console.log('usage: tsx scripts/compare-hosts.ts <reference url> <candidate url> [--sample <n>] [--wait <seconds>]\n  for example: http://localhost:4717 (next start) and http://localhost:8787 (the Cloudflare build)');
    process.exitCode = 2;
    return;
  }
  await Promise.all([ready(reference, wait), ready(candidate, wait)]);

  const probes = buildProbes(size);
  const kinds = new Map<string, number>();
  const documented = new Map<string, { count: number; example: string }>();
  const failures: string[] = [];
  const note = (kind: string) => kinds.set(kind, (kinds.get(kind) ?? 0) + 1);

  const compare = (probe: Probe, a: Answer, b: Answer, label: string) => {
    for (const field of FIELDS) {
      if (a[field] === b[field]) continue;
      const known = DOCUMENTED.find((d) => d.matches(field, a, b, probe));
      const line = `${label}  ${field}: ${JSON.stringify(a[field])} -> ${JSON.stringify(b[field])}`;
      if (!known) failures.push(line);
      else {
        const entry = documented.get(known.id) ?? { count: 0, example: line };
        entry.count += 1;
        documented.set(known.id, entry);
      }
    }
  };

  await pool(probes, 8, async (probe) => {
    const [a, b] = await Promise.all([ask(reference, probe), ask(candidate, probe)]);
    note(probe.kind);
    compare(probe, a, b, `${probe.path}${probe.headers ? ` ${JSON.stringify(probe.headers)}` : ''}`);
  });

  // HEAD answers like GET, for a page, a negotiated page and a file.
  const heads = [
    ...probes.filter((p) => ['home markdown negotiated', 'home page for a browser', 'agent discovery file'].includes(p.kind)),
    ...probes.filter((p) => ['entity page', 'markdown negotiated', 'markdown file', 'open data', 'alias redirect'].includes(p.kind)).slice(0, 40),
  ];
  await pool(heads, 8, async (probe) => {
    const [a, b] = await Promise.all([ask(reference, probe, 'HEAD'), ask(candidate, probe, 'HEAD')]);
    note('HEAD request');
    compare(probe, { ...a, body: '' }, { ...b, body: '' }, `HEAD ${probe.path}`);
  });

  const [assetsA, assetsB] = await Promise.all([buildAssets(reference), buildAssets(candidate)]);
  if (!assetsA.length || !assetsB.length) failures.push(`the home page names no /_next/static files: ${assetsA.length} on the reference, ${assetsB.length} on the candidate`);
  for (const [base, assets] of [[reference, assetsA], [candidate, assetsB]] as const) {
    await pool(assets, 8, async (p) => {
      const answer = await ask(base, { kind: 'build asset', path: p });
      note('build asset (immutable)');
      if (answer.status !== 200 || !answer.immutable) failures.push(`${base}${p}  status ${answer.status}, immutable ${answer.immutable}: a hashed build file must be served and cached for a year`);
    });
  }

  const total = [...kinds.values()].reduce((a, b) => a + b, 0);
  console.log(`compare-hosts: ${total} requests to each of ${reference} (reference) and ${candidate}`);
  for (const [kind, n] of [...kinds].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`  ${String(n).padStart(4)}  ${kind}`);
  console.log(`\ndocumented differences: ${documented.size ? '' : 'none'}`);
  for (const d of DOCUMENTED) {
    const hit = documented.get(d.id);
    if (hit) console.log(`  ${d.id} (${hit.count}): ${d.reason}\n      for example ${hit.example}`);
  }
  console.log(`\nundocumented differences: ${failures.length}`);
  for (const line of failures.slice(0, 200)) console.log(`  ${line}`);
  if (failures.length > 200) console.log(`  ... and ${failures.length - 200} more`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error: Error) => {
  console.log(`error: compare-hosts: ${error.message}${error.cause instanceof Error ? `\n  ${error.cause.message}` : ''}`);
  process.exitCode = 1;
});
