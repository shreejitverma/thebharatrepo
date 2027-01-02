/**
 * Files for search engines and AI agents, written into public/ as static files (no server code runs for them):
 *   public/robots.txt                 crawl rules and Content Signals (src/lib/agents/robots.ts)
 *   public/sitemap.xml                the index of the sitemaps (src/lib/agents/sitemap.ts), and
 *   public/sitemaps/<section>-<code>.xml
 *                                     every indexable page with its last change, per section and language
 *   public/llms.txt                   the reading guide for AI agents (src/lib/agents/llms.ts)
 *   public/.well-known/http-message-signatures-directory
 *                                     the Web Bot Auth key directory of the outbound bot (src/lib/webbotauth), when
 *                                     src/lib/webbotauth/public-keys.json holds a valid key
 *   public/home.md, public/auth.md, public/.well-known/ (api-catalog, ai-catalog.json, ard.json, mcp/server-card.json,
 *   agent-card.json, agent-skills/) and public/mcp/server-card
 *                                     the home page as Markdown and the discovery files for agents (src/lib/agents/discovery.ts)
 *   public/agents/index.json          the search index of the MCP server (src/lib/agents/agent-index.ts)
 *   public/<page path>.md             the Markdown rendition of every entity, article, source, learning path and
 *                                     published debate, at its page URL plus .md (src/lib/agents/markdown.ts)
 *   public/feed.xml, public/<code>/feed.xml and public/[<code>/]<category>/feed.xml
 *                                     Atom feeds of the newest added or changed records and articles, per language
 *                                     and per article category (src/lib/agents/feed.ts)
 *
 * Runs in `npm run content:build`, after the open data export, whose manifest and file sizes llms.txt reports.
 * It owns exactly the top-level public/ entries in AGENT_FILE_ROOTS: each is rebuilt in a staging directory and
 * swapped in whole, so no file of a deleted or renamed record survives.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT, loadContentUncached } from '../src/lib/content/load';
import { buildCitationIndex } from '../src/lib/content/references';
import { DATA_DIR, DATA_FILES, entityFilesOf, readManifest, type DataFile } from '../src/lib/content/open-data';
import { AGENT_FILE_ROOTS, agentFileRoot, markdownPath, publicPages, sitemapLastModified } from '../src/lib/agents/pages';
import { atomFeed, feedEntries, feedPath, feeds } from '../src/lib/agents/feed';
import { localizeGraph } from '../src/lib/content/translations';
import { LOCALES, SITEMAP_INDEX, buildSitemaps, sitemapCounts } from '../src/lib/agents/sitemap';
import { renderMarkdownPages } from '../src/lib/agents/markdown';
import { llmsTxt } from '../src/lib/agents/llms';
import { robotsTxt } from '../src/lib/agents/robots';
import { RESEARCH_SKILL_DESCRIPTION, agentCard, agentSkillsIndex, aiCatalog, apiCatalog, authMd, homeMarkdown, researchSkill, serverCard } from '../src/lib/agents/discovery';
import { AGENT_CARD_PATH, AI_CATALOG_PATH, AGENT_SKILLS_INDEX_PATH, ARD_PATH, RESEARCH_SKILL, SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH, agentSkillPath } from '../src/lib/agents/endpoints';
import { MCP_TOOL_NAMES } from '../src/lib/agents/mcp-constants';
import { AGENT_INDEX_PATH, buildAgentIndex } from '../src/lib/agents/agent-index';
import { contentFileDates } from './content-commit-date';
import { MIN_SOURCE_CITATIONS } from '../src/lib/seo/indexing';
import { publishedDirectory } from '../src/lib/webbotauth/keys';
import { DIRECTORY_PATH } from '../src/lib/webbotauth/signatures';

async function main() {
  const started = performance.now();
  const g = loadContentUncached();
  if (g.errors.length) throw new Error(`${g.errors.length} content problem(s); run npm run content:validate`);
  const manifest = readManifest();
  const dataSizes = Object.fromEntries(
    [...Object.keys(DATA_FILES), 'manifest.json'].map((name) => [name, fs.statSync(path.join(DATA_DIR, name)).size]),
  ) as Record<DataFile | 'manifest.json', number>;

  const { dates, note } = await contentFileDates(ROOT);
  const archiveDate = dates.size ? [...dates.values()].reduce((a, b) => (b > a ? b : a)) : manifest.contentCommitDate;
  const citedBy = buildCitationIndex(g);
  const pages = publicPages(g, citedBy);
  const localeOf = new Map(LOCALES.map((l) => [l.code, l]));
  // Only the pages a search engine may index, in the languages it may index them in (PublicPage.indexable).
  const listed = pages.filter((p) => p.indexable.length);
  const sitemaps = buildSitemaps(
    listed.map((p) => ({ path: p.path, versions: p.indexable.map((code) => ({ locale: localeOf.get(code)!, lastModified: sitemapLastModified(p, dates, archiveDate, code) })) })),
  );
  const { [SITEMAP_INDEX]: children, ...perChild } = sitemapCounts(sitemaps);
  const urls = listed.reduce((n, p) => n + p.indexable.length, 0);
  const listedUrls = Object.values(perChild).reduce((a, b) => a + b, 0);
  if (listedUrls !== urls) throw new Error(`the sitemaps list ${listedUrls} URLs, but ${urls} indexable page versions exist`);
  const undated = listed.reduce((n, p) => n + p.indexable.filter((code) => !sitemapLastModified(p, dates, archiveDate, code)).length, 0);
  const sources = pages.filter((p) => p.kind === 'source');
  const indexableSources = sources.filter((p) => p.indexable.length).length;

  const markdown = renderMarkdownPages({ graph: g, citedBy });
  const expected = pages.filter((p) => p.markdown).map((p) => markdownPath(p.path));
  const missing = expected.filter((p) => !markdown.has(p));
  const expectedSet = new Set(expected);
  const extra = [...markdown.keys()].filter((p) => !expectedSet.has(p));
  if (missing.length || extra.length) throw new Error(`Markdown pages and public pages disagree: missing ${missing.join(', ') || 'none'}; unexpected ${extra.join(', ') || 'none'}`);
  const markdownBytes = [...markdown.values()].reduce((n, text) => n + Buffer.byteLength(text), 0);

  const llms = llmsTxt({ graph: g, manifest, dataSizes, markdownBytes });
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  const split = entityFilesOf(manifest).length > 0;
  const skill = researchSkill(undefined, MCP_TOOL_NAMES, split);
  const card = json(serverCard());
  const catalog = json(aiCatalog(undefined, MCP_TOOL_NAMES));
  // The Web Bot Auth key directory of the outbound bot (src/lib/webbotauth), only while a published key is valid.
  const botKeys = await publishedDirectory();
  const agentIndex = buildAgentIndex(g);
  const indexed = new Set(agentIndex.records.map((r) => markdownPath(r.path)));
  const unindexed = expected.filter((p) => !indexed.has(p));
  if (unindexed.length) throw new Error(`the MCP search index misses ${unindexed.length} Markdown page(s), such as ${unindexed[0]}`);
  // Dated like the sitemap; a feed with no dated entry falls back to the archive's last change, else the date of the
  // commit being built. Never the build time: two builds of one commit must write the same bytes (the parity check
  // between next start and the Cloudflare build compares them, and failed on the feeds of a shallow clone).
  const fallbackUpdated = archiveDate ?? headCommitDate() ?? '2026-01-01T00:00:00Z';
  const atom = feeds(g).map(({ locale, category }) => {
    const entries = feedEntries({ pages, graph: localizeGraph(g, locale), dates, archiveDate, locale, category });
    return [feedPath(locale, category).slice(1), atomFeed({ locale, category, entries, fallbackUpdated })] as [string, string];
  });
  const files = new Map<string, string>([
    ...(botKeys ? [[DIRECTORY_PATH.slice(1), botKeys] as [string, string]] : []),
    ['robots.txt', robotsTxt()],
    ['llms.txt', llms],
    ['home.md', homeMarkdown(llms)],
    ['auth.md', authMd(undefined, split)],
    ['.well-known/api-catalog', json(apiCatalog())],
    [SERVER_CARD_PATH.slice(1), card],
    [SERVER_CARD_WELL_KNOWN_PATH.slice(1), card],
    [AI_CATALOG_PATH.slice(1), catalog],
    [ARD_PATH.slice(1), catalog],
    [AGENT_CARD_PATH.slice(1), json(agentCard())],
    [agentSkillPath(RESEARCH_SKILL).slice(1), skill],
    [AGENT_SKILLS_INDEX_PATH.slice(1), json(agentSkillsIndex([{ name: RESEARCH_SKILL, description: RESEARCH_SKILL_DESCRIPTION, text: skill }]))],
    [AGENT_INDEX_PATH.slice(1), JSON.stringify(agentIndex)],
    ...Object.entries(sitemaps),
    ...atom,
    ...[...markdown].map(([url, text]) => [url.slice(1), text] as [string, string]),
  ]);

  const pub = path.join(ROOT, 'public');
  const staging = fs.mkdtempSync(path.join(pub, '.agent-files-'));
  try {
    for (const [name, text] of files) {
      if (!agentFileRoot(name)) throw new Error(`${name} is outside the public/ entries this script owns`);
      const file = path.join(staging, ...name.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    for (const root of AGENT_FILE_ROOTS) {
      fs.rmSync(path.join(pub, root), { recursive: true, force: true });
      if (!fs.existsSync(path.join(staging, root))) continue;
      // A root under a directory this script does not own (public/hi/feed.xml) needs that directory first.
      fs.mkdirSync(path.dirname(path.join(pub, root)), { recursive: true });
      fs.renameSync(path.join(staging, root), path.join(pub, root));
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }

  console.log(
    `build-agent-files: robots.txt, llms.txt, sitemap.xml indexing ${children} sitemaps (${Object.entries(perChild).map(([name, n]) => `${name.slice(name.indexOf('/') + 1)} ${n}`).join(', ')}; ` +
      `${listed.length} of ${pages.length} pages, ${urls} URLs in ${LOCALES.length} languages, ${undated} without a last-modified date; ` +
      `${indexableSources} of ${sources.length} source pages indexable in English, cited at least ${MIN_SOURCE_CITATIONS} times, the other ${sources.length - indexableSources} and every source page in another language noindex), ` +
      `${markdown.size} Markdown pages (${(markdownBytes / 1024 / 1024).toFixed(1)} MB), MCP index of ${agentIndex.records.filter((r) => !r.lineage).length} pages and ${agentIndex.records.filter((r) => r.lineage).length} names in lineages, ${atom.length} Atom feeds, in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  if (note) console.log(`warning: ${note} Pages whose files did not change within that history have no last-modified date in the sitemap.`);
}

main().catch((error: Error) => {
  console.log(`error: build-agent-files: ${error.message}${error.cause instanceof Error ? `\n  ${error.cause.message}` : ''}`);
  process.exitCode = 1;
});

/** The committer date of HEAD (ISO 8601), which a shallow clone also has, or null outside a git checkout. */
function headCommitDate(): string | null {
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cI'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return date ? new Date(date).toISOString() : null;
  } catch {
    return null;
  }
}
