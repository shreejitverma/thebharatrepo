/**
 * The search behind the MCP server (src/lib/agents/mcp.ts): a ranked keyword search over a compact index of every
 * public content page, built at build time by buildAgentIndex (src/lib/agents/agent-index.ts) and published as
 * /agents/index.json. The Worker reads that file once per isolate and searches it in memory.
 *
 * No node or Next.js imports, here or in what it imports: this file is bundled into the Worker.
 *
 * Ranking, by design simple and explainable: every query term must match somewhere in a record (a term is a word of
 * the query, accents and case ignored, so "asoka" finds Aśoka). A record then scores by where its terms match: the
 * title above other names, other names above the summary, and a whole-word match above a prefix. A query that is a
 * record's whole title or one of its names puts that record first. Ties keep the index order (kind, then title).
 * A Devanagari namesake (NAMESAKES in ../search/normalise.ts) is searched as typed, and in its other spelling only when
 * no record has the word as typed; that is never a match of a whole title or name.
 */

import { NAMESAKES, foldNasals, foldWord, nasalSpellings } from '../search/normalise';
import { fieldOfStart, fieldOfWord, fieldWords, type FieldWords } from '../text-match';

/** Where the build publishes the index (scripts/build-agent-files.ts). */
export const AGENT_INDEX_PATH = '/agents/index.json';

/** The kinds of page the index holds, in the order an agent would usually want them. */
export const AGENT_RECORD_TYPES = ['entity', 'article', 'learning', 'debate', 'source'] as const;
export type AgentRecordType = (typeof AGENT_RECORD_TYPES)[number];

export interface AgentRecord {
  /** Site-relative page path, such as /archive/person/ashoka. Its Markdown is at path + ".md". */
  path: string;
  type: AgentRecordType;
  title: string;
  /** What kind of thing it is, for a person: "Person"; for an article: its category; for a source: its type. */
  label: string;
  /** One paragraph; for a source, its citation (authors, year, publisher). */
  summary: string;
  /** Other names a reader searches by: IAST and native-script names, alternates. */
  names?: string[];
  /** The dating that stands for the record, as the site writes it, such as "c. 273 BCE to 232 BCE". */
  when?: string;
}

export interface AgentIndex {
  /** The site origin, such as https://www.thebharatrepo.com, for absolute URLs in results. */
  site: string;
  records: AgentRecord[];
}

export interface AgentSearchOptions {
  /** Only records of this type. */
  type?: AgentRecordType;
  /** Maximum results, 1 to 50. */
  limit?: number;
}

export interface AgentSearchResult {
  title: string;
  type: AgentRecordType;
  label: string;
  when?: string;
  summary: string;
  url: string;
  markdownUrl: string;
}

const MAX_LIMIT = 50;
const MAX_TERMS = 12;

/**
 * Lower case, with the Latin combining diacritics removed (U+0300 to U+036F, which hold every IAST mark), so that
 * "Aśoka" and "asoka" are the same word. Only those: the vowel signs of Indic scripts are combining marks too, and
 * removing them would turn अशोक into अशक.
 */
export function fold(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]+/g, '').normalize('NFC').toLowerCase();
}

/**
 * The words of a text: runs of letters, digits and the marks that belong to them (Indic vowel signs, viramas), in any
 * script. The two ways to write a nasal in Devanagari are one, गङ्गा is गंगा, except in a namesake: कुम्भ is not कुंभ.
 */
export function words(text: string): string[] {
  return (fold(text).match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).map(foldWord);
}

interface Prepared {
  record: AgentRecord;
  order: number;
  /** The words of the title, of the other names and label, and of the summary and date, in the order of WEIGHTS. */
  words: FieldWords;
  /** The same with the nasals of Devanagari written one way (foldNasals), where that differs: what the start of a word is compared with. */
  folded?: FieldWords;
}

/** What a match in the title, the names and the summary counts, for the start of a word; a whole word counts twice. */
const WEIGHTS = [8, 5, 1] as const;

function prepare(record: AgentRecord, order: number): Prepared {
  const fields = [words(record.title), [...(record.names ?? []).flatMap(words), ...words(record.label)], words(`${record.summary} ${record.when ?? ''}`)];
  const own = fieldWords(fields);
  const folded = fieldWords(fields.map((list) => list.map(foldNasals)));
  return folded.wide === own.wide ? { record, order, words: own } : { record, order, words: own, folded: { latin: own.latin, wide: folded.wide } };
}

/** How well one query term matches a record: a whole word, or a longer word it begins (from three letters), in the field where that counts most; else 0. */
function termMatch(term: string, { words: own, folded }: Prepared): number {
  const whole = fieldOfWord(own, term);
  const start = term.length >= 3 ? fieldOfStart(folded ?? own, foldNasals(term)) : -1;
  return Math.max(whole === -1 ? 0 : 2 * WEIGHTS[whole], start === -1 ? 0 : WEIGHTS[start]);
}

export function createAgentSearch(index: AgentIndex) {
  const prepared = index.records.map(prepare);

  const toResult = (r: AgentRecord): AgentSearchResult => ({
    title: r.title,
    type: r.type,
    label: r.label,
    ...(r.when ? { when: r.when } : {}),
    summary: r.summary,
    url: `${index.site}${r.path}`,
    markdownUrl: `${index.site}${r.path}.md`,
  });

  /** A namesake in the spelling some record has, the typed one first; any other word as it is. */
  function indexedSpelling(term: string): string {
    if (!NAMESAKES.has(foldNasals(term))) return term;
    const has = (word: string) => prepared.some((p) => fieldOfWord(p.words, word) !== -1);
    return nasalSpellings(term).find(has) ?? term;
  }

  function search(query: string, options: AgentSearchOptions = {}): AgentSearchResult[] {
    const limit = Math.min(Math.max(Math.trunc(options.limit ?? 10), 1), MAX_LIMIT);
    const terms = [...new Set(words(query))].slice(0, MAX_TERMS);
    if (terms.length === 0) return [];
    const phrase = terms.join(' ');
    const indexed = terms.map(indexedSpelling);
    const scored: { p: Prepared; score: number }[] = [];
    for (const p of prepared) {
      if (options.type && p.record.type !== options.type) continue;
      let score = 0;
      let all = true;
      for (const term of indexed) {
        const best = termMatch(term, p);
        if (best === 0) {
          all = false;
          break;
        }
        score += best;
      }
      if (!all) continue;
      if ([p.record.title, ...(p.record.names ?? [])].some((n) => words(n).join(' ') === phrase)) score += 1000;
      scored.push({ p, score });
    }
    scored.sort((a, b) => b.score - a.score || a.p.order - b.p.order);
    return scored.slice(0, limit).map(({ p }) => toResult(p.record));
  }

  /** Records of one type in index order, a page at a time, for an agent that wants to enumerate. */
  function browse(type: AgentRecordType, offset = 0, limit = 50) {
    const all = index.records.filter((r) => r.type === type);
    const start = Math.max(Math.trunc(offset), 0);
    const size = Math.min(Math.max(Math.trunc(limit), 1), 200);
    const page = all.slice(start, start + size);
    return {
      total: all.length,
      offset: start,
      nextOffset: start + page.length < all.length ? start + page.length : null,
      results: page.map(toResult),
    };
  }

  /** How many records of each type the index holds. */
  function counts(): Record<AgentRecordType, number> {
    const out = Object.fromEntries(AGENT_RECORD_TYPES.map((t) => [t, 0])) as Record<AgentRecordType, number>;
    for (const r of index.records) out[r.type]++;
    return out;
  }

  /** The record at a site path, if the index has one. */
  function find(path: string): AgentRecord | undefined {
    return index.records.find((r) => r.path === path);
  }

  return { search, browse, counts, find };
}

export type AgentSearch = ReturnType<typeof createAgentSearch>;

/**
 * A page path from what an agent passes: a site path, a full URL on the site, or either with ".md". Returns the
 * page path without ".md" or a trailing slash, or null for anything that is not a path on this site.
 */
export function pagePath(input: string, site: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    const host = new URL(site).hostname.replace(/^www\./, '');
    if (url.hostname.replace(/^www\./, '') !== host) return null;
    value = url.pathname;
  }
  if (!value.startsWith('/')) value = `/${value}`;
  value = value.replace(/\.md$/, '').replace(/(.)\/+$/, '$1');
  // The home page's rendition is /home.md (not /index.md: Vercel served public/index.md as the directory index of /).
  if (value === '/index' || value === '/home') value = '/';
  if (!/^\/[a-z0-9/_-]*$/.test(value) || value.includes('//') || value.includes('/../')) return null;
  return value;
}
