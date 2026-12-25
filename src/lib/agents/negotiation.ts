/**
 * Serving the Markdown renditions (scripts/build-agent-files.ts writes them to public/ at page path + ".md"). The
 * rules here are applied by the Cloudflare Worker in production (src/lib/hosting/worker.ts) and by next.config.ts for
 * `next start`. A Vercel build leaves out every rule that depends on the Accept header, because Vercel's edge cache
 * does not vary on it: there the renditions are reachable only at their .md addresses.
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
import { API_CATALOG_PATH, AUTH_MD_PATH, HOME_MARKDOWN_PATH } from './discovery';
import {
  AGENT_CARD_PATH, AGENT_SKILLS_INDEX_PATH, AI_CATALOG_PATH, ARD_PATH, RESEARCH_SKILL, SERVER_CARD_PATH, SERVER_CARD_TYPE, SERVER_CARD_WELL_KNOWN_PATH, agentSkillPath,
} from './endpoints';
import { DIRECTORY_MEDIA_TYPE, DIRECTORY_PATH } from '../webbotauth/signatures';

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

/**
 * The home page asked for as Markdown is served public/home.md (src/lib/agents/discovery.ts). A beforeFiles rewrite,
 * so it runs before the afterFiles rewrite of / to the default language.
 */
export function homeMarkdownRewrite() {
  return { source: '/', destination: HOME_MARKDOWN_PATH, has: [ACCEPTS_MARKDOWN] };
}

/**
 * Headers for the agent discovery files. The home page's HTML advertises its Markdown, the API catalog, llms.txt,
 * auth.md, the AI Catalog and the MCP Server Card in one Link header (Cloudflare's Agent Readiness scan and agents read
 * it there); its Markdown points back at the page; each discovery file gets its media type (the extensionless ones
 * have none otherwise) and open CORS so browser-based agents can read it.
 */
/** A next.config.ts header rule, with the request conditions it may carry. */
export interface HeaderRule {
  source: string;
  has?: (typeof ACCEPTS_MARKDOWN)[];
  missing?: (typeof ACCEPTS_MARKDOWN)[];
  headers: { key: string; value: string }[];
}

export function discoveryHeaders(): HeaderRule[] {
  const markdown = [
    { key: 'Content-Type', value: 'text/markdown; charset=utf-8' },
    { key: 'Link', value: `<${SITE_URL}/>; rel="canonical"` },
    { key: 'Content-Signal', value: contentSignalValue() },
    { key: 'Vary', value: 'Accept' },
  ];
  const discovery = [
    `<${HOME_MARKDOWN_PATH}>; rel="alternate"; type="text/markdown"`,
    `<${API_CATALOG_PATH}>; rel="api-catalog"`,
    '</llms.txt>; rel="describedby"; type="text/markdown"',
    `<${AUTH_MD_PATH}>; rel="help"; type="text/markdown"`,
    `<${AI_CATALOG_PATH}>; rel="ai-catalog"; type="application/json"`,
    `<${SERVER_CARD_PATH}>; rel="service-desc"; type="${SERVER_CARD_TYPE}"`,
  ].join(', ');
  const cors = { key: 'Access-Control-Allow-Origin', value: '*' };
  const jsonFile = (source: string) => ({ source, headers: [{ key: 'Content-Type', value: 'application/json; charset=utf-8' }, cors] });
  return [
    { source: '/', missing: [ACCEPTS_MARKDOWN], headers: [{ key: 'Link', value: discovery }] },
    { source: '/', has: [ACCEPTS_MARKDOWN], headers: markdown },
    { source: HOME_MARKDOWN_PATH, headers: markdown },
    { source: AUTH_MD_PATH, headers: [{ key: 'Content-Type', value: 'text/markdown; charset=utf-8' }, { key: 'Access-Control-Allow-Origin', value: '*' }] },
    {
      source: API_CATALOG_PATH,
      headers: [{ key: 'Content-Type', value: 'application/linkset+json; charset=utf-8' }, cors],
    },
    // The MCP Server Card, with its SEP-2127 media type, at the address SEP-2127 recommends and at the well-known one.
    ...[SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH].map((source) => ({ source, headers: [{ key: 'Content-Type', value: `${SERVER_CARD_TYPE}; charset=utf-8` }, cors] })),
    // The AI Catalog: application/json and open CORS, as Agentic Resource Discovery readers expect.
    jsonFile(AI_CATALOG_PATH),
    jsonFile(ARD_PATH),
    jsonFile(AGENT_SKILLS_INDEX_PATH),
    jsonFile(AGENT_CARD_PATH),
    { source: agentSkillPath(RESEARCH_SKILL), headers: [{ key: 'Content-Type', value: 'text/markdown; charset=utf-8' }, cors] },
    // The Web Bot Auth key directory (src/lib/webbotauth/directory.ts): its media type is required, and the file has no extension.
    { source: DIRECTORY_PATH, headers: [{ key: 'Content-Type', value: DIRECTORY_MEDIA_TYPE }, { key: 'Access-Control-Allow-Origin', value: '*' }] },
  ];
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
