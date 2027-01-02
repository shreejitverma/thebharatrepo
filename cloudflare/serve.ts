/** The Worker beside the site's static assets, given its agent endpoints: used by worker.ts, site.ts and language.ts. */

import routes from '../build/cloudflare/routes.json';
import { createHandler, type Assets, type Endpoint, type WorkerRoutes } from '../src/lib/hosting/worker';

export function siteWorker(endpoints: Readonly<Record<string, Endpoint>>, logError: (error: unknown, where: string) => void, change: Partial<WorkerRoutes> = {}) {
  // A cast, so that type checking does not depend on a generated file being present and current; the build writes it.
  const handle = createHandler({ ...(routes as unknown as WorkerRoutes), ...change }, endpoints);
  return {
    async fetch(request: Request, env: { ASSETS: Assets } & Record<string, unknown>): Promise<Response> {
      // The original request is passed on untouched if the handler throws: a page without its extra headers is
      // better than an error page, and the log line makes the failure visible (observability in wrangler.jsonc).
      const untouched = request.clone();
      try {
        return await handle(request, env.ASSETS, env);
      } catch (error) {
        logError(error, `${request.method} ${new URL(request.url).pathname}`);
        return env.ASSETS.fetch(untouched);
      }
    },
  };
}
