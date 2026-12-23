/**
 * Where a build is going. Dependency-free, so next.config.ts, the content guards and the build scripts share it.
 *
 * A build can be deployed to either of two hosts (docs/deploy/cloudflare.md). Production is Cloudflare Workers static
 * assets; the Vercel project that served the site before still builds, and serves no production host.
 *
 * - Vercel builds with `npm run build` and sets VERCEL and VERCEL_ENV itself.
 * - Cloudflare is served a static export. BUILD_TARGET=cloudflare switches `next build` to `output: 'export'` and
 *   is all a local or end-to-end build needs. DEPLOY_TARGET=cloudflare does the same and also declares that the
 *   output will be deployed, which is what the guards key on (assertFixturesNotDeployed, assertPreviewNotDeployed).
 *   `npm run build:cloudflare` sets it, and scripts/cloudflare-deploy.ts uploads nothing that was built without it.
 *   WORKERS_CI and CF_PAGES are what Cloudflare's own build services set, should the project ever be built there
 *   instead of in GitHub Actions.
 */

type Env = Readonly<Record<string, string | undefined>>;

export type Host = 'Vercel' | 'Cloudflare';

/** True when `next build` must write a static export for Cloudflare. */
export function cloudflareBuild(env: Env = process.env): boolean {
  return env.BUILD_TARGET === 'cloudflare' || env.DEPLOY_TARGET === 'cloudflare' || !!env.WORKERS_CI || !!env.CF_PAGES;
}

/** The host a build will be deployed to, or null for a build that stays on this machine or in a test job. */
export function deploymentHost(env: Env = process.env): Host | null {
  if (env.VERCEL || env.VERCEL_ENV) return 'Vercel';
  if (env.DEPLOY_TARGET === 'cloudflare' || env.WORKERS_CI || env.CF_PAGES) return 'Cloudflare';
  if (env.DEPLOY_TARGET) throw new Error(`DEPLOY_TARGET=${env.DEPLOY_TARGET} is not a host this site deploys to; the only value is "cloudflare" (Vercel sets its own variables).`);
  return null;
}
