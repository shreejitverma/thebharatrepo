/**
 * The agent endpoints bound to the data and assets of the Worker that serves them: the site's own (worker.ts) or, with the switch
 * `agentsWorker` on, one of their own (agents.ts). All of the logic is in src/lib/agents/mcp.ts and src/lib/mcp/.
 */

import agentData from '../build/cloudflare/mcp.json';
import { AGENT_INDEX_PATH } from '../src/lib/agents/agent-search';
import { SITE_URL } from '../src/lib/content/site-url';
import type { Assets, Endpoint } from '../src/lib/hosting/worker';
import { archiveLoader, createAgentEndpoints, type AgentData } from '../src/lib/mcp/worker';

export function logError(error: unknown, where: string): void {
  console.error(`worker: ${where} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
}

// A cast, so that type checking does not depend on a generated file being present and current; the build writes it.
const data = agentData as unknown as AgentData;

/** The open data export, read and indexed once per isolate, for the record tools of MCP and A2A and for search. */
const archive = archiveLoader(data);

/**
 * The MCP endpoint (src/lib/agents/mcp.ts), imported on the first request to /mcp so that its code, and the MCP SDK,
 * are evaluated only in isolates that serve it. It reads the published files through the assets binding, which is
 * the same object for the life of the isolate.
 */
let mcp: Promise<(request: Request) => Promise<Response>> | null = null;
function mcpEndpoint(assets: Assets) {
  mcp ??= import('../src/lib/agents/mcp').then(({ createMcpEndpoint }) => {
    const get = (path: string) => assets.fetch(new Request(new URL(path, SITE_URL)));
    return createMcpEndpoint({
      site: SITE_URL,
      async loadIndex() {
        const response = await get(AGENT_INDEX_PATH);
        if (!response.ok) throw new Error(`${AGENT_INDEX_PATH} answered ${response.status}`);
        return response.json();
      },
      async readText(path) {
        const response = await get(path);
        return response.ok ? response.text() : null;
      },
      loadArchive: (lang) => archive(new Request(SITE_URL), assets, lang),
    });
  });
  const current = mcp;
  current.catch(() => {
    if (mcp === current) mcp = null;
  });
  return current;
}

const serveMcp: Endpoint = async (request, assets) => (await mcpEndpoint(assets))(request);

export const agentEndpoints = createAgentEndpoints(data, logError, archive, serveMcp);
