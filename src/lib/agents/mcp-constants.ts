/**
 * Names of the MCP server (src/lib/agents/mcp.ts) that the discovery files (src/lib/agents/discovery.ts) publish.
 * A file of their own, so that the build can write the server card without loading the MCP SDK.
 */

export const MCP_PATH = '/mcp';
export const MCP_SERVER_NAME = 'com.thebharatrepo/archive';
export const MCP_SERVER_VERSION = '1.0.0';
export const MCP_TOOL_NAMES = ['search_archive', 'read_page', 'browse_archive', 'get_overview'] as const;
