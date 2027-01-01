/**
 * What is switched on in the Cloudflare deployment. Each switch is a change to how production is served that needs the
 * owner first (a zone rule, a hostname, a second Worker), so the code for both states is in the repository and the
 * present way stays on until the line here is changed, in a pull request of its own: CI then tests exactly what will be
 * deployed, and a revert is the way back. docs/deploy/cloudflare.md, "Switches", has the order and the owner's steps.
 *
 * SITE_SWITCHES=staticPages,... turns switches on for one local or test build (languageWorkers: for every language but the default). A build for deployment refuses it, so
 * production is only ever what is committed here.
 *
 * Dependency-free but for the list of languages: the build scripts, the tests and next.config.ts read it.
 */

import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from '../../i18n/locales';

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
  /**
   * The agent endpoints (MCP, A2A, search for agents, OAuth, the bot key directory) are a Worker of their own behind the
   * same addresses (./agents-binding.ts). Needs nothing first: the deploy creates it.
   */
  agentsWorker: boolean;
  /**
   * The languages whose pages are a Worker of their own, with its own limit on files (./deployments.ts): one entry a language, never the default one. Needs the routes
   * that scripts/zone-rules.ts prints for the language.
   */
  languageWorkers: readonly Locale[];
  /** A Worker that checks the live site every five minutes (src/lib/monitor/). Needs its secrets to be able to tell anyone (docs/deploy/incident-guide.md). */
  monitorWorker: boolean;
  /**
   * The open data has its entities in a file for each type and no longer in archive.json (src/lib/content/entity-files.ts), which is another
   * version of its schema. To be switched on before 6,500 records, when archive.json nears the 25 MiB a file may have.
   */
  entityFiles: boolean;
}

/** The names of the switches that are on, as the build stamp and the logs give them: "staticPages", "languageWorkers=hi". */
export function switchedOn(on: Switches): string[] {
  return Object.entries(on).flatMap(([name, value]) => (Array.isArray(value) ? (value.length ? [`${name}=${value.join('+')}`] : []) : value ? [name] : []));
}

export const SWITCHES: Readonly<Switches> = {
  staticPages: false,
  pictures: false,
  agentsWorker: false,
  languageWorkers: [],
  monitorWorker: false,
  entityFiles: false,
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
  return { ...SWITCHES, ...Object.fromEntries(named.map((name) => [name, name === 'languageWorkers' ? LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE) : true])) };
}
