import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BuildStamp } from './build-cloudflare';
import { markdownRuleProblem, refusal } from './cloudflare-deploy';

const COMMIT = 'a'.repeat(40);
const good: BuildStamp = { deployable: true, reason: null, commit: COMMIT, contentRoots: ['content'], switches: [], files: 68000, bytes: 1, builtAt: '2026-12-06T00:00:00.000Z' };

describe('the Cloudflare deploy guard', () => {
  it('deploys only a build made for deployment, from the commit checked out, that has not changed since', () => {
    expect(refusal(good, COMMIT, 68000)).toBeNull();
    // A checkout that cannot name its commit (no .git) does not block a build that could.
    expect(refusal(good, null, 68000)).toBeNull();
    expect(refusal(null, COMMIT, 0)).toMatch(/no Cloudflare build/);
    // The end-to-end build holds the fixture records; a preview build holds unpublished debates.
    expect(refusal({ ...good, deployable: false, reason: 'built without DEPLOY_TARGET=cloudflare', contentRoots: ['content', 'e2e/fixtures/content'] }, COMMIT, 68000)).toMatch(/must not be deployed: built without DEPLOY_TARGET/);
    expect(refusal({ ...good, deployable: false, reason: 'built with DEBATES_PREVIEW=1' }, COMMIT, 68000)).toMatch(/must not be deployed/);
    expect(refusal(good, 'b'.repeat(40), 68000)).toMatch(/made from aaaaaaaaaaaa and the checkout is at bbbbbbbbbbbb/);
    expect(refusal(good, COMMIT, 67999)).toMatch(/changed after the build/);
  });

  it('makes pages static assets only when the zone already answers a request for Markdown', () => {
    const zone = { status: 200, contentType: 'text/markdown; charset=utf-8', contentLocation: null };
    expect(markdownRuleProblem(zone)).toBeNull();
    expect(markdownRuleProblem({ ...zone, contentLocation: '/archive/person/ashoka.md' })).toMatch(/still negotiated by the Worker/);
    expect(markdownRuleProblem({ ...zone, contentType: 'text/html' })).toMatch(/answered 200 text\/html/);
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
    expect(ci).toContain('npm run deploy:cloudflare -- production');
  });
});
