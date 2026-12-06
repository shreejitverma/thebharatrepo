/**
 * The agent discovery documents against the rules of the specifications they follow, as Cloudflare's Agent Readiness
 * scan reads them: the MCP Server Card (SEP-2127, with the SEP-1649 fields), the AI Catalog (ARD), the Agent Skills
 * Discovery index (v0.2.0) and its SKILL.md.
 */

import { createHash } from 'node:crypto';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { MCP_TOOL_NAMES as TOOL_NAMES } from './mcp-constants';
import { AGENT_SKILLS_SCHEMA, MCP_DESCRIPTION, RESEARCH_SKILL_DESCRIPTION, agentSkillsIndex, aiCatalog, apiCatalog, authMd, homeMarkdown, researchSkill, serverCard } from './discovery';
import { MCP_PATH, RESEARCH_SKILL, SERVER_CARD_PATH, SERVER_CARD_TYPE, SUPPORTED_PROTOCOL_VERSIONS, agentSkillPath } from './endpoints';

const SITE = 'https://www.thebharatrepo.com';

describe('MCP Server Card', () => {
  const card = serverCard();

  it('has the required SEP-2127 fields in their formats', () => {
    expect(card.$schema).toBe('https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json');
    expect(card.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(card.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(MCP_DESCRIPTION.length).toBeLessThanOrEqual(100);
    expect(card.remotes).toEqual([{ type: 'streamable-http', url: `${SITE}${MCP_PATH}`, supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS }]);
  });

  it('also carries serverInfo, a transport endpoint and capabilities, as the Agent Readiness scan requires', () => {
    expect(card.serverInfo).toMatchObject({ name: card.name, version: card.version });
    expect(card.transport).toEqual({ type: 'streamable-http', endpoint: `${SITE}${MCP_PATH}` });
    expect(card.capabilities).toEqual({ tools: { listChanged: false } });
  });
});

describe('AI Catalog (Agentic Resource Discovery)', () => {
  const catalog = aiCatalog(SITE, TOOL_NAMES);

  it('has a spec version, a host and entries that each follow the entry rules', () => {
    expect(catalog.specVersion).toBeTruthy();
    expect(catalog.host).toEqual({ displayName: 'The Bharat Repo', identifier: 'did:web:www.thebharatrepo.com' });
    expect(catalog.entries.length).toBeGreaterThan(1);
    const ids = new Set<string>();
    for (const e of catalog.entries) {
      expect(e.identifier).toMatch(/^urn:air:thebharatrepo\.com:[a-z0-9-]+:[a-z0-9.-]+$/);
      expect(ids.has(e.identifier)).toBe(false);
      ids.add(e.identifier);
      expect(e.displayName).toBeTruthy();
      expect(e.type).toMatch(/^[a-z]+\/[a-z0-9.+-]+$/);
      // Exactly one of url and data.
      expect('url' in e && !('data' in e)).toBe(true);
      expect(e.url.startsWith(SITE)).toBe(true);
      expect(e.representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(e.representativeQueries.length).toBeLessThanOrEqual(5);
    }
    const mcp = catalog.entries.find((e) => e.type === SERVER_CARD_TYPE)!;
    expect(mcp.url).toBe(`${SITE}${SERVER_CARD_PATH}`);
    expect('capabilities' in mcp && mcp.capabilities).toEqual(TOOL_NAMES);
  });
});

describe('Agent Skills', () => {
  const text = researchSkill(SITE, TOOL_NAMES);
  const index = agentSkillsIndex([{ name: RESEARCH_SKILL, description: RESEARCH_SKILL_DESCRIPTION, text }]);

  it('indexes each skill with a name, type, description, URL and the SHA-256 of its bytes', () => {
    expect(index.$schema).toBe(AGENT_SKILLS_SCHEMA);
    expect(index.skills).toHaveLength(1);
    const [skill] = index.skills;
    expect(skill.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(skill.name.length).toBeLessThanOrEqual(64);
    expect(skill.type).toBe('skill-md');
    expect(skill.description.length).toBeLessThanOrEqual(1024);
    expect(skill.url).toBe(agentSkillPath(RESEARCH_SKILL));
    expect(skill.digest).toBe(`sha256:${createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')}`);
    expect(skill.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('writes SKILL.md with frontmatter whose name and description match the index', () => {
    const match = /^---\n([\s\S]*?)\n---\n/.exec(text)!;
    const front = YAML.parse(match[1]) as Record<string, string>;
    expect(front.name).toBe(RESEARCH_SKILL);
    expect(front.description).toBe(RESEARCH_SKILL_DESCRIPTION);
    for (const tool of TOOL_NAMES) expect(text).toContain(`\`${tool}\``);
    for (const grade of ['**A**', '**B**', '**C**', '**D**', '**E**']) expect(text).toContain(grade);
    expect(text).toContain('CC BY-SA 4.0');
  });
});

describe('API catalog and home Markdown', () => {
  it('lists the MCP server with its Server Card and Search for Agents', () => {
    const anchors = apiCatalog().linkset.map((e) => e.anchor);
    expect(anchors).toContain(`${SITE}/mcp`);
    expect(anchors).toContain(`${SITE}/.well-known/search`);
  });

  it('names the search endpoint in the home Markdown frontmatter, as Search for Agents asks', () => {
    const text = homeMarkdown('# x\n');
    const front = YAML.parse(/^---\n([\s\S]*?)\n---\n/.exec(text)![1]) as { agent: Record<string, string> };
    expect(front.agent).toMatchObject({ endpoint: `${SITE}/.well-known/search?q={query}`, method: 'GET' });
  });
});

describe('auth.md', () => {
  it('names the file in its heading and documents registration, the method and the credential', () => {
    const text = authMd();
    expect(text.split('\n')[0]).toMatch(/^# .*auth\.md$/);
    for (const part of [
      `POST ${SITE}/agent/identity`,
      '{ "type": "anonymous" }',
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
      'Authorization: Bearer',
      '/.well-known/oauth-authorization-server',
      '/.well-known/oauth-protected-resource',
    ]) {
      expect(text, part).toContain(part);
    }
    expect(text).toContain('No authentication is needed');
  });
});
