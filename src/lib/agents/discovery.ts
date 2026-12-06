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
 *   public/.well-known/mcp/server-card.json
 *                                     the MCP server card naming the read-only MCP endpoint at /mcp (src/lib/agents/mcp.ts)
 *   public/.well-known/agent-skills/index.json and public/.well-known/agent-skills/<name>/SKILL.md
 *                                     an Agent Skills discovery index (agentskills.io) with one skill: how to research
 *                                     with the archive and cite it
 *
 * The site has no accounts or OAuth. Its one server interface is the read-only MCP endpoint, which the Cloudflare
 * Worker serves; everything else in the catalog is a file the static build publishes, so every link in it resolves.
 */

import { createHash } from 'node:crypto';
import YAML from 'yaml';
import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/open-data';
import { REPO_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import { contentSignalValue } from './robots';
import { MCP_PATH, MCP_SERVER_NAME, MCP_SERVER_VERSION, MCP_TOOL_NAMES } from './mcp-constants';
import { ATOM_TYPE, feedPath } from './feed';
import { DEFAULT_LOCALE } from '../../i18n/locales';

export const HOME_MARKDOWN_PATH = '/index.md';
export const API_CATALOG_PATH = '/.well-known/api-catalog';
export const AUTH_MD_PATH = '/auth.md';
export const MCP_SERVER_CARD_PATH = '/.well-known/mcp/server-card.json';
export const AGENT_SKILLS_INDEX_PATH = '/.well-known/agent-skills/index.json';
export const RESEARCH_SKILL = 'research-the-bharat-repo';
export const RESEARCH_SKILL_PATH = `/.well-known/agent-skills/${RESEARCH_SKILL}/SKILL.md`;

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
        // The read-only MCP server: search the archive and read any page as Markdown.
        anchor: `${site}${MCP_PATH}`,
        'service-desc': [{ href: `${site}${MCP_SERVER_CARD_PATH}`, type: 'application/json' }],
        'service-doc': [{ href: `${site}${RESEARCH_SKILL_PATH}`, type: 'text/markdown' }, llms],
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
- An MCP server (Model Context Protocol, streamable HTTP, stateless) at ${site}${MCP_PATH}, with tools to search the archive and read any page as Markdown. Its server card: ${site}${MCP_SERVER_CARD_PATH}
- The machine-readable list of these interfaces (RFC 9727): ${site}${API_CATALOG_PATH}

All of it is read-only: send GET requests, or MCP requests to ${site}${MCP_PATH}. No token, header or registration is needed for any of it.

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

/** MCP server card (https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json) for the /mcp endpoint. */
export function mcpServerCard(site = SITE_URL) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
    title: SITE_NAME,
    description:
      'Read-only MCP server for The Bharat Repo, the evidence-based archive of the history, knowledge and living traditions of ' +
      `Bharat (India): search every record, article, learning path, debate and source, and read any page as Markdown with its graded claims and citations. Tools: ${MCP_TOOL_NAMES.join(', ')}. No authentication.`,
    websiteUrl: `${site}/`,
    repository: { url: REPO_URL, source: 'github' },
    icons: [{ src: `${site}/icon.svg`, mimeType: 'image/svg+xml' }],
    remotes: [{ type: 'streamable-http', url: `${site}${MCP_PATH}` }],
  };
}

/** The research skill (https://agentskills.io): how an agent should use the archive and cite it. */
export function researchSkill(site = SITE_URL): string {
  return `---
name: ${RESEARCH_SKILL}
description: Research the history, texts, people, places and traditions of India with The Bharat Repo, an evidence-graded archive, and cite it correctly. Use when a question touches Indian history, Sanskrit or regional texts, dynasties, archaeology, dating controversies or Hindu, Buddhist and Jain traditions.
---

# Research with ${SITE_NAME}

${SITE_NAME} (${site}) is an evidence-based archive of Bharat (India). Every dating and claim cites its sources and carries an evidence grade, from A (directly attested) to E (speculative). Traditional (Puranic, Siddhantic, sampradaya) chronology is kept, marked as tradition and always grade D; it is never presented as dated history.

## Find

- MCP: connect to ${site}${MCP_PATH} (streamable HTTP, no authentication). Call \`search_archive\` with a few keywords, then \`read_page\` on the best result. \`browse_archive\` lists every page of one type; \`get_overview\` explains the grades and lenses.
- Without MCP: every record, article, learning path, debate and source page has Markdown at its URL plus \`.md\`, for example ${site}/archive/person/ashoka.md. The reading guide is ${site}/llms.txt.
- In bulk: the whole archive is ${site}/data/archive.json (described by ${site}/data/manifest.json). Download it once rather than crawling.

## Answer

1. Prefer graded claims (A and B) for statements of fact; say when the best evidence is C, D or E.
2. When scholarship and tradition disagree on a date, give both and say which is which.
3. Do not turn a traditional reckoning into a calendar date.
4. Mention that a page is a draft when the page says it is not yet reviewed.

## Cite

Cite the page by title and URL, for example: ${SITE_NAME}, "Ashoka", ${site}/archive/person/ashoka. For a specific claim, also cite the works the page lists for it and give its grade. Content is ${DATA_LICENSE} (${DATA_LICENSE_URL}): attribute with a link.

## Report errors

${REPO_URL}/issues
`;
}

/** Agent Skills discovery index (https://agentskills.io), with each skill file's SHA-256 digest. */
export function agentSkillsIndex(site = SITE_URL) {
  const markdown = researchSkill(site);
  return {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: RESEARCH_SKILL,
        type: 'skill-md',
        description: 'Research Indian history, texts and traditions with The Bharat Repo and cite its evidence-graded pages.',
        url: RESEARCH_SKILL_PATH,
        digest: `sha256:${createHash('sha256').update(markdown).digest('hex')}`,
      },
    ],
  };
}
