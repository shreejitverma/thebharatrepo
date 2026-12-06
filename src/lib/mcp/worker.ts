/**
 * The agent endpoints the Cloudflare Worker answers itself (src/lib/agents/endpoints.ts): the MCP server at /mcp
 * and Search for Agents at /.well-known/search. Both read the archive from the static assets: the open data export
 * (/data/archive.json) once per Worker isolate, and each page's Markdown rendition when a tool returns it.
 *
 * Cost, measured (docs/deploy/cloudflare.md, "The MCP server"): the first request in an isolate reads and indexes
 * the 9 MB export; every later request is answered from memory.
 */

import { MCP_PATH, SEARCH_PATH } from '../agents/endpoints';
import { SITE_URL } from '../content/site-url';
import type { Assets, Endpoint } from '../hosting/worker';
import { Archive, type ArchiveExport, type VerifiedIdentifiers } from './archive';
import { searchResponse } from './search';
import { createMcpServer } from './server';
import type { ToolContext } from './tools';

/** Data generated at build time for the Worker (scripts/build-cloudflare.ts writes build/cloudflare/mcp.json). */
export interface AgentData {
  verifiedIdentifiers: VerifiedIdentifiers;
}

export const ARCHIVE_PATH = '/data/archive.json';

function assetRequest(request: Request, path: string): Request {
  return new Request(new URL(path, request.url), { method: 'GET' });
}

export function createAgentEndpoints(data: AgentData, onError: (error: unknown, where: string) => void = () => {}): Record<string, Endpoint> {
  let loading: Promise<Archive> | null = null;

  /** The archive, read and indexed on first use in this isolate. A failed load is not cached, so the next request tries again. */
  function archive(request: Request, assets: Assets): Promise<Archive> {
    loading ??= (async () => {
      const response = await assets.fetch(assetRequest(request, ARCHIVE_PATH));
      if (response.status !== 200) throw new Error(`${ARCHIVE_PATH} answered ${response.status}`);
      return new Archive((await response.json()) as ArchiveExport, data.verifiedIdentifiers, SITE_URL);
    })();
    loading.catch(() => {
      loading = null;
    });
    return loading;
  }

  function context(request: Request, assets: Assets): () => Promise<ToolContext> {
    return async () => ({
      archive: await archive(request, assets),
      async markdown(path: string) {
        const response = await assets.fetch(assetRequest(request, path));
        if (response.status === 404) return null;
        if (response.status !== 200) throw new Error(`${path} answered ${response.status}`);
        return response.text();
      },
      today: () => new Date().toISOString().slice(0, 10),
    });
  }

  return {
    [MCP_PATH]: (request, assets) => createMcpServer({ context: context(request, assets), onError: (error, method) => onError(error, `mcp ${method}`) })(request),
    [SEARCH_PATH]: async (request, assets) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') return searchResponse.methodNotAllowed();
      try {
        return await searchResponse(new URL(request.url), await archive(request, assets), request.method === 'HEAD');
      } catch (error) {
        onError(error, 'search');
        return searchResponse.unavailable();
      }
    },
  };
}
