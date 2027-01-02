/**
 * The Workers a build is deployed as, and the Wrangler configuration of each. With every switch off (./switches.ts) there is one, the
 * site, exactly as wrangler.jsonc says. `agentsWorker` adds the agents' Worker, and `languageWorkers` one Worker for each
 * language named there, which holds the pages of that language and nothing else of the site.
 *
 * Every Worker is complete: what it serves is uploaded with it, so each can be deployed, checked and rolled back alone.
 */

import type { Locale } from '../../i18n/locales';
import { AGENTS_BINDING, AGENTS_ENTRYPOINT } from './agents-binding';
import { languageWorkerFirstPatterns, workerFirstPatterns } from './cloudflare';
import { languageAssets, languageBinding } from './language-binding';
import type { Switches } from './switches';

/** The fields of a Wrangler configuration this repository reads or changes; the rest are passed on as they are. */
export interface WorkerConfig {
  $schema: string;
  name: string;
  main: string;
  services?: { binding: string; service: string; entrypoint?: string }[];
  [field: string]: unknown;
}
/** The configuration of a Worker with static assets: every one but the monitor's. */
export interface WranglerConfig extends WorkerConfig {
  assets: { directory: string; binding: string; html_handling: string; not_found_handling?: string; run_worker_first: string[] | boolean };
}

/** A .jsonc file whose comments are whole lines, as the two configurations' are; no value in them starts a line with "//". */
export function parseJsonc(text: string): unknown {
  return JSON.parse(
    text
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n'),
  );
}

export interface Deployment {
  /** "site", "agents" or a language: what the deploy script, its log and scripts/verify-production.sh call it. */
  id: string;
  /** The configuration's file in build/cloudflare. */
  file: string;
  config: WorkerConfig;
}

/** From build/cloudflare, where the configurations are written, to a path of the repository. */
const fromBuild = (file: string) => `../../${file.replace(/^\.\//, '')}`;

function inBuildDirectory(config: WranglerConfig): WranglerConfig {
  return { ...config, $schema: fromBuild(config.$schema), main: fromBuild(config.main), assets: { ...config.assets, directory: fromBuild(config.assets.directory) } };
}

/**
 * Every Worker of this build, in the order they are deployed: first the ones the site's Worker calls, which are of no use to
 * anyone until it does, then the site. A binding to a Worker that does not exist would fail the deploy.
 */
export function deployments({ site, agents, monitor }: { site: WranglerConfig; agents: WranglerConfig; monitor: WorkerConfig }, on: Switches): Deployment[] {
  const list: Deployment[] = [];
  const services: NonNullable<WranglerConfig['services']> = [];
  if (on.agentsWorker) {
    list.push({ id: 'agents', file: 'wrangler.agents.json', config: inBuildDirectory({ ...agents, ratelimits: site.ratelimits }) });
    services.push({ binding: AGENTS_BINDING, service: agents.name, entrypoint: AGENTS_ENTRYPOINT });
  }
  // The limits are the endpoints': they go where the endpoints are.
  const withoutLimits = { ...site };
  delete withoutLimits.ratelimits;
  for (const locale of on.languageWorkers) {
    list.push({ id: locale, file: `wrangler.${locale}.json`, config: languageConfig(withoutLimits, locale, on) });
    services.push({ binding: languageBinding(locale), service: `${site.name}-${locale}` });
  }
  const own = inBuildDirectory(on.agentsWorker ? withoutLimits : site);
  list.push({
    id: 'site',
    file: 'wrangler.json',
    config: {
      ...own,
      main: on.agentsWorker ? fromBuild('cloudflare/site.ts') : own.main,
      assets: { ...own.assets, run_worker_first: workerFirstPatterns(on) },
      ...(services.length ? { services } : {}),
    },
  });
  // Last, so that it never watches a site that is in the middle of a deploy for the first time. It serves nothing, so it has no assets.
  if (on.monitorWorker) list.push({ id: 'monitor', file: 'wrangler.monitor.json', config: { ...monitor, $schema: fromBuild(monitor.$schema), main: fromBuild(monitor.main) } });
  return list;
}

function languageConfig(site: WranglerConfig, locale: Locale, on: Switches): WranglerConfig {
  const config = inBuildDirectory(site);
  const first = languageWorkerFirstPatterns(locale, on);
  return {
    ...config,
    name: `${site.name}-${locale}`,
    main: fromBuild('cloudflare/language.ts'),
    assets: { ...config.assets, directory: languageAssets(locale), run_worker_first: first.length ? first : false },
  };
}
