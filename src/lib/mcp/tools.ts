/**
 * The MCP server's tools: read-only lookups over the archive (./archive.ts). Each tool has a JSON Schema for its
 * input, annotations that say it only reads, and a handler that returns structured data. The protocol layer
 * (./server.ts) serializes that data as the tool result's structuredContent and, for clients that only read text,
 * as JSON text.
 *
 * Years in and out are historical years: negative for BCE, no year 0 (-500 is 500 BCE). The archive stores
 * astronomical years internally (1 BCE = 0); the conversion happens here.
 */

import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/site-url';
import {
  Archive, CATEGORIES, ENTITY_TYPES, GRADES, KINDS, LANGS, LENS_FILTERS, RECORD_TYPES, astronomicalYear, gradeLabel, historicalYear, lensOf, searchLang, timeFormat,
  type ExportEntity, type ExportEntityTranslation, type Lang, type LensFilter, type RecordRef, type RecordType,
} from './archive';
import type { EntityType, Kind } from '../content/labels';
import { formatRange } from '../time';

export interface ToolContext {
  /** The archive, with the text of `lang` read. A tool asks for the language it answers in (searchLang for a search). */
  archive(lang: Lang): Promise<Archive>;
  /** A Markdown rendition by its site path ("/archive/person/ashoka.md"), or null when there is none. */
  markdown(path: string): Promise<string | null>;
  /** Today's date, YYYY-MM-DD, for "accessed" in citations. */
  today(): string;
}

/** A failure the caller can fix (an unknown id, a bad argument): reported as a tool result with isError. */
export class ToolError extends Error {}

type JsonSchema = Record<string, unknown>;

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { title: string; readOnlyHint: true; destructiveHint: false; idempotentHint: true; openWorldHint: false };
  handler(args: Record<string, unknown>, ctx: ToolContext): Promise<Record<string, unknown>>;
}

/* ---------- Argument schemas and checks ---------- */

const LANG = { type: 'string', enum: LANGS, default: 'en', description: 'Language of names, summaries and page URLs: en (default) or hi (Hindi, where a translation exists; English otherwise).' };
const LENS = { type: 'string', enum: LENS_FILTERS, description: 'Only records dated in this lens: scholarship (evidence-based dating) or tradition (traditional reckonings, such as Puranic chronology).' };
const ID = (what: string, example: string) => ({ type: 'string', minLength: 1, maxLength: 500, description: `${what}: its id (${example}) or the URL of its page or Markdown rendition.` });
const INCLUDE_MARKDOWN = { type: 'boolean', default: true, description: 'Include the full Markdown rendition of the page (English), with every citation. Default true.' };

function object(properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema {
  return { type: 'object', properties, required, additionalProperties: false };
}

/** Checks arguments against the small subset of JSON Schema these tools use. Unknown properties are refused. */
export function checkArguments(schema: JsonSchema, args: unknown): Record<string, unknown> {
  if (args === undefined || args === null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new ToolError('arguments must be an object');
  const input = args as Record<string, unknown>;
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
  for (const name of schema.required as string[]) if (input[name] === undefined) throw new ToolError(`missing argument "${name}"`);
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(input)) {
    const p = properties[name];
    if (!p) throw new ToolError(`unknown argument "${name}"; this tool takes ${Object.keys(properties).join(', ') || 'no arguments'}`);
    if (value === undefined || value === null) continue;
    if (p.type === 'string') {
      if (typeof value !== 'string') throw new ToolError(`"${name}" must be a string`);
      if (p.enum && !(p.enum as string[]).includes(value)) throw new ToolError(`"${name}" must be one of ${(p.enum as string[]).join(', ')}`);
      if (typeof p.minLength === 'number' && value.trim().length < p.minLength) throw new ToolError(`"${name}" must not be empty`);
      if (typeof p.maxLength === 'number' && value.length > p.maxLength) throw new ToolError(`"${name}" is longer than ${p.maxLength} characters`);
    } else if (p.type === 'integer') {
      if (typeof value !== 'number' || !Number.isInteger(value)) throw new ToolError(`"${name}" must be an integer`);
      if (typeof p.minimum === 'number' && value < p.minimum) throw new ToolError(`"${name}" must be at least ${p.minimum}`);
      if (typeof p.maximum === 'number' && value > p.maximum) throw new ToolError(`"${name}" must be at most ${p.maximum}`);
    } else if (p.type === 'boolean') {
      if (typeof value !== 'boolean') throw new ToolError(`"${name}" must be true or false`);
    }
    out[name] = value;
  }
  for (const [name, p] of Object.entries(properties)) if (out[name] === undefined && p.default !== undefined) out[name] = p.default;
  return out;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function tool(def: Omit<ToolDefinition, 'annotations'>): ToolDefinition {
  return { ...def, annotations: { title: def.title, ...READ_ONLY } };
}

/* ---------- Shared pieces of results ---------- */

function resolveAs(archive: Archive, input: string, kind: RecordRef['kind'], what: string): RecordRef {
  const ref = archive.resolve(input);
  if (!ref) throw new ToolError(`no ${what} found for "${input}". Use the search tool to find its id.`);
  if (ref.kind !== kind) {
    const tool = ref.kind === 'learning-path' ? 'cite (or read its Markdown URL)' : `get_${ref.kind}`;
    throw new ToolError(`"${input}" is a ${ref.kind.replace('-', ' ')}, not a ${what}. Use ${tool} instead.`);
  }
  return ref;
}

async function markdownOf(ctx: ToolContext, archive: Archive, ref: RecordRef, include: unknown): Promise<{ markdown?: string }> {
  if (include === false) return {};
  const text = await ctx.markdown(`${archive.pagePath(ref)}.md`);
  return text === null ? {} : { markdown: text };
}

function summaryLine(a: Archive, ref: RecordRef, lang: Lang) {
  const base = { id: ref.id, name: a.name(ref, lang), url: a.url(ref, lang), markdownUrl: a.markdownUrl(ref) };
  switch (ref.kind) {
    case 'entity': {
      const e = a.entities.get(ref.id)!;
      return { ...base, type: e.type, kind: e.kind, dating: a.datingLine(e.datings, lang) };
    }
    case 'article': {
      const x = a.articles.get(ref.id)!;
      return { ...base, type: 'article', category: x.category, dating: a.datingLine(x.datings, lang) };
    }
    case 'source': {
      const s = a.sources.get(ref.id)!;
      return { ...base, type: 'source', dating: s.year ? String(s.year) : null };
    }
    case 'learning-path': {
      const p = a.learningPaths.get(ref.id)!;
      return { ...base, type: 'learning-path', dating: p.focus ? formatRange(p.focus, timeFormat(lang)) : null };
    }
    case 'debate':
      return { ...base, type: 'debate', dating: null };
  }
}

/** `e` is the whole record and `hi` its Hindi text (Archive.fullEntity). */
function entityRecord(a: Archive, e: ExportEntity, hi: ExportEntityTranslation | undefined, lang: Lang) {
  const ref: RecordRef = { kind: 'entity', id: e.id };
  const ranked = a.ranked(e.datings);
  return {
    id: e.id,
    type: e.type,
    kind: e.kind,
    name: a.name(ref, lang),
    names: e.names,
    summary: hi?.summary ?? e.summary,
    url: a.url(ref, lang),
    canonicalUrl: a.url(ref, 'en'),
    markdownUrl: a.markdownUrl(ref),
    ...(lang === 'hi' ? { translated: Boolean(hi) } : {}),
    dating: a.datingLine(e.datings, lang),
    datings: ranked.map((d) => a.dating(d, lang, hi?.datings?.[e.datings.indexOf(d)]?.label)),
    claims: e.claims.map((c, i) => ({ text: hi?.claims?.[i] ?? c.text, grade: c.grade, gradeLabel: gradeLabel(c.grade), sources: a.citations(c.sources) })),
    relations: a.relations(e, lang),
    ...(e.region ? { region: hi?.region ?? e.region } : {}),
    ...(e.location ? { location: e.location } : {}),
    ...(e.wikidata ? { wikidata: `https://www.wikidata.org/wiki/${e.wikidata}` } : {}),
    tags: e.tags,
    ...(e.debate ? { debateNote: e.debate } : {}),
    ...(e.aliases.length ? { formerIds: e.aliases } : {}),
    review: e.review,
    license: DATA_LICENSE,
  };
}

/* ---------- The tools ---------- */

const searchSchema = object(
  {
    query: { type: 'string', minLength: 1, maxLength: 200, description: 'Words to find in names (English, IAST, native script, Hindi), tags, places and summaries. Every word must match.' },
    type: { type: 'string', enum: RECORD_TYPES, description: `Only one type of record: an entity type (${ENTITY_TYPES.join(', ')}) or ${RECORD_TYPES.slice(ENTITY_TYPES.length).join(', ')}.` },
    kind: { type: 'string', enum: KINDS, description: `Only entities of one kind: ${KINDS.join(', ')}.` },
    lens: LENS,
    lang: LANG,
    limit: { type: 'integer', minimum: 1, maximum: 50, default: 10, description: 'Most results to return, 1 to 50. Default 10.' },
  },
  ['query'],
);

const timelineSchema = object(
  {
    from: { type: 'integer', minimum: -5_000_000_000, maximum: 3000, description: 'Start year, inclusive. Negative for BCE (-500 is 500 BCE); there is no year 0.' },
    to: { type: 'integer', minimum: -5_000_000_000, maximum: 3000, description: 'End year, inclusive, in the same numbering.' },
    contained: { type: 'boolean', default: false, description: 'Only datings that lie entirely within the range, leaving out long spans that merely overlap it. Default false.' },
    lens: LENS,
    type: { type: 'string', enum: ENTITY_TYPES, description: `Only one entity type: ${ENTITY_TYPES.join(', ')}.` },
    kind: { type: 'string', enum: KINDS, description: `Only one entity kind: ${KINDS.join(', ')}.` },
    lang: LANG,
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 50, description: 'Most entities to return, 1 to 200. Default 50.' },
    offset: { type: 'integer', minimum: 0, default: 0, description: 'Entities to skip, for paging. Default 0.' },
  },
  ['from', 'to'],
);

export const TOOLS: readonly ToolDefinition[] = [
  tool({
    name: 'search',
    title: 'Search the archive',
    description:
      'Find entities (people, events, texts, sites, polities, artifacts, traditions, concepts, cosmology), articles, sources, learning paths and debates by name or topic. ' +
      'Returns each match with its id, name, one-line dating and page URL. Follow up with get_entity, get_article, get_source or get_debate for the full record with citations.',
    inputSchema: searchSchema,
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const limit = args.limit as number;
      const query = args.query as string;
      const a = await ctx.archive(searchLang(query, lang));
      const hits = a.search(query, { type: args.type as RecordType | undefined, kind: args.kind as Kind | undefined, lens: args.lens as LensFilter | undefined }, lang);
      return { query, total: hits.length, results: hits.slice(0, limit).map((h) => ({ ...summaryLine(a, h.ref, lang), score: Math.round(h.score * 10) / 10 })) };
    },
  }),
  tool({
    name: 'get_entity',
    title: 'Get an archive entry',
    description:
      'The full record of one entity: names, summary, every dating with its evidence grade (A directly attested to E speculative), method, lens and cited sources, every claim with its grade and citations, ' +
      'relations to other entities, the canonical URL, and the page as Markdown.',
    inputSchema: object({ id: ID('The entity', 'person.ashoka'), lang: LANG, include_markdown: INCLUDE_MARKDOWN }, ['id']),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const ref = resolveAs(a, args.id as string, 'entity', 'entity');
      const { entity, translation } = await a.fullEntity(ref.id, lang);
      return { ...entityRecord(a, entity, translation, lang), ...(await markdownOf(ctx, a, ref, args.include_markdown)) };
    },
  }),
  tool({
    name: 'get_article',
    title: 'Get an article',
    description: 'One long-form article: title, summary, category, datings with grades and sources, the entities it covers, the canonical URL, and the full text as Markdown with numbered citations.',
    inputSchema: object({ id: ID('The article', `category/slug, such as history/maurya-empire; categories: ${CATEGORIES.join(', ')}`), lang: LANG, include_markdown: INCLUDE_MARKDOWN }, ['id']),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const ref = resolveAs(a, args.id as string, 'article', 'article');
      const x = a.articles.get(ref.id)!;
      const hi = lang === 'hi' ? a.hiArticles.get(ref.id) : undefined;
      return {
        id: ref.id,
        title: a.name(ref, lang),
        summary: hi?.summary ?? x.summary,
        category: x.category,
        url: a.url(ref, lang),
        canonicalUrl: a.url(ref, 'en'),
        markdownUrl: a.markdownUrl(ref),
        ...(lang === 'hi' ? { translated: Boolean(hi) } : {}),
        published: x.date,
        ...(x.updated ? { updated: x.updated } : {}),
        readingLevel: x.readingLevel,
        dating: a.datingLine(x.datings, lang),
        datings: a.ranked(x.datings).map((d) => a.dating(d, lang)),
        entities: x.entities.filter((id) => a.entities.has(id)).map((id) => summaryLine(a, { kind: 'entity', id }, lang)),
        sources: a.citations([...new Map(x.inlineCitations.map((c) => [c.id, c.id])).keys()]),
        tags: x.tags,
        review: x.review,
        license: DATA_LICENSE,
        ...(await markdownOf(ctx, a, ref, args.include_markdown)),
      };
    },
  }),
  tool({
    name: 'get_source',
    title: 'Get a source',
    description:
      'One cited work: its bibliographic record, a plain-text citation, its identifiers (DOI, ISBN, OCLC, URL) each marked verified or not (only verified identifiers carry a link), ' +
      'and the archive records that cite it.',
    inputSchema: object({ id: ID('The source', 'src.thapar-2002-early-india'), lang: LANG }, ['id']),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const ref = resolveAs(a, args.id as string, 'source', 'source');
      const s = a.sources.get(ref.id)!;
      const cited = a.citedBy(ref.id);
      const MAX = 50;
      const list = (refs: RecordRef[]) => ({ total: refs.length, records: refs.slice(0, MAX).map((r) => ({ id: r.id, name: a.name(r, lang), url: a.url(r, lang) })) });
      return {
        id: s.id,
        citation: a.citations([s.id])[0].citation,
        url: a.url(ref, lang),
        markdownUrl: a.markdownUrl(ref),
        record: s,
        identifiers: a.identifiers(s),
        citedBy: {
          entities: list(cited.entities.map((id) => ({ kind: 'entity' as const, id }))),
          articles: list(cited.articles.map((id) => ({ kind: 'article' as const, id }))),
          debates: list(cited.debates.map((id) => ({ kind: 'debate' as const, id }))),
        },
      };
    },
  }),
  tool({
    name: 'list_debates',
    title: 'List the debates',
    description: 'Every published debate: a contested question (such as the date of the Rigveda) with its positions, each position\'s lens and evidence grade. Use get_debate for the evidence and citations.',
    inputSchema: object({}),
    async handler(_args, ctx) {
      const a = await ctx.archive('en');
      return {
        total: a.debates.size,
        debates: [...a.debates.values()].map((d) => ({
          id: d.id,
          title: d.title,
          question: d.question,
          summary: d.summary,
          url: a.url({ kind: 'debate', id: d.id }),
          positions: d.positions.map((p) => ({ id: p.id, label: p.label, lens: p.lens, grade: p.grade, gradeLabel: gradeLabel(p.grade) })),
        })),
      };
    },
  }),
  tool({
    name: 'get_debate',
    title: 'Get a debate',
    description: 'One debate in full: the question, the common ground, every position with its evidence (graded and cited), proponents and objections, what would change the picture, related entries, and the page as Markdown.',
    inputSchema: object({ id: ID('The debate', 'debate.date-of-the-rigveda'), include_markdown: INCLUDE_MARKDOWN }, ['id']),
    async handler(args, ctx) {
      const a = await ctx.archive('en');
      const ref = resolveAs(a, args.id as string, 'debate', 'debate');
      const d = a.debates.get(ref.id)!;
      return {
        id: d.id,
        title: d.title,
        question: d.question,
        summary: d.summary,
        url: a.url(ref),
        markdownUrl: a.markdownUrl(ref),
        commonGround: d.commonGround.map((g) => ({ text: g.text, grade: g.grade, gradeLabel: gradeLabel(g.grade), sources: a.citations(g.sources) })),
        positions: d.positions.map((p) => ({
          id: p.id,
          label: p.label,
          lens: p.lens,
          grade: p.grade,
          gradeLabel: gradeLabel(p.grade),
          evidence: p.evidence.map((x) => ({ text: x.text, grade: x.grade, gradeLabel: gradeLabel(x.grade), sources: a.citations(x.sources) })),
          proponents: (p.proponents ?? []).map((x) => ({ name: x.name, ...(x.role ? { role: x.role } : {}), ...(x.work ? { work: a.citations([x.work])[0] } : {}) })),
          objections: p.objections ?? [],
        })),
        whatWouldChangeThis: d.whatWouldChangeThis,
        relatedEntities: d.relatedEntities.filter((id) => a.entities.has(id)).map((id) => summaryLine(a, { kind: 'entity', id }, 'en')),
        relatedArticles: d.relatedArticles.filter((id) => a.articles.has(id)).map((id) => summaryLine(a, { kind: 'article', id }, 'en')),
        review: d.review,
        license: DATA_LICENSE,
        ...(await markdownOf(ctx, a, ref, args.include_markdown)),
      };
    },
  }),
  tool({
    name: 'timeline',
    title: 'Entities in a span of years',
    description:
      'Entities with a dating that overlaps a range of years, oldest first, each with that dating, its grade and its lens. Years are integers, negative for BCE (-500 is 500 BCE), with no year 0. ' +
      'Filter by lens to separate evidence-based dating from traditional reckonings.',
    inputSchema: timelineSchema,
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const [from, to] = [args.from as number, args.to as number];
      if (from === 0 || to === 0) throw new ToolError('there is no year 0: 1 BCE is -1 and 1 CE is 1');
      if (from > to) throw new ToolError('"from" must not be later than "to"');
      const a = await ctx.archive(lang);
      const all = a.timeline(astronomicalYear(from), astronomicalYear(to), {
        type: args.type as EntityType | undefined,
        kind: args.kind as Kind | undefined,
        lens: args.lens as LensFilter | undefined,
        contained: args.contained as boolean,
      });
      const offset = args.offset as number;
      const limit = args.limit as number;
      return {
        from,
        to,
        total: all.length,
        offset,
        entities: all.slice(offset, offset + limit).map(({ entity: e, dating: d }) => ({
          id: e.id,
          name: a.name({ kind: 'entity', id: e.id }, lang),
          type: e.type,
          kind: e.kind,
          url: a.url({ kind: 'entity', id: e.id }, lang),
          dating: { label: d.label, when: a.dating(d, lang).when, earliest: historicalYear(d.range.earliest), latest: historicalYear(d.range.latest), grade: d.grade, gradeLabel: gradeLabel(d.grade), lens: lensOf(d.method) },
        })),
        ...(offset + limit < all.length ? { nextOffset: offset + limit } : {}),
      };
    },
  }),
  tool({
    name: 'cite',
    title: 'Cite a record',
    description:
      'How to cite any page of the archive (entity, article, source, learning path or debate): a citation string, BibTeX, the canonical URL and the licence (CC BY-SA 4.0: attribute The Bharat Repo with a link). ' +
      'For a source record it also gives the citation of the work itself.',
    inputSchema: object({ id: ID('The record', 'person.ashoka, history/maurya-empire, src.thapar-2002-early-india'), lang: LANG }, ['id']),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const ref = a.resolve(args.id as string);
      if (!ref) throw new ToolError(`no record found for "${args.id}". Use the search tool to find its id.`);
      const page = a.citeRecord(ref, ctx.today(), lang);
      return {
        id: ref.id,
        kind: ref.kind,
        ...page,
        ...(ref.kind === 'source' ? { work: a.citations([ref.id])[0].citation } : {}),
        attribution: `Content from ${page.url} is licensed ${DATA_LICENSE} (${DATA_LICENSE_URL}); credit The Bharat Repo with a link to the page and share adaptations under the same licence.`,
      };
    },
  }),
  tool({
    name: 'get_family',
    title: 'Get the family of a person',
    description:
      'The kinship of one person as the texts tell it: parents (by birth, by law, as begetter, by adoption, fostering, divine parentage, rite, boon or emanation), spouses, full, half and legal siblings, children, co-spouses, in-laws, cousins, ' +
      'and other bonds (kinship a text states outright, such as a maternal uncle, and incarnation, rebirth, pupil, charioteer, ally, sworn friend, devotee, minister, servant, slain by, cursed by, boon from). Every tie names the telling that states it and cites the edition and locator; tellings that disagree are all listed, none as a deviation. ' +
      'A tie a character asserts and the narrator does not is listed apart, under asserted, with its speaker, and a tie the telling denies, states under a condition or only foretells under qualified, with its status; a tie the telling itself contests stays in place and is flagged contested. With telling, the result also gives ancestry: the way up to the root of each recited line of the house, the father in law first and a begetter alongside. ' +
      'Pass telling to read one telling only, and depth 2 or 3 to include the families of the relatives.',
    inputSchema: object(
      {
        focus: ID('The person', 'person.rama'),
        telling: { type: 'string', minLength: 1, maxLength: 80, description: 'Only the ties one telling states: a telling id, such as valmiki-ce. Omit for every telling, each tie labelled with its own.' },
        depth: { type: 'integer', minimum: 1, maximum: 3, default: 1, description: 'How far to follow parent, child and spouse ties from the focus: 1 (default) is the focus alone with its relatives named, 2 adds those relatives\' own families, 3 one step more.' },
        lang: LANG,
      },
      ['focus'],
    ),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const ref = resolveAs(a, args.focus as string, 'entity', 'entity');
      const telling = args.telling as string | undefined;
      if (telling !== undefined && !a.tellings.has(telling)) throw new ToolError(`unknown telling "${telling}". Tellings: ${[...a.tellings.keys()].join(', ') || '(none)'}.`);
      const people = a.family(ref.id, { telling, depth: args.depth as number }, lang);
      const tellings = [...a.tellings.values()].map((t) => ({ id: t.id, label: a.tellingName(t.id, lang), family: t.family, ...(t.corpus ? { corpus: t.corpus } : {}), ...(t.default ? { default: true } : {}) }));
      return {
        focus: { id: ref.id, name: a.name(ref, lang), url: a.url(ref, lang) },
        telling: telling ?? 'all',
        depth: args.depth,
        total: people.length,
        people,
        ...(telling !== undefined && people.length ? { ancestry: a.ancestry(ref.id, telling, lang) } : {}),
        ...(people.length ? {} : { note: `No kinship is recorded for ${ref.id}${telling ? ` in telling ${telling}` : ''}.` }),
        tellings,
        license: DATA_LICENSE,
      };
    },
  }),
  tool({
    name: 'get_lineage',
    title: 'Get a recited lineage',
    description:
      'The line of a house as the texts recite it. Each recitation is one telling at one cited place, its members in order: archive entities, and name-only nodes for figures the texts only list. A member may name the member it follows (a branch), its mother and its own locator. ' +
      'A catalogue is a list of names a passage gives together, with the bonds its members share. ' +
      'Pass a lineage id or the id of a house to get every recitation and catalogue of that house and the alignment of its recitations (one row per figure, a gap where a recitation omits it). Omit id to list every lineage.',
    inputSchema: object({ id: { type: 'string', minLength: 1, maxLength: 500, description: 'A lineage id (lineage.<slug>) or the id of the house recited (house.<slug>, or an entity id). Omit to list every lineage.' }, lang: LANG }),
    async handler(args, ctx) {
      const lang = args.lang as Lang;
      const a = await ctx.archive(lang);
      const id = (args.id as string | undefined)?.trim();
      if (!id) {
        return {
          total: a.lineages.size,
          lineages: [...a.lineages.values()].map((l) => ({ id: l.id, house: { id: l.house, name: a.houseName(l.house, lang) }, ...(l.kind === 'catalogue' ? { kind: l.kind } : {}), telling: l.telling, members: l.members.length })),
        };
      }
      const lineage = a.lineages.get(id);
      const house = lineage ? lineage.house : a.houses.has(id) ? id : resolveAs(a, id, 'entity', 'lineage or house').id;
      const result = a.house(house, lang);
      if (!result.lineages.length) throw new ToolError(`no lineage is recorded for the house ${house}. Call get_lineage without an id to list every lineage.`);
      return { ...(lineage ? { requested: lineage.id } : {}), ...result, license: DATA_LICENSE };
    },
  }),
];

export const TOOL_NAMES: readonly string[] = TOOLS.map((t) => t.name);

export { GRADES };
