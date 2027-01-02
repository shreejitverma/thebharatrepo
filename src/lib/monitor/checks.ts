/**
 * What the monitor asks of the live site every five minutes: few requests, each for a fault that has happened or that a reader would see
 * at once. scripts/verify-production.sh is the long list; it runs after every deploy, every half hour and whenever one of
 * these fails (./run.ts).
 *
 * No node or Next.js imports: this is bundled into a Worker.
 */

export interface Check {
  name: string;
  url: string;
  /** Headers of the request; a browser's Accept unless it says otherwise. */
  accept?: string;
  method?: 'GET' | 'POST';
  body?: string;
  /** What is wrong with the answer, or null. */
  verdict(answer: Answer): string | null;
}

export interface Answer {
  status: number;
  type: string;
  location: string | null;
  body: string;
  bytes: number;
  /** Milliseconds to the whole answer. */
  ms: number;
}

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';

/** Unpacked size a page may have here: twice what the page has, so that only a fault or an unwatched growth trips it. The build holds every page to its budget. */
const PAGE_BYTES = { home: 170_000, record: 320_000, search: 110_000 } as const;
/** Slower than this is an answer a reader would give up on. The Worker asks from Cloudflare's own network, so normal is well under a second. */
const SLOW_MS = 8_000;
/** Hosts a page may load scripts from besides the site itself: Cloudflare's analytics, which the zone adds. Any other was put there by someone. */
const SCRIPT_HOSTS: readonly string[] = ['static.cloudflareinsights.com'];

export function foreignScripts(html: string, site: string): string[] {
  const own = new URL(site).host;
  const hosts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => new URL(m[1], site).host);
  return [...new Set(hosts.filter((host) => host !== own && !SCRIPT_HOSTS.includes(host)))];
}

const page = (site: string, text: string, limit: number) => (a: Answer): string | null => {
  if (a.status !== 200) return `status ${a.status}`;
  // The outage of 2026-12-06: the right status, and Markdown where the page should be.
  if (!a.type.startsWith('text/html')) return `is ${a.type || 'without a type'}, not a page`;
  if (!a.body.startsWith('<!DOCTYPE html>') || !a.body.includes('rel="stylesheet"')) return 'is not a whole page with its styles';
  if (!a.body.includes(text)) return `does not say "${text}"`;
  if (a.bytes > limit) return `is ${Math.round(a.bytes / 1000)} KB unpacked, over ${limit / 1000} KB`;
  const scripts = foreignScripts(a.body, site);
  if (scripts.length) return `loads scripts from ${scripts.join(', ')}`;
  return a.ms > SLOW_MS ? `took ${(a.ms / 1000).toFixed(1)} s` : null;
};

const INITIALIZE = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'monitor', version: '1' } } });

export function productionChecks(site: string, picture: string | null): Check[] {
  const record = `${site}/archive/person/ashoka`;
  const apex = site.replace('://www.', '://');
  return [
    // Markdown first, then the same address as a browser asks for it: a cache that mixed them up would show here.
    { name: 'a record as Markdown', url: record, accept: 'text/markdown', verdict: (a) => (a.status !== 200 ? `status ${a.status}` : !a.type.startsWith('text/markdown') ? `is ${a.type}, not Markdown` : null) },
    { name: 'a record', url: record, verdict: page(site, 'Ashoka', PAGE_BYTES.record) },
    { name: 'the home page', url: `${site}/`, verdict: page(site, 'The Bharat Repo', PAGE_BYTES.home) },
    { name: 'the Hindi home page', url: `${site}/hi`, verdict: page(site, 'lang="hi"', PAGE_BYTES.home) },
    { name: 'the search page', url: `${site}/search`, verdict: page(site, '/pagefind/pagefind.js', PAGE_BYTES.search) },
    { name: 'the search index', url: `${site}/pagefind/pagefind-entry.json`, verdict: (a) => (a.status === 200 && a.body.includes('"page_count"') ? null : `status ${a.status}, without an index`) },
    { name: 'an address with no page', url: `${site}/no-such-page`, verdict: (a) => (a.status === 404 && a.body.includes('rel="stylesheet"') ? null : `status ${a.status}, expected the 404 page`) },
    { name: 'the apex', url: `${apex}/hi/archive?type=person`, verdict: (a) => (a.status === 308 && a.location === `${site}/hi/archive?type=person` ? null : `status ${a.status} to ${a.location ?? 'nowhere'}, expected a redirect to www`) },
    { name: 'the MCP server', url: `${site}/mcp`, method: 'POST', accept: 'application/json, text/event-stream', body: INITIALIZE, verdict: (a) => (a.status === 200 && a.body.includes('"serverInfo"') ? null : `status ${a.status}, without serverInfo`) },
    ...(picture ? [{ name: 'a picture', url: picture, accept: 'image/avif,image/webp,*/*', verdict: (a: Answer) => (a.status === 200 && a.type.startsWith('image/') ? null : `status ${a.status} ${a.type}`) }] : []),
  ];
}

const TIMEOUT_MS = 20_000;

export async function ask(check: Check, get: typeof fetch = fetch, now: () => number = Date.now): Promise<string | null> {
  const started = now();
  try {
    const response = await get(check.url, {
      method: check.method ?? 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: check.accept ?? BROWSER, 'User-Agent': 'thebharatrepo-monitor', ...(check.body ? { 'Content-Type': 'application/json' } : {}) },
      body: check.body,
    });
    const bytes = await response.arrayBuffer();
    const body = new TextDecoder().decode(bytes);
    return check.verdict({ status: response.status, type: response.headers.get('content-type') ?? '', location: response.headers.get('location'), body, bytes: bytes.byteLength, ms: now() - started });
  } catch (error) {
    return `no answer: ${(error as Error).message}`;
  }
}
