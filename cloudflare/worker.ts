/**
 * The Cloudflare Worker in front of the site's static assets (wrangler.jsonc). All of its logic is in
 * src/lib/hosting/worker.ts and src/lib/mcp/, where it is unit tested; this file only binds it to the data generated
 * by scripts/build-cloudflare.ts and to the assets.
 */

import routes from '../build/cloudflare/routes.json';
import agentData from '../build/cloudflare/mcp.json';
import { createHandler, type Assets, type WorkerRoutes } from '../src/lib/hosting/worker';
import { createAgentEndpoints, type AgentData } from '../src/lib/mcp/worker';

function logError(error: unknown, where: string): void {
  console.error(`worker: ${where} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
}

// Casts, so that type checking does not depend on generated files being present and current; the build writes them.
const handle = createHandler(routes as unknown as WorkerRoutes, createAgentEndpoints(agentData as unknown as AgentData, logError));

const worker = {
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

export default worker;
