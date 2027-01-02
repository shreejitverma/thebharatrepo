/**
 * One run of the monitor: the checks, each asked again after a pause before it counts as failed; the error rate of the site's Workers, where a
 * token to read it is set; and then, if something is wrong or the half hour has come round, the deep check on GitHub.
 *
 * GitHub's own schedule started the "30-minute" monitor every 6.7 hours (median of 82 runs, 2026-12-06 to 2027-01-01). Started from here it runs on
 * time, and it is also the alarm: a failed run is mailed by GitHub to the person whose token started it. Nothing is
 * stored between runs. GitHub's list of runs says whether an alarm has been raised already.
 *
 * Secrets (docs/deploy/incident-guide.md, "The monitor"), each optional:
 *   GITHUB_TOKEN      a fine-grained token for this repository alone, Actions: read and write
 *   ALERT_WEBHOOK     an address that takes a POST of plain text (ntfy.sh, a chat's incoming webhook), for a message on a phone
 *   ANALYTICS_TOKEN   Account Analytics: Read, with ACCOUNT_ID, for the error rate
 */

import { ask, type Check } from './checks';

export interface MonitorEnv {
  GITHUB_TOKEN?: string;
  ALERT_WEBHOOK?: string;
  ANALYTICS_TOKEN?: string;
  ACCOUNT_ID?: string;
}

export interface Report {
  problems: string[];
  log: string[];
  /** Why nobody was told of the problems, when there are some and no alarm went out. */
  undelivered: string | null;
}

const RETRY_MS = 20_000;
/** No second alarm while one from the last half hour stands. */
const QUIET_MS = 30 * 60_000;
const DEEP_CHECK_MINUTES = 30;
const WORKFLOW = 'https://api.github.com/repos/shreejitverma/thebharatrepo/actions/workflows/production-monitor.yml';
/** Errors of a Worker in the last quarter of an hour that count as a fault: this many, and this share of its requests. */
const ERRORS = { least: 20, share: 0.02 } as const;

interface Options {
  checks: readonly Check[];
  env: MonitorEnv;
  at: Date;
  get?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

const github = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'thebharatrepo-monitor' });

/** Only a recent confirmed alarm can suppress another notification. */
async function alarmStands(token: string, at: Date, get: typeof fetch): Promise<boolean> {
  const response = await get(`${WORKFLOW}/runs?per_page=5`, { headers: github(token) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to the list of runs`);
  const { workflow_runs: runs } = (await response.json()) as { workflow_runs: { display_title: string; status: string; conclusion: string | null; updated_at: string }[] };
  return runs.some((r) => r.display_title === 'Confirmed production alarm' && at.getTime() - Date.parse(r.updated_at) < QUIET_MS &&
    (r.status !== 'completed' || r.conclusion === 'failure'));
}

async function startDeepCheck(token: string, reason: string, alarm: boolean, get: typeof fetch): Promise<void> {
  const response = await get(`${WORKFLOW}/dispatches`, { method: 'POST', headers: github(token), body: JSON.stringify({ ref: 'main', inputs: { alarm, reason: reason.slice(0, 900) } }) });
  if (response.status !== 204 && response.status !== 200) throw new Error(`GitHub answered ${response.status} to the start of the deep check`);
}

/** The Workers of the site whose requests fail too often, in words. Cloudflare's figures are a few minutes behind. */
async function workerErrors({ ANALYTICS_TOKEN: token, ACCOUNT_ID: account }: MonitorEnv, at: Date, get: typeof fetch): Promise<string[]> {
  if (!token || !account) return [];
  const query = `query($account: String!, $from: Time!, $to: Time!) { viewer { accounts(filter: { accountTag: $account }) { workersInvocationsAdaptive(limit: 100, filter: { scriptName_like: "thebharatrepo%", datetime_geq: $from, datetime_leq: $to }) { sum { requests errors } dimensions { scriptName } } } } }`;
  const response = await get('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { account, from: new Date(at.getTime() - 15 * 60_000).toISOString(), to: at.toISOString() } }),
  });
  const answer = (await response.json()) as { data?: { viewer: { accounts: { workersInvocationsAdaptive: { sum: { requests: number; errors: number }; dimensions: { scriptName: string } }[] }[] } }; errors?: { message: string }[] | null };
  if (!response.ok || answer.errors?.length || !answer.data) throw new Error(`the error rate could not be read: ${response.status} ${answer.errors?.[0]?.message ?? ''}`.trim());
  const totals = new Map<string, { requests: number; errors: number }>();
  for (const { sum, dimensions } of answer.data.viewer.accounts.flatMap((a) => a.workersInvocationsAdaptive)) {
    const t = totals.get(dimensions.scriptName) ?? { requests: 0, errors: 0 };
    totals.set(dimensions.scriptName, { requests: t.requests + sum.requests, errors: t.errors + sum.errors });
  }
  return [...totals].filter(([, t]) => t.errors >= ERRORS.least && t.errors / t.requests >= ERRORS.share).map(([name, t]) => `the Worker ${name}: ${t.errors} of ${t.requests} requests failed in 15 minutes`);
}

export async function run({ checks, env, at, get = fetch, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }: Options): Promise<Report> {
  const log: string[] = [];
  // One after another: a check that asks for Markdown must come before the one that asks for the page.
  const failed: Check[] = [];
  for (const check of checks) if (await ask(check, get)) failed.push(check);
  const problems: string[] = [];
  if (failed.length) {
    await wait(RETRY_MS);
    for (const check of failed) {
      const problem = await ask(check, get);
      if (problem) problems.push(`${check.name} (${check.url}) ${problem}`);
      else log.push(`monitor: ${check.name} failed once and then passed`);
    }
  }
  try {
    problems.push(...(await workerErrors(env, at, get)));
  } catch (error) {
    // Not being able to read a figure is no fault of the site; it is logged, and the checks above stand.
    log.push(`monitor: ${(error as Error).message}`);
  }
  log.push(problems.length ? `monitor: ${problems.length} problem(s): ${problems.join('; ')}` : `monitor: ${checks.length} checks passed`);

  const due = at.getUTCMinutes() % DEEP_CHECK_MINUTES < 5;
  const undelivered: string[] = [];
  let told = false;
  let raise = problems.length > 0;
  if (env.GITHUB_TOKEN && (raise || due)) {
    try {
      if (raise && (await alarmStands(env.GITHUB_TOKEN, at, get))) {
        log.push('monitor: an alarm already stands');
        raise = false;
        told = true;
      } else {
        await startDeepCheck(env.GITHUB_TOKEN, problems.length ? problems.join('; ') : 'the half-hourly deep check', raise, get);
        told = true;
      }
    } catch (error) {
      undelivered.push((error as Error).message);
    }
  }
  if (env.ALERT_WEBHOOK && raise) {
    try {
      const response = await get(env.ALERT_WEBHOOK, { method: 'POST', body: `thebharatrepo.com: ${problems.join('; ')}` });
      if (!response.ok) throw new Error(`the webhook answered ${response.status}`);
      told = true;
    } catch (error) {
      undelivered.push((error as Error).message);
    }
  }
  if (!env.GITHUB_TOKEN && !env.ALERT_WEBHOOK && raise) undelivered.push('neither GITHUB_TOKEN nor ALERT_WEBHOOK is set');
  for (const reason of undelivered) log.push(`monitor: ${reason}`);
  // A deep check that could not be started is a fault of the alarm itself, and shows even while the site is well.
  return { problems, log, undelivered: undelivered.length && !told ? [...problems, ...undelivered].join('; ') : null };
}
