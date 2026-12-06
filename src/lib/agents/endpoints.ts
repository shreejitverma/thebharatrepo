/**
 * Addresses and identities of the machine interfaces for AI agents, in one dependency-free module: the build
 * (scripts/build-agent-files.ts, through ./discovery.ts), the Cloudflare Worker (src/lib/hosting/worker.ts and
 * src/lib/mcp/) and the browser (src/components/WebMcp.tsx) all import it, so a path is written once.
 *
 * Static files (both hosts serve them as files):
 *   SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH   the MCP Server Card, at the address SEP-2127 recommends (the MCP
 *                                                   endpoint plus /server-card) and at the well-known address
 *                                                   Cloudflare's Agent Readiness scan reads
 *   AI_CATALOG_PATH, ARD_PATH                       the AI Catalog (ARD manifest) naming every interface
 *   AGENT_SKILLS_INDEX_PATH, agentSkillPath()       the Agent Skills Discovery index and its SKILL.md files
 *
 * Worker endpoints (answered only by the Cloudflare Worker; on Vercel they are 404 until the cutover in
 * docs/deploy/cloudflare.md):
 *   MCP_PATH          the remote MCP server (Streamable HTTP)
 *   SEARCH_PATH       Search for Agents: GET ?q= returns Markdown results
 *   A2A_PATH          the A2A agent (JSON-RPC)
 *   OAUTH_ENDPOINTS   the OAuth provider and auth.md agent registration, with their metadata
 */

export const MCP_PATH = '/mcp';
export const SERVER_CARD_PATH = `${MCP_PATH}/server-card`;
export const SERVER_CARD_WELL_KNOWN_PATH = '/.well-known/mcp/server-card.json';
export const AI_CATALOG_PATH = '/.well-known/ai-catalog.json';
export const ARD_PATH = '/.well-known/ard.json';
export const AGENT_SKILLS_INDEX_PATH = '/.well-known/agent-skills/index.json';
export const SEARCH_PATH = '/.well-known/search';

/**
 * The OAuth 2.1 provider (src/lib/oauth/provider.ts): optional bearer tokens for the MCP server, which identify the
 * calling agent for rate limits and attribution and unlock nothing; and auth.md's anonymous agent registration.
 */
export const OAUTH_METADATA_PATH = '/.well-known/oauth-authorization-server';
export const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
/** RFC 9728 metadata of the MCP endpoint itself: the well-known path plus the resource's path. */
export const MCP_PROTECTED_RESOURCE_PATH = `${PROTECTED_RESOURCE_PATH}${MCP_PATH}`;
export const JWKS_PATH = '/.well-known/jwks.json';
export const OAUTH_AUTHORIZE_PATH = '/oauth/authorize';
export const OAUTH_TOKEN_PATH = '/oauth/token';
export const OAUTH_REGISTER_PATH = '/oauth/register';
export const AGENT_IDENTITY_PATH = '/agent/identity';
export const AGENT_CLAIM_PATH = '/agent/identity/claim';
/** The one scope: read the archive. Every interface is readable without a token too. */
export const READ_SCOPE = 'archive:read';

/** The A2A agent (src/lib/a2a/): its card and JSON-RPC endpoint. */
export const AGENT_CARD_PATH = '/.well-known/agent-card.json';
export const A2A_PATH = '/a2a';

export const OAUTH_ENDPOINTS: readonly string[] = [
  OAUTH_METADATA_PATH,
  PROTECTED_RESOURCE_PATH,
  MCP_PROTECTED_RESOURCE_PATH,
  JWKS_PATH,
  OAUTH_AUTHORIZE_PATH,
  OAUTH_TOKEN_PATH,
  OAUTH_REGISTER_PATH,
  AGENT_IDENTITY_PATH,
  AGENT_CLAIM_PATH,
];

/**
 * The Web Bot Auth key directory of the site's outbound bot (src/lib/webbotauth/). A static file on both hosts; on
 * Cloudflare the Worker serves it signed, which a static file cannot be (the signature covers the request's host).
 */
export const BOT_KEY_DIRECTORY_PATH = '/.well-known/http-message-signatures-directory';

/** The Worker's own endpoints: requests to them run the Worker before the asset layer (run_worker_first). */
export const WORKER_ENDPOINTS: readonly string[] = [MCP_PATH, SEARCH_PATH, A2A_PATH, ...OAUTH_ENDPOINTS, BOT_KEY_DIRECTORY_PATH];

export function agentSkillPath(name: string): string {
  return `/.well-known/agent-skills/${name}/SKILL.md`;
}

/** The one published skill: how to research and cite the archive. */
export const RESEARCH_SKILL = 'research-the-archive';

/** Media types. The Server Card's is SEP-2127's; the others are JSON so that every reader accepts them. */
export const SERVER_CARD_TYPE = 'application/mcp-server-card+json';

/** The MCP server's identity: reverse-DNS name (SEP-2127), version of the tool interface (semver). */
export const MCP_SERVER_NAME = 'com.thebharatrepo/archive';
export const MCP_SERVER_TITLE = 'The Bharat Repo archive';
export const MCP_SERVER_VERSION = '1.0.0';

/**
 * Protocol revisions the server answers. 2026-07-28 is modern (per-request metadata, no initialize); the others
 * are legacy revisions served after an `initialize` handshake, statelessly (no session id).
 */
export const MODERN_PROTOCOL_VERSIONS: readonly string[] = ['2026-07-28'];
export const LEGACY_PROTOCOL_VERSIONS: readonly string[] = ['2025-11-25', '2025-06-18', '2025-03-26'];
export const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = [...MODERN_PROTOCOL_VERSIONS, ...LEGACY_PROTOCOL_VERSIONS];

/** Identifiers in the AI Catalog: urn:air:<publisher>:<namespace>:<name>. */
export const CATALOG_PUBLISHER = 'thebharatrepo.com';
export function catalogId(namespace: string, name: string): string {
  return `urn:air:${CATALOG_PUBLISHER}:${namespace}:${name}`;
}
