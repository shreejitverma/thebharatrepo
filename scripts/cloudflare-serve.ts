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
 */

import { unstable_startWorker } from 'wrangler';

function port(): number {
  const flag = process.argv.indexOf('--port');
  const value = flag === -1 ? (process.env.PORT ?? '8787') : process.argv[flag + 1];
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`--port ${value} is not a port number`);
  return n;
}

async function main() {
  const worker = await unstable_startWorker({
    config: 'wrangler.jsonc',
    dev: { watch: false, server: { hostname: 'localhost', port: port() }, inspector: false, logLevel: 'warn' },
  });
  await worker.ready;
  // Playwright and Lighthouse CI wait for this line.
  console.log(`Ready on ${(await worker.url).origin}`);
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
