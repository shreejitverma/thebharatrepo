/**
 * Files for search engines and AI agents, written into public/ as static files (no server code runs for them):
 *   public/robots.txt                 crawl rules and Content Signals (src/lib/agents/robots.ts)
 *   public/sitemap.xml                every public page with its last change (src/lib/agents/sitemap.ts), and
 *   public/sitemaps/<n>.xml           its parts once the site outgrows one sitemap file
 *   public/llms.txt                   the reading guide for AI agents (src/lib/agents/llms.ts)
 *   public/index.md, public/auth.md and public/.well-known/api-catalog
 *                                     the home page as Markdown and the discovery files for agents (src/lib/agents/discovery.ts)
 *   public/.well-known/mcp/server-card.json, public/.well-known/agent-skills/
 *                                     the MCP server card and the Agent Skills index with its skill (src/lib/agents/discovery.ts)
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

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT, loadContentUncached } from '../src/lib/content/load';
import { buildCitationIndex } from '../src/lib/content/references';
import { DATA_DIR, DATA_FILES, readManifest, type DataFile } from '../src/lib/content/open-data';
import { AGENT_FILE_ROOTS, agentFileRoot, markdownPath, pageLastModified, publicPages } from '../src/lib/agents/pages';
import { atomFeed, feedEntries, feedPath, feeds } from '../src/lib/agents/feed';
import { localizeGraph } from '../src/lib/content/translations';
import { LOCALES, buildSitemaps } from '../src/lib/agents/sitemap';
import { renderMarkdownPages } from '../src/lib/agents/markdown';
import { llmsTxt } from '../src/lib/agents/llms';
import { robotsTxt } from '../src/lib/agents/robots';
import { AGENT_SKILLS_INDEX_PATH, MCP_SERVER_CARD_PATH, RESEARCH_SKILL_PATH, agentSkillsIndex, apiCatalog, authMd, homeMarkdown, mcpServerCard, researchSkill } from '../src/lib/agents/discovery';
import { AGENT_INDEX_PATH, buildAgentIndex } from '../src/lib/agents/agent-index';
import { contentFileDates } from './content-commit-date';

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
  const pages = publicPages(g);
  const localeOf = new Map(LOCALES.map((l) => [l.code, l]));
  const sitemaps = buildSitemaps(
    pages.map((p) => ({ path: p.path, versions: p.locales.map((code) => ({ locale: localeOf.get(code)!, lastModified: pageLastModified(p, dates, archiveDate, code) })) })),
  );
  const urls = pages.reduce((n, p) => n + p.locales.length, 0);

  const markdown = renderMarkdownPages({ graph: g, citedBy: buildCitationIndex(g) });
  const expected = pages.filter((p) => p.markdown).map((p) => markdownPath(p.path));
  const missing = expected.filter((p) => !markdown.has(p));
  const expectedSet = new Set(expected);
  const extra = [...markdown.keys()].filter((p) => !expectedSet.has(p));
  if (missing.length || extra.length) throw new Error(`Markdown pages and public pages disagree: missing ${missing.join(', ') || 'none'}; unexpected ${extra.join(', ') || 'none'}`);
  const markdownBytes = [...markdown.values()].reduce((n, text) => n + Buffer.byteLength(text), 0);

  const llms = llmsTxt({ graph: g, manifest, dataSizes, markdownBytes });
  const agentIndex = buildAgentIndex(g);
  const indexed = new Set(agentIndex.records.map((r) => markdownPath(r.path)));
  const unindexed = expected.filter((p) => !indexed.has(p));
  if (unindexed.length) throw new Error(`the MCP search index misses ${unindexed.length} Markdown page(s), such as ${unindexed[0]}`);
  // Dated like the sitemap; a feed with no dated entry falls back to the archive's last change, else the build time.
  const fallbackUpdated = archiveDate ?? new Date().toISOString();
  const atom = feeds(g).map(({ locale, category }) => {
    const entries = feedEntries({ pages, graph: localizeGraph(g, locale), dates, archiveDate, locale, category });
    return [feedPath(locale, category).slice(1), atomFeed({ locale, category, entries, fallbackUpdated })] as [string, string];
  });
  const files = new Map<string, string>([
    ['robots.txt', robotsTxt()],
    ['llms.txt', llms],
    ['index.md', homeMarkdown(llms)],
    ['auth.md', authMd()],
    ['.well-known/api-catalog', `${JSON.stringify(apiCatalog(), null, 2)}\n`],
    [MCP_SERVER_CARD_PATH.slice(1), `${JSON.stringify(mcpServerCard(), null, 2)}\n`],
    [AGENT_SKILLS_INDEX_PATH.slice(1), `${JSON.stringify(agentSkillsIndex(), null, 2)}\n`],
    [RESEARCH_SKILL_PATH.slice(1), researchSkill()],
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

  const dated = pages.filter((p) => pageLastModified(p, dates, archiveDate)).length;
  console.log(
    `build-agent-files: robots.txt, llms.txt, ${Object.keys(sitemaps).length === 1 ? 'sitemap.xml' : `sitemap.xml and ${Object.keys(sitemaps).length - 1} parts`} (${pages.length} pages, ${urls} URLs in ${LOCALES.length} languages, ${dated} pages with a last-modified date), ` +
      `${markdown.size} Markdown pages (${(markdownBytes / 1024 / 1024).toFixed(1)} MB), MCP index of ${agentIndex.records.length} pages, ${atom.length} Atom feeds, in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  if (note) console.log(`warning: ${note} Pages whose files did not change within that history have no last-modified date in the sitemap.`);
}

main().catch((error: Error) => {
  console.log(`error: build-agent-files: ${error.message}${error.cause instanceof Error ? `\n  ${error.cause.message}` : ''}`);
  process.exitCode = 1;
});
