/**
 * The Worker's routes are generated (scripts/build-cloudflare.ts writes build/cloudflare/routes.json), so a fresh
 * checkout has no such file. This declaration gives the import in worker.ts its type either way.
 */
declare module '*/build/cloudflare/routes.json' {
  const routes: import('../src/lib/hosting/worker').WorkerRoutes;
  export default routes;
}
