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
 *   MCP_PATH      the remote MCP server (Streamable HTTP)
 *   SEARCH_PATH   Search for Agents: GET ?q= returns Markdown results
 */

export const MCP_PATH = '/mcp';
export const SERVER_CARD_PATH = `${MCP_PATH}/server-card`;
export const SERVER_CARD_WELL_KNOWN_PATH = '/.well-known/mcp/server-card.json';
export const AI_CATALOG_PATH = '/.well-known/ai-catalog.json';
export const ARD_PATH = '/.well-known/ard.json';
export const AGENT_SKILLS_INDEX_PATH = '/.well-known/agent-skills/index.json';
export const SEARCH_PATH = '/.well-known/search';

/** The Worker's own endpoints: requests to them run the Worker before the asset layer (run_worker_first). */
export const WORKER_ENDPOINTS: readonly string[] = [MCP_PATH, SEARCH_PATH];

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
