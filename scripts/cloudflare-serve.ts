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
 * With `staticPages` on, pages depend on two rewrite rules of the Cloudflare zone, which workerd knows nothing of. A small
 * proxy in front applies the same rules (src/lib/hosting/zone-rules.ts), so the tests see what a visitor of production would.
 */

import fs from 'node:fs';
import http from 'node:http';
import { unstable_startWorker } from 'wrangler';
import { SITE_URL } from '../src/lib/content/site-url';
import { markdownRewriteRules, rewriteMarkdownRequest } from '../src/lib/hosting/zone-rules';
import { STAMP_FILE, WRANGLER_FILE, type BuildStamp } from './build-cloudflare';

function port(): number {
  const flag = process.argv.indexOf('--port');
  const value = flag === -1 ? (process.env.PORT ?? '8787') : process.argv[flag + 1];
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`--port ${value} is not a port number`);
  return n;
}

/** The zone in front of the Worker: passes every request on, at the address the rewrite rules give it. */
function zoneProxy(upstream: URL, listen: number): Promise<http.Server> {
  const rules = markdownRewriteRules();
  const host = new URL(SITE_URL).host;
  const agent = new http.Agent({ keepAlive: true });
  const server = http.createServer((request, response) => {
    const [path, ...query] = (request.url ?? '/').split('?');
    const rewritten = rewriteMarkdownRequest({ host, method: request.method ?? 'GET', path, accept: request.headers.accept ?? '' }, rules);
    const forward = http.request(
      { agent, hostname: upstream.hostname, port: upstream.port, method: request.method, path: [rewritten, ...query].join('?'), headers: request.headers },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
        answer.pipe(response);
      },
    );
    forward.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
    response.on('close', () => forward.destroy());
    request.pipe(forward);
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(listen, 'localhost', () => resolve(server)));
}

async function main() {
  if (!fs.existsSync(WRANGLER_FILE)) throw new Error('there is no Cloudflare build to serve: run `npm run build:cloudflare` first');
  const stamp = JSON.parse(fs.readFileSync(STAMP_FILE, 'utf8')) as BuildStamp;
  const proxied = stamp.switches.includes('staticPages');
  const worker = await unstable_startWorker({
    config: WRANGLER_FILE,
    dev: { watch: false, server: { hostname: 'localhost', port: proxied ? 0 : port() }, inspector: false, logLevel: 'warn' },
  });
  await worker.ready;
  const url = await worker.url;
  if (proxied) await zoneProxy(url, port());
  // Playwright and Lighthouse CI wait for this line.
  console.log(`Ready on ${proxied ? `http://localhost:${port()}` : url.origin}${stamp.switches.length ? ` (switched on: ${stamp.switches.join(', ')})` : ''}`);
  const stop = () => {
    worker.dispose().then(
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
