/**
 * Serving the Markdown renditions (scripts/build-agent-files.ts writes them to public/ at page path + ".md") without
 * any server code, through next.config.ts routing that Vercel runs as static routes:
 *
 * - Content negotiation: a request for a content page whose Accept header names text/markdown is rewritten, before
 *   the filesystem is checked, to the page's .md file. Browsers never send text/markdown, so they get the page.
 * - Discovery: every content page sends `Link: <page.md>; rel="alternate"; type="text/markdown"` (the page head also
 *   carries the same <link>), and every Markdown response sends a canonical Link to its page, so search engines fold
 *   the two into one result.
 * - Caching: the Markdown carries `Vary: Accept`. Next.js sets its own Vary on the HTML pages, replacing any added
 *   here, and its static file handler sets Cache-Control on the Markdown, so neither can be changed from here. A
 *   cache in front that stores HTML pages by URL alone must therefore bypass requests whose Accept names
 *   text/markdown (see the README).
 */

import { CATEGORIES } from '../content/labels';
import { contentSignalValue } from './robots';
import { SITE_URL } from '../content/site-url';

const SLUG = '[a-z0-9-]+';

/** Path patterns (path-to-regexp, as next.config.ts takes them) of the pages that have a Markdown rendition. */
export const MARKDOWN_PAGE_PATTERNS = [
  `/archive/:type([a-z]+)/:slug(${SLUG})`,
  `/:category(${CATEGORIES.join('|')})/:slug(${SLUG})`,
  `/sources/:slug(${SLUG})`,
  `/learn/:slug(${SLUG})`,
  `/debates/:slug(${SLUG})`,
];

/** An Accept header that names text/markdown anywhere, such as "text/markdown, text/html;q=0.9". Matched whole by Next. */
export const ACCEPTS_MARKDOWN = { type: 'header', key: 'accept', value: '.*text/markdown.*' } as const;

/** A pattern with its parameter constraints dropped, for use in a destination or header value: /sources/:slug. */
function plain(pattern: string): string {
  return pattern.replace(/\([^)]*\)/g, '');
}

/** beforeFiles rewrites: a content page asked for as Markdown is served its .md file. */
export function markdownRewrites() {
  return MARKDOWN_PAGE_PATTERNS.map((source) => ({ source, destination: `${plain(source)}.md`, has: [ACCEPTS_MARKDOWN] }));
}

export function markdownHeaders() {
  return MARKDOWN_PAGE_PATTERNS.flatMap((source) => {
    const page = plain(source);
    const canonical = { key: 'Link', value: `<${SITE_URL}${page}>; rel="canonical"` };
    const markdown = [
      { key: 'Content-Type', value: 'text/markdown; charset=utf-8' },
      canonical,
      { key: 'Content-Signal', value: contentSignalValue() },
      { key: 'Vary', value: 'Accept' },
    ];
    return [
      // The page as HTML.
      { source, missing: [ACCEPTS_MARKDOWN], headers: [{ key: 'Link', value: `<${page}.md>; rel="alternate"; type="text/markdown"` }] },
      // The page URL asked for as Markdown (rewritten to the .md file).
      { source, has: [ACCEPTS_MARKDOWN], headers: markdown },
      // The .md URL itself.
      { source: `${source}.md`, headers: markdown },
    ];
  });
}
