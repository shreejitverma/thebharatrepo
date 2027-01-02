/**
 * Discovery files for AI agents, written as static files by scripts/build-agent-files.ts and served with the headers
 * in src/lib/agents/negotiation.ts. Their addresses are in ./endpoints.ts.
 *
 *   public/home.md                   the home page as Markdown: the llms.txt reading guide under a frontmatter block,
 *                                     served at /home.md and at / for a request whose Accept names text/markdown
 *   public/.well-known/api-catalog    an RFC 9727 API catalog (application/linkset+json) naming the site's machine
 *                                     interfaces: the open data export, the Markdown renditions, the MCP server and
 *                                     Search for Agents
 *   public/auth.md                    how agents register and authenticate (https://github.com/workos/auth.md): they
 *                                     need not; registration is optional and only raises the rate limit
 *   public/mcp/server-card and public/.well-known/mcp/server-card.json
 *                                     the MCP Server Card (SEP-2127), one document at both addresses
 *   public/.well-known/ai-catalog.json and public/.well-known/ard.json
 *                                     the AI Catalog (Agentic Resource Discovery): every interface with example queries
 *   public/.well-known/agent-card.json the A2A Agent Card
 *   public/.well-known/agent-skills/index.json and .../<name>/SKILL.md
 *                                     the Agent Skills Discovery index (v0.2.0) and its one skill, how to research and
 *                                     cite the archive
 *
 * Every link in these files resolves on the static build, except the endpoints the Cloudflare Worker answers in code
 * (./endpoints.ts, WORKER_ENDPOINTS), which answer only where the Worker serves the site. They are listed on both
 * hosts because the files describe the site as production, the Worker, serves it
 * (docs/deploy/cloudflare.md, "Agent endpoints before the cutover").
 */

import { createHash } from 'node:crypto';
import YAML from 'yaml';
import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/open-data';
import { REPO_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import {
  A2A_PATH, AGENT_CARD_PATH, AGENT_CLAIM_PATH, AGENT_IDENTITY_PATH, AGENT_SKILLS_INDEX_PATH, AI_CATALOG_PATH, JWKS_PATH, MCP_PATH, MCP_PROTECTED_RESOURCE_PATH,
  MCP_SERVER_NAME, MCP_SERVER_TITLE, MCP_SERVER_VERSION, OAUTH_AUTHORIZE_PATH, OAUTH_METADATA_PATH, OAUTH_REGISTER_PATH, OAUTH_TOKEN_PATH,
  PROTECTED_RESOURCE_PATH, READ_SCOPE, RESEARCH_SKILL, SEARCH_PATH, SERVER_CARD_PATH, SERVER_CARD_TYPE, SERVER_CARD_WELL_KNOWN_PATH, SUPPORTED_PROTOCOL_VERSIONS, agentSkillPath,
  catalogId,
} from './endpoints';
import { A2A_SKILLS } from '../a2a/server';
import { MCP_TOOL_NAMES } from './mcp-constants';
import { contentSignalValue } from './robots';
import { ATOM_TYPE, feedPath } from './feed';
import { DEFAULT_LOCALE } from '../../i18n/locales';

// Not /index.md: Vercel's static layer served public/index.md as the directory index of /, so browsers got the
// home page as plain Markdown (6 Dec 2026).
export const HOME_MARKDOWN_PATH = '/home.md';
export const API_CATALOG_PATH = '/.well-known/api-catalog';
export const AUTH_MD_PATH = '/auth.md';
/** Names main's first MCP change exported from here, kept for anything that imports them. */
export const MCP_SERVER_CARD_PATH = SERVER_CARD_WELL_KNOWN_PATH;
export const RESEARCH_SKILL_PATH = agentSkillPath(RESEARCH_SKILL);
export { AGENT_SKILLS_INDEX_PATH, RESEARCH_SKILL };

const SITE_DESCRIPTION = 'The evidence-based archive of the history, knowledge and living traditions of Bharat (India) and Sanatana Dharma.';

/** How agents find Search for Agents (https://developers.cloudflare.com/ai-search/how-to/search-for-agents/). */
export function searchForAgents(site = SITE_URL) {
  return {
    instructions:
      'Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.',
    endpoint: `${site}${SEARCH_PATH}?q={query}`,
    method: 'GET',
    documentation: `${site}${agentSkillPath(RESEARCH_SKILL)}`,
  };
}

/**
 * The home page's Markdown rendition: the llms.txt guide (which links every Markdown page) under a frontmatter block,
 * whose `agent` block names the search endpoint as Search for Agents asks.
 */
export function homeMarkdown(llms: string, site = SITE_URL): string {
  const front = YAML.stringify(
    { title: SITE_NAME, url: `${site}/`, description: SITE_DESCRIPTION, license: `${DATA_LICENSE} (${DATA_LICENSE_URL})`, agent: searchForAgents(site) },
    { lineWidth: 0 },
  ).trimEnd();
  return `---\n${front}\n---\n\n${llms}`;
}

/** RFC 9727 API catalog: one linkset entry per interface, each with a machine-readable and a human-readable description. */
export function apiCatalog(site = SITE_URL) {
  const llms = { href: `${site}/llms.txt`, type: 'text/markdown' };
  const skill = { href: `${site}${agentSkillPath(RESEARCH_SKILL)}`, type: 'text/markdown' };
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
      {
        // The remote MCP server (Streamable HTTP), described by its Server Card.
        anchor: `${site}${MCP_PATH}`,
        'service-desc': [{ href: `${site}${SERVER_CARD_PATH}`, type: SERVER_CARD_TYPE }],
        'service-doc': [skill, llms],
        license,
      },
      {
        // The A2A agent (JSON-RPC), described by its Agent Card.
        anchor: `${site}${A2A_PATH}`,
        'service-desc': [{ href: `${site}${AGENT_CARD_PATH}`, type: 'application/json' }],
        'service-doc': [skill, llms],
        license,
      },
      {
        // Search for Agents: GET ?q= returns Markdown results.
        anchor: `${site}${SEARCH_PATH}`,
        'service-doc': [skill, llms],
        license,
      },
    ],
  };
}

/** At most 100 characters, as SEP-2127 requires of a Server Card's description. */
export const MCP_DESCRIPTION = 'Search, read and cite the evidence-graded archive of the history and traditions of India.';

/**
 * The MCP Server Card. The fields of SEP-2127 (https://github.com/modelcontextprotocol/experimental-ext-server-card,
 * schema.ts): identity, the remote endpoint and the protocol versions it answers. That schema allows other members, so
 * the card also carries the fields of the earlier draft (SEP-1649: serverInfo, transport, capabilities, authentication),
 * which older readers and Cloudflare's Agent Readiness scan read. Both describe the same server and agree with what
 * `initialize` returns (src/lib/agents/mcp.ts).
 */
export function serverCard(site = SITE_URL) {
  if (MCP_DESCRIPTION.length > 100) throw new Error('the Server Card description must be at most 100 characters (SEP-2127)');
  const endpoint = `${site}${MCP_PATH}`;
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
    title: MCP_SERVER_TITLE,
    description: MCP_DESCRIPTION,
    websiteUrl: `${site}/`,
    repository: { url: REPO_URL, source: 'github' },
    icons: [{ src: `${site}/icon.svg`, mimeType: 'image/svg+xml' }],
    remotes: [{ type: 'streamable-http', url: endpoint, supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS }],
    serverInfo: { name: MCP_SERVER_NAME, title: MCP_SERVER_TITLE, version: MCP_SERVER_VERSION },
    transport: { type: 'streamable-http', endpoint },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false, schemes: [] },
  };
}

/**
 * The AI Catalog (https://github.com/Agent-Card/ai-catalog), which Agentic Resource Discovery
 * (https://agenticresourcediscovery.org) reads at /.well-known/ai-catalog.json and, in its current draft, at
 * /.well-known/ard.json. Each entry has a urn:air identifier, a media type, exactly one of `url` or `data`, and a few
 * example queries a registry can match a request against.
 */
export function aiCatalog(site = SITE_URL, tools: readonly string[] = MCP_TOOL_NAMES) {
  return {
    specVersion: '1.0',
    host: { displayName: SITE_NAME, identifier: `did:web:${new URL(site).hostname}` },
    entries: [
      {
        identifier: catalogId('mcp', 'archive'),
        displayName: `${SITE_NAME} MCP server`,
        type: SERVER_CARD_TYPE,
        url: `${site}${SERVER_CARD_PATH}`,
        description: `${MCP_DESCRIPTION} Read-only; no authentication needed.`,
        version: MCP_SERVER_VERSION,
        ...(tools.length ? { capabilities: [...tools] } : {}),
        tags: ['history', 'india', 'archive', 'citations', 'mcp'],
        representativeQueries: [
          'when did Ashoka reign and how certain is the date',
          'what is the evidence for the date of the Rigveda',
          'which sources say the Harappan cities declined gradually',
          'what happened in India between 300 and 250 BCE',
          'cite the archive entry on the Maurya Empire',
        ],
      },
      {
        identifier: catalogId('a2a', 'archive'),
        displayName: `${SITE_NAME} A2A agent`,
        type: 'application/json',
        url: `${site}${AGENT_CARD_PATH}`,
        description: 'An A2A agent (JSON-RPC, versions 1.0 and 0.3) that searches the archive, returns entries with their citations, and cites them. Deterministic, read-only.',
        version: MCP_SERVER_VERSION,
        capabilities: A2A_SKILLS.map((sk) => sk.id),
        tags: ['a2a', 'history', 'india', 'citations'],
        representativeQueries: ['find the archive entry on Ashoka and its sources', 'cite The Bharat Repo page on the Maurya Empire', 'which entities date between 300 and 250 BCE'],
      },
      {
        identifier: catalogId('skill', RESEARCH_SKILL),
        displayName: `Research and cite ${SITE_NAME}`,
        type: 'text/markdown',
        url: `${site}${agentSkillPath(RESEARCH_SKILL)}`,
        description: 'An agent skill: how to search the archive, read its evidence grades and lenses, and cite records under CC BY-SA 4.0.',
        tags: ['skill', 'research', 'citation'],
        representativeQueries: ['how should I cite The Bharat Repo', 'what do the evidence grades A to E mean', 'how do I get an archive record as Markdown'],
      },
      {
        identifier: catalogId('dataset', 'archive'),
        displayName: `${SITE_NAME} open data`,
        type: 'application/json',
        url: `${site}/data/manifest.json`,
        description: 'The whole archive as JSON and CSV: entities, datings with grades, claims, sources, articles, learning paths and debates.',
        tags: ['dataset', 'open-data', 'json', 'csv'],
        representativeQueries: ['download every dated record of Indian history with its sources', 'dataset of Indian historical entities with Wikidata ids'],
      },
      {
        identifier: catalogId('api', 'catalog'),
        displayName: `${SITE_NAME} API catalog`,
        type: 'application/linkset+json',
        url: `${site}${API_CATALOG_PATH}`,
        description: 'The RFC 9727 list of the machine interfaces: open data, Markdown pages, the MCP server and Search for Agents.',
        tags: ['api-catalog'],
        representativeQueries: ['which machine-readable interfaces does The Bharat Repo offer', 'where is the open data export of The Bharat Repo'],
      },
      {
        identifier: catalogId('docs', 'llms-txt'),
        displayName: `${SITE_NAME} reading guide for AI agents`,
        type: 'text/markdown',
        url: `${site}/llms.txt`,
        description: 'How the archive is organised, what the grades and lenses mean, and a link to every article, learning path and debate as Markdown.',
        tags: ['llms.txt', 'documentation'],
        representativeQueries: ['overview of The Bharat Repo for language models', 'list of articles on Indian history as Markdown'],
      },
    ],
  };
}

/**
 * The A2A Agent Card (https://a2a-protocol.org, section 4.4), at /.well-known/agent-card.json. The 1.0 fields
 * (supportedInterfaces with a protocol binding and version per interface), and the 0.3 fields (url, preferredTransport,
 * protocolVersion) for clients of that version; the agent answers both (src/lib/a2a/server.ts). No security scheme:
 * nothing needs a token; one raises the rate limit (auth.md).
 */
export function agentCard(site = SITE_URL) {
  const url = `${site}${A2A_PATH}`;
  return {
    name: `${SITE_NAME} archive agent`,
    description: `${MCP_DESCRIPTION} Deterministic and read-only: it searches, returns records with their datings, evidence grades and cited sources, and cites them.`,
    supportedInterfaces: [
      { url, protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
      { url, protocolBinding: 'JSONRPC', protocolVersion: '0.3' },
    ],
    provider: { organization: SITE_NAME, url: `${site}/` },
    version: MCP_SERVER_VERSION,
    documentationUrl: `${site}${agentSkillPath(RESEARCH_SKILL)}`,
    capabilities: { streaming: false, pushNotifications: false, extendedAgentCard: false },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: A2A_SKILLS.map((sk) => ({ id: sk.id, name: sk.name, description: sk.description, tags: [...sk.tags], examples: [...sk.examples], inputModes: ['text/plain', 'application/json'], outputModes: ['text/plain', 'application/json'] })),
    // A2A 0.3.
    protocolVersion: '0.3.0',
    url,
    preferredTransport: 'JSONRPC',
  };
}

/** The Agent Skills Discovery index (https://github.com/cloudflare/agent-skills-discovery-rfc, v0.2.0). */
export const AGENT_SKILLS_SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';

export function agentSkillsIndex(skills: readonly { name: string; description: string; text: string }[]) {
  return {
    $schema: AGENT_SKILLS_SCHEMA,
    skills: skills.map((sk) => ({
      name: sk.name,
      type: 'skill-md',
      description: sk.description,
      url: agentSkillPath(sk.name),
      // The SHA-256 of the exact bytes served at `url`.
      digest: `sha256:${createHash('sha256').update(sk.text, 'utf8').digest('hex')}`,
    })),
  };
}

export const RESEARCH_SKILL_DESCRIPTION =
  'Research the history, knowledge and traditions of India in The Bharat Repo and cite it correctly: find records, read their evidence grades (A to E) and the scholarship and tradition lenses, follow their sources, and attribute under CC BY-SA 4.0. Use when answering questions about Indian history, Sanatana Dharma, or Indian texts, sites, people or dates.';

/** The skill file (https://agentskills.io/specification): YAML frontmatter with name and description, then instructions. */
export function researchSkill(site = SITE_URL, tools: readonly string[] = MCP_TOOL_NAMES, split = false): string {
  const front = YAML.stringify({ name: RESEARCH_SKILL, description: RESEARCH_SKILL_DESCRIPTION, license: DATA_LICENSE }, { lineWidth: 0 }).trimEnd();
  const toolList = tools.map((t) => `\`${t}\``).join(', ');
  return `---
${front}
---

# Research and cite ${SITE_NAME}

${SITE_NAME} (${site}/) is an evidence-based archive of the history, knowledge and living traditions of Bharat (India) and Sanatana Dharma: people, events, texts, sites, polities, artifacts, traditions, concepts and cosmology, with long-form articles, learning paths and debates. Every dating and every claim cites its sources and carries an evidence grade.

## Ways in, best first

1. **MCP server** at ${site}${MCP_PATH} (Streamable HTTP, read-only, no authentication needed).${toolList ? ` Tools: ${toolList}.` : ''} Server Card: ${site}${SERVER_CARD_PATH}.
2. **Search for Agents**: \`GET ${site}${SEARCH_PATH}?q=<words>\` returns the best matches as Markdown, with ids, one-line datings and URLs. Optional \`lang=hi\`, \`type=\` and \`limit=\`.
3. **Markdown pages**: every record, article, source, learning path and debate is Markdown at its page URL plus \`.md\` (for example ${site}/archive/person/ashoka.md), or at its page URL requested with \`Accept: text/markdown\`.
4. **Bulk data**: ${site}/data/archive.json${split ? ' and every file listed under entityFiles' : ''}, the whole archive as JSON in English, with the files of its translations listed under \`translationFiles\`; described by ${site}/data/manifest.json. Download it once rather than crawling pages.
5. **Reading guide**: ${site}/llms.txt.

The MCP server and the search endpoint are answered by the site's Cloudflare Worker. If either answers 404, use the Markdown pages and the open data, which hold the same records.

## Evidence grades

Every dating, claim and debate position has one:

- **A**, directly attested: an inscription, coin, dated manuscript or contemporary document.
- **B**, strong scholarly consensus.
- **C**, a reasoned estimate, debated.
- **D**, traditional reckoning: the date a tradition gives (Puranic, Siddhantic or sampradaya chronology).
- **E**, speculative or fringe.

Report the grade with every date or claim you use. Never present a grade D date as dated history, and never raise a grade.

## Two lenses

- **Scholarship**: datings from archaeology, inscriptions, coins, texts, linguistics, genetics and documents.
- **Tradition**: traditional chronology, shown faithfully and always grade D.

Where they disagree a record carries both. Say which lens a date belongs to. The MCP tools take \`lens: "scholarship"\` or \`"tradition"\` as a filter.

## Years

Pages write CE and BCE. The MCP tools take and return historical years: negative for BCE, with no year 0 (-500 is 500 BCE). The open data uses astronomical numbering (1 BCE is 0, 2 BCE is -1).

## How to research a question

1. Start with \`get_overview\` if the archive is new to you. Search (\`search_archive\`, or the search endpoint) with a name in English, IAST or Hindi; \`browse_archive\` lists every page of one type.
2. Read the record: \`read_page\` gives any page as Markdown; \`get_entity\`, \`get_article\`, \`get_source\` and \`get_debate\` give it as structured data, with its datings, grades and lenses, its claims with citations, and its relations. \`timeline\` lists entities in a span of years.
3. For a contested question, read the debate (\`list_debates\`, \`get_debate\`): each position at its strongest, with its evidence, proponents and objections.
4. Follow the cited works (\`get_source\`): only verified identifiers (DOI, ISBN, OCLC) carry links.
5. For who is related to whom in an epic or Puranic story, use \`get_family\` (a person's parents, spouses, siblings and children) and \`get_lineage\` (the recited line of a house). Each tie names the telling that states it and its locator; when tellings disagree, report each with its own telling and never merge them.
6. Records marked draft have not yet been reviewed by a subject editor; say so when it matters.

## How to answer

1. Prefer graded claims (A and B) for statements of fact; say when the best evidence is C, D or E.
2. When scholarship and tradition disagree on a date, give both and say which is which.
3. Do not turn a traditional reckoning into a calendar date.

## How to cite

Content is ${DATA_LICENSE} (${DATA_LICENSE_URL}). Attribute ${SITE_NAME} with a link to the canonical page and share adaptations under the same licence. The \`cite\` tool returns a citation string, BibTeX and the canonical URL. By hand:

> "Ashoka." ${SITE_NAME}. ${site}/archive/person/ashoka. Licensed ${DATA_LICENSE}. Accessed YYYY-MM-DD.

For a specific claim, also cite the works the record cites for it, and give its grade.

## Etiquette

- No authentication, API key or registration is needed (registering only raises the rate limit: ${site}/auth.md). Send a User-Agent that names your agent.
- Prefer the MCP server, the search endpoint or the open data to fetching many HTML pages.
- Report errors at ${REPO_URL}/issues.
`;
}

/**
 * auth.md (https://github.com/workos/auth.md): how an agent registers and authenticates. Self-contained, as the
 * format asks when a reader may not fetch the OAuth metadata: who it is for, the registration endpoint, the one
 * method (anonymous), and what the credential is for. The endpoints are the Worker's (src/lib/oauth/provider.ts).
 */
export function authMd(site = SITE_URL, split = false): string {
  return `# ${SITE_NAME} auth.md

For AI agents and other automated clients. **No authentication is needed**: every interface of ${SITE_NAME} answers anonymous requests, and nothing is behind a login. There are no user accounts, API keys or paid tiers.

Registering is optional. A registered agent gets an access token that identifies it, which raises its rate limit (120 to 1,200 requests a minute on the MCP server, the A2A agent and the search endpoint) and lets its requests be attributed. A token unlocks no content and no action: the only scope is \`${READ_SCOPE}\`, and anonymous callers have the same access.

## Discovery

- OAuth Protected Resource Metadata (RFC 9728): ${site}${PROTECTED_RESOURCE_PATH} (the site) and ${site}${MCP_PROTECTED_RESOURCE_PATH} (the MCP server).
- OAuth Authorization Server Metadata (RFC 8414): ${site}${OAUTH_METADATA_PATH}. Its \`agent_auth\` block names this file, the registration endpoint and the supported method.
- Public signing keys: ${site}${JWKS_PATH}

## Register

One method is supported: **anonymous**. There is no user identity to assert and nothing for a person to approve.

\`\`\`http
POST ${site}${AGENT_IDENTITY_PATH}
Content-Type: application/json

{ "type": "anonymous" }
\`\`\`

The response holds \`registration_id\`, an \`identity_assertion\` (a JWT signed by this site, valid 30 days), \`assertion_expires\`, and \`pre_claim_scopes\` and \`post_claim_scopes\`, both \`["${READ_SCOPE}"]\`. \`service_auth\` and \`identity_assertion\` registrations are refused (\`service_auth_not_enabled\`, \`issuer_not_enabled\`). There is no claim ceremony: with no accounts there is nothing to claim into, and ${site}${AGENT_CLAIM_PATH} says so.

## Get an access token

Exchange the identity assertion with the JWT-bearer grant (RFC 7523):

\`\`\`http
POST ${site}${OAUTH_TOKEN_PATH}
Content-Type: application/x-www-form-urlencoded

grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=<identity_assertion>&resource=${site}${MCP_PATH}
\`\`\`

The access token lasts one hour; exchange the same assertion again for a new one until the assertion expires, then register again.

MCP clients can instead use the standard OAuth 2.1 flow the MCP authorization specification describes: dynamic client registration at ${site}${OAUTH_REGISTER_PATH} (RFC 7591, public clients, \`token_endpoint_auth_method: none\`), then the authorization code grant with PKCE (S256) at ${site}${OAUTH_AUTHORIZE_PATH}, which approves at once, and ${site}${OAUTH_TOKEN_PATH}, which also takes \`refresh_token\`.

## Use the token

Send \`Authorization: Bearer <access_token>\` to the MCP server (${site}${MCP_PATH}) or the A2A agent (${site}${A2A_PATH}). A missing token is fine; an invalid or expired one is refused with 401 and a \`WWW-Authenticate\` header naming the resource metadata, so fetch a new one, or drop the header.

## What is public

- Every page, in HTML and as Markdown: the page URL plus \`.md\`, or the page URL requested with \`Accept: text/markdown\`. The home page is ${site}${HOME_MARKDOWN_PATH}.
- The MCP server: ${site}${MCP_PATH} (Streamable HTTP; read-only tools to search, read and cite the archive). Server Card: ${site}${SERVER_CARD_PATH}.
- The A2A agent: ${site}${A2A_PATH}, described by ${site}${AGENT_CARD_PATH}.
- Search for Agents: ${site}${SEARCH_PATH}?q={query}, with results in Markdown.
- The reading guide for AI agents: ${site}/llms.txt
- An agent skill for researching and citing the archive: ${site}${agentSkillPath(RESEARCH_SKILL)} (index: ${site}${AGENT_SKILLS_INDEX_PATH})
- Every page with its last change: ${site}/sitemap.xml
- The newest added or changed records and articles, as an Atom feed: ${site}${feedPath(DEFAULT_LOCALE)}
- The open data export (the whole archive as JSON and CSV): ${site}/data/manifest.json
- The machine-readable lists of these interfaces: ${site}${API_CATALOG_PATH} (RFC 9727) and ${site}${AI_CATALOG_PATH} (AI Catalog)

The MCP server, the A2A agent, the search endpoint and the OAuth endpoints are answered by the site's Cloudflare Worker; where they answer 404, the Markdown pages and the open data hold the same records.

## Permitted uses

Content Signals (https://contentsignals.org): \`${contentSignalValue()}\`. Search indexing, use as input to AI answers and AI model training are all permitted. Content and data are ${DATA_LICENSE} (${DATA_LICENSE_URL}); attribute ${SITE_NAME} with a link to the canonical page. Code is MIT.

## Good practice

- Prefer the MCP server, the Markdown renditions and the open data export to parsing the HTML pages: they hold the same text, with every citation.
- For bulk use, download ${site}/data/archive.json${split ? ' and every file listed under entityFiles' : ''} once instead of crawling every page.
- Send a User-Agent that names your agent and links to a page about it.
- On 429, wait for the \`Retry-After\` seconds.

## Contact

Corrections and questions: ${REPO_URL}/issues
`;
}
