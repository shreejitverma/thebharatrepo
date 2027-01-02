import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { ask, foreignScripts, productionChecks, type Check } from './checks';
import { run, type MonitorEnv } from './run';

const SITE = 'https://www.thebharatrepo.com';
const PAGE = `<!DOCTYPE html><html lang="hi"><link rel="stylesheet" href="/a.css"><script src="/_next/static/a.js"></script><script src="https://static.cloudflareinsights.com/beacon.min.js"></script>The Bharat Repo Ashoka <link href="/pagefind/pagefind.js">`;
const html = (body = PAGE, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

/** The live site when all is well. */
function healthy(url: string, init?: RequestInit): Response {
  const accept = new Headers(init?.headers).get('accept') ?? '';
  const { pathname, host } = new URL(url);
  if (host === 'thebharatrepo.com') return new Response(null, { status: 308, headers: { Location: `${SITE}/hi/archive?type=person` } });
  if (host === 'media.test') return new Response('x', { headers: { 'Content-Type': 'image/avif' } });
  if (pathname === '/mcp') return Response.json({ result: { serverInfo: {} } });
  if (pathname === '/no-such-page') return html(PAGE, 404);
  if (pathname.endsWith('.json')) return Response.json({ languages: { en: { page_count: 1 } } });
  if (accept === 'text/markdown') return new Response('# Ashoka', { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
  return html();
}

const checks = productionChecks(SITE, 'https://media.test/v1/a/320.avif');
/** A quarter past, so that the half-hourly deep check is not due. */
const AT = new Date('2027-01-01T10:15:00Z');

interface World { site?: (url: string, init?: RequestInit) => Response; runs?: unknown[]; dispatch?: number; graphql?: unknown }
function world({ site = healthy, runs = [], dispatch = 204, graphql }: World) {
  const sent: { url: string; body: string }[] = [];
  const get = (async (input: string, init?: RequestInit) => {
    if (init?.method === 'POST' && !input.startsWith(SITE)) sent.push({ url: input, body: String(init.body) });
    if (input.includes('/runs?')) return Response.json({ workflow_runs: runs });
    if (input.includes('/dispatches')) return new Response(null, { status: dispatch });
    if (input.includes('/graphql')) return Response.json(graphql);
    if (input === 'https://hook.test/') return new Response('ok');
    return site(input, init);
  }) as typeof fetch;
  return { get, sent, alarms: () => sent.filter((s) => s.url.includes('/dispatches')).map((s) => JSON.parse(s.body).inputs.reason as string) };
}
const go = (w: ReturnType<typeof world>, env: MonitorEnv = { GITHUB_TOKEN: 't' }, at = AT) => run({ checks, env, at, get: w.get, wait: async () => undefined });

describe('the checks', () => {
  it('pass on a healthy site, asking for Markdown before the page at the same address', async () => {
    const w = world({});
    for (const check of checks) expect(await ask(check, w.get), check.name).toBeNull();
    expect(checks.slice(0, 2).map((c) => [c.url, c.accept])).toEqual([[`${SITE}/archive/person/ashoka`, 'text/markdown'], [`${SITE}/archive/person/ashoka`, undefined]]);
    expect(productionChecks(SITE, null).some((c) => c.name === 'a picture')).toBe(false);
  });

  it('name each fault the site has had, or could have', async () => {
    const fault = async (name: string, response: () => Response) => ask(checks.find((c) => c.name === name) as Check, (async () => response()) as unknown as typeof fetch);
    expect(await fault('a record', () => new Response('# Ashoka', { headers: { 'Content-Type': 'text/markdown' } }))).toBe('is text/markdown, not a page');
    expect(await fault('the home page', () => html(PAGE, 503))).toBe('status 503');
    expect(await fault('the home page', () => html('<p>The Bharat Repo'))).toBe('is not a whole page with its styles');
    expect(await fault('the home page', () => html(PAGE.replace('The Bharat Repo', 'Parked')))).toBe('does not say "The Bharat Repo"');
    expect(await fault('the home page', () => html(PAGE + 'x'.repeat(200_000)))).toMatch(/KB unpacked, over 170 KB/);
    expect(await fault('the home page', () => html(`${PAGE}<script async src="https://evil.test/x.js"></script>`))).toBe('loads scripts from evil.test');
    expect(await fault('the Hindi home page', () => html(PAGE + 'क'.repeat(60_000)))).toMatch(/180 KB unpacked, over 170 KB/);
    expect(await fault('the apex', () => new Response(null, { status: 503 }))).toMatch(/expected a redirect to www/);
    expect(await ask(checks[0], (async () => { throw new Error('connection refused'); }) as unknown as typeof fetch)).toBe('no answer: connection refused');
    let clock = 0;
    expect(await ask(checks[2], (async () => html()) as unknown as typeof fetch, () => (clock += 9000))).toBe('took 9.0 s');
  });

  it('know the scripts of the site and of Cloudflare analytics, and no others', () => {
    expect(foreignScripts(PAGE, SITE)).toEqual([]);
    expect(foreignScripts('<script src="//cdn.test/a.js"></script><script>inline</script>', SITE)).toEqual(['cdn.test']);
  });
});

describe('a run of the monitor', () => {
  const down = (url: string, init?: RequestInit) => (new URL(url).pathname === '/hi' ? html('', 503) : healthy(url, init));

  it('is silent when all is well, and starts the deep check on the half hour', async () => {
    const quiet = world({});
    expect(await go(quiet)).toMatchObject({ problems: [], undelivered: null });
    expect(quiet.sent).toEqual([]);
    const due = world({});
    await go(due, { GITHUB_TOKEN: 't' }, new Date('2027-01-01T10:30:04Z'));
    expect(due.alarms()).toEqual(['the half-hourly deep check']);
  });

  it('raises the alarm for a fault that lasts, once', async () => {
    const w = world({ site: down });
    const report = await go(w, { GITHUB_TOKEN: 't', ALERT_WEBHOOK: 'https://hook.test/' });
    expect(report.problems).toEqual([`the Hindi home page (${SITE}/hi) status 503`]);
    expect(w.alarms()).toEqual(report.problems);
    expect(w.sent.at(-1)).toEqual({ url: 'https://hook.test/', body: `thebharatrepo.com: ${report.problems[0]}` });
    const routine = world({ site: down, runs: [{ status: 'in_progress', updated_at: AT.toISOString(), display_title: 'Production monitor' }] });
    await go(routine, { GITHUB_TOKEN: 't', ALERT_WEBHOOK: 'https://hook.test/' });
    expect(routine.sent.map((s) => s.url)).toEqual([expect.stringContaining('/dispatches'), 'https://hook.test/']);
    for (const runs of [[{ status: 'in_progress', conclusion: null, updated_at: AT.toISOString() }], [{ status: 'completed', conclusion: 'failure', updated_at: '2027-01-01T10:00:00Z' }]]) {
      const standing = world({ site: down, runs: runs.map((r) => ({ ...r, display_title: 'Confirmed production alarm' })) });
      expect((await go(standing, { GITHUB_TOKEN: 't', ALERT_WEBHOOK: 'https://hook.test/' })).undelivered).toBeNull();
      expect(standing.sent).toEqual([]);
    }
    const old = world({ site: down, runs: [{ display_title: 'Confirmed production alarm', status: 'completed', conclusion: 'failure', updated_at: '2027-01-01T09:30:00Z' }] });
    await go(old);
    expect(old.alarms()).toHaveLength(1);
  });

  it('makes a token-only picture alarm fail the workflow even when other checks pass', async () => {
    const workflow = parse(fs.readFileSync('.github/workflows/production-monitor.yml', 'utf8'));
    const step = workflow.jobs.check.steps.find((s: { id?: string }) => s.id === 'alarm');
    for (const broken of [false, true]) {
      const w = world({ site: (url, init) => broken && url.startsWith('https://media.test') ? html('', 503) : healthy(url, init) });
      await go(w, { GITHUB_TOKEN: 't' }, new Date('2027-01-01T10:30:04Z'));
      const { inputs } = JSON.parse(w.sent[0].body);
      expect(inputs.alarm).toBe(broken);
      expect(step.env.ALARM).toBe('${{ inputs.alarm }}');
      expect(spawnSync('bash', ['-e', '-c', step.run], { env: { NODE_ENV: 'test', ALARM: String(inputs.alarm) } }).status).toBe(broken ? 1 : 0);
    }
  });

  it('lets one bad answer pass', async () => {
    let first = true;
    const w = world({ site: (url, init) => { if (new URL(url).pathname === '/hi' && first) { first = false; return html('', 502); } return healthy(url, init); } });
    const report = await go(w);
    expect(report.problems).toEqual([]);
    expect(report.log[0]).toMatch(/failed once and then passed/);
    expect(w.sent).toEqual([]);
  });

  it('fails itself when it can tell nobody, so that the silence shows', async () => {
    expect((await go(world({ site: down }), {})).undelivered).toMatch(/status 503; neither GITHUB_TOKEN nor ALERT_WEBHOOK is set/);
    expect((await go(world({ site: down, dispatch: 401 }))).undelivered).toMatch(/GitHub answered 401/);
    // The webhook got through, so somebody knows.
    expect((await go(world({ site: down, dispatch: 401 }), { GITHUB_TOKEN: 't', ALERT_WEBHOOK: 'https://hook.test/' })).undelivered).toBeNull();
    expect((await go(world({ dispatch: 401 }), { GITHUB_TOKEN: 't' }, new Date('2027-01-01T10:00:00Z'))).undelivered).toMatch(/GitHub answered 401/);
  });

  it('counts a Worker that fails too often, and does not take an unreadable figure for a fault', async () => {
    const figures = (errors: number, requests: number) => ({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [{ sum: { requests, errors }, dimensions: { scriptName: 'thebharatrepo-agents' } }] }] } }, errors: null });
    const env = { GITHUB_TOKEN: 't', ANALYTICS_TOKEN: 'a', ACCOUNT_ID: 'i' };
    expect((await go(world({ graphql: figures(50, 1000) }), env)).problems).toEqual(['the Worker thebharatrepo-agents: 50 of 1000 requests failed in 15 minutes']);
    expect((await go(world({ graphql: figures(19, 20) }), env)).problems).toEqual([]);
    expect((await go(world({ graphql: figures(50, 100_000) }), env)).problems).toEqual([]);
    const unreadable = await go(world({ graphql: { errors: [{ message: 'not authorized' }] } }), env);
    expect(unreadable.problems).toEqual([]);
    expect(unreadable.log[0]).toMatch(/could not be read: 200 not authorized/);
  });
});
