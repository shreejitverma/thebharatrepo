import http from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { loadTest, planOf, summarise } from './load-test';

describe('the load test', () => {
  it('runs against a local build or a preview version, and never against production', () => {
    for (const url of ['https://www.thebharatrepo.com', 'https://thebharatrepo.com', 'https://media.thebharatrepo.com', 'https://thebharatrepo.someone.workers.dev', 'https://example.com', 'http://pr-1-thebharatrepo.someone.workers.dev', 'https://pr-1-thebharatrepo.someone.workers.dev.evil.test']) {
      expect(planOf([url, '--approved-by', 'x']), url).toMatch(/may not be load tested/);
    }
    expect(planOf(['https://pr-1-thebharatrepo.someone.workers.dev'])).toMatch(/--approved-by/);
    expect(planOf(['https://pr-1-thebharatrepo.someone.workers.dev', '--approved-by', 'The owner', '--peak', '200'])).toMatchObject({ peak: 200, minutes: 5, dryRun: false });
    expect(planOf(['http://localhost:8787', '--peak', '5000'])).toMatch(/up to 500/);
    expect(planOf([])).toMatch(/usage/);
  });

  it('guards execution, including sitemap redirects, network paths and previews without proof of isolation', async () => {
    const run = (base: string) => loadTest({ base: new URL(base), peak: 1, minutes: 0.001, dryRun: false });
    const local = 'http://localhost:3341';
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(''));
    try {
      await expect(run('https://www.thebharatrepo.com')).rejects.toThrow(/may not be load tested/);
      expect(send).not.toHaveBeenCalled();
      await expect(run('https://pr-1-thebharatrepo.someone.workers.dev')).rejects.toThrow(/bindings/);
      send.mockResolvedValueOnce(Response.redirect('https://www.thebharatrepo.com'));
      await expect(run(local)).rejects.toThrow(/302/);
      send.mockResolvedValueOnce(new Response('<loc>https://example.org//www.thebharatrepo.com/page</loc>'));
      await expect(run(local)).rejects.toThrow(/origin/);
      expect(send).toHaveBeenCalledTimes(3);
      for (const [, init] of send.mock.calls) expect(init?.redirect).toBe('manual');
    } finally {
      send.mockRestore();
    }
  });

  it('sums up a step: how many, how slow, what went wrong most', () => {
    const samples = Array.from({ length: 100 }, (_, i) => ({ kind: 'page', ms: i + 1, bytes: 1_000_000, error: i < 3 ? 'status 503' : null }));
    expect(summarise(10, samples)).toEqual({ rate: 10, requests: 100, errors: 3, p50: 51, p95: 96, p99: 100, megabytes: 100, worst: ['page: status 503 (3)'] });
  });

  it('climbs in steps, and stops when the site begins to fail', async () => {
    let asked = 0;
    const server = http.createServer((request, response) => {
      const { port } = server.address() as { port: number };
      if (request.url === '/sitemap.xml') return response.end(`<loc>http://localhost:${port}/pages.xml</loc>`);
      if (request.url === '/pages.xml') return response.end('<loc>https://www.thebharatrepo.com/a</loc><loc>https://www.thebharatrepo.com/b</loc>');
      asked += 1;
      response.writeHead(asked > 15 ? 503 : 200, { 'Content-Type': 'text/html' }).end('page');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const lines: string[] = [];
      const results = await loadTest({ base: new URL(`http://localhost:${(server.address() as { port: number }).port}`), peak: 100, minutes: 2 / 60, dryRun: false }, (l) => lines.push(l));
      expect(results.length).toBeLessThan(5);
      expect(results[0].rate).toBe(20);
      expect(lines.at(-1)).toMatch(/^stopped: more than 2%/);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
});
