import fs from 'node:fs';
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

  it('is the only way the package scripts and CI reach Cloudflare, and the deployable build names no content root', () => {
    const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
    expect(scripts['build:cloudflare']).toBe('DEPLOY_TARGET=cloudflare npm run build:cloudflare:steps');
    expect(scripts['build:cloudflare:steps']).not.toContain('CONTENT_ROOTS');
    // The end-to-end export loads the fixture records and so never declares itself a deployment.
    expect(scripts['build:cloudflare:e2e']).toContain('CONTENT_ROOTS=content:e2e/fixtures/content');
    expect(scripts['build:cloudflare:e2e']).not.toContain('DEPLOY_TARGET');
    expect(scripts['deploy:cloudflare']).toBe('tsx scripts/cloudflare-deploy.ts');
    const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
    const direct = ci.split('\n').filter((line) => /wrangler (deploy|versions)/.test(line) && !line.trim().startsWith('#'));
    expect(direct).toEqual([]);
    expect(ci).toContain('npm run deploy:cloudflare -- release');
  });
});
