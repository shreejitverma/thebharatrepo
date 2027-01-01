/**
 * Translations of content: schemas, integrity checks and the localized view of the content graph.
 *
 * English is the source of truth. A translation is a separate file per record and language:
 *
 *   content/i18n/<locale>/entities/<type>/<slug>.yaml    translates content/entities/<type>/<slug>.yaml
 *   content/i18n/<locale>/sources/<slug>.yaml            translates a source's note
 *   content/i18n/<locale>/learning/<slug>.yaml           translates a learning path and its quiz
 *   content/i18n/<locale>/articles/<category>/<slug>.md  translates _content/<category>/<slug>.md
 *   content/i18n/<locale>/orders-of-battle/<slug>.yaml   translates the notes of a war's order of battle
 *   content/i18n/<locale>/lineages/<slug>.yaml           translates the context of a lineage
 *   content/i18n/<locale>/houses.yaml                    translates the labels of content/houses.yaml, row by row, and
 *   content/i18n/<locale>/tellings.yaml, clusters.yaml   those of the registries of the same names
 *
 * A translation carries text only. Datings, grades, sources, relations, bonds and every other fact stay in the
 * English record and are never repeated, so a translation cannot change what the archive claims.
 *
 * Each translation records `basis`: a digest of the English text it was made from. When the English text
 * changes, the digest no longer matches and the translation is stale: the validator warns, the page says
 * so, and nothing fails, so an English correction is never blocked by a translation. A stale translation
 * whose shape no longer fits the English record (a claim was added or removed) is not applied at all: the
 * page falls back to English, marked as such. A translation whose basis matches must fit exactly.
 *
 * Pure functions: reading the files is in load.ts.
 */

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../../i18n/locales';
import { internalLinks } from './links';
import type { Article, ArticleMetadata, ContentGraph, ContentProblem, LearningPathDoc } from './load';
import { clusterItemId } from './clusters';
import { registryKey } from './corpus-rules';
import { noteKeys } from './order-of-battle';
import { ENTITY_ID, EVENT_ID, LEARNING_ID, LINEAGE_ID, ReviewSchema, SOURCE_ID, type Cluster, type Entity, type House, type LearningPath, type Lineage, type OrderOfBattle, type Source, type Telling } from './schema';

/* ---------- The translatable text of a record ---------- */

/** Nested strings: the shape shared by an English record's translatable text and its translation. */
export type TextTree = string | TextTree[] | { [key: string]: TextTree | undefined };

/** Drops undefined values and empty objects, so "absent in English" has one representation. */
function compact<T extends { [key: string]: TextTree | undefined }>(tree: T): T {
  return Object.fromEntries(Object.entries(tree).filter(([, v]) => v !== undefined && !(typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0))) as T;
}

/** The text of an entity a translation replaces. Everything else (datings, grades, sources, relations) is language-neutral. */
export function entityText(e: Entity) {
  return compact({
    name: e.names.en,
    summary: e.summary,
    summaries: e.summaries ? compact({ kids: e.summaries.kids, teen: e.summaries.teen }) : undefined,
    region: e.region,
    place: e.location?.name,
    debate: e.debate,
    claims: e.claims.length ? e.claims.map((c) => c.text) : undefined,
    datings: e.datings.some((d) => d.label || d.note) ? e.datings.map((d) => compact({ label: d.label, note: d.note })) : undefined,
    extents: e.extents?.some((x) => x.label || x.note) ? e.extents.map((x) => compact({ label: x.label, note: x.note })) : undefined,
    routes: e.routes?.length ? e.routes.map((r) => compact({ label: r.label, note: r.note })) : undefined,
    // Present only when a bond has a note or a marriage text, so the basis of every record without one is unchanged.
    bonds: e.bonds?.some((b) => b.note || b.marriage) ? e.bonds.map((b) => compact({ note: b.note, marriage: b.marriage })) : undefined,
    imageAlt: e.image?.alt,
    // Each of these keys is present only when the English record has that text.
    qualifier: e.names.qualifier,
    originNote: e.origin?.note,
    battleNote: e.battle?.note,
    formations: e.battle?.formations.length ? e.battle.formations.map((f) => f.name) : undefined,
  });
}

export function sourceText(s: Source) {
  return compact({ note: s.note });
}

export function learningPathText(p: LearningPath) {
  return compact({
    title: p.title,
    audience: p.audience,
    summary: p.summary,
    goals: p.goals,
    steps: p.steps.map((s) => compact({ title: s.title, note: s.note })),
    quiz: p.quiz.length ? p.quiz.map((q) => ({ question: q.question, choices: q.choices.map((c) => ({ text: c.text, explanation: c.explanation })) })) : undefined,
  });
}

/** The notes of rows that have one, by key. */
const notesBy = (keys: readonly string[], rows: readonly { note?: string }[]) => compact(Object.fromEntries(rows.map((r, i) => [keys[i], r.note])));
const tellingsOf = (strength: OrderOfBattle['sides'][number]['strength']) => strength.map((t) => t.telling);

/**
 * The notes of an order of battle, which are all of it a translation replaces: its names carry their own Devanagari
 * form. Keyed by side, then by the telling of a total or by who a row names (noteKeys), and only where there is a note.
 */
export function orderText(o: OrderOfBattle) {
  return compact({
    unit: o.unit?.note,
    sides: compact(Object.fromEntries(o.sides.map((s) => [s.side, compact({ strength: notesBy(tellingsOf(s.strength), s.strength), leaders: notesBy(noteKeys(s.leaders), s.leaders) })]))),
    apart: notesBy(noteKeys(o.apart), o.apart),
  });
}

/** The context of a lineage is all of it a translation replaces: a name only it gives carries its own Devanagari form (`native`). */
export function lineageText(l: Pick<Lineage, 'context'>) {
  return { context: l.context };
}

/**
 * The registries whose labels the pages show, and the file each is in, in content/ and in a language's directory alike.
 * A corpus and a dating profile are not among them: no page shows the label of either (a profile's reckonings reach a page
 * as the datings of an entity, whose own translation has them).
 */
export const LABEL_FILES = { house: 'houses.yaml', telling: 'tellings.yaml', cluster: 'clusters.yaml' } as const;
export type LabelRegistry = keyof typeof LABEL_FILES;
export const LABEL_REGISTRIES = Object.keys(LABEL_FILES) as [LabelRegistry, ...LabelRegistry[]];

/** What a page shows of a registry's row: its label, and the summary a wheel cluster has. */
export function labelText(row: Pick<House | Telling | Cluster, 'label'> & { summary?: string }) {
  return compact({ label: row.label, summary: row.summary });
}

/** The key of a registry's row in LocalizedGraph: a house's own id, the id of a cluster's Kaalchakra item, and for a telling, whose id is a bare slug, its registry key. */
export function labelKey(registry: LabelRegistry, id: string): string {
  return registry === 'house' ? id : registry === 'cluster' ? clusterItemId({ id }) : registryKey('telling', id);
}

export function articleText(a: Pick<Article, 'title' | 'summary' | 'body'>) {
  return { title: a.title, summary: a.summary, body: a.body };
}

/** Digest of the English text a translation is made from: the first 16 hex digits of the SHA-256 of its canonical JSON. */
export function basisOf(text: TextTree): string {
  return createHash('sha256').update(JSON.stringify(text)).digest('hex').slice(0, 16);
}

/* ---------- Schemas ---------- */

const Basis = z.string().regex(/^[a-f0-9]{16}$/, 'basis is the 16-digit digest printed by npm run i18n:scaffold');
const text = (min = 1) => z.string().min(min);
/** Translated text may run longer than its English source; the page layouts hold half as much again. */
const HEADROOM = 1.5;
const labelNote = z.strictObject({ label: text().optional(), note: text().optional() });

export const EntityTranslationSchema = z.strictObject({
  id: z.string().regex(ENTITY_ID),
  basis: Basis,
  /** The entity's name in this language. The English name stays searchable as an alternate name. */
  name: text(),
  summary: text(20).max(600 * HEADROOM),
  summaries: z.strictObject({ kids: text(20).max(400 * HEADROOM).optional(), teen: text(20).max(500 * HEADROOM).optional() }).optional(),
  region: text().optional(),
  /** The name of the entity's location (`location.name`). */
  place: text().optional(),
  debate: text().optional(),
  /** One text per English claim, in the same order. Grades and sources stay with the English claim. */
  claims: z.array(text(10)).optional(),
  /** One entry per English dating, in the same order, with the label and note that dating has. */
  datings: z.array(labelNote).optional(),
  extents: z.array(labelNote).optional(),
  /** One entry per English route, in the same order: its label, and its note where it has one. The path, kind, grade and sources stay in English. */
  routes: z.array(labelNote).optional(),
  /** One entry per English bond, in the same order: its note where it has one, and {} where it has none. The bond itself (kind, target, telling, sources) stays in English. */
  bonds: z.array(z.strictObject({ note: text(3).optional(), marriage: text(3).optional() })).optional(),
  imageAlt: text(5).optional(),
  /** `names.qualifier`: the few words that tell namesakes apart. */
  qualifier: text(3).max(80 * HEADROOM).optional(),
  /** `origin.note`. */
  originNote: text(3).optional(),
  /** `battle.note`. */
  battleNote: text(3).optional(),
  /** One name per formation of `battle.formations`, in the same order. */
  formations: z.array(text(2)).optional(),
  review: ReviewSchema,
});
export type EntityTranslation = z.infer<typeof EntityTranslationSchema>;

export const SourceTranslationSchema = z.strictObject({
  id: z.string().regex(SOURCE_ID),
  basis: Basis,
  /** Bibliographic fields (title, authors, publisher) are never translated; only the editorial note is. */
  note: text(),
  review: ReviewSchema,
});
export type SourceTranslation = z.infer<typeof SourceTranslationSchema>;

export const LearningPathTranslationSchema = z.strictObject({
  id: z.string().regex(LEARNING_ID),
  basis: Basis,
  title: text(3),
  audience: text(3),
  summary: text(20).max(600 * HEADROOM),
  goals: z.array(text(10)),
  steps: z.array(z.strictObject({ title: text(3).optional(), note: text(20).max(600 * HEADROOM) })),
  quiz: z.array(z.strictObject({ question: text(10), choices: z.array(z.strictObject({ text: text(), explanation: text(10) })) })).optional(),
  review: ReviewSchema,
});
export type LearningPathTranslation = z.infer<typeof LearningPathTranslationSchema>;

const NotesByKey = z.record(text(), text(3));
/** The notes of a war's order of battle (content/mahabharata/order-of-battle.yaml), each under the key orderText gives it. */
export const OrderOfBattleTranslationSchema = z.strictObject({
  /** The war: the `war` of the English record. */
  id: z.string().regex(EVENT_ID),
  basis: Basis,
  /** `unit.note`. */
  unit: text(3).optional(),
  /** By side slug: the notes of its totals by telling, and of its leaders by person id, or by English name for one without a record. */
  sides: z.record(text(), z.strictObject({ strength: NotesByKey.optional(), leaders: NotesByKey.optional() })).optional(),
  /** The notes of those who joined neither side, keyed as the leaders are. */
  apart: NotesByKey.optional(),
  review: ReviewSchema,
});
export type OrderOfBattleTranslation = z.infer<typeof OrderOfBattleTranslationSchema>;

export const LineageTranslationSchema = z.strictObject({
  id: z.string().regex(LINEAGE_ID),
  basis: Basis,
  context: text(10),
  review: ReviewSchema,
});
export type LineageTranslation = z.infer<typeof LineageTranslationSchema>;

/** One row of a registry (LABEL_FILES): its label, and its summary where the English row has one. Each row has a basis of its own, so a new or changed row leaves the others as they are. */
export const LabelTranslationSchema = z.strictObject({
  id: text(),
  basis: Basis,
  label: text(2),
  summary: text(20).max(400 * HEADROOM).optional(),
  review: ReviewSchema,
});
export type LabelTranslation = z.infer<typeof LabelTranslationSchema>;

export const ArticleTranslationFrontmatterSchema = z.strictObject({
  basis: Basis,
  title: text(3),
  summary: text(20).max(400 * HEADROOM),
  review: ReviewSchema,
});
export type ArticleTranslationFrontmatter = z.infer<typeof ArticleTranslationFrontmatterSchema>;

export interface ArticleTranslation extends ArticleTranslationFrontmatter {
  /** "<category>/<slug>" of the English article. */
  ref: string;
  body: string;
  /** Citations and site-internal links of the translated body, which must match the English body's. */
  inlineCitations: { id: string; locator?: string }[];
  links: string[];
}

/** The kinds of translated text. Each but the last is a directory of a language's, one file per record; the labels are the LABEL_FILES beside them. */
export const TRANSLATION_KINDS = ['entities', 'sources', 'learning', 'articles', 'orders-of-battle', 'lineages', 'labels'] as const;
export type TranslationKind = (typeof TRANSLATION_KINDS)[number];

/** One parsed translation file, before it is checked against the record it translates. */
export type TranslationRecord = { locale: Locale; file: string } & (
  | { kind: 'entities'; data: EntityTranslation }
  | { kind: 'sources'; data: SourceTranslation }
  | { kind: 'learning'; data: LearningPathTranslation }
  | { kind: 'articles'; data: ArticleTranslation }
  | { kind: 'orders-of-battle'; data: OrderOfBattleTranslation }
  | { kind: 'lineages'; data: LineageTranslation }
  | { kind: 'labels'; registry: LabelRegistry; data: LabelTranslation }
);

/** A translation that passed its checks. `stale`: the English text changed after it was made. */
export interface Checked<T> {
  file: string;
  data: T;
  stale: boolean;
}

/** The usable translations of one language, by the id of the record they translate (articles by "<category>/<slug>"). */
export interface TranslationSet {
  entities: Map<string, Checked<EntityTranslation>>;
  sources: Map<string, Checked<SourceTranslation>>;
  learningPaths: Map<string, Checked<LearningPathTranslation>>;
  articles: Map<string, Checked<ArticleTranslation>>;
  /** By the war's event id. */
  ordersOfBattle: Map<string, Checked<OrderOfBattleTranslation>>;
  lineages: Map<string, Checked<LineageTranslation>>;
  /** By labelKey. */
  labels: Map<string, Checked<LabelTranslation> & { registry: LabelRegistry }>;
}

export type Translations = Map<Locale, TranslationSet>;

export function emptyTranslations(): TranslationSet {
  return { entities: new Map(), sources: new Map(), learningPaths: new Map(), articles: new Map(), ordersOfBattle: new Map(), lineages: new Map(), labels: new Map() };
}

/** Every translation of a language, of every kind. */
export function allTranslations(set: TranslationSet): Checked<{ review: z.infer<typeof ReviewSchema> }>[] {
  return Object.values(set).flatMap((kind: TranslationSet[keyof TranslationSet]) => [...kind.values()]);
}

/* ---------- Checks ---------- */

/**
 * Where a translation's shape differs from the English text: a missing or extra field, or a list of another
 * length. Lists are matched by position, so the third translated claim is the third English claim.
 */
export function shapeProblems(english: TextTree | undefined, translated: TextTree | undefined, path = ''): string[] {
  const at = path || '(root)';
  if (english === undefined) return translated === undefined ? [] : [`${at}: the English record has no such text to translate`];
  if (translated === undefined) return [`${at}: missing; the English record has this text`];
  if (typeof english === 'string') return typeof translated === 'string' ? [] : [`${at}: expected text`];
  if (Array.isArray(english)) {
    if (!Array.isArray(translated)) return [`${at}: expected a list of ${english.length}`];
    if (translated.length !== english.length) return [`${at}: has ${translated.length} entries, the English record has ${english.length}; lists are matched by position`];
    return english.flatMap((item, i) => shapeProblems(item, translated[i], `${path}[${i}]`));
  }
  if (typeof translated !== 'object' || Array.isArray(translated)) return [`${at}: expected fields ${Object.keys(english).join(', ')}`];
  const keys = new Set([...Object.keys(english), ...Object.keys(translated)]);
  return [...keys].flatMap((k) => shapeProblems(english[k], translated[k], path ? `${path}.${k}` : k));
}

/** Translated strings that are still the English text, which is what an unfinished scaffold looks like. */
export function untranslated(english: TextTree | undefined, translated: TextTree | undefined, path = ''): string[] {
  if (english === undefined || translated === undefined) return [];
  if (typeof english === 'string') return typeof translated === 'string' && english.length >= 20 && english.trim() === translated.trim() ? [path] : [];
  if (Array.isArray(english)) return Array.isArray(translated) ? english.flatMap((item, i) => untranslated(item, translated[i], `${path}[${i}]`)) : [];
  if (typeof translated !== 'object' || Array.isArray(translated)) return [];
  return Object.keys(english).flatMap((k) => untranslated(english[k], translated[k], path ? `${path}.${k}` : k));
}

function citationKeys(citations: readonly { id: string; locator?: string }[]): string[] {
  return citations.map((c) => `${c.id}${c.locator ? `, ${c.locator.replace(/\s+/g, ' ').trim()}` : ''}`).sort();
}

/** How two sorted lists differ, as "missing x" and "extra y" phrases. */
function listDiff(expected: string[], actual: string[], noun: string): string[] {
  const count = (list: string[]) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
  const want = count(expected);
  const got = count(actual);
  const out: string[] = [];
  for (const [k, n] of want) if ((got.get(k) ?? 0) < n) out.push(`${noun} [${k}] of the English article is missing${n > 1 ? ` (${got.get(k) ?? 0} of ${n})` : ''}`);
  for (const [k, n] of got) if ((want.get(k) ?? 0) < n) out.push(`${noun} [${k}] is not in the English article${(want.get(k) ?? 0) > 0 ? ` that many times (${n} against ${want.get(k)})` : ''}`);
  return out;
}

type Graph = Pick<ContentGraph<ArticleMetadata>, 'entities' | 'sources' | 'articles' | 'learningPaths' | 'ordersOfBattle' | 'lineages' | 'houses' | 'tellings' | 'clusters'>;

/** The rows of a registry by id. */
export function labelRows(g: Pick<Graph, 'houses' | 'tellings' | 'clusters'>, registry: LabelRegistry): ReadonlyMap<string, House | Telling | Cluster> {
  return registry === 'house' ? g.houses : registry === 'telling' ? g.tellings : new Map(g.clusters.map((c) => [c.id, c]));
}

/** The fields of a translation file that are text, without its bookkeeping (id, basis, review). */
function textOf(data: object): TextTree {
  const bookkeeping = new Set(['id', 'basis', 'review']);
  return compact(Object.fromEntries(Object.entries(data as Record<string, TextTree>).filter(([key]) => !bookkeeping.has(key))));
}

/**
 * Checks every translation against the record it translates and returns the usable ones.
 * Errors: an unknown target, a duplicate, text left in English, or a shape that does not fit a current basis.
 * Warnings: a stale basis (still used when its shape fits, otherwise set aside).
 */
export function assembleTranslations(records: readonly TranslationRecord[], g: Graph, errors: ContentProblem[], warnings: ContentProblem[]): Translations {
  const out: Translations = new Map();
  const articleByRef = new Map(g.articles.map((a) => [`${a.category}/${a.slug}`, a]));
  const pathById = new Map(g.learningPaths.map((p) => [p.id, p]));
  const lineageById = new Map(g.lineages.map((l) => [l.id, l]));

  for (const r of records) {
    const set = out.get(r.locale) ?? emptyTranslations();
    out.set(r.locale, set);
    const problem = (message: string) => void errors.push({ file: r.file, message });
    const lang = LOCALES[r.locale].name;

    /** Shared by every kind: basis and shape decide between current, stale-but-usable and set aside. */
    const admit = (english: TextTree, translated: TextTree, basis: string, extra: string[] = [], row = ''): { ok: boolean; stale: boolean } => {
      const stale = basis !== basisOf(english);
      const misfit = [...shapeProblems(english, translated), ...extra];
      if (!stale) {
        for (const m of misfit) problem(`${row}${m}`);
        for (const p of untranslated(english, translated)) problem(`${row}${p}: still the English text; translate it into ${lang}`);
        return { ok: misfit.length === 0, stale };
      }
      if (misfit.length) {
        warnings.push({ file: r.file, message: `${row}stale translation not used: the English text changed (basis ${basis}, now ${basisOf(english)}) and no longer fits (${misfit[0]}); the page shows English until it is updated` });
        return { ok: false, stale };
      }
      warnings.push({ file: r.file, message: `${row}stale translation: the English text changed after it was made (basis ${basis}, now ${basisOf(english)}); update it and set basis to the new digest` });
      return { ok: true, stale };
    };

    if (r.kind === 'entities') {
      const e = g.entities.get(r.data.id);
      if (!e) problem(`translates unknown entity ${r.data.id}`);
      else if (set.entities.has(e.id)) problem(`duplicate translation of ${e.id} (also ${set.entities.get(e.id)!.file})`);
      else {
        const { ok, stale } = admit(entityText(e), textOf(r.data), r.data.basis);
        if (ok) set.entities.set(e.id, { file: r.file, data: r.data, stale });
      }
    } else if (r.kind === 'sources') {
      const s = g.sources.get(r.data.id);
      if (!s) problem(`translates unknown source ${r.data.id}`);
      else if (!s.note) problem(`${s.id} has no note; a source's bibliographic fields are not translated`);
      else if (set.sources.has(s.id)) problem(`duplicate translation of ${s.id} (also ${set.sources.get(s.id)!.file})`);
      else {
        const { ok, stale } = admit(sourceText(s), textOf(r.data), r.data.basis);
        if (ok) set.sources.set(s.id, { file: r.file, data: r.data, stale });
      }
    } else if (r.kind === 'learning') {
      const p = pathById.get(r.data.id);
      if (!p) problem(`translates unknown learning path ${r.data.id}`);
      else if (set.learningPaths.has(p.id)) problem(`duplicate translation of ${p.id} (also ${set.learningPaths.get(p.id)!.file})`);
      else {
        const { ok, stale } = admit(learningPathText(p), textOf(r.data), r.data.basis);
        if (ok) set.learningPaths.set(p.id, { file: r.file, data: r.data, stale });
      }
    } else if (r.kind === 'orders-of-battle') {
      const o = g.ordersOfBattle.get(r.data.id);
      if (!o) problem(`translates the order of battle of ${r.data.id}, which has none`);
      else if (set.ordersOfBattle.has(o.war)) problem(`duplicate translation of the order of battle of ${o.war} (also ${set.ordersOfBattle.get(o.war)!.file})`);
      else {
        const { ok, stale } = admit(orderText(o), textOf(r.data), r.data.basis);
        if (ok) set.ordersOfBattle.set(o.war, { file: r.file, data: r.data, stale });
      }
    } else if (r.kind === 'lineages') {
      const l = lineageById.get(r.data.id);
      if (!l) problem(`translates unknown lineage ${r.data.id}`);
      else if (set.lineages.has(l.id)) problem(`duplicate translation of ${l.id} (also ${set.lineages.get(l.id)!.file})`);
      else {
        const { ok, stale } = admit(lineageText(l), textOf(r.data), r.data.basis);
        if (ok) set.lineages.set(l.id, { file: r.file, data: r.data, stale });
      }
    } else if (r.kind === 'labels') {
      // A file holds many rows, so each problem names its own.
      const { registry, data } = r;
      const row = labelRows(g, registry).get(data.id);
      const key = labelKey(registry, data.id);
      if (!row) problem(`translates unknown ${registry} ${data.id}`);
      else if (set.labels.has(key)) problem(`duplicate translation of ${registry} ${data.id} (also ${set.labels.get(key)!.file})`);
      else {
        const { ok, stale } = admit(labelText(row), textOf(data), data.basis, [], `${registry} ${data.id}: `);
        if (ok) set.labels.set(key, { file: r.file, data, stale, registry });
      }
    } else {
      const a = articleByRef.get(r.data.ref);
      if (!a) problem(`translates unknown article ${r.data.ref}`);
      else if (set.articles.has(r.data.ref)) problem(`duplicate translation of ${r.data.ref} (also ${set.articles.get(r.data.ref)!.file})`);
      else {
        const body = (a as { body?: unknown }).body;
        // An archive re-import carries article metadata without bodies; there the basis cannot be recomputed.
        if (typeof body !== 'string') {
          set.articles.set(r.data.ref, { file: r.file, data: r.data, stale: false });
          continue;
        }
        // A translation keeps every citation, with its locator, and every internal link: it may not add or drop evidence.
        const evidence = [
          ...listDiff(citationKeys(a.inlineCitations), citationKeys(r.data.inlineCitations), 'citation'),
          ...listDiff(internalLinks(body).sort(), [...r.data.links].sort(), 'link'),
        ];
        const english = articleText({ title: a.title, summary: a.summary, body });
        const { ok, stale } = admit(english, articleText(r.data), r.data.basis, evidence);
        if (ok) set.articles.set(r.data.ref, { file: r.file, data: r.data, stale });
      }
    }
  }
  return out;
}

/* ---------- The localized view ---------- */

/** How a record's text stands in the language a page is rendered in. */
export type TranslationState =
  /** The page language is English, the source. */
  | 'source'
  | 'translated'
  /** Translated, but the English text has changed since. */
  | 'stale'
  /** No usable translation: the English text is shown and marked. */
  | 'fallback';

/**
 * The content graph as one language reads it: the same records, with text replaced wherever a usable
 * translation exists. `names.en` holds the display name in this language (the field keeps its name so every
 * consumer of the graph works unchanged); the English name moves to `names.alternates`, so it stays searchable.
 */
export interface LocalizedGraph<T extends ArticleMetadata = Article> extends ContentGraph<T> {
  locale: Locale;
  /** State of an entity (by id), source (id), learning path (id), lineage (id), article ("<category>/<slug>"), order of battle (orderKey) or registry label (labelKey). */
  state(key: string): TranslationState;
  /** BCP 47 tag of the language a record's text is actually in: the page language, or English for a fallback. */
  lang(key: string): string;
  /** The review record of the translation shown for a record, when one is shown. */
  translationReview(key: string): z.infer<typeof ReviewSchema> | undefined;
  /**
   * The entities as authored, in English. What the archive derives without a translation of its own reads these, so
   * it is the same in every language: a wheel cluster's mark takes its place from them (kaalchakra.ts).
   */
  sourceEntities: ContentGraph<T>['entities'];
}

const unique = (list: (string | undefined)[]) => [...new Set(list.filter((x): x is string => Boolean(x)))];

export function applyEntityTranslation(e: Entity, t: EntityTranslation): Entity {
  return {
    ...e,
    names: { ...e.names, en: t.name, alternates: unique([...(e.names.alternates ?? []), t.name === e.names.en ? undefined : e.names.en]), ...(e.names.qualifier ? { qualifier: t.qualifier ?? e.names.qualifier } : {}) },
    summary: t.summary,
    summaries: e.summaries ? { ...e.summaries, ...t.summaries } : undefined,
    region: t.region ?? e.region,
    location: e.location ? { ...e.location, name: t.place ?? e.location.name } : undefined,
    debate: t.debate ?? e.debate,
    claims: e.claims.map((c, i) => ({ ...c, text: t.claims?.[i] ?? c.text })),
    datings: e.datings.map((d, i) => ({ ...d, label: t.datings?.[i]?.label ?? d.label, note: t.datings?.[i]?.note ?? d.note })),
    extents: e.extents?.map((x, i) => ({ ...x, label: t.extents?.[i]?.label ?? x.label, note: t.extents?.[i]?.note ?? x.note })),
    routes: e.routes?.map((r, i) => ({ ...r, label: t.routes?.[i]?.label ?? r.label, note: t.routes?.[i]?.note ?? r.note })),
    bonds: e.bonds?.map((b, i) => ({ ...b, note: t.bonds?.[i]?.note ?? b.note, ...(b.marriage ? { marriage: t.bonds?.[i]?.marriage ?? b.marriage } : {}) })),
    origin: e.origin ? { ...e.origin, ...(e.origin.note ? { note: t.originNote ?? e.origin.note } : {}) } : undefined,
    battle: e.battle ? { ...e.battle, ...(e.battle.note ? { note: t.battleNote ?? e.battle.note } : {}), formations: e.battle.formations.map((x, i) => ({ ...x, name: t.formations?.[i] ?? x.name })) } : undefined,
    image: e.image ? { ...e.image, alt: t.imageAlt ?? e.image.alt } : undefined,
  };
}

/** The key of a war's order of battle in LocalizedGraph: the war's own id is its event record's. */
export const orderKey = (war: string) => registryKey('order-of-battle', war);

export function applyOrderTranslation(o: OrderOfBattle, t: OrderOfBattleTranslation): OrderOfBattle {
  const noted = <R extends { note?: string }>(rows: readonly R[], keys: readonly string[], notes: Record<string, string> | undefined): R[] => rows.map((r, i) => (r.note ? { ...r, note: notes?.[keys[i]] ?? r.note } : r));
  return {
    ...o,
    ...(o.unit ? { unit: { ...o.unit, note: t.unit ?? o.unit.note } } : {}),
    sides: o.sides.map((s) => ({ ...s, strength: noted(s.strength, tellingsOf(s.strength), t.sides?.[s.side]?.strength), leaders: noted(s.leaders, noteKeys(s.leaders), t.sides?.[s.side]?.leaders) })),
    apart: noted(o.apart, noteKeys(o.apart), t.apart),
  };
}

export function applyLearningPathTranslation<P extends LearningPath>(p: P, t: LearningPathTranslation): P {
  return {
    ...p,
    title: t.title,
    audience: t.audience,
    summary: t.summary,
    goals: t.goals,
    steps: p.steps.map((s, i) => ({ ...s, title: t.steps[i]?.title ?? s.title, note: t.steps[i]?.note ?? s.note })),
    quiz: p.quiz.map((q, i) => ({
      ...q,
      question: t.quiz?.[i]?.question ?? q.question,
      choices: q.choices.map((c, j) => ({ ...c, text: t.quiz?.[i]?.choices[j]?.text ?? c.text, explanation: t.quiz?.[i]?.choices[j]?.explanation ?? c.explanation })),
    })),
  };
}

/** The graph in one language. English returns the graph itself, every record in state "source". */
export function localizeGraph<T extends ArticleMetadata>(g: ContentGraph<T>, locale: Locale): LocalizedGraph<T> {
  const tag = LOCALES[locale].htmlLang;
  if (locale === DEFAULT_LOCALE) {
    return { ...g, locale, state: () => 'source', lang: () => tag, translationReview: () => undefined, sourceEntities: g.entities };
  }
  const set = g.translations.get(locale) ?? emptyTranslations();
  const used = new Map<string, Checked<{ review: z.infer<typeof ReviewSchema> }>>();

  const entities = new Map<string, Entity>();
  for (const [id, e] of g.entities) {
    const t = set.entities.get(id);
    if (t) used.set(id, t);
    entities.set(id, t ? applyEntityTranslation(e, t.data) : e);
  }
  // A source without a note has no text to translate: its bibliographic fields read the same in every language.
  const neutral = new Set<string>();
  const sources = new Map<string, Source>();
  for (const [id, s] of g.sources) {
    const t = set.sources.get(id);
    if (t) used.set(id, t);
    else if (!s.note) neutral.add(id);
    sources.set(id, t ? { ...s, note: t.data.note } : s);
  }
  const localized = new Map<T, T>();
  const articles = g.articles.map((a) => {
    const ref = `${a.category}/${a.slug}`;
    const t = set.articles.get(ref);
    if (t) used.set(ref, t);
    const next = t ? { ...a, title: t.data.title, summary: t.data.summary, ...('body' in a ? { body: t.data.body } : {}), inlineCitations: t.data.inlineCitations } : a;
    localized.set(a, next);
    return next;
  });
  const articlesByEntity = new Map([...g.articlesByEntity].map(([id, list]) => [id, list.map((a) => localized.get(a) ?? a)]));
  const learningPaths = g.learningPaths.map((p): LearningPathDoc => {
    const t = set.learningPaths.get(p.id);
    if (t) used.set(p.id, t);
    return t ? applyLearningPathTranslation(p, t.data) : p;
  });
  const ordersOfBattle = new Map(
    [...g.ordersOfBattle].map(([war, o]) => {
      const t = set.ordersOfBattle.get(war);
      if (t) used.set(orderKey(war), t);
      return [war, t ? applyOrderTranslation(o, t.data) : o];
    }),
  );

  const lineages = g.lineages.map((l) => {
    const t = set.lineages.get(l.id);
    if (t) used.set(l.id, t);
    return t ? { ...l, context: t.data.context } : l;
  });
  const labelled = <R extends { id: string; label: string }>(registry: LabelRegistry, row: R): R => {
    const key = labelKey(registry, row.id);
    const t = set.labels.get(key);
    if (t) used.set(key, t);
    return t ? { ...row, label: t.data.label, ...(t.data.summary ? { summary: t.data.summary } : {}) } : row;
  };

  return {
    ...g,
    ordersOfBattle,
    lineages,
    houses: new Map([...g.houses].map(([id, h]) => [id, labelled('house', h)])),
    tellings: new Map([...g.tellings].map(([id, t]) => [id, labelled('telling', t)])),
    clusters: g.clusters.map((c) => labelled('cluster', c)),
    entities,
    sources,
    articles,
    articlesByEntity,
    learningPaths,
    locale,
    state: (key) => {
      const t = used.get(key);
      return t ? (t.stale ? 'stale' : 'translated') : neutral.has(key) ? 'translated' : 'fallback';
    },
    lang: (key) => (used.has(key) || neutral.has(key) ? tag : LOCALES[DEFAULT_LOCALE].htmlLang),
    translationReview: (key) => used.get(key)?.data.review,
    sourceEntities: g.entities,
  };
}

/** The `lang` attribute a record's text needs on a page of this graph's language: undefined when it is in the page's own language. */
export function langAttr(g: Pick<LocalizedGraph, 'lang' | 'locale'>, key: string): string | undefined {
  const tag = g.lang(key);
  return tag === LOCALES[g.locale].htmlLang ? undefined : tag;
}

/** An article reference as translation files and LocalizedGraph keys write it. */
export function articleRef(a: { category: string; slug: string }): string {
  return `${a.category}/${a.slug}`;
}
