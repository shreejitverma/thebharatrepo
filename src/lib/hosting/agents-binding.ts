/**
 * How the site's Worker hands a request to the agents' Worker, when the agent endpoints are a Worker of their own (`agentsWorker` in
 * ./switches.ts). The two speak over a service binding, inside Cloudflare: the public addresses do not change, no
 * route or DNS record is needed, and Cloudflare bills no second request.
 *
 * What it buys: the agents' code reads the whole archive into memory (src/lib/mcp/worker.ts). In a Worker of its own, what it uses or
 * breaks is its own isolates; the site's Worker answers 404s and nothing that is large, and pages run no Worker at all.
 *
 * No node or Next.js imports: both Workers bundle this.
 */

import { WORKER_ENDPOINTS } from '../agents/endpoints';
import type { Endpoint, WorkerEnv } from './worker';

/** The binding's name in wrangler.jsonc's output, and the class the agents' Worker exports (cloudflare/agents.ts). */
export const AGENTS_BINDING = 'AGENTS';
export const AGENTS_ENTRYPOINT = 'AgentEndpoints';

/**
 * The secrets the endpoints read. They were set on the site's Worker, and a secret cannot be read back to be copied, so the site's
 * Worker passes them with each call; tokens signed before the split stay valid and the owner has nothing to
 * enter. One set on the agents' Worker itself wins. The call never leaves Cloudflare, and the agents' Worker has no public address.
 */
export const AGENT_SECRETS = ['OAUTH_SIGNING_KEY', 'OAUTH_PREVIOUS_KEYS', 'WEB_BOT_AUTH_PRIVATE_KEY'] as const;

export interface AgentsService {
  /** The answer, or null where the endpoint declines the request and the path is to be treated like any other. */
  answer(request: Request, secrets: Record<string, string>): Promise<Response | null>;
}

export function agentSecrets(env: WorkerEnv): Record<string, string> {
  return Object.fromEntries(AGENT_SECRETS.flatMap((name) => (typeof env[name] === 'string' && env[name] ? [[name, env[name] as string]] : [])));
}

/** Every agent endpoint, answered by the agents' Worker. When it fails, the caller is told to come back; nothing else is affected. */
export function boundEndpoints(onError: (error: unknown, where: string) => void): Record<string, Endpoint> {
  const forward: Endpoint = async (request, _assets, env) => {
    try {
      const service = env[AGENTS_BINDING] as AgentsService | undefined;
      if (!service) throw new Error(`no ${AGENTS_BINDING} binding`);
      return await service.answer(request, agentSecrets(env));
    } catch (error) {
      onError(error, `agents' Worker, ${new URL(request.url).pathname}`);
      return new Response(JSON.stringify({ error: 'temporarily_unavailable', error_description: 'The agent endpoints are not answering. Every page is at its address with .md added, and the whole archive is at /data/manifest.json.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
      });
    }
  };
  return Object.fromEntries(WORKER_ENDPOINTS.map((path) => [path, forward]));
}
