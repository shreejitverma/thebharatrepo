/**
 * The agents' Worker (wrangler.agents.jsonc): the MCP server, the A2A agent, Search for Agents, the OAuth provider and the signed bot key
 * directory, with the files they read as its own static assets. It has no route and no workers.dev address; only the
 * site's Worker reaches it, over a service binding (src/lib/hosting/agents-binding.ts).
 */

import { WorkerEntrypoint } from 'cloudflare:workers';
import type { AgentsService } from '../src/lib/hosting/agents-binding';
import type { Assets, WorkerEnv } from '../src/lib/hosting/worker';
import { agentEndpoints, logError } from './endpoints';

export class AgentEndpoints extends WorkerEntrypoint<{ ASSETS: Assets } & WorkerEnv> implements AgentsService {
  async answer(request: Request, secrets: Record<string, string>): Promise<Response | null> {
    const { pathname } = new URL(request.url);
    const endpoint = Object.hasOwn(agentEndpoints, pathname) ? agentEndpoints[pathname] : undefined;
    if (!endpoint) return null;
    try {
      return await endpoint(request, this.env.ASSETS, { ...secrets, ...this.env });
    } catch (error) {
      logError(error, `${request.method} ${pathname}`);
      throw error;
    }
  }
}

/** Nothing but the service binding is answered; Cloudflare requires a default export. */
const agents = { fetch: () => new Response(null, { status: 404 }) };

export default agents;
