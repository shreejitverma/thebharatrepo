/**
 * On Vercel, next.config.ts must route nothing by request header. Vercel's edge cache keys neither rewrites nor
 * headers on request headers, so a rule that depends on one (Accept: text/markdown, on 6 Dec 2026) caches the answer
 * meant for one client and serves it to everyone. Everything negotiated lives in the Cloudflare Worker, which sends
 * Vary and caches no HTML.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

type Condition = { type: string; key?: string };
type Rule = { source: string; has?: Condition[]; missing?: Condition[] };

const onHeader = (rule: Rule) => [...(rule.has ?? []), ...(rule.missing ?? [])].filter((c) => c.type === 'header' || c.type === 'cookie');

async function config(vercel: boolean) {
  vi.resetModules();
  vi.stubEnv('SITE_SWITCHES', undefined);
  if (vercel) vi.stubEnv('VERCEL', '1');
  else vi.stubEnv('VERCEL', '');
  const next = (await import('../../../next.config')).default;
  const rewrites = (await next.rewrites!()) as { beforeFiles: Rule[]; afterFiles: Rule[]; fallback: Rule[] };
  return { headers: (await next.headers!()) as Rule[], rewrites: [...rewrites.beforeFiles, ...rewrites.afterFiles, ...rewrites.fallback], redirects: (await next.redirects!()) as Rule[] };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('next.config.ts on Vercel', () => {
  it('emits no rewrite, header or redirect rule that depends on a request header', async () => {
    const { headers, rewrites, redirects } = await config(true);
    for (const rule of [...headers, ...rewrites, ...redirects]) expect(onHeader(rule), rule.source).toEqual([]);
  }, 60_000);

  it('still names the discovery files on the home page and serves the Markdown files with their headers', async () => {
    const { headers } = await config(true);
    const home = headers.filter((h) => h.source === '/');
    expect(home).toHaveLength(1);
    expect(JSON.stringify(home[0])).toContain('rel=\\"api-catalog\\"');
    expect(headers.some((h) => h.source === '/home.md')).toBe(true);
  }, 60_000);

  it('keeps the negotiation for `next start`, where no shared cache sits in front', async () => {
    const { headers, rewrites } = await config(false);
    expect(rewrites.some((r) => onHeader(r).length > 0)).toBe(true);
    expect(headers.some((r) => onHeader(r).length > 0)).toBe(true);
  }, 60_000);
});
