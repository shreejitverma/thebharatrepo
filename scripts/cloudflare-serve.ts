/**
 * Serves the Cloudflare build locally: the Worker and the static assets of wrangler.jsonc, in workerd, exactly as
 * `wrangler dev` does, on http://localhost:<port> (8787 unless --port or PORT says otherwise).
 *
 *   npm run build:cloudflare   (or build:cloudflare:e2e for the end-to-end tests)
 *   npm run preview:cloudflare
 *
 * Why not `wrangler dev` itself: it watches the assets directory for hot reloading, and this site's export has
 * tens of thousands of files. On macOS, Wrangler 4.171.0 then fails with repeated "spawn EBADF" errors and never
 * answers a request (a one-file assets directory starts normally), and it has no flag to turn the watcher off. Its
 * API does (`dev.watch: false`), and that is the only difference: the same Wrangler version, configuration, Worker
 * bundle and asset routing. An export does not change while it is served, so nothing is lost.
 *
 * With the switches of src/lib/hosting/switches.ts a build is more than one Worker, and part of the routing is in the Cloudflare zone, which
 * workerd knows nothing of: the rewrite rules of `staticPages` and the routes of `languageWorkers`. Every Worker of the build is started, and a
 * small proxy in front applies the same rules and routes (src/lib/hosting/zone-rules.ts), so the tests see what a visitor
 * of production would.
 */

import fs from 'node:fs';
import http from 'node:http';
import { unstable_startWorker } from 'wrangler';
import { SITE_URL } from '../src/lib/content/site-url';
import path from 'node:path';
import { isLocale } from '../src/i18n/locales';
import { languageRoutes, markdownRewriteRules, rewriteMarkdownRequest, routeMatches } from '../src/lib/hosting/zone-rules';
import { BUILD_DIR, STAMP_FILE, type BuildStamp } from './build-cloudflare';

function port(): number {
  const flag = process.argv.indexOf('--port');
  const value = flag === -1 ? (process.env.PORT ?? '8787') : process.argv[flag + 1];
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`--port ${value} is not a port number`);
  return n;
}

/** The zone in front of the Workers: gives every request the address the rewrite rules give it, and sends it to the Worker whose route it matches. */
function zoneProxy(workers: ReadonlyMap<string, URL>, rewrites: boolean, listen: number): Promise<http.Server> {
  const rules = rewrites ? markdownRewriteRules() : [];
  const host = new URL(SITE_URL).host;
  const routes = [...workers.keys()].filter(isLocale).flatMap((locale) => languageRoutes(locale).map((route) => ({ route, id: locale as string })));
  const agent = new http.Agent({ keepAlive: true });
  const server = http.createServer((request, response) => {
    const [pathname, ...query] = (request.url ?? '/').split('?');
    const rewritten = rewriteMarkdownRequest({ host, method: request.method ?? 'GET', path: pathname, accept: request.headers.accept ?? '' }, rules);
    const target = [rewritten, ...query].join('?');
    const upstream = workers.get(routes.find(({ route }) => routeMatches(route, `${host}${target}`))?.id ?? 'site') as URL;
    const forward = http.request({ agent, hostname: upstream.hostname, port: upstream.port, method: request.method, path: target, headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    forward.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
    response.on('close', () => forward.destroy());
    request.pipe(forward);
  });
  // The address and not its name, as Wrangler itself does: in a Linux container Node binds 'localhost' to ::1 alone, and its clients look for 127.0.0.1 alone.
  return new Promise((resolve, reject) => server.once('error', reject).listen(listen, '127.0.0.1', () => resolve(server)));
}

async function main() {
  if (!fs.existsSync(STAMP_FILE)) throw new Error('there is no Cloudflare build to serve: run `npm run build:cloudflare` first');
  const stamp = JSON.parse(fs.readFileSync(STAMP_FILE, 'utf8')) as BuildStamp;
  const rewrites = stamp.switches.includes('staticPages');
  const proxied = rewrites || stamp.workers.some(({ id }) => isLocale(id));
  const started: Awaited<ReturnType<typeof unstable_startWorker>>[] = [];
  const urls = new Map<string, URL>();
  // In the order they are deployed: a Worker that another one calls is there first. They find each other through `registry`, a directory of this build's own,
  // emptied first: a server that was killed leaves its addresses there, and nobody answers at them any more.
  const registry = path.join(BUILD_DIR, 'dev-registry');
  fs.rmSync(registry, { recursive: true, force: true });
  // Nothing is kept between runs: none of them stores anything, and several would lock each other out of the one local database Wrangler keeps.
  for (const { id, config } of stamp.workers) {
    const own = !proxied && id === 'site' ? port() : 0;
    const worker = await unstable_startWorker({ config: path.join(BUILD_DIR, config), dev: { watch: false, server: { hostname: 'localhost', port: own }, inspector: false, logLevel: 'warn', persist: false, registry } });
    await worker.ready;
    started.push(worker);
    urls.set(id, await worker.url);
  }
  if (proxied) await zoneProxy(urls, rewrites, port());
  // Playwright and Lighthouse CI wait for this line.
  console.log(`Ready on http://localhost:${port()}${stamp.switches.length ? ` (switched on: ${stamp.switches.join(', ')})` : ''}`);
  const stop = () => {
    Promise.all(started.map((worker) => worker.dispose())).then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: Error) => {
  console.log(`error: cloudflare-serve: ${error.message}`);
  process.exit(1);
});
