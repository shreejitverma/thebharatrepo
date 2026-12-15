/**
 * Names of the MCP server (src/lib/agents/mcp.ts) that the discovery files (src/lib/agents/discovery.ts) publish.
 * A file of their own, so that the build can write the server card without loading the MCP SDK.
 */

export const MCP_PATH = '/mcp';
export const MCP_SERVER_NAME = 'com.thebharatrepo/archive';
export const MCP_SERVER_VERSION = '1.0.0';
/**
 * Every tool, in the order tools/list gives them: the page tools first (search over the agent index, any page as
 * Markdown), then the structured record tools over the open data export (src/lib/mcp/tools.ts).
 */
export const MCP_TOOL_NAMES = ['search_archive', 'read_page', 'browse_archive', 'get_overview', 'get_entity', 'get_article', 'get_source', 'list_debates', 'get_debate', 'timeline', 'cite', 'get_family', 'get_lineage'] as const;
