/**
 * The search index of the MCP server (src/lib/agents/mcp.ts), written by scripts/build-agent-files.ts to
 * public/agents/index.json: one compact record per public content page, the same pages that have a Markdown
 * rendition (publicPages in ./pages.ts), so every result links to a page and a Markdown file that exist. Then one record
 * per figure only a lineage names, which has no page: its result names the lineage to open with get_lineage.
 *
 * It is a file rather than part of the Worker so that the Worker, which runs on every English content page view,
 * stays small: only a request to /mcp reads the index, once per isolate (src/lib/agents/agent-search.ts).
 */

import type { ContentGraph } from '../content/load';
import { CATEGORY_LABELS, KIND_LABELS, READING_LEVEL_LABELS } from '../content/labels';
import { debateHref, publishedDebates } from '../content/debates';
import { learnHref } from '../content/learning';
import { entityHref, sourceHref } from '../content/hrefs';
import { summarizeDatings } from '../content/lens';
import { SITE_URL } from '../content/site-url';
import { lineageFigures } from '../search/lineage-names';
import { sharedNames } from '../search/normalise';
import { articleHref } from './pages';
import { AGENT_INDEX_PATH, LINEAGE_NAME_TYPE, type AgentIndex, type AgentRecord } from './agent-search';

export { AGENT_INDEX_PATH };

/** Summaries are cut at a sentence boundary near this length: enough to judge relevance, small enough to list many. */
const SUMMARY_CHARS = 320;

export function shortSummary(text: string, max = SUMMARY_CHARS): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const stop = cut.lastIndexOf('. ');
  return stop > max / 2 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function sourceCitation(s: { authors: string[]; editors: string[]; year?: number; publisher?: string; journal?: string; corpus?: string }): string {
  const who = s.authors.length ? s.authors.join(', ') : s.editors.length ? `${s.editors.join(', ')} (ed.)` : (s.publisher ?? s.corpus ?? '');
  return [who, s.year, s.journal ?? s.publisher].filter((x) => x !== undefined && x !== '').join('. ');
}

type Graph = Pick<ContentGraph, 'entities' | 'sources' | 'articles' | 'debates' | 'learningPaths' | 'lineages' | 'houses'>;

export function buildAgentIndex(g: Graph, site = SITE_URL): AgentIndex {
  const byTitle = (a: AgentRecord, b: AgentRecord) => a.title.localeCompare(b.title, 'en');
  const entities: AgentRecord[] = [...g.entities.values()]
    .map((e) => {
      const names = [e.names.iast, e.names.native, ...(e.names.alternates ?? [])].filter((n): n is string => !!n && n !== e.names.en);
      const shared = sharedNames(e.names.en, e.names.shared);
      return {
        path: entityHref(e.id),
        type: 'entity' as const,
        title: e.names.en,
        label: KIND_LABELS[e.kind],
        summary: shortSummary(e.summary),
        ...(names.length ? { names } : {}),
        ...(shared.length ? { shared } : {}),
        ...(e.names.qualifier ? { qualifier: e.names.qualifier } : {}),
        ...(e.datings.length ? { when: summarizeDatings(e.datings) } : {}),
      };
    })
    .sort(byTitle);
  const articles: AgentRecord[] = g.articles
    .map((a) => ({
      path: articleHref(a),
      type: 'article' as const,
      title: a.title,
      label: CATEGORY_LABELS[a.category],
      summary: shortSummary(a.summary),
      ...(a.tags.length ? { tags: a.tags } : {}),
      ...(a.datings.length ? { when: summarizeDatings(a.datings) } : {}),
    }))
    .sort(byTitle);
  const learning: AgentRecord[] = g.learningPaths
    .map((p) => ({ path: learnHref(p), type: 'learning' as const, title: p.title, label: `Learning path, ${READING_LEVEL_LABELS[p.level].toLowerCase()} level`, summary: shortSummary(`${p.summary} For: ${p.audience}.`) }))
    .sort(byTitle);
  const debates: AgentRecord[] = publishedDebates(g.debates)
    .map((d) => ({
      path: debateHref(d),
      type: 'debate' as const,
      title: d.title,
      label: 'Debate',
      summary: shortSummary(`${d.question} ${d.summary}`),
      ...(d.alternates?.length ? { names: d.alternates } : {}),
    }))
    .sort(byTitle);
  const sources: AgentRecord[] = [...g.sources.values()]
    .map((s) => ({ path: sourceHref(s.id), type: 'source' as const, title: s.title, label: 'Source', summary: shortSummary(sourceCitation(s)) }))
    .sort(byTitle);
  const lineageNames: AgentRecord[] = lineageFigures(g)
    .map(({ names: [title, ...names], lineage, path, house }) => ({
      path,
      type: LINEAGE_NAME_TYPE,
      title,
      label: 'Name in a lineage',
      summary: `Named only in a lineage: ${house}. The archive has no record of this figure. To read the line, call get_lineage with id ${lineage}.`,
      ...(names.length ? { names } : {}),
      lineage,
    }))
    .sort(byTitle);
  return { site, records: [...entities, ...articles, ...learning, ...debates, ...sources, ...lineageNames] };
}
