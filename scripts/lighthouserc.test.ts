/**
 * CI splits the Lighthouse pages over the shards of its matrix (.github/workflows/ci.yml). A page that no shard measures
 * would lose its budgets without any check failing, so the shards CI runs must cover every page exactly once.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';

const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

type Config = { ci: { collect: { url: string[] } } };

/** lighthouserc.js as `lhci` loads it with this LHCI_SHARD; undefined leaves the variable unset. */
function load(shard: string | undefined): Config {
  vi.stubEnv('LHCI_SHARD', shard);
  const file = path.join(ROOT, 'lighthouserc.js');
  delete require.cache[require.resolve(file)];
  return require(file) as Config;
}

const urls = (shard: string | undefined) => load(shard).ci.collect.url;

/** The shards of the lighthouse job's matrix, each of which the job passes on as LHCI_SHARD. */
function ciShards(): string[] {
  const workflow = YAML.parse(readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8')) as {
    jobs: { lighthouse: { strategy: { matrix: { include: { shard: string }[] } } } };
  };
  return workflow.jobs.lighthouse.strategy.matrix.include.map((entry) => entry.shard);
}

afterEach(() => vi.unstubAllEnvs());

describe('the Lighthouse shards', () => {
  it('measure, over the CI matrix, every page of an unsharded run exactly once', () => {
    const [, ...everyPage] = urls(undefined);
    const sharded = ciShards().flatMap((shard) => urls(shard).slice(1));
    expect(new Set(everyPage).size).toBe(everyPage.length);
    expect([...sharded].sort()).toEqual([...everyPage].sort());
  });

  it('split the pages evenly, so that no shard takes much longer than another', () => {
    const sizes = ciShards().map((shard) => urls(shard).length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it('each start with the warm-up page, and differ from an unsharded run in nothing but the pages', () => {
    const whole = load(undefined);
    for (const shard of ciShards()) {
      const config = load(shard);
      expect(new URL(config.ci.collect.url[0]).searchParams.get('lhci')).toBe('warmup');
      expect({ ...config.ci, collect: { ...config.ci.collect, url: whole.ci.collect.url } }).toEqual(whole.ci);
    }
  });

  it.each(['', '0/2', '3/2', '2', '1/0', '1/2/3', 'a/b'])('refuse %j rather than measure the wrong pages', (shard) => {
    expect(() => load(shard)).toThrow('LHCI_SHARD');
  });
});
