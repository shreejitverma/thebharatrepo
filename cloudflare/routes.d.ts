/**
 * The Worker's data is generated (scripts/build-cloudflare.ts writes build/cloudflare/routes.json and mcp.json), so a
 * fresh checkout has no such files. These declarations give the imports in worker.ts their types either way.
 */
declare module '*/build/cloudflare/routes.json' {
  const routes: import('../src/lib/hosting/worker').WorkerRoutes;
  export default routes;
}

declare module '*/build/cloudflare/mcp.json' {
  const data: import('../src/lib/mcp/worker').AgentData;
  export default data;
}
