import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicPages } from '../agents/pages';
import { loadContentUncached } from '../content/load';
import { aliasRedirects, sourceAliasRedirects } from '../content/redirects';
import { LIMITS, aliasPagePaths, headersFile, markdownPagesPattern, redirectsFile, workerFirstPatterns, workerRoutes } from './cloudflare';
import { cloudflareBuild, deploymentHost } from './target';

/** wrangler.jsonc with its comment lines dropped; no value in it holds "//" at the start of a line. */
function wranglerConfig() {
  const text = fs
    .readFileSync('wrangler.jsonc', 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  return JSON.parse(text) as { main: string; assets: { directory: string; binding: string; html_handling: string; not_found_handling?: string; run_worker_first: string[] }; routes?: unknown };
}

/** Cloudflare's run_worker_first matching: "*" matches any characters at any depth, "!" excludes, and exclusions win. */
function workerRunsFirst(patterns: readonly string[], path: string): boolean {
  const matches = (pattern: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path);
  const negative = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  return patterns.some((p) => !p.startsWith('!') && matches(p)) && !negative.some(matches);
}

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
    expect(headersFile()).toBe(
      [
        '# Generated by scripts/build-cloudflare.ts from src/lib/hosting/cloudflare.ts. Do not edit.',
        '/*',
        '  Strict-Transport-Security: max-age=63072000',
        '  Access-Control-Allow-Origin: *',
        'https://:worker.:account.workers.dev/*',
        '  X-Robots-Tag: noindex',
        ...['/_next/static/*', '/pagefind/fragment/*', '/pagefind/index/*', '/pagefind/filter/*', '/fonts/:version/*'].flatMap((path) => [path, '  Cache-Control: public, max-age=31536000, immutable']),
        ...['/pagefind/*.pf_meta', '/pagefind/*.pagefind', '/pagefind/fragment/*.pf_fragment', '/pagefind/index/*.pf_index', '/pagefind/filter/*.pf_filter'].flatMap((path) => [path, '  Content-Type: application/octet-stream']),
        '',
      ].join('\n'),
    );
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
    const config = wranglerConfig();
    expect(config.assets.run_worker_first).toEqual(workerFirstPatterns());
    expect(config.assets.run_worker_first.length).toBeLessThanOrEqual(LIMITS.workerFirstEntries);
    expect(config.assets).toMatchObject({ directory: './out', binding: 'ASSETS', html_handling: 'drop-trailing-slash' });
    // The Worker serves the 404 page (src/lib/hosting/worker.ts); the asset layer must hand it every miss.
    expect(config.assets.not_found_handling).toBeUndefined();
    expect(config.main).toBe('cloudflare/worker.ts');
    // The public hostnames are attached in the dashboard at cutover (docs/deploy/cloudflare.md), never by a deploy.
    expect(config.routes).toBeUndefined();
  });

  it('the Worker runs for every page it must answer and not for the payloads beside them', () => {
    const patterns = workerFirstPatterns();
    const g = loadContentUncached();
    const routes = workerRoutes({ entities: g.aliases, sources: g.sourceAliases });
    for (const page of publicPages(g).filter((p) => p.markdown)) {
      expect(workerRunsFirst(patterns, page.path), page.path).toBe(true);
      expect(workerRunsFirst(patterns, `${page.path}.md`), page.path).toBe(true);
      expect(workerRunsFirst(patterns, `${page.path}.txt`), page.path).toBe(false);
    }
    for (const path of [...routes.kaalchakraPaths, ...Object.keys(routes.pathRedirects), routes.notFoundPage]) expect(workerRunsFirst(patterns, path), path).toBe(true);
    for (const path of ['/', '/hi', '/hi/archive/person/ashoka', '/search', '/data/archive.json', '/robots.txt', '/llms.txt', '/_next/static/chunks/a.js', '/archive/person/ashoka/__next._tree.txt']) {
      expect(workerRunsFirst(patterns, path), path).toBe(false);
    }
  }, 30_000);
});
