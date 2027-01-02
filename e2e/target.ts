import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { switches } from '../src/lib/hosting/switches';

/**
 * The server under test: `next start` by default, or the Cloudflare build (E2E_TARGET=cloudflare, see
 * playwright.config.ts and docs/deploy/cloudflare.md). The two serve the same pages; they differ only in how the
 * browser gets a page's React Server Component payload for a soft navigation.
 */
export const CLOUDFLARE = process.env.E2E_TARGET === 'cloudflare';

/** Whether the build under test serves every page as a static asset (SITE_SWITCHES as the build had it, src/lib/hosting/switches.ts). */
const STATIC_PAGES = CLOUDFLARE && switches().staticPages;

/**
 * A Kaalchakra link to a merged entity: a permanent redirect to the surviving one where a server reads the query, and otherwise the page,
 * whose own code then selects it. Either way the browser ends at `to`, which the caller checks.
 */
export async function expectMergedDeepLink(request: APIRequestContext, from: string, to: string): Promise<void> {
  const res = await request.get(from, { maxRedirects: 0 });
  expect(res.status(), from).toBe(STATIC_PAGES ? 200 : 308);
  if (!STATIC_PAGES) expect(decodeURIComponent(res.headers().location), from).toBe(to);
}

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

/**
 * WebKit reports every prefetch that a navigation cancels as a failed load "due to access control checks", in the
 * console and as a rejected fetch: the browser describing its own cancellation, not an error on the page. A prefetch
 * is either an RSC payload, whose URL carries the _rsc hash (URL-safe, so '-' as well as word characters), or, in a
 * static export only, the HEAD request with which the router first checks that a linked page exists, sent to the page's
 * own URL with no query (fetchRouteOnCacheMiss in next/dist/client/components/segment-cache/cache.js).
 *
 * In `console` events the text carries the full `http(s)://...` URL (e.g. "Fetch API cannot load http://... due to
 * access control checks."); in Playwright WebKit `pageerror` events, splitting on the first `:` turns `http://host/...`
 * into `error.name = "Fetch API cannot load http"` and `error.message = "/host/... due to access control checks."`.
 */
export function cancelledPrefetch(text: string): boolean {
  return (
    /[?&]_rsc=[\w-]+ due to access control checks\.?\s*$/.test(text) ||
    (CLOUDFLARE && /(?:(?:^|\s)https?:\/\/|^\/)[^\s?]+ due to access control checks\.?\s*$/.test(text))
  );
}

/**
 * Whether an error is the browser describing a download that the next navigation cut short, not an error on the page:
 * a cancelled prefetch in WebKit (above), and in Firefox an image logged as "corrupt or truncated" (the same image
 * decodes when its page is left to load) or a font failed with NS_BINDING_ABORTED.
 */
export function cancelledLoad(text: string): boolean {
  return (
    cancelledPrefetch(text) ||
    /^\[JavaScript Error: "Image corrupt or truncated\." \{file: "https?:/.test(text) ||
    /downloadable font: download failed .*status=2152398850\b/.test(text)
  );
}
