import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * The server under test: `next start` by default, or the Cloudflare build (E2E_TARGET=cloudflare, see
 * playwright.config.ts and docs/deploy/cloudflare.md). The two serve the same pages; they differ only in how the
 * browser gets a page's React Server Component payload for a soft navigation.
 */
export const CLOUDFLARE = process.env.E2E_TARGET === 'cloudflare';

/**
 * The React Server Component payload of a page, as the router fetches it: from `next start` the page URL with an
 * RSC request header, and from a static export the file beside the page, <page>.txt, which Next.js writes and
 * asks for itself because a file host cannot read a header.
 */
export function rscPayload(request: APIRequestContext, path: string): Promise<APIResponse> {
  return CLOUDFLARE ? request.get(`${path}.txt`) : request.get(path, { headers: { RSC: '1' } });
}

/** The address of that payload as a file, for checking that a page that must not exist has none. */
export function rscFile(path: string): string {
  return CLOUDFLARE ? `${path}.txt` : `${path}.rsc`;
}
