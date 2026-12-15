/**
 * Rate limits of the Worker's agent endpoints (MCP, A2A, Search for Agents, registration), through Cloudflare's Rate
 * Limiting bindings (wrangler.jsonc `ratelimits`; https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/):
 *
 *   AGENT_RATE_LIMIT             anonymous callers, keyed by client IP address: 120 requests a minute
 *   AGENT_RATE_LIMIT_REGISTERED  callers with a valid access token (src/lib/oauth/provider.ts), keyed by their
 *                                registered client: 1,200 requests a minute
 *
 * A token raises the limit and nothing else. Cloudflare counts per location and approximately, which is enough to
 * stop a runaway loop; it is not a quota. Where a binding is absent (a test, an older deployment) nothing is limited.
 */

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export const RATE_LIMIT_BINDINGS = { anonymous: 'AGENT_RATE_LIMIT', registered: 'AGENT_RATE_LIMIT_REGISTERED' } as const;

/** The period of both limits, in seconds: the Retry-After of a refused request. */
export const RATE_LIMIT_PERIOD = 60;

export type RateLimitKey = { kind: 'anonymous'; ip: string } | { kind: 'registered'; client: string };

/** The key of a request: its registered client, or the address Cloudflare saw it from. */
export function rateLimitKey(request: Request, client: string | null): RateLimitKey {
  if (client) return { kind: 'registered', client };
  return { kind: 'anonymous', ip: request.headers.get('cf-connecting-ip') ?? 'unknown' };
}

/** True when the request may go ahead. A limiter that fails lets the request through: a limit is not worth an outage. */
export async function withinLimit(env: Readonly<Record<string, unknown>>, key: RateLimitKey, onError: (error: unknown) => void = () => {}): Promise<boolean> {
  const binding = env[RATE_LIMIT_BINDINGS[key.kind]] as RateLimiter | undefined;
  if (!binding || typeof binding.limit !== 'function') return true;
  try {
    const { success } = await binding.limit({ key: key.kind === 'registered' ? `client:${key.client}` : `ip:${key.ip}` });
    return success;
  } catch (error) {
    onError(error);
    return true;
  }
}

/** The answer to a request over its limit: 429, with when to try again and how to get a higher limit. */
export function tooManyRequests(key: RateLimitKey, origin: string): Response {
  const hint = key.kind === 'anonymous' ? ` Register for a higher limit: ${origin}/auth.md.` : '';
  return new Response(JSON.stringify({ error: 'rate_limited', error_description: `Too many requests; try again in ${RATE_LIMIT_PERIOD} seconds.${hint}` }), {
    status: 429,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(RATE_LIMIT_PERIOD), 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
  });
}
