import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCEPTS_MARKDOWN, discoveryHeaders, homeMarkdownRewrite } from '../agents/negotiation';
import { WORKER_ENDPOINTS } from '../agents/endpoints';
import { publicPages } from '../agents/pages';
import { loadContentUncached } from '../content/load';
import { aliasRedirects, sourceAliasRedirects } from '../content/redirects';
import { FILE_BUDGET_SHARE, LIMITS, SITE_HEADERS, aliasPagePaths, fileCountCheck, fileSizeCheck, discoveryRouting, headersFile, markdownPagesPattern, pageHeaderRules, redirectsFile, workerFirstPatterns, workerRoutes } from './cloudflare';
import { deployments, parseJsonc, type WranglerConfig } from './deployments';
import { headerRules } from './headers-file';
import { SWITCHES, type Switches } from './switches';
import { cloudflareBuild, deploymentHost } from './target';

const wranglerJsonc = () => parseJsonc(fs.readFileSync('wrangler.jsonc', 'utf8')) as WranglerConfig;
const agentsJsonc = () => parseJsonc(fs.readFileSync('wrangler.agents.jsonc', 'utf8')) as WranglerConfig;
const workersOf = (on: Switches) => deployments({ site: wranglerJsonc(), agents: agentsJsonc(), monitor: parseJsonc(fs.readFileSync('wrangler.monitor.jsonc', 'utf8')) as WranglerConfig }, on);

/** Cloudflare's run_worker_first matching: "*" matches any characters at any depth, "!" excludes, and exclusions win. */
function workerRunsFirst(patterns: readonly string[], path: string): boolean {
  const matches = (pattern: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path);
  const negative = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  return patterns.some((p) => !p.startsWith('!') && matches(p)) && !negative.some(matches);
}

/** Every switch off, which is what wrangler.jsonc describes; ON turns on the one a test is about. */
const OFF: Switches = { ...SWITCHES, staticPages: false, agentsWorker: false, languageWorkers: [], monitorWorker: false };
const ON = { ...OFF, staticPages: true };

const aliases = {
  entities: new Map([['event.dholavira-unesco-inscription', 'site.dholavira']]),
  sources: new Map([['src.old-name', 'src.new-name']]),
};

describe('build targets', () => {
  it('exports for Cloudflare only when asked, and names the host a build is deployed to', () => {
    expect(cloudflareBuild({})).toBe(false);
    expect(cloudflareBuild({ VERCEL: '1' })).toBe(false);
    expect(cloudflareBuild({ BUILD_TARGET: 'cloudflare' })).toBe(true);
    expect(cloudflareBuild({ DEPLOY_TARGET: 'cloudflare' })).toBe(true);
    expect(cloudflareBuild({ WORKERS_CI: '1' })).toBe(true);
    expect(deploymentHost({})).toBeNull();
    expect(deploymentHost({ CI: 'true', NODE_ENV: 'production' })).toBeNull();
    // An export for the end-to-end tests is not a deployment.
    expect(deploymentHost({ BUILD_TARGET: 'cloudflare' })).toBeNull();
    expect(deploymentHost({ VERCEL: '1' })).toBe('Vercel');
    expect(deploymentHost({ VERCEL_ENV: 'preview' })).toBe('Vercel');
    expect(deploymentHost({ DEPLOY_TARGET: 'cloudflare' })).toBe('Cloudflare');
    expect(deploymentHost({ WORKERS_CI: '1' })).toBe('Cloudflare');
    expect(deploymentHost({ CF_PAGES: '1' })).toBe('Cloudflare');
    expect(() => deploymentHost({ DEPLOY_TARGET: 'cloudfare' })).toThrow(/not a host/);
  });
});

describe('next.config.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('builds a static export for Cloudflare and the routed server build for Vercel', async () => {
    vi.resetModules();
    const server = (await import('../../../next.config')).default;
    expect(server.output).toBeUndefined();
    expect(typeof server.redirects).toBe('function');
    expect(typeof server.rewrites).toBe('function');
    expect(typeof server.headers).toBe('function');

    for (const [name, value] of [['BUILD_TARGET', 'cloudflare'], ['DEPLOY_TARGET', 'cloudflare']] as const) {
      vi.unstubAllEnvs();
      vi.stubEnv(name, value);
      vi.resetModules();
      const exported = (await import('../../../next.config')).default;
      expect(exported.output, name).toBe('export');
      // An export has no server to run them; Next.js warns if they are set, and Cloudflare's files replace them.
      expect(exported.redirects, name).toBeUndefined();
      expect(exported.rewrites, name).toBeUndefined();
      expect(exported.headers, name).toBeUndefined();
      expect(exported.experimental, name).toEqual(server.experimental);
    }
  });
});

describe('_redirects', () => {
  it('redirects old pages in every language and the internal /en form, permanently, static rules first', () => {
    const lines = redirectsFile(aliases)
      .split('\n')
      .filter((l) => l && !l.startsWith('#'));
    expect(lines).toEqual([
      '/archive/event/dholavira-unesco-inscription /archive/site/dholavira 308',
      '/sources/old-name /sources/new-name 308',
      '/hi/archive/event/dholavira-unesco-inscription /hi/archive/site/dholavira 308',
      '/hi/sources/old-name /hi/sources/new-name 308',
      '/en / 308',
      '/*/ /:splat 308',
      '/en/* /:splat 308',
    ]);
  });

  it('refuses to write more rules than Cloudflare reads', () => {
    const many = new Map(Array.from({ length: LIMITS.staticRedirects / 2 }, (_, i) => [`event.old-${i}`, `event.new-${i}`]));
    expect(() => redirectsFile({ entities: many, sources: new Map() })).toThrow(/Cloudflare allows 2000/);
  });

  it('holds every path redirect next.config.ts gives Vercel, for the real content', () => {
    const g = loadContentUncached();
    const real = { entities: g.aliases, sources: g.sourceAliases };
    const written = new Map(
      redirectsFile(real)
        .split('\n')
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => l.split(' ').slice(0, 2) as [string, string]),
    );
    const vercel = [...aliasRedirects(g.aliases), ...sourceAliasRedirects(g.sourceAliases)];
    const paths = vercel.filter((r) => !r.has);
    expect(paths.length).toBeGreaterThan(0);
    for (const r of paths) {
      expect(written.get(r.source), r.source).toBe(r.destination);
      expect(written.get(`/hi${r.source}`), r.source).toBe(`/hi${r.destination}`);
    }
    // The rest depend on the query string (?id=), which the Worker answers from the same aliases.
    const routes = workerRoutes(real);
    expect(vercel.filter((r) => r.has).length).toBe(Object.keys(routes.kaalchakraAliases).length);
    for (const [from, to] of g.aliases) expect(routes.kaalchakraAliases[from]).toBe(to);
    expect(Object.entries(routes.pathRedirects)).toEqual(aliasPagePaths(real));
  }, 30_000);
});

describe('_headers', () => {
  it('gives every file the site headers, the hashed and versioned files a year of immutable caching, and the search index a content type', () => {
    expect(headersFile(OFF)).toBe(
      [
        '# Generated by scripts/build-cloudflare.ts from src/lib/hosting/cloudflare.ts. Do not edit.',
        '/*',
        '  Strict-Transport-Security: max-age=63072000',
        '  Access-Control-Allow-Origin: *',
        'https://:worker.:account.workers.dev/*',
        '  X-Robots-Tag: noindex',
        ...['/_next/static/*', '/pagefind/fragment/*', '/pagefind/index/*', '/pagefind/filter/*', '/:lang/pagefind/fragment/*', '/:lang/pagefind/index/*', '/:lang/pagefind/filter/*', '/fonts/:version/*'].flatMap((path) => [path, '  Cache-Control: public, max-age=31536000, immutable']),
        ...['/pagefind', '/:lang/pagefind'].flatMap((dir) => [`${dir}/*.pf_meta`, `${dir}/*.pagefind`, `${dir}/fragment/*.pf_fragment`, `${dir}/index/*.pf_index`, `${dir}/filter/*.pf_filter`]).flatMap((path) => [path, '  Content-Type: application/octet-stream']),
        '/home.md',
        '  Content-Type: text/markdown; charset=utf-8',
        '  Link: <https://www.thebharatrepo.com/>; rel="canonical"',
        '  Content-Signal: search=yes, ai-input=yes, ai-train=yes',
        '  Vary: Accept',
        '/auth.md',
        '  Content-Type: text/markdown; charset=utf-8',
        '/.well-known/api-catalog',
        '  Content-Type: application/linkset+json; charset=utf-8',
        ...['/mcp/server-card', '/.well-known/mcp/server-card.json'].flatMap((path) => [path, '  Content-Type: application/mcp-server-card+json; charset=utf-8']),
        ...['/.well-known/ai-catalog.json', '/.well-known/ard.json', '/.well-known/agent-skills/index.json', '/.well-known/agent-card.json'].flatMap((path) => [path, '  Content-Type: application/json; charset=utf-8']),
        '/.well-known/agent-skills/research-the-bharat-repo/SKILL.md',
        '  Content-Type: text/markdown; charset=utf-8',
        '/.well-known/http-message-signatures-directory',
        '  Content-Type: application/http-message-signatures-directory+json',
        '',
      ].join('\n'),
    );
  });
});

describe('agent discovery (src/lib/agents/discovery.ts)', () => {
  /** The `_headers` file as path to headers. */
  function headerRules(): Map<string, Record<string, string>> {
    const rules = new Map<string, Record<string, string>>();
    let current: Record<string, string> = {};
    for (const line of headersFile(OFF).split('\n')) {
      if (!line || line.startsWith('#')) continue;
      if (!line.startsWith(' ')) rules.set(line, (current = {}));
      else current[line.slice(2, line.indexOf(': '))] = line.slice(line.indexOf(': ') + 2);
    }
    return rules;
  }

  it('next.config.ts takes its discovery rules from the shared source', async () => {
    vi.resetModules();
    const server = (await import('../../../next.config')).default;
    const headers = await server.headers!();
    for (const rule of discoveryHeaders()) expect(headers, rule.source).toContainEqual(rule);
    const rewrites = (await server.rewrites!()) as { beforeFiles: unknown[] };
    expect(rewrites.beforeFiles).toContainEqual(homeMarkdownRewrite());
  });

  it('Cloudflare applies every discovery rule next.config.ts gives Vercel: the Worker the negotiated ones, _headers the files', () => {
    const rules = discoveryHeaders();
    const { negotiated, files } = discoveryRouting();
    const routes = workerRoutes({ entities: new Map(), sources: new Map() });
    const served = headerRules();
    let covered = 0;
    for (const rule of rules) {
      const expected = Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
      const conditional = 'has' in rule || 'missing' in rule;
      if (conditional) {
        // Depends on Accept: the Worker serves this path, with the Markdown file the rewrite names.
        const page = routes.negotiated[rule.source];
        expect(page, rule.source).toBeDefined();
        expect(page.markdown).toBe(homeMarkdownRewrite().destination);
        expect('has' in rule ? page.markdownHeaders : page.pageHeaders, rule.source).toEqual(expected);
        expect(('has' in rule ? rule.has : rule.missing)?.[0]).toBe(ACCEPTS_MARKDOWN);
        expect(workerFirstPatterns(OFF)).toContain(rule.source);
      } else {
        // A plain file: every header is in its own `_headers` rule, or is one every file gets.
        const own = served.get(rule.source) ?? {};
        for (const [name, value] of Object.entries(expected)) expect(own[name] ?? SITE_HEADERS[name], `${rule.source} ${name}`).toBe(value);
        // Never both: `_headers` would join the two values ("*, *").
        for (const name of Object.keys(own)) expect(SITE_HEADERS[name], `${rule.source} ${name}`).toBeUndefined();
      }
      covered += 1;
    }
    expect(covered).toBe(rules.length);
    expect(Object.keys(negotiated)).toEqual(['/']);
    expect(files.map(([path]) => path)).toEqual([
      '/home.md',
      '/auth.md',
      '/.well-known/api-catalog',
      '/mcp/server-card',
      '/.well-known/mcp/server-card.json',
      '/.well-known/ai-catalog.json',
      '/.well-known/ard.json',
      '/.well-known/agent-skills/index.json',
      '/.well-known/agent-card.json',
      '/.well-known/agent-skills/research-the-bharat-repo/SKILL.md',
      '/.well-known/http-message-signatures-directory',
    ]);
    // The home page's HTML names the discovery files in one Link header.
    const link = routes.negotiated['/'].pageHeaders.Link;
    for (const target of [
      '</home.md>; rel="alternate"; type="text/markdown"',
      '</.well-known/api-catalog>; rel="api-catalog"',
      '</llms.txt>; rel="describedby"; type="text/markdown"',
      '</auth.md>; rel="help"; type="text/markdown"',
      '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"',
      '</mcp/server-card>; rel="service-desc"; type="application/mcp-server-card+json"',
    ]) {
      expect(link).toContain(target);
    }
    expect(routes.negotiated['/'].markdownHeaders).toEqual({
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: '<https://www.thebharatrepo.com/>; rel="canonical"',
      'Content-Signal': 'search=yes, ai-input=yes, ai-train=yes',
      Vary: 'Accept',
    });
  });
});

describe('the Worker routes', () => {
  it('matches exactly the pages that have a Markdown rendition', () => {
    const markdownPage = new RegExp(`^(?:${markdownPagesPattern()})$`);
    const pages = publicPages(loadContentUncached());
    expect(pages.filter((p) => p.markdown).length).toBeGreaterThan(1000);
    for (const page of pages) expect(markdownPage.test(page.path), page.path).toBe(page.markdown);
    for (const path of ['/hi/archive/person/ashoka', '/archive/person/ashoka.md', '/archive/person/ashoka/x', '/learn/how-we-date-ashoka/print', '/xarchive/person/ashoka', '/archive/person/ashoka.txt']) {
      expect(markdownPage.test(path), path).toBe(false);
    }
    expect(() => markdownPagesPattern(['/sources/:slug'])).toThrow(/parameter without a pattern/);
  }, 30_000);

  it('wrangler.jsonc sends the Worker exactly the paths it handles, and nothing in it moves production traffic', () => {
    const config = wranglerJsonc();
    expect(config.assets.run_worker_first).toEqual(workerFirstPatterns(OFF));
    expect((config.assets.run_worker_first as string[]).length).toBeLessThanOrEqual(LIMITS.workerFirstEntries);
    expect(config.assets).toMatchObject({ directory: './out', binding: 'ASSETS', html_handling: 'drop-trailing-slash' });
    // The Worker serves the 404 page (src/lib/hosting/worker.ts); the asset layer must hand it every miss.
    expect(config.assets.not_found_handling).toBeUndefined();
    expect(config.main).toBe('cloudflare/worker.ts');
    // The public hostnames are attached in the dashboard at cutover (docs/deploy/cloudflare.md), never by a deploy.
    expect(config.routes).toBeUndefined();
  });

  it('the Worker runs for every page it must answer and not for the payloads beside them', () => {
    const patterns = workerFirstPatterns(OFF);
    const g = loadContentUncached();
    const routes = workerRoutes({ entities: g.aliases, sources: g.sourceAliases });
    for (const page of publicPages(g).filter((p) => p.markdown)) {
      expect(workerRunsFirst(patterns, page.path), page.path).toBe(true);
      expect(workerRunsFirst(patterns, `${page.path}.md`), page.path).toBe(true);
      expect(workerRunsFirst(patterns, `${page.path}.txt`), page.path).toBe(false);
    }
    for (const path of [...Object.keys(routes.negotiated), ...routes.kaalchakraPaths, ...Object.keys(routes.pathRedirects), routes.notFoundPage]) expect(workerRunsFirst(patterns, path), path).toBe(true);
    for (const path of ['/hi', '/home.md', '/index.txt', '/auth.md', '/.well-known/api-catalog', '/hi/archive/person/ashoka', '/search', '/data/archive.json', '/robots.txt', '/llms.txt', '/_next/static/chunks/a.js', '/archive/person/ashoka/__next._tree.txt']) {
      expect(workerRunsFirst(patterns, path), path).toBe(false);
    }
  }, 30_000);
});

describe('the file budget', () => {
  const budget = LIMITS.files * FILE_BUDGET_SHARE;

  it('fails a build over 90% of the limit, well before Cloudflare would refuse the deploy', () => {
    expect(budget).toBe(90_000);
    expect(fileCountCheck(budget).level).not.toBe('error');
    const over = fileCountCheck(budget + 1);
    expect(over.level).toBe('error');
    expect(over.message).toContain('90,001 static asset files');
    expect(over.message).toContain('budget of 90,000');
    expect(over.message).toContain('File count and limits');
    expect(fileCountCheck(LIMITS.files + 1).level).toBe('error');
  });

  it('warns above 80% and states the room left below the budget', () => {
    expect(fileCountCheck(80_000).level).toBe('ok');
    const near = fileCountCheck(85_000);
    expect(near.level).toBe('warning');
    expect(near.message).toContain('85.0% of the 100,000');
    expect(near.message).toContain('5,000 below the 90% budget');
  });

  it('reports the count of a build well within the budget', () => {
    const fine = fileCountCheck(65_933);
    expect(fine).toEqual({ level: 'ok', message: expect.stringContaining('65,933 static asset files, 65.9% of the 100,000') });
    expect(fine.message).toContain('24,067 below the 90% budget');
  });
});

describe('the size of one file', () => {
  const MIB = 1024 * 1024;

  it('says nothing up to 80% of the 25 MiB limit, warns above it, and fails above the limit', () => {
    expect(fileSizeCheck('data/archive.json', 20 * MIB)).toBeNull();
    const near = fileSizeCheck('data/archive.json', 20 * MIB + 1);
    expect(near?.level).toBe('warning');
    expect(near?.message).toContain('data/archive.json is 20.0 MiB, 80.0% of the 25.0 MiB');
    expect(fileSizeCheck('data/archive.json', 25 * MIB)?.level).toBe('warning');
    const over = fileSizeCheck('data/translations/hi/event.json', 25 * MIB + 1);
    expect(over?.level).toBe('error');
    expect(over?.message).toContain('data/translations/hi/event.json');
    expect(over?.message).toContain('File count and limits');
  });
});

describe('static pages (the staticPages switch)', () => {
  const headersOf = headerRules(headersFile(ON));

  it('leaves the Worker only the 404 page\'s address and the endpoints, in the configuration the build writes', () => {
    const config = workersOf(ON)[0].config as WranglerConfig;
    expect(config.assets.run_worker_first).toEqual(['/404', ...WORKER_ENDPOINTS]);
    expect(config.assets.directory).toBe('../../out');
    expect(config.main).toBe('../../cloudflare/worker.ts');
    for (const path of ['/', '/kaalchakra', '/hi/kaalchakra', '/archive/person/ashoka', '/history/maurya-empire', '/sources/x', '/learn/x', '/debates/x']) expect(workerRunsFirst(config.assets.run_worker_first as string[], path), path).toBe(false);
    // With the switch off the build's configuration is wrangler.jsonc itself, but for where its paths start.
    expect(workersOf(OFF).map((w) => w.config)).toEqual([{ ...wranglerJsonc(), $schema: '../../node_modules/wrangler/config-schema.json', main: '../../cloudflare/worker.ts', assets: { ...wranglerJsonc().assets, directory: '../../out' } }]);
    // Anything that is not about pages is passed on.
    expect(config.ratelimits).toEqual(wranglerJsonc().ratelimits);
    expect(config.observability).toEqual({ enabled: true, head_sampling_rate: 0.1 });
  });

  it('gives pages and their Markdown the headers the Worker gives them, and nothing to the payloads and listings', () => {
    for (const page of ['/archive/person/ashoka', '/history/maurya-empire', '/music/the-72-melakartas', '/sources/thapar-2002', '/learn/how-we-date-ashoka', '/debates/date-of-the-buddha']) {
      const html = headersOf(page);
      expect(html.get('link'), page).toBe(`<${page}.md>; rel="alternate"; type="text/markdown"`);
      expect(html.get('vary'), page).toBe('Accept');
      expect(html.get('strict-transport-security'), page).toBe('max-age=63072000');
      const markdown = headersOf(`${page}.md`);
      expect(Object.fromEntries(markdown), page).toMatchObject({ link: `<https://www.thebharatrepo.com${page}>; rel="canonical"`, vary: 'Accept', 'content-type': 'text/markdown; charset=utf-8', 'content-signal': 'search=yes, ai-input=yes, ai-train=yes' });
      for (const none of [`${page}.txt`, `/hi${page}`]) {
        expect(headersOf(none).get('link'), none).toBeUndefined();
        expect(headersOf(none).get('vary'), none).toBeUndefined();
      }
    }
    for (const listing of ['/archive', '/archive/person', '/archive/person/page/2', '/archive/by-kind/temple', '/sources/by-letter/a', '/history', '/kaalchakra', '/hi']) expect(headersOf(listing).get('link'), listing).toBeUndefined();
    const home = discoveryHeaders().find((r) => r.source === '/' && r.missing)?.headers.find((h) => h.key === 'Link')?.value;
    expect(headersOf('/').get('link')).toBe(home);
    expect(headersOf('/home.md').get('link')).toBe('<https://www.thebharatrepo.com/>; rel="canonical"');
  });

  it('writes its rules in the order Cloudflare applies them, so a file read in either order means the same', () => {
    const patterns = pageHeaderRules().map(([pattern]) => pattern);
    for (const [i, pattern] of patterns.entries()) {
      // A rule that takes back a header must come after the one that set it.
      const set = patterns.findIndex((p) => pattern === `${p}.md` || pattern === `${p}.txt`);
      if (set !== -1) expect(i, pattern).toBeGreaterThan(set);
      if (set !== -1) expect(Buffer.compare(Buffer.from(pattern), Buffer.from(patterns[set])), pattern).toBe(1);
    }
    expect(Buffer.compare(Buffer.from('/archive/by-kind/:kind'), Buffer.from('/archive/:type/:slug'))).toBe(1);
  });
});

describe('Workers of their own', () => {
  const site = (on: Switches) => workersOf(on).find((w) => w.id === 'site')?.config as WranglerConfig;

  it('for the agents: no public address, the rate limits, and a binding from the site, which then holds none of their code', () => {
    const workers = workersOf({ ...OFF, agentsWorker: true });
    expect(workers.map((w) => [w.id, w.config.name])).toEqual([['agents', 'thebharatrepo-agents'], ['site', 'thebharatrepo']]);
    const [agents, own] = workers.map((w) => w.config as WranglerConfig);
    expect(agents).toMatchObject({ workers_dev: false, preview_urls: false, main: '../../cloudflare/agents.ts', compatibility_date: wranglerJsonc().compatibility_date, assets: { directory: '../../build/cloudflare/agents-assets', run_worker_first: true } });
    expect(agents.routes).toBeUndefined();
    // The same counters go on counting.
    expect(agents.ratelimits).toEqual(wranglerJsonc().ratelimits);
    expect(own.ratelimits).toBeUndefined();
    expect(own).toMatchObject({ main: '../../cloudflare/site.ts', services: [{ binding: 'AGENTS', service: 'thebharatrepo-agents', entrypoint: 'AgentEndpoints' }] });
    // Every public address of the endpoints still runs the site's Worker first.
    for (const path of WORKER_ENDPOINTS) expect(own.assets.run_worker_first).toContain(path);
    expect(fs.readFileSync('cloudflare/agents.ts', 'utf8')).toContain('export class AgentEndpoints extends WorkerEntrypoint');
  });

  it('for the monitor: last, on a clock, with no address and no files, asking by the front door', () => {
    const workers = workersOf({ ...OFF, monitorWorker: true });
    expect(workers.map((w) => w.id)).toEqual(['site', 'monitor']);
    expect(workers[1].config).toMatchObject({ workers_dev: false, preview_urls: false, main: '../../cloudflare/monitor.ts', triggers: { crons: ['*/5 * * * *'] }, compatibility_flags: ['global_fetch_strictly_public'] });
    expect(workers[1].config.assets).toBeUndefined();
  });

  it('for a language: its own files and name, deployed before the site, which hands it what its routes miss', () => {
    const on: Switches = { ...OFF, agentsWorker: true, languageWorkers: ['hi'] };
    const workers = workersOf(on);
    expect(workers.map((w) => [w.id, w.file, w.config.name])).toEqual([
      ['agents', 'wrangler.agents.json', 'thebharatrepo-agents'],
      ['hi', 'wrangler.hi.json', 'thebharatrepo-hi'],
      ['site', 'wrangler.json', 'thebharatrepo'],
    ]);
    const hindi = workers[1].config;
    expect(hindi).toMatchObject({ main: '../../cloudflare/language.ts', assets: { directory: 'languages/hi', html_handling: 'drop-trailing-slash', run_worker_first: ['/hi/kaalchakra'] } });
    expect(hindi.services).toBeUndefined();
    expect(hindi.ratelimits).toBeUndefined();
    expect(site(on).services).toContainEqual({ binding: 'LANGUAGE_HI', service: 'thebharatrepo-hi' });
    expect(site(on).assets.run_worker_first).not.toContain('/hi/kaalchakra');
    expect(workerRoutes(aliases, on).languageWorkers).toEqual([{ prefix: '/hi', binding: 'LANGUAGE_HI' }]);
    expect(workerRoutes(aliases, OFF).languageWorkers).toEqual([]);
    // With static pages no page of the language runs code.
    expect((workersOf({ ...on, staticPages: true })[1].config as WranglerConfig).assets.run_worker_first).toBe(false);
  });
});
