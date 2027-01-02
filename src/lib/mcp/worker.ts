/**
 * The agent endpoints the Cloudflare Worker answers itself (src/lib/agents/endpoints.ts): the MCP server at /mcp,
 * the A2A agent at /a2a (src/lib/a2a/server.ts), Search for Agents at /.well-known/search, and the OAuth provider
 * (src/lib/oauth/provider.ts). The MCP server and
 * the search read the archive from the static assets (./agent-files.ts): what every answer may need once per Worker
 * isolate, its Hindi text once per isolate when a request first needs it, the whole record of an entity when it is asked for, and each page's
 * Markdown rendition when a tool returns it.
 *
 * Every endpoint is rate limited (src/lib/agents/rate-limit.ts): by client address, or by registered agent for a
 * request with a valid access token. A token that is present but invalid is refused with 401 on the MCP server, so
 * a client knows to fetch a new one; an anonymous request is always served.
 *
 * Cost: docs/deploy/cloudflare.md, "How the MCP server reads the archive".
 */

import { createA2AServer } from '../a2a/server';
import { A2A_PATH, AGENT_IDENTITY_PATH, BOT_KEY_DIRECTORY_PATH, MCP_PATH, OAUTH_REGISTER_PATH, SEARCH_PATH } from '../agents/endpoints';
import { signedDirectoryResponse } from '../webbotauth/directory';
import { rateLimitKey, tooManyRequests, withinLimit } from '../agents/rate-limit';
import { SITE_URL } from '../content/site-url';
import type { Assets, Endpoint, WorkerEnv } from '../hosting/worker';
import { authenticate, createOAuthEndpoints } from '../oauth/provider';
import type { TranslationFileRef } from '../content/translation-files';
import { Archive, ArchiveMismatchError, type ArchiveExport, type Lang, type RecordPack, type TranslationFileExport, type VerifiedIdentifiers } from './archive';
import { searchResponse } from './search';
import type { ToolContext } from './tools';

/** Data generated at build time for the Worker (scripts/build-cloudflare.ts writes build/cloudflare/mcp.json). */
export interface AgentData {
  verifiedIdentifiers: VerifiedIdentifiers;
}

/** Where the files of ./agent-files.ts are. */
const AGENTS_DIRECTORY = '/agents/';
export const ARCHIVE_PATH = `${AGENTS_DIRECTORY}archive.json`;

type OnError = (error: unknown, where: string) => void;

function assetRequest(request: Request, path: string): Request {
  return new Request(new URL(path, request.url), { method: 'GET' });
}

/**
 * Wraps an endpoint in authentication and rate limiting. CORS preflights pass straight through. With `strict`, an
 * invalid bearer token is refused (401); otherwise it is treated as anonymous.
 */
export function guarded(endpoint: Endpoint, onError: OnError, strict: boolean, resourcePath = MCP_PATH): Endpoint {
  return async (request, assets, env) => {
    if (request.method === 'OPTIONS') return endpoint(request, assets, env);
    const caller = await authenticate(request, env, resourcePath);
    if (caller.kind === 'invalid' && strict) return caller.response;
    const key = rateLimitKey(request, caller.kind === 'agent' ? caller.id : null);
    if (!(await withinLimit(env, key, (e) => onError(e, 'rate limit')))) return tooManyRequests(key, new URL(request.url).origin);
    return endpoint(request, assets, env);
  };
}

export interface ArchiveLoader {
  /** The archive, with the text of `lang` (English unless given) read. */
  (request: Request, assets: Assets, lang?: Lang): Promise<Archive>;
}

/** A translation file, checked against its entry in archive.json: its digest ties it to that archive. */
async function readTranslationFile(ref: TranslationFileRef, request: Request, assets: Assets): Promise<TranslationFileExport> {
  const path = `${AGENTS_DIRECTORY}${ref.file}`;
  const response = await assets.fetch(assetRequest(request, path));
  if (response.status === 404) throw new ArchiveMismatchError(`${path} is listed in ${ARCHIVE_PATH} but missing: the assets are from different builds`);
  if (response.status !== 200) throw new Error(`${path} answered ${response.status}`);
  const bytes = await response.arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (digest !== ref.sha256) throw new ArchiveMismatchError(`${path} is not the file ${ARCHIVE_PATH} lists (SHA-256 ${digest}, listed ${ref.sha256}): the assets are from different builds`);
  return JSON.parse(new TextDecoder().decode(bytes)) as TranslationFileExport;
}

/**
 * The archive, read and indexed on first use in this isolate, and its Hindi files on the first request that needs
 * them. A failed load is not kept, so the next request tries again; after a mismatch the archive itself is read again
 * too, since it may be the older of the two.
 */
export function archiveLoader(data: AgentData): ArchiveLoader {
  let loading: Promise<Archive> | null = null;
  let hindi: Promise<Archive> | null = null;

  const english: ArchiveLoader = (request, assets) => {
    loading ??= (async () => {
      const response = await assets.fetch(assetRequest(request, ARCHIVE_PATH));
      if (response.status !== 200) throw new Error(`${ARCHIVE_PATH} answered ${response.status}`);
      // Read for one answer and not kept: the assets binding is the same for the life of the isolate.
      const readPack = async (name: string) => {
        const path = `${AGENTS_DIRECTORY}records/${name}.json`;
        const pack = await assets.fetch(assetRequest(request, path));
        if (pack.status !== 200) throw new Error(`${path} answered ${pack.status}`);
        return (await pack.json()) as RecordPack;
      };
      return new Archive((await response.json()) as ArchiveExport, data.verifiedIdentifiers, SITE_URL, readPack, () => {
        loading = null;
        hindi = null;
      });
    })();
    const current = loading;
    current.catch(() => {
      if (loading === current) loading = null;
    });
    return current;
  };

  return (request, assets, lang = 'en') => {
    if (lang === 'en') return english(request, assets);
    hindi ??= (async () => {
      const archive = await english(request, assets);
      // One at a time, so that only one is held as text.
      const files: TranslationFileExport[] = [];
      for (const ref of archive.hindiFiles()) files.push(await readTranslationFile(ref, request, assets));
      archive.addHindi(files);
      return archive;
    })();
    const current = hindi;
    current.catch((error: unknown) => {
      if (hindi !== current) return;
      hindi = null;
      if (error instanceof ArchiveMismatchError) loading = null;
    });
    return current;
  };
}

/** What the tools read: the archive, and the Markdown renditions from the assets. */
export function toolContext(archive: ArchiveLoader, request: Request, assets: Assets): () => Promise<ToolContext> {
  return async () => ({
    archive: (lang) => archive(request, assets, lang),
    async markdown(path: string) {
      const response = await assets.fetch(assetRequest(request, path));
      if (response.status === 404) return null;
      if (response.status !== 200) throw new Error(`${path} answered ${response.status}`);
      return response.text();
    },
    today: () => new Date().toISOString().slice(0, 10),
  });
}

/**
 * Every agent endpoint, guarded. `mcp` is the MCP server (src/lib/agents/mcp.ts), which cloudflare/worker.ts loads on
 * the first request to /mcp so that the MCP SDK is evaluated only in isolates that serve it; without it /mcp is not an
 * endpoint.
 */
export function createAgentEndpoints(data: AgentData, onError: OnError = () => {}, archive: ArchiveLoader = archiveLoader(data), mcp?: Endpoint): Record<string, Endpoint> {
  const search: Endpoint = async (request, assets) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return searchResponse.methodNotAllowed();
    try {
      return await searchResponse(new URL(request.url), (lang) => archive(request, assets, lang), request.method === 'HEAD');
    } catch (error) {
      onError(error, 'search');
      return searchResponse.unavailable();
    }
  };
  const a2a: Endpoint = (request, assets) => createA2AServer({ context: toolContext(archive, request, assets), onError: (error, method) => onError(error, `a2a ${method}`) })(request);
  /**
   * The bot's key directory: the published file, signed with WEB_BOT_AUTH_PRIVATE_KEY for the host asked for. Without
   * the secret the file as it is; without a published file, declined, so the path gets the 404 page like any other.
   */
  const botKeys: Endpoint = async (request, assets, env) => {
    const file = await assets.fetch(request);
    if (file.status === 404) return null;
    const secret = env.WEB_BOT_AUTH_PRIVATE_KEY;
    if (file.status !== 200 || typeof secret !== 'string' || !secret || request.method !== 'GET') return file;
    try {
      return await signedDirectoryResponse(await file.text(), secret, new URL(request.url).host);
    } catch (error) {
      onError(error, 'bot key directory');
      return assets.fetch(new Request(request.url, { method: 'GET' }));
    }
  };
  const oauth = createOAuthEndpoints(onError);
  return {
    ...oauth,
    // Registration endpoints are rate limited by address, so a loop cannot mint identities without end.
    [OAUTH_REGISTER_PATH]: guarded(oauth[OAUTH_REGISTER_PATH], onError, false),
    [AGENT_IDENTITY_PATH]: guarded(oauth[AGENT_IDENTITY_PATH], onError, false),
    ...(mcp ? { [MCP_PATH]: guarded(mcp, onError, true) } : {}),
    [A2A_PATH]: guarded(a2a, onError, true, A2A_PATH),
    [SEARCH_PATH]: guarded(search, onError, false),
    [BOT_KEY_DIRECTORY_PATH]: botKeys,
  };
}

export type { WorkerEnv };
