import fs from 'node:fs';
import { parse } from 'yaml';
import { cloudflareBuild, deploymentHost } from '../src/lib/hosting/target';
import { describe, expect, it } from 'vitest';
import type { BuildStamp } from './build-cloudflare';
import { markdownRuleProblem, refusal, release, type ReleaseSteps } from './cloudflare-deploy';

const COMMIT = 'a'.repeat(40);
const good: BuildStamp = { deployable: true, reason: null, commit: COMMIT, contentRoots: ['content'], switches: [], workers: [{ id: 'site', config: 'wrangler.json', files: 68000 }], files: 68000, bytes: 1, builtAt: '2026-12-06T00:00:00.000Z' };

describe('the Cloudflare deploy guard', () => {
  it('deploys only a build made for deployment, from the commit checked out, that has not changed since', () => {
    expect(refusal(good, COMMIT, { site: 68000 })).toBeNull();
    // A checkout that cannot name its commit (no .git) does not block a build that could.
    expect(refusal(good, null, { site: 68000 })).toBeNull();
    expect(refusal(null, COMMIT, {})).toMatch(/no Cloudflare build/);
    // The end-to-end build holds the fixture records; a preview build holds unpublished debates.
    expect(refusal({ ...good, deployable: false, reason: 'built without DEPLOY_TARGET=cloudflare', contentRoots: ['content', 'e2e/fixtures/content'] }, COMMIT, { site: 68000 })).toMatch(/must not be deployed: built without DEPLOY_TARGET/);
    expect(refusal({ ...good, deployable: false, reason: 'built with DEBATES_PREVIEW=1' }, COMMIT, { site: 68000 })).toMatch(/must not be deployed/);
    expect(refusal(good, 'b'.repeat(40), { site: 68000 })).toMatch(/made from aaaaaaaaaaaa and the checkout is at bbbbbbbbbbbb/);
    expect(refusal(good, COMMIT, { site: 67999 })).toMatch(/changed after the build/);
  });

  it('makes pages static assets only when the zone already answers a request for Markdown', () => {
    const zone = { status: 200, contentType: 'text/markdown; charset=utf-8', asset: '/home.md' };
    expect(markdownRuleProblem('/', zone)).toBeNull();
    expect(markdownRuleProblem('/', { ...zone, asset: null })).toMatch(/no proof/);
    expect(markdownRuleProblem('/archive/person/ashoka', zone)).toMatch(/no proof/);
    expect(markdownRuleProblem('/archive/person/ashoka', { ...zone, asset: '/archive/person/ashoka.md' })).toBeNull();
    expect(markdownRuleProblem('/', { ...zone, contentType: 'text/html' })).toMatch(/answered 200 text\/html/);
  });

  it('releases one Worker at a time, rolls back only the one that fails its check, and leaves the later ones alone', async () => {
    const workers = ['agents', 'hi', 'site'].map((id) => ({ id, config: `wrangler.${id}.json`, files: 1 }));
    const attempt = async (unhealthy: Record<string, number>, rollsBack = true) => {
      const log: string[] = [];
      const steps: ReleaseSteps = {
        deploy: (w) => log.push(`deploy ${w.id}`),
        healthy: (part) => { const bad = (unhealthy[part] ?? 0) > 0; if (bad) unhealthy[part] -= 1; log.push(`${part} ${bad ? 'bad' : 'good'}`); return !bad; },
        rollback: (w) => { log.push(`rollback ${w.id}`); return rollsBack; },
        wait: async () => undefined,
        log: () => undefined,
      };
      const error = await release(workers, steps).then(() => null, (e: Error) => e.message);
      return { log, error };
    };
    expect(await attempt({})).toEqual({ error: null, log: ['deploy agents', 'agents good', 'deploy hi', 'hi good', 'deploy site', 'all good'] });
    // One bad answer while a deploy spreads is not a bad deploy.
    expect((await attempt({ hi: 1 })).error).toBeNull();
    expect(await attempt({ hi: 2 })).toEqual({ error: 'hi failed its check and was rolled back; site not deployed', log: ['deploy agents', 'agents good', 'deploy hi', 'hi bad', 'hi bad', 'rollback hi', 'hi good'] });
    expect((await attempt({ all: 3 })).error).toMatch(/still failing after rollback/);
    expect((await attempt({ agents: 2 }, false)).error).toMatch(/rollback failed.*hi and site not deployed/);
    expect((await attempt({ all: 3 })).log.slice(-4)).toEqual(['all bad', 'all bad', 'rollback site', 'all bad']);
    expect((await attempt({ agents: 2 }, false)).log).toEqual(['deploy agents', 'agents bad', 'agents bad', 'rollback agents']);
  });

  it('can reach the guarded release after a deployable build on a main push', () => {
    type Step = { run?: string; if?: string; id?: string };
    const ci = parse(fs.readFileSync('.github/workflows/ci.yml', 'utf8')) as {
      on: { push: { branches: string[] } };
      jobs: Record<string, { if?: string; needs?: string[]; steps: Step[] }>;
    };
    expect(ci.on.push.branches).toContain('main');
    const job = ci.jobs['deploy-cloudflare'];
    expect(job.if).toBe("github.event_name == 'push' && github.ref == 'refs/heads/main'");
    for (const name of job.needs ?? []) {
      expect(ci.jobs[name]).toBeDefined();
      expect(ci.jobs[name].if).toBeUndefined();
    }
    const configured = job.steps.findIndex((s) => s.id === 'cloudflare');
    expect(configured).toBeGreaterThanOrEqual(0);
    const steps = job.steps.slice(configured + 1).filter((s) => !s.if || s.if === "steps.cloudflare.outputs.configured == 'true'");
    const commands = steps.flatMap((s) => s.run?.trim().split('\n') ?? []);
    const build = commands.indexOf('npm run build:cloudflare');
    expect(build).toBeGreaterThanOrEqual(0);
    expect(commands.indexOf('npm run deploy:cloudflare -- release')).toBeGreaterThan(build);
    for (const { steps } of Object.values(ci.jobs)) {
      for (const step of steps) expect(step.run ?? '').not.toMatch(/\bwrangler\s+(deploy|versions)\b/);
    }

    // Follow npm aliases and their environment assignments without executing an upload.
    const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
    function expand(name: string, inherited: Record<string, string> = {}): { command: string; env: Record<string, string> }[] {
      return scripts[name].split('&&').flatMap((part) => {
        const words = part.trim().split(/\s+/);
        const env = { ...inherited };
        while (/^\w+=/.test(words[0])) {
          const [key, value] = words.shift()!.split('=');
          env[key] = value;
        }
        return words[0] === 'npm' && words[1] === 'run' ? expand(words[2], env) : [{ command: words.join(' '), env }];
      });
    }
    for (const [name, production] of [['build:cloudflare', true], ['build:cloudflare:e2e', false]] as const) {
      const actions = expand(name);
      for (const command of ['next build', 'tsx scripts/build-cloudflare.ts']) {
        const { env } = actions.find((action) => action.command === command)!;
        expect(cloudflareBuild(env)).toBe(true);
        expect(deploymentHost(env)).toBe(production ? 'Cloudflare' : null);
        expect(env.CONTENT_ROOTS).toBe(production ? undefined : 'content:e2e/fixtures/content');
      }
    }
    expect(expand('deploy:cloudflare')).toEqual([{ command: 'tsx scripts/cloudflare-deploy.ts', env: {} }]);
  });
});
