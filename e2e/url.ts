import { expect, test, type Page } from '@playwright/test';

/**
 * Waits for the page URL by polling page.url(). Playwright's expect(page).toHaveURL takes an accessibility snapshot
 * of the whole page on every failed retry; on large pages (the full Kaalchakra list, the bibliography) that blocks
 * the page thread for about a second in Firefox and WebKit and delays the very navigation being waited for.
 * A string is resolved against the project's baseURL and compared as a full URL, as toHaveURL does.
 */
export function expectUrl(page: Page, expected: string | RegExp, opts?: { isNot?: boolean; timeout?: number }) {
  const url = expect.poll(() => page.url(), opts?.timeout === undefined ? undefined : { timeout: opts.timeout });
  const matcher = opts?.isNot ? url.not : url;
  return typeof expected === 'string'
    ? matcher.toBe(new URL(expected, test.info().project.use.baseURL).href)
    : matcher.toMatch(expected);
}
