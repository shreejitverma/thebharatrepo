/**
 * Search for Agents (https://developers.cloudflare.com/ai-search/how-to/search-for-agents/): GET
 * /.well-known/search?q=<query> answers with the archive's best matches as Markdown, so an agent can find a record in
 * one request instead of crawling. The same search as the MCP server's `search` tool (Archive.search).
 *
 * Parameters: q (required), lang (en or hi), type (an entity type, article, source, learning-path or debate),
 * limit (1 to 50, default 10).
 */

import { SITE_NAME, SITE_URL } from '../content/site-url';
import { MCP_PATH } from '../agents/endpoints';
import { Archive, LANGS, RECORD_TYPES, searchLang, type Lang, type RecordType } from './archive';

const MARKDOWN = 'text/markdown; charset=utf-8';
const HEADERS = { 'Content-Type': MARKDOWN, 'Access-Control-Allow-Origin': '*' };
/** The index changes only with a deploy. */
const CACHE = 'public, max-age=300';
export const MAX_QUERY_LENGTH = 200;

function markdown(status: number, body: string, head: boolean, extra: Record<string, string> = {}): Response {
  return new Response(head ? null : body, { status, headers: { ...HEADERS, ...extra } });
}

/** Markdown text with the characters that would start a link or emphasis escaped. */
function escape(text: string): string {
  return text.replace(/[\\`*_[\]<>]/g, '\\$&');
}

export function searchMarkdown(archive: Archive, query: string, options: { lang?: Lang; type?: RecordType; limit?: number } = {}): string {
  const lang = options.lang ?? 'en';
  const limit = options.limit ?? 10;
  const hits = archive.search(query, { type: options.type }, lang);
  const shown = hits.slice(0, limit);
  const lines = [`# Search results for: "${escape(query)}"`, ''];
  lines.push(
    hits.length
      ? `${hits.length} result${hits.length === 1 ? '' : 's'} in ${SITE_NAME}${hits.length > shown.length ? `, the best ${shown.length} shown` : ''}. Each page is also available as Markdown at its URL plus .md.`
      : `No results in ${SITE_NAME}. Try fewer or different words, or an English, IAST or Hindi name.`,
    '',
  );
  shown.forEach(({ ref }, i) => {
    const name = archive.name(ref, lang);
    const url = archive.url(ref, lang);
    let detail: string = ref.kind;
    let summary = '';
    if (ref.kind === 'entity') {
      const e = archive.entities.get(ref.id)!;
      const dating = archive.datingLine(e.datings, lang);
      detail = [e.type, dating].filter(Boolean).join(', ');
      summary = (lang === 'hi' && archive.hiEntities.get(ref.id)?.summary) || e.summary;
    } else if (ref.kind === 'article') {
      const a = archive.articles.get(ref.id)!;
      detail = ['article', archive.datingLine(a.datings, lang)].filter(Boolean).join(', ');
      summary = (lang === 'hi' && archive.hiArticles.get(ref.id)?.summary) || a.summary;
    } else if (ref.kind === 'source') {
      detail = `source, cited work: ${archive.citations([ref.id])[0].citation}`;
    } else if (ref.kind === 'debate') {
      summary = archive.debates.get(ref.id)!.question;
    } else {
      summary = archive.learningPaths.get(ref.id)!.summary;
      detail = 'learning path';
    }
    lines.push(`${i + 1}. [${escape(name)}](${url}) (${escape(detail)}). Id \`${ref.id}\`. Markdown: ${archive.markdownUrl(ref)}`);
    if (summary) lines.push(`   ${escape(summary)}`);
  });
  lines.push('', '---', '', `Full records with every dating, grade and citation: the MCP server at ${SITE_URL}${MCP_PATH}, or each page's Markdown. Content is CC BY-SA 4.0; cite the page URL.`, '');
  return lines.join('\n');
}

/** `archive` gives the archive with the text of a language read; it is asked only for a query that can be answered. */
export async function searchResponse(url: URL, archive: (lang: Lang) => Promise<Archive>, head = false): Promise<Response> {
  const q = (url.searchParams.get('q') ?? '').trim();
  if (!q) return markdown(400, '# Missing query\n\nAdd `?q=` with the words to search for, for example `/.well-known/search?q=ashoka`.\n', head);
  if (q.length > MAX_QUERY_LENGTH) return markdown(400, `# Query too long\n\nKeep the query under ${MAX_QUERY_LENGTH} characters.\n`, head);
  const lang = url.searchParams.get('lang') ?? 'en';
  if (!(LANGS as readonly string[]).includes(lang)) return markdown(400, `# Unknown language\n\n\`lang\` is one of ${LANGS.join(', ')}.\n`, head);
  const type = url.searchParams.get('type') ?? undefined;
  if (type !== undefined && !(RECORD_TYPES as readonly string[]).includes(type)) return markdown(400, `# Unknown type\n\n\`type\` is one of ${RECORD_TYPES.join(', ')}.\n`, head);
  const limit = Number(url.searchParams.get('limit') ?? '10');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return markdown(400, '# Bad limit\n\n`limit` is a whole number from 1 to 50.\n', head);
  return markdown(200, searchMarkdown(await archive(searchLang(q, lang as Lang)), q, { lang: lang as Lang, type: type as RecordType | undefined, limit }), head, { 'Cache-Control': CACHE });
}

searchResponse.methodNotAllowed = () => markdown(405, '# Method not allowed\n\nUse GET.\n', false, { Allow: 'GET, HEAD' });
/** The archive could not be read: try again shortly. */
searchResponse.unavailable = () => markdown(503, '# Search is unavailable\n\nTry again in a minute.\n', false, { 'Retry-After': '60' });
