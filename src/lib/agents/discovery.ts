/**
 * Discovery files for AI agents, written as static files by scripts/build-agent-files.ts and served with the headers
 * in src/lib/agents/negotiation.ts:
 *
 *   public/index.md                   the home page as Markdown: the llms.txt reading guide under a frontmatter block,
 *                                     served at /index.md and at / for a request whose Accept names text/markdown
 *   public/.well-known/api-catalog    an RFC 9727 API catalog (application/linkset+json) naming the site's machine
 *                                     interfaces: the open data export and the Markdown renditions
 *   public/auth.md                    how agents authenticate (https://workos.com/auth-md): they do not need to; every
 *                                     interface is public and read-only
 *
 * The site has no server API, accounts or OAuth: the catalog only lists what the static build publishes, so every
 * link in it resolves.
 */

import YAML from 'yaml';
import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/open-data';
import { REPO_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import { contentSignalValue } from './robots';
import { ATOM_TYPE, feedPath } from './feed';
import { DEFAULT_LOCALE } from '../../i18n/locales';

export const HOME_MARKDOWN_PATH = '/index.md';
export const API_CATALOG_PATH = '/.well-known/api-catalog';
export const AUTH_MD_PATH = '/auth.md';

/** The home page's Markdown rendition: the llms.txt guide (which links every Markdown page) under a frontmatter block. */
export function homeMarkdown(llms: string, site = SITE_URL): string {
  const front = YAML.stringify(
    {
      title: SITE_NAME,
      url: `${site}/`,
      description: 'The evidence-based archive of the history, knowledge and living traditions of Bharat (India) and Sanatana Dharma.',
      license: `${DATA_LICENSE} (${DATA_LICENSE_URL})`,
    },
    { lineWidth: 0 },
  ).trimEnd();
  return `---\n${front}\n---\n\n${llms}`;
}

/** RFC 9727 API catalog: one linkset entry per interface, each with a machine-readable and a human-readable description. */
export function apiCatalog(site = SITE_URL) {
  const llms = { href: `${site}/llms.txt`, type: 'text/markdown' };
  const license = [{ href: DATA_LICENSE_URL }];
  return {
    linkset: [
      {
        // The open data export: the whole archive as JSON and CSV, described by its manifest.
        anchor: `${site}/data/`,
        'service-desc': [{ href: `${site}/data/manifest.json`, type: 'application/json' }],
        'service-doc': [{ href: `${site}/data`, type: 'text/html' }, llms],
        license,
      },
      {
        // The newest added or changed records and articles, as an Atom feed (RFC 4287); each language and each
        // article category has its own, which the feed's HTML pages name in <link rel="alternate">.
        anchor: `${site}${feedPath(DEFAULT_LOCALE)}`,
        'service-desc': [{ href: `${site}${feedPath(DEFAULT_LOCALE)}`, type: ATOM_TYPE }],
        'service-doc': [llms],
        license,
      },
      {
        // Every content page as Markdown at its URL plus .md, or at its URL with Accept: text/markdown.
        anchor: `${site}/`,
        'service-desc': [{ href: `${site}/sitemap.xml`, type: 'application/xml' }],
        'service-doc': [llms, { href: `${site}${AUTH_MD_PATH}`, type: 'text/markdown' }],
        license,
      },
    ],
  };
}

export function authMd(site = SITE_URL): string {
  return `# ${SITE_NAME} auth.md

No authentication is needed. ${SITE_NAME} has no accounts, API keys, OAuth flows or paid tiers, and nothing on the site is behind a login.

## What is public

- Every page, in HTML and as Markdown: the page URL plus \`.md\`, or the page URL requested with \`Accept: text/markdown\`. The home page is ${site}${HOME_MARKDOWN_PATH}.
- The reading guide for AI agents: ${site}/llms.txt
- Every page with its last change: ${site}/sitemap.xml
- The newest added or changed records and articles, as an Atom feed: ${site}${feedPath(DEFAULT_LOCALE)}
- The open data export (the whole archive as JSON and CSV): ${site}/data/manifest.json
- The machine-readable list of these interfaces (RFC 9727): ${site}${API_CATALOG_PATH}

All of it is read-only: send GET requests.

## Permitted uses

Content Signals (https://contentsignals.org): \`${contentSignalValue()}\`. Search indexing, use as input to AI answers and AI model training are all permitted. Content and data are ${DATA_LICENSE} (${DATA_LICENSE_URL}); attribute ${SITE_NAME} with a link to the canonical page. Code is MIT.

## Good practice

- Prefer the Markdown renditions and the open data export to parsing the HTML pages: they hold the same text, with every citation.
- For bulk use, download ${site}/data/archive.json once instead of crawling every page.
- Send a User-Agent that names your agent and links to a page about it.

## Contact

Corrections and questions: ${REPO_URL}/issues
`;
}
