/**
 * A load test of a preview deployment or a local build, never of production. NOT run by CI or by any other script: the owner decides when, because it
 * sends real requests to Cloudflare (docs/deploy/cloudflare.md, "Load test").
 *
 *   npx tsx scripts/load-test.ts <base url> --dry-run
 *   npx tsx scripts/load-test.ts https://pr-1-thebharatrepo.<account>.workers.dev --peak 200 --minutes 5 --approved-by <name>
 *
 * It climbs in five equal steps to `--peak` page views a second and holds each for a fifth of the time. A page view is what a reader's browser asks for with a
 * warm cache of scripts: the page, and for some the payload of a next page, a search or the Kaalchakra's data. The addresses are drawn from the
 * site's own sitemaps, a few of them often and most of them seldom, as readers do. It stops by itself when more than 2% of a step's
 * answers are errors. One machine gives a few hundred page views a second; it shows errors and slow answers, not the edge's limit.
 */

export interface Plan { base: URL; peak: number; minutes: number; dryRun: boolean }

const MAX_PEAK = 500;
const MAX_MINUTES = 15;

function targetOf(base: URL) {
  const local = ['http:', 'https:'].includes(base.protocol) && (base.hostname === 'localhost' || base.hostname === '127.0.0.1');
  // The Worker's own workers.dev address serves the version that is live, so only an address with an alias or a version in front of its name may be tested.
  const preview = base.protocol === 'https:' && /^[a-z0-9-]+-thebharatrepo\.[a-z0-9-]+\.workers\.dev$/.test(base.hostname);
  if (!local && !preview) return `${base.hostname} may not be load tested: only localhost, or a preview version at https://<alias>-thebharatrepo.<account>.workers.dev. Production never is.`;
  return { local };
}

/** The plan of a command line, or why there is none. The hosts are a list of what may be tested, not of what may not. */
export function planOf(args: readonly string[]): Plan | string {
  const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const [address] = args;
  let base: URL;
  try {
    base = new URL(address ?? '');
  } catch {
    return 'usage: npx tsx scripts/load-test.ts <base url> [--peak <page views a second>] [--minutes <n>] (--dry-run | --approved-by <name>)';
  }
  const target = targetOf(base);
  if (typeof target === 'string') return target;
  const { local } = target;
  const peak = Number(value('--peak') ?? 50);
  const minutes = Number(value('--minutes') ?? 5);
  if (!(peak > 0 && peak <= MAX_PEAK)) return `--peak is up to ${MAX_PEAK} page views a second`;
  if (!(minutes > 0 && minutes <= MAX_MINUTES)) return `--minutes is up to ${MAX_MINUTES}`;
  const dryRun = args.includes('--dry-run');
  if (!dryRun && !local && !value('--approved-by')) return 'a test of a preview sends real requests to Cloudflare: name who approved it with --approved-by, or look at it first with --dry-run';
  return { base, peak, minutes, dryRun };
}

interface Sample { kind: string; ms: number; bytes: number; error: string | null }
export interface StepResult { rate: number; requests: number; errors: number; p50: number; p95: number; p99: number; megabytes: number; worst: string[] }

export function summarise(rate: number, samples: readonly Sample[]): StepResult {
  const times = samples.map((s) => s.ms).sort((a, b) => a - b);
  const at = (share: number) => Math.round(times[Math.min(times.length - 1, Math.floor(share * times.length))] ?? 0);
  const causes = new Map<string, number>();
  for (const s of samples) if (s.error) causes.set(`${s.kind}: ${s.error}`, (causes.get(`${s.kind}: ${s.error}`) ?? 0) + 1);
  return {
    rate, requests: samples.length, errors: samples.filter((s) => s.error).length, p50: at(0.5), p95: at(0.95), p99: at(0.99),
    megabytes: Math.round(samples.reduce((n, s) => n + s.bytes, 0) / 1e5) / 10,
    worst: [...causes].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([cause, n]) => `${cause} (${n})`),
  };
}

const ERROR_SHARE = 0.02;
const STEPS = 5;
const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

/** Paths of pages, from the sitemaps the site publishes. */
async function pagesOf(send: (path: string) => Promise<Response>, preview: boolean): Promise<string[]> {
  const read = async (path: string) => {
    const response = await send(path);
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    if (preview && path === '/sitemap.xml' && response.headers.get('x-service-bindings') !== 'none') {
      throw new Error('preview may have live service bindings');
    }
    return [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  };
  return (await Promise.all((await read('/sitemap.xml')).map(read))).flat();
}

export async function loadTest({ base, peak, minutes, dryRun }: Plan, log: (line: string) => void = console.log): Promise<StepResult[]> {
  const origin = new URL(base.origin);
  const target = targetOf(origin);
  if (typeof target === 'string') throw new Error(target);
  if (dryRun) return [];
  const send = (path: string, init?: RequestInit) => {
    const url = new URL(path, origin);
    if (url.origin !== origin.origin) throw new Error('load test path leaves the approved origin');
    return fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  };
  const pages = await pagesOf(send, !target.local);
  if (!pages.length) throw new Error('the sitemaps name no page');
  // Zipf-like: the square of a uniform draw leans on the front of the list, which is shuffled once.
  for (let i = pages.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pages[i], pages[j]] = [pages[j], pages[i]]; }
  const page = () => pages[Math.floor(Math.random() ** 2 * pages.length)];
  const ask = async (kind: string, path: string, accept = BROWSER): Promise<Sample> => {
    const started = performance.now();
    try {
      const response = await send(path, { headers: { Accept: accept, 'User-Agent': 'thebharatrepo-load-test' } });
      const bytes = (await response.arrayBuffer()).byteLength;
      const type = response.headers.get('content-type') ?? '';
      const error = response.status !== 200 ? `status ${response.status}` : kind === 'page' && !type.startsWith('text/html') ? `is ${type}` : null;
      return { kind, ms: performance.now() - started, bytes, error };
    } catch (error) {
      return { kind, ms: performance.now() - started, bytes: 0, error: (error as Error).name };
    }
  };
  const view = async (): Promise<Sample[]> => {
    const path = page();
    const chance = Math.random();
    const more = chance < 0.3 ? ask('payload', `${page()}.txt`) : chance < 0.4 ? ask('search', '/pagefind/pagefind-entry.json') : chance < 0.45 ? ask('kaalchakra', '/data/kaalchakra.json') : chance < 0.5 ? ask('markdown', path, 'text/markdown') : null;
    return Promise.all([ask('page', path), ...(more ? [more] : [])]);
  };
  const results: StepResult[] = [];
  for (let step = 1; step <= STEPS; step++) {
    const rate = (peak * step) / STEPS;
    const until = performance.now() + (minutes * 60_000) / STEPS;
    const views: Promise<Sample[]>[] = [];
    // Arrivals keep their rate however slowly the answers come, as readers do.
    for (let next = performance.now(); performance.now() < until; next += 1000 / rate) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, next - performance.now())));
      views.push(view());
    }
    const result = summarise(rate, (await Promise.all(views)).flat());
    results.push(result);
    log(`${rate.toFixed(0)} page views/s: ${result.requests} requests, ${result.errors} errors, p50 ${result.p50} ms, p95 ${result.p95} ms, p99 ${result.p99} ms, ${result.megabytes} MB unpacked${result.worst.length ? `; ${result.worst.join('; ')}` : ''}`);
    if (result.errors / result.requests > ERROR_SHARE) {
      log(`stopped: more than ${ERROR_SHARE * 100}% of the answers were errors`);
      break;
    }
  }
  return results;
}

async function main(): Promise<number> {
  const plan = planOf(process.argv.slice(2));
  if (typeof plan === 'string') {
    console.log(`load-test: ${plan}`);
    return 2;
  }
  const requests = Math.round(plan.peak * plan.minutes * 60 * 0.6 * 1.5);
  console.log(`load-test: ${plan.base.origin}, up to ${plan.peak} page views a second over ${plan.minutes} minutes: about ${requests.toLocaleString('en-US')} requests; at most ${((requests / 1e6) * 0.3).toFixed(2)} USD if every one ran a Worker`);
  if (plan.dryRun) return 0;
  const results = await loadTest(plan);
  return results.some((r) => r.errors / r.requests > ERROR_SHARE) ? 1 : 0;
}

if (process.argv[1]?.endsWith('load-test.ts')) {
  main().then(
    (code) => { process.exitCode = code; },
    (error: Error) => {
      console.log(`error: load-test: ${error.message}`);
      process.exitCode = 1;
    },
  );
}
