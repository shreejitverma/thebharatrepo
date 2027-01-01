/**
 * What is switched on in the Cloudflare deployment. Each switch is a change to how production is served that needs the
 * owner first (a zone rule, a hostname, a second Worker), so the code for both states is in the repository and the
 * present way stays on until the line here is changed, in a pull request of its own: CI then tests exactly what will be
 * deployed, and a revert is the way back. docs/deploy/cloudflare.md, "Switches", has the order and the owner's steps.
 *
 * SITE_SWITCHES=staticPages,... turns switches on for one local or test build. A build for deployment refuses it, so
 * production is only ever what is committed here.
 *
 * Dependency-free: the build scripts, the tests and next.config.ts read it.
 */

export interface Switches {
  /**
   * Every page is a free static asset: the Worker no longer runs for the home page, the Kaalchakra, English records and
   * articles. Needs the two URL rewrite rules of src/lib/hosting/zone-rules.ts in the zone, which answer a request for
   * Markdown instead of the Worker.
   */
  staticPages: boolean;
  /**
   * Pictures come from the site's own host in fixed sizes (src/lib/content/media.ts), where the last media-sync verified them; the others stay
   * as they are. Needs the bucket thebharatrepo-media connected to media.thebharatrepo.com.
   */
  pictures: boolean;
}

export const SWITCHES: Readonly<Switches> = {
  staticPages: false,
  pictures: false,
};

type Env = Readonly<Record<string, string | undefined>>;

/** The switches of this build: SWITCHES, with those SITE_SWITCHES names turned on. */
export function switches(env: Env = process.env): Switches {
  const named = (env.SITE_SWITCHES ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (named.length && (env.DEPLOY_TARGET || env.WORKERS_CI || env.CF_PAGES || env.VERCEL)) {
    throw new Error('SITE_SWITCHES is for local and test builds; a deployment is built with the switches committed in src/lib/hosting/switches.ts');
  }
  const unknown = named.filter((name) => !Object.hasOwn(SWITCHES, name));
  if (unknown.length) throw new Error(`SITE_SWITCHES names ${unknown.join(', ')}; the switches are ${Object.keys(SWITCHES).join(', ')}`);
  return { ...SWITCHES, ...Object.fromEntries(named.map((name) => [name, true])) };
}
