/**
 * The archive as the MCP server reads it: what every answer may need of the open data export (/agents/archive.json, made from
 * the export by ./agent-files.ts) indexed in memory for lookups, search and timelines; the whole record of an entity, read when it is
 * asked for (fullEntity); and the one fact the export does not carry, which identifiers of each source passed the verification gate (build/cloudflare/mcp.json, written
 * by scripts/build-cloudflare.ts from content/verification.json).
 *
 * The Hindi text is in files of its own (/agents/translations/hi/), read only when a request needs it and added
 * with addHindi. Whether a request needs it depends on the request alone (its language, and for a search the words:
 * searchLang), and an answer that needs it before it is there throws. So no answer depends on what an earlier request
 * happened to load, and none passes English off as "not translated".
 *
 * No node or Next.js imports: this module is bundled into the Cloudflare Worker. Building the index from the real
 * export takes tens of milliseconds and is done once per Worker isolate (src/lib/mcp/worker.ts).
 */

import hiTime from '../../i18n/messages/hi/time.json';
import hiLabels from '../../i18n/messages/hi/labels.json';
import enLabels from '../../i18n/messages/en/labels.json';
import { LOCALES } from '../../i18n/locales';
import { formatSource } from '../content/citation';
import { entityHref, sourceHref } from '../content/hrefs';
import { packOf } from '../hash';
import { fieldOfStart, fieldOfWord, fieldWords, type FieldWords } from '../text-match';
import {
  CATEGORIES, ENTITY_TYPES, GRADES, GRADE_LABELS, KINDS, METHOD_LABELS, RELATION_INBOUND_LABELS, RELATION_LABELS, isTraditional,
  type Category, type DatingMethod, type EntityType, type Grade, type Kind, type OriginMode, type RelationKind,
} from '../content/labels';
import { rankDatings } from '../content/lens';
import type { TranslatedRecords, TranslationFileRef } from '../content/translation-files';
import { ancestryPaths, catalogueHolders, deriveKinship, familyAround, parseNodeRef, type AncestorRef, type AuthoredBond, type Family, type KinLink, type QualifiedLink, type SetApartLink, type TieLink } from '../content/kinship';
import { alignLineages, alignmentKey, lineagesByHouse, type LineageMemberLike, type SharedBondLike } from '../content/lineages';
import type { LineageKind } from '../content/labels';
import { DATA_LICENSE, DATA_LICENSE_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import { EN_TIME_FORMAT, formatRange, type TimeFormat, type TimeTerms, type YearRange } from '../time';

/* ---------- The export's shape (the fields the server reads) ---------- */

export type CitationRef = string | { id: string; locator?: string };
export interface Review { status: string; author?: string | null; reviewer: string | null; lastReviewed: string | null }
export interface ExportDating { grade: Grade; label: string; method: DatingMethod; note?: string; range: YearRange; sources: CitationRef[] }
export interface ExportClaim { grade: Grade; text: string; sources: CitationRef[] }

export interface ExportEntity {
  id: string;
  type: EntityType;
  kind: Kind;
  names: { en: string; iast?: string; native?: string; shared?: string[]; qualifier?: string };
  aliases: string[];
  summary: string;
  region?: string;
  location?: { lat: number; lon: number; name?: string };
  wikidata?: string;
  tags: string[];
  datings: ExportDating[];
  claims: ExportClaim[];
  relations: { kind: RelationKind; target: string; note?: string }[];
  /** Kinship and personal ties, each as one telling states it (schema version 3). */
  bonds?: AuthoredBond[];
  attested?: { telling: string; source: string; locator?: string }[];
  corpus?: string[];
  /** How the figure comes into the world, when a telling says it is not by an ordinary birth (schema version 4). */
  origin?: { mode: OriginMode; telling: string; sources: { id: string; locator: string }[]; note?: string };
  debate?: string;
  /** Absent, as the other parts only a whole record has are empty, in an entity in memory (slimEntity). */
  review?: Review;
  /** In memory only: the sources it cites anywhere, as places in the archive's list of sources, and the digest of its whole record. */
  cites?: number[];
  digest?: string;
}

export interface ExportTelling { id: string; label: string; text?: string; family: string; corpus?: string; editions: string[]; default?: true }
export interface ExportHouse { id: string; label: string; corpus: string; polity?: string; polityNote?: string; root?: string }

export interface ExportLineage {
  id: string;
  kind?: LineageKind;
  sharedBonds?: SharedBondLike[];
  house: string;
  telling: string;
  context: string;
  source: { id: string; locator: string };
  members: LineageMemberLike[];
  review: Review;
}

export interface ExportSource {
  id: string;
  type: string;
  title: string;
  authors: string[];
  editors: string[];
  year?: number;
  doi?: string;
  isbn?: string;
  oclc?: string;
  url?: string;
  journal?: string;
  volume?: string;
  pages?: string;
  publisher?: string;
  corpus?: string;
  note?: string;
  aliases?: string[];
}

export interface ExportArticle {
  category: Category;
  slug: string;
  title: string;
  summary: string;
  date: string;
  updated?: string;
  datings: ExportDating[];
  entities: string[];
  tags: string[];
  readingLevel: string;
  inlineCitations: { id: string; locator?: string }[];
  review: Review;
}

export interface ExportDebate {
  id: string;
  title: string;
  question: string;
  summary: string;
  tags: string[];
  positions: {
    id: string;
    label: string;
    lens: 'scholarship' | 'tradition';
    grade: Grade;
    evidence: { text: string; grade: Grade; sources: CitationRef[] }[];
    proponents?: { name: string; role?: string; work?: { id: string; locator?: string } }[];
    objections?: string[];
  }[];
  commonGround: { text: string; grade: Grade; sources: CitationRef[] }[];
  whatWouldChangeThis: string[];
  relatedEntities: string[];
  relatedArticles: string[];
  review: Review;
}

export interface ExportLearningPath {
  id: string;
  title: string;
  summary: string;
  level: string;
  audience: string;
  tags: string[];
  focus?: YearRange;
  goals: string[];
  steps: { entity?: string; article?: string; title: string; note?: string }[];
}

/** The fields of an entity's translation the server answers with; the file has more (EntityTranslationSchema). */
export interface ExportEntityTranslation {
  id: string;
  name: string;
  summary: string;
  claims?: string[];
  datings?: { label?: string }[];
  bonds?: { note?: string; marriage?: string }[];
  originNote?: string;
  region?: string;
}
export interface ExportArticleTranslation { ref: string; title: string; summary: string }
/** The Hindi of a telling's or a house's label, or of a lineage's context. */
export interface ExportLabelTranslation { id: string; label: string }
export interface ExportLineageTranslation { id: string; context: string }

/**
 * The version of the files ./agent-files.ts writes and this module reads. It was the open data's own, and is counted on from there: to be raised when
 * the shape of these files changes, whatever the open data does.
 */
export const ARCHIVE_SCHEMA_VERSION = 8;

export interface ArchiveExport {
  schemaVersion: number;
  license: string;
  entities: ExportEntity[];
  sources: ExportSource[];
  articles: ExportArticle[];
  debates: ExportDebate[];
  learningPaths: ExportLearningPath[];
  tellings: ExportTelling[];
  lineages: ExportLineage[];
  houses: ExportHouse[];
  translationFiles: TranslationFileRef[];
}

/** A translation file (src/lib/content/translation-files.ts), of a record type the server reads. */
export interface TranslationFileExport {
  schemaVersion: number;
  language: string;
  records: TranslatedRecords;
  translations: (ExportEntityTranslation | ExportArticleTranslation | ExportLabelTranslation | ExportLineageTranslation)[];
}

/** What an entity's own text needs of a source list: nothing, once the ids are in `cites`. */
const NO_SOURCES: CitationRef[] = [];

/**
 * An entity with only what answers about other things need of it: claims, notes, the sources of its datings and its review are in
 * its whole record (fullEntity). Its bonds stay whole, since any answer about a family may quote them.
 */
export function slimEntity(e: ExportEntity, digest: string, placeOfSource: ReadonlyMap<string, number>): ExportEntity {
  return {
    id: e.id,
    type: e.type,
    kind: e.kind,
    names: { en: e.names.en, iast: e.names.iast, native: e.names.native, shared: e.names.shared, qualifier: e.names.qualifier },
    aliases: e.aliases,
    summary: e.summary,
    region: e.region,
    location: e.location?.name ? { lat: e.location.lat, lon: e.location.lon, name: e.location.name } : undefined,
    tags: e.tags,
    datings: e.datings.map(({ grade, label, method, range }) => ({ grade, label, method, range, sources: NO_SOURCES })),
    claims: [],
    relations: e.relations.map(({ kind, target }) => ({ kind, target })),
    bonds: e.bonds,
    origin: e.origin,
    cites: citedSources(e).flatMap((id) => placeOfSource.get(id) ?? []),
    digest,
  };
}

/** The ids of the sources an entity cites, each once, in the order it cites them. */
function citedSources(e: ExportEntity): string[] {
  const refs: CitationRef[] = [...e.datings, ...e.claims, ...(e.bonds ?? []), ...(e.origin ? [e.origin] : [])].flatMap((x): readonly CitationRef[] => x.sources);
  refs.push(...(e.attested ?? []).map((a) => a.source));
  return [...new Set(refs.map((ref) => (typeof ref === 'string' ? ref : ref.id)))];
}

/** A translation file with only what stays in memory: an entity's translated claims and dating labels are in its whole record. */
export function slimTranslationFile(file: TranslationFileExport): TranslationFileExport {
  return {
    schemaVersion: file.schemaVersion,
    language: file.language,
    records: file.records,
    translations: file.translations.map((t) =>
      'ref' in t
        ? { ref: t.ref, title: t.title, summary: t.summary }
        : 'label' in t
        ? { id: t.id, label: t.label }
        : 'context' in t
        ? { id: t.id, context: t.context }
        : { id: t.id, name: t.name, summary: t.summary, bonds: t.bonds, originNote: t.originNote },
    ),
  };
}

/** Packs of whole records (./agent-files.ts): at 10,000 records each holds about 20, some 120 KB. */
export const RECORD_PACKS = 512;
/** Entity id -> its whole record, its translations by language, and the digest archive.json lists for the two. */
export type RecordPack = Record<string, { digest: string; entity: ExportEntity; translated: Partial<Record<Lang, ExportEntityTranslation>> }>;

/** The identifier kinds of each source that passed the verification gate (sourceIdentifiers in verification.ts). */
export type VerifiedIdentifiers = Readonly<Record<string, readonly IdentifierKind[]>>;
export type IdentifierKind = 'DOI' | 'ISBN' | 'OCLC' | 'URL';

/* ---------- Vocabulary ---------- */

export const LANGS = ['en', 'hi'] as const;
export type Lang = (typeof LANGS)[number];
export const LENS_FILTERS = ['scholarship', 'tradition'] as const;
export type LensFilter = (typeof LENS_FILTERS)[number];
export const RECORD_CLASSES = ['article', 'source', 'learning-path', 'debate'] as const;
/** What `type` filters on: an entity type, or one of the other kinds of record. */
export const RECORD_TYPES = [...ENTITY_TYPES, ...RECORD_CLASSES] as const;
export type RecordType = (typeof RECORD_TYPES)[number];
export { CATEGORIES, ENTITY_TYPES, GRADES, KINDS };

const HI_TIME_FORMAT: TimeFormat = { locale: LOCALES.hi.htmlLang, terms: hiTime as TimeTerms };
export function timeFormat(lang: Lang): TimeFormat {
  return lang === 'hi' ? HI_TIME_FORMAT : EN_TIME_FORMAT;
}

export function lensOf(method: DatingMethod): LensFilter {
  return isTraditional(method) ? 'tradition' : 'scholarship';
}

/* ---------- Text matching ---------- */

/**
 * Lower case, compatibility forms, and no Latin diacritics, so "Ashoka" finds "Aśoka". Only the combining marks of
 * the Latin block are dropped: Devanagari vowel signs are marks too, and dropping them would change the word.
 */
export function normalizeText(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function tokenize(s: string): string[] {
  return normalizeText(s).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

/**
 * The language whose text a search needs: Hindi when the results are in Hindi, or when a word of the query could be
 * found in a Hindi name or summary only. A word of Latin letters (with digits after them) is not: names in Latin
 * script are in the English record. A number is: a Hindi summary may write out a year the English one gives as a range.
 */
export function searchLang(query: string, lang: Lang): Lang {
  return lang === 'hi' || tokenize(query).some((word) => !/^[a-z]+[0-9]*$/.test(word)) ? 'hi' : 'en';
}

/* ---------- The index ---------- */

export type RecordKind = 'entity' | 'article' | 'source' | 'learning-path' | 'debate';

/** What the fields of a record weigh in a search, heaviest first: names most, then alternative names, tags and places, then summaries. */
const WEIGHTS: Readonly<Record<RecordKind, readonly number[]>> = { entity: [10, 8, 6, 4, 1], article: [10, 4, 1], source: [8, 6, 3, 1], 'learning-path': [10, 4, 1], debate: [10, 5, 1] };
/** The same of a record's Hindi name and summary. */
const HINDI_WEIGHTS: Readonly<Partial<Record<RecordKind, readonly number[]>>> = { entity: [8, 1], article: [10, 1] };

/** One searchable record. */
interface SearchDoc {
  kind: RecordKind;
  id: string;
  /** The words of its fields, in the order of WEIGHTS. */
  words: FieldWords;
  /** The same of its Hindi text, once that is added; read only by a search that needs it (searchLang). */
  hindi?: FieldWords;
}

export interface RecordRef {
  kind: RecordKind;
  /** Entity, source, learning path or debate id; an article's "category/slug". */
  id: string;
}

/** The assets hold another version of the archive than the one in memory, or than this Worker reads. */
export class ArchiveMismatchError extends Error {}

/** The records, besides the entities, whose Hindi the server answers with. */
const HINDI_RECORDS: readonly TranslatedRecords[] = ['article', 'telling', 'house', 'lineage'];

/** Whether the server answers with the text of a translation file of these records: ./agent-files.ts publishes only those. */
export function answersWith(records: TranslatedRecords): boolean {
  return HINDI_RECORDS.includes(records) || (ENTITY_TYPES as readonly string[]).includes(records);
}

/** The name of a figure only a lineage names, in the asked language. */
function nameIn(name: { en: string; native?: string }, lang: Lang): string {
  return (lang === 'hi' && name.native) || name.en;
}

export class Archive {
  readonly entities = new Map<string, ExportEntity>();
  readonly sources = new Map<string, ExportSource>();
  /** By "category/slug". */
  readonly articles = new Map<string, ExportArticle>();
  readonly debates = new Map<string, ExportDebate>();
  readonly learningPaths = new Map<string, ExportLearningPath>();
  /** Former ids of merged entities and renamed sources, to their current ids. */
  readonly aliases = new Map<string, string>();
  private hindi: { entities: Map<string, ExportEntityTranslation>; articles: Map<string, ExportArticleTranslation>; /** Labels of tellings and houses and contexts of lineages, by record type and id. */ texts: Map<string, string> } | null = null;
  /** The registry of tellings by id, the default first. */
  readonly tellings = new Map<string, ExportTelling>();
  readonly lineages = new Map<string, ExportLineage>();
  /** The registry of houses by id (schema version 4). */
  readonly houses = new Map<string, ExportHouse>();
  /** House id (a row of the houses registry, or an entity id) -> its recitations and catalogues, the default telling's first. */
  readonly lineagesOfHouse: Map<string, ExportLineage[]>;
  private families: Map<string, Family> | null = null;
  private readonly docs: SearchDoc[] = [];

  constructor(
    readonly data: ArchiveExport,
    readonly verified: VerifiedIdentifiers = {},
    readonly site: string = SITE_URL,
    /** Reads a pack of whole records by its name; without it, the entities given must be whole. */
    private readonly readPack?: (name: string) => Promise<RecordPack>,
    /** Called when a record turns out to be of another build, so that whoever keeps this archive reads it again. */
    private readonly onMismatch: () => void = () => {},
  ) {
    if (data.schemaVersion !== ARCHIVE_SCHEMA_VERSION) throw new Error(`archive.json schema version ${data.schemaVersion}; this server reads version ${ARCHIVE_SCHEMA_VERSION}`);
    for (const h of data.houses) this.houses.set(h.id, h);
    for (const t of data.tellings) this.tellings.set(t.id, t);
    for (const l of data.lineages) this.lineages.set(l.id, l);
    const tellingOrder = [...this.tellings.keys()];
    this.lineagesOfHouse = lineagesByHouse(data.lineages, tellingOrder);
    for (const e of data.entities) this.entities.set(e.id, e);
    for (const s of data.sources) this.sources.set(s.id, s);
    for (const a of data.articles) this.articles.set(`${a.category}/${a.slug}`, a);
    for (const d of data.debates) this.debates.set(d.id, d);
    for (const p of data.learningPaths) this.learningPaths.set(p.id, p);
    for (const e of data.entities) for (const old of e.aliases) this.aliases.set(old, e.id);
    for (const s of data.sources) for (const old of s.aliases ?? []) this.aliases.set(old, s.id);

    this.buildSearch();
  }

  /* ----- Worked out when asked for, since few answers need it and an index of it would stay in memory ----- */

  /** Entity id -> the family derived from the authored bonds, for every entity that has one (kinship.ts). Kept once a family is asked for. */
  private get kinship(): Map<string, Family> {
    return (this.families ??= deriveKinship([...this.data.entities, ...catalogueHolders(this.data.lineages)], [...this.tellings.keys()]));
  }

  /** The relations other entities have to this one. */
  private inbound(id: string): { kind: RelationKind; source: string }[] {
    return this.data.entities.flatMap((e) => e.relations.filter((r) => r.target === id).map((r) => ({ kind: r.kind, source: e.id })));
  }

  /** What cites a source: ids of the entities, "category/slug" of the articles and ids of the debates. */
  citedBy(source: string): { entities: string[]; articles: string[]; debates: string[] } {
    const place = this.data.sources.findIndex((s) => s.id === source);
    const cites = (refs: readonly CitationRef[]) => refs.some((ref) => (typeof ref === 'string' ? ref : ref.id) === source);
    return {
      entities: this.data.entities.filter((e) => (e.cites ? e.cites.includes(place) : citedSources(e).includes(source))).map((e) => e.id),
      articles: this.data.articles.filter((a) => cites([...a.inlineCitations, ...a.datings.flatMap((d) => d.sources)])).map((a) => `${a.category}/${a.slug}`),
      debates: this.data.debates
        .filter((d) => cites([...d.commonGround.flatMap((g) => g.sources), ...d.positions.flatMap((p) => [...p.evidence.flatMap((e) => e.sources), ...(p.proponents ?? []).flatMap((x) => (x.work ? [x.work] : []))])]))
        .map((d) => d.id),
    };
  }

  /* ----- Hindi ----- */

  /** The files that hold the Hindi text the server answers with: names, summaries and notes of entities and articles, the names of tellings and houses, and the contexts of lineages. */
  hindiFiles(): TranslationFileRef[] {
    return this.data.translationFiles.filter((f) => f.language === 'hi' && answersWith(f.records));
  }

  get hasHindi(): boolean {
    return this.hindi !== null;
  }

  /** Adds the Hindi text: every file of hindiFiles, whose digests the caller has checked. */
  addHindi(files: readonly TranslationFileExport[]): void {
    const wanted = this.hindiFiles().map((f) => f.records).sort().join();
    const given = files.map((f) => f.records).sort().join();
    if (wanted !== given || files.some((f) => f.language !== 'hi' || f.schemaVersion !== ARCHIVE_SCHEMA_VERSION)) {
      throw new Error(`the Hindi translation files are not those archive.json lists (${wanted || 'none'}): ${given || 'none'}`);
    }
    const entities = new Map<string, ExportEntityTranslation>();
    const articles = new Map<string, ExportArticleTranslation>();
    const texts = new Map<string, string>();
    for (const file of files) {
      for (const t of file.translations) {
        if ('ref' in t) articles.set(t.ref, t);
        else if ('label' in t) texts.set(`${file.records} ${t.id}`, t.label);
        else if ('context' in t) texts.set(`${file.records} ${t.id}`, t.context);
        else entities.set(t.id, t);
      }
    }
    for (const doc of this.docs) {
      const t = doc.kind === 'entity' ? entities.get(doc.id) : doc.kind === 'article' ? articles.get(doc.id) : undefined;
      if (t) doc.hindi = fieldWords([tokenize('ref' in t ? t.title : t.name), tokenize(t.summary)]);
    }
    this.hindi = { entities, articles, texts };
  }

  private requireHindi() {
    if (!this.hindi) throw new Error('the Hindi text was asked for before its files were read');
    return this.hindi;
  }

  /** Entity id -> its Hindi text. Throws while the Hindi files are not read. */
  get hiEntities(): ReadonlyMap<string, ExportEntityTranslation> {
    return this.requireHindi().entities;
  }

  /** "category/slug" -> the article's Hindi title and summary. Throws while the Hindi files are not read. */
  get hiArticles(): ReadonlyMap<string, ExportArticleTranslation> {
    return this.requireHindi().articles;
  }

  /** The text of a telling, a house or a lineage in the asked language: English where it has no Hindi. */
  private text(records: 'telling' | 'house' | 'lineage', id: string, english: string, lang: Lang): string {
    return (lang === 'hi' && this.requireHindi().texts.get(`${records} ${id}`)) || english;
  }

  /* ----- Whole records ----- */

  /**
   * An entity with its claims, notes and every citation, and its text in a language where it has one. Throws when the record read is not
   * the one this archive was built with.
   */
  async fullEntity(id: string, lang: Lang = 'en'): Promise<{ entity: ExportEntity; translation?: ExportEntityTranslation }> {
    const held = this.entities.get(id);
    if (!held) throw new Error(`no entity ${id}`);
    if (held.digest === undefined || !this.readPack) return { entity: held, translation: lang === 'en' ? undefined : this.hiEntities.get(id) };
    const pack = await this.readPack(packOf(id, RECORD_PACKS));
    const record = Object.hasOwn(pack, id) ? pack[id] : undefined;
    if (record?.digest !== held.digest) {
      this.onMismatch();
      throw new ArchiveMismatchError(`the record of ${id} is ${record ? 'not the one' : 'missing, and was'} listed in the archive in memory: they are from different builds`);
    }
    return { entity: record.entity, translation: record.translated[lang] };
  }

  /* ----- Addresses ----- */

  pagePath(ref: RecordRef): string {
    switch (ref.kind) {
      case 'entity':
        return entityHref(ref.id);
      case 'source':
        return sourceHref(ref.id);
      case 'article':
        return `/${ref.id}`;
      case 'learning-path':
        return `/learn/${ref.id.replace(/^learn\./, '')}`;
      case 'debate':
        return `/debates/${ref.id.replace(/^debate\./, '')}`;
    }
  }

  /** The canonical URL of a record's page in a language: the language's own page where the record is published in it. */
  url(ref: RecordRef, lang: Lang = 'en'): string {
    return `${this.site}${lang === 'hi' && this.publishedIn(ref, 'hi') ? '/hi' : ''}${this.pagePath(ref)}`;
  }

  /** The record's Markdown rendition (English). */
  markdownUrl(ref: RecordRef): string {
    return `${this.site}${this.pagePath(ref)}.md`;
  }

  /** Whether the record has its own page in the language (src/lib/agents/pages.ts): sources always; others when translated; debates in English only. */
  publishedIn(ref: RecordRef, lang: Lang): boolean {
    if (lang === 'en') return true;
    if (ref.kind === 'source') return true;
    if (ref.kind === 'entity') return this.hiEntities.has(ref.id);
    if (ref.kind === 'article') return this.hiArticles.has(ref.id);
    return false;
  }

  name(ref: RecordRef, lang: Lang = 'en'): string {
    switch (ref.kind) {
      case 'entity': {
        const e = this.entities.get(ref.id);
        if (!e) return ref.id;
        return (lang === 'hi' && this.hiEntities.get(ref.id)?.name) || e.names.en;
      }
      case 'article': {
        const a = this.articles.get(ref.id);
        if (!a) return ref.id;
        return (lang === 'hi' && this.hiArticles.get(ref.id)?.title) || a.title;
      }
      case 'source': {
        const s = this.sources.get(ref.id);
        return s ? s.title : ref.id;
      }
      case 'learning-path':
        return this.learningPaths.get(ref.id)?.title ?? ref.id;
      case 'debate':
        return this.debates.get(ref.id)?.title ?? ref.id;
    }
  }

  /**
   * A record from an id or an address: "person.ashoka", "src.thapar-2002", "learn.x", "debate.x", "history/maurya-empire",
   * "/archive/person/ashoka", "https://www.thebharatrepo.com/hi/sources/x.md", and the former ids and addresses of
   * merged or renamed records. Null when it names nothing in the archive.
   */
  resolve(input: string): RecordRef | null {
    let s = input.trim();
    if (!s) return null;
    const known = (ref: RecordRef | null): RecordRef | null => {
      if (!ref) return null;
      const map = { entity: this.entities, source: this.sources, article: this.articles, 'learning-path': this.learningPaths, debate: this.debates }[ref.kind];
      if (map.has(ref.id)) return ref;
      const current = this.aliases.get(ref.id);
      return current && map.has(current) ? { kind: ref.kind, id: current } : null;
    };
    // An id.
    if (/^src\.[a-z0-9-]+$/.test(s)) return known({ kind: 'source', id: s });
    if (/^learn\.[a-z0-9-]+$/.test(s)) return known({ kind: 'learning-path', id: s });
    if (/^debate\.[a-z0-9-]+$/.test(s)) return known({ kind: 'debate', id: s });
    const entity = /^([a-z]+)\.([a-z0-9-]+)$/.exec(s);
    if (entity && (ENTITY_TYPES as readonly string[]).includes(entity[1])) return known({ kind: 'entity', id: s });
    // An address: drop the origin, the language prefix, ".md", a trailing slash, the query and the fragment.
    try {
      if (/^https?:\/\//i.test(s)) {
        const url = new URL(s);
        if (new URL(this.site).hostname.replace(/^www\./, '') !== url.hostname.replace(/^www\./, '')) return null;
        s = url.pathname;
      }
    } catch {
      return null;
    }
    s = s.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\.md$/, '');
    if (!s.startsWith('/')) s = `/${s}`;
    s = s.replace(/^\/(?:hi|en)(?=\/)/, '');
    const parts = s.split('/').slice(1);
    if (parts[0] === 'archive' && parts.length === 3) return known({ kind: 'entity', id: `${parts[1]}.${parts[2]}` });
    if (parts[0] === 'sources' && parts.length === 2) return known({ kind: 'source', id: `src.${parts[1]}` });
    if (parts[0] === 'learn' && parts.length === 2) return known({ kind: 'learning-path', id: `learn.${parts[1]}` });
    if (parts[0] === 'debates' && parts.length === 2) return known({ kind: 'debate', id: `debate.${parts[1]}` });
    if ((CATEGORIES as readonly string[]).includes(parts[0]) && parts.length === 2) return known({ kind: 'article', id: `${parts[0]}/${parts[1]}` });
    return null;
  }

  /* ----- Datings and citations ----- */

  /** The datings of a record, best first (rankDatings: best grade, scholarship before tradition at a tie). */
  ranked(datings: readonly ExportDating[]): ExportDating[] {
    return rankDatings(datings, (d) => isTraditional(d.method));
  }

  /** One line: the primary dating, marked when it is a traditional reckoning; null for a record with no dating. */
  datingLine(datings: readonly ExportDating[], lang: Lang = 'en'): string | null {
    const d = this.ranked(datings)[0];
    if (!d) return null;
    const tf = timeFormat(lang);
    const text = formatRange(d.range, tf);
    return isTraditional(d.method) ? tf.terms.traditionMark.replace('{date}', text) : text;
  }

  dating(d: ExportDating, lang: Lang = 'en', hiLabel?: string) {
    return {
      label: (lang === 'hi' && hiLabel) || d.label,
      when: formatRange(d.range, timeFormat(lang)),
      earliest: historicalYear(d.range.earliest),
      latest: historicalYear(d.range.latest),
      circa: d.range.circa ?? false,
      precision: d.range.precision,
      grade: d.grade,
      gradeLabel: GRADE_LABELS[d.grade],
      method: d.method,
      methodLabel: METHOD_LABELS[d.method],
      lens: lensOf(d.method),
      ...(d.note ? { note: d.note } : {}),
      sources: this.citations(d.sources),
    };
  }

  /** Each cited work with its locator, plain-text citation and source page. Unknown ids are kept, marked. */
  citations(refs: readonly CitationRef[]) {
    return refs.map((ref) => {
      const id = typeof ref === 'string' ? ref : ref.id;
      const locator = typeof ref === 'string' ? undefined : ref.locator;
      const s = this.sources.get(id);
      return { id, ...(locator ? { locator } : {}), citation: s ? formatSource(s) : `unknown source ${id}`, url: this.url({ kind: 'source', id }) };
    });
  }

  /** A source's identifiers, each with whether the verification gate checked it, and a link only when it did. */
  identifiers(s: ExportSource) {
    const ok = new Set(this.verified[s.id] ?? []);
    const out: { kind: IdentifierKind; value: string; verified: boolean; url?: string }[] = [];
    const add = (kind: IdentifierKind, value: string | undefined, href: (v: string) => string) => {
      if (!value) return;
      const verified = ok.has(kind);
      out.push({ kind, value, verified, ...(verified ? { url: href(value) } : {}) });
    };
    add('DOI', s.doi, (v) => `https://doi.org/${v}`);
    add('ISBN', s.isbn, (v) => `https://openlibrary.org/isbn/${v}`);
    add('OCLC', s.oclc, (v) => `https://search.worldcat.org/title/${v}`);
    add('URL', s.url, (v) => v);
    return out;
  }

  /** The relations of an entity as its record gives them, with their notes when the record is whole, and those other entities have to it. */
  relations(entity: ExportEntity, lang: Lang = 'en') {
    const { id } = entity;
    const outbound = entity.relations.map((r) => ({
      direction: 'outbound' as const,
      kind: r.kind,
      label: RELATION_LABELS[r.kind],
      id: r.target,
      name: this.entities.has(r.target) ? this.name({ kind: 'entity', id: r.target }, lang) : r.target,
      url: this.url({ kind: 'entity', id: r.target }, lang),
      ...(r.note ? { note: r.note } : {}),
    }));
    const inbound = this.inbound(id).map((r) => ({
      direction: 'inbound' as const,
      kind: r.kind,
      label: RELATION_INBOUND_LABELS[r.kind],
      id: r.source,
      name: this.name({ kind: 'entity', id: r.source }, lang),
      url: this.url({ kind: 'entity', id: r.source }, lang),
    }));
    return [...outbound, ...inbound];
  }

  /* ----- Kinship and lineages ----- */

  /** A person of a family: an entity with its page, or a name-only member of a catalogue, which has a name and no page. */
  private person(id: string, lang: Lang) {
    const node = parseNodeRef(id);
    if (node) {
      const member = this.lineages.get(node.lineage)?.members.find((m) => 'node' in m && m.node === node.node);
      return { id, name: member && 'node' in member ? nameIn(member.name, lang) : node.node, lineage: node.lineage };
    }
    return { id, name: this.entities.has(id) ? this.name({ kind: 'entity', id }, lang) : id, url: this.url({ kind: 'entity', id }, lang) };
  }

  /** A house: a row of the houses registry, or the entity an older lineage names as its house. */
  private houseRef(id: string, lang: Lang) {
    const house = this.houses.get(id);
    return house ? { id, name: this.text('house', id, house.label, lang), corpus: house.corpus, ...(house.polity ? { polity: this.person(house.polity, lang), ...(house.polityNote ? { polityNote: house.polityNote } : {}) } : {}) } : this.person(id, lang);
  }

  /** The name of a telling in the asked language. */
  tellingName(id: string, lang: Lang = 'en'): string {
    return this.text('telling', id, this.tellings.get(id)?.label ?? id, lang);
  }

  /** A house id as given, or the house whose registry row or entity it names. */
  houseName(id: string, lang: Lang = 'en'): string {
    return this.houseRef(id, lang).name;
  }

  private told(telling: string, sources: readonly { locator: string }[] | undefined, lang: Lang): { telling: string; tellingLabel: string; asTold: string } {
    const tellingLabel = this.tellingName(telling, lang);
    const template = (lang === 'hi' ? hiLabels : enLabels).asToldIn;
    return { telling, tellingLabel, asTold: template.replace('{telling}', tellingLabel).replace('{locator}', sources?.map((s) => s.locator).join('; ') ?? '').replace(/\s+/g, ' ').trim() };
  }

  /** A bond note in the asked language: the translation's note for the same bond of the record it is authored on, where it has one. */
  private bondNote(link: { note?: string; authored?: { on: string; index: number } }, lang: Lang): { note?: string } {
    if (!link.note) return {};
    const hi = lang === 'hi' && link.authored ? this.hiEntities.get(link.authored.on)?.bonds?.[link.authored.index]?.note : undefined;
    return { note: hi ?? link.note };
  }

  /** The marriage text of a spouse-of bond in the asked language, like its note. */
  private marriage(link: { marriage?: string; authored?: { on: string; index: number } }, lang: Lang): { marriage?: string } {
    if (!link.marriage) return {};
    const hi = lang === 'hi' && link.authored ? this.hiEntities.get(link.authored.on)?.bonds?.[link.authored.index]?.marriage : undefined;
    return { marriage: hi ?? link.marriage };
  }

  private kinLink(l: KinLink, lang: Lang) {
    const labels = lang === 'hi' ? hiLabels : enLabels;
    return {
      ...this.person(l.id, lang),
      term: l.term,
      termLabel: labels.kin[l.term],
      ...(l.parentage ? { parentage: l.parentage, parentageLabel: labels.parentage[l.parentage] } : {}),
      ...this.told(l.telling, l.sources, lang),
      ...(l.via ? { via: l.via.map((id) => this.person(id, lang)) } : {}),
      ...(l.legal ? { legal: true } : {}),
      ...(l.patronymic ? { patronymic: true } : {}),
      ...(l.contested ? { contested: true, statusLabel: labels.bondStatus.contested } : {}),
      ...this.marriage(l, lang),
      ...this.bondNote(l, lang),
      ...(l.sources ? { sources: this.citations(l.sources) } : {}),
    };
  }

  private tieLink(t: TieLink, lang: Lang) {
    const labels = lang === 'hi' ? hiLabels : enLabels;
    return {
      ...this.person(t.id, lang),
      bond: t.bond,
      direction: t.direction,
      ...(t.relation ? { relation: t.relation } : {}),
      ...(t.portion ? { portion: t.portion, portionLabel: labels.portion[t.portion] } : {}),
      ...(t.event ? { event: this.person(t.event, lang) } : {}),
      ...(t.contested ? { contested: true, statusLabel: labels.bondStatus.contested } : {}),
      // A stated kinship is labelled with what the other person is to this one.
      label: t.relation ? (t.direction === 'outbound' ? labels.kinRelation : labels.kinRelationInbound)[t.relation] : (t.direction === 'outbound' ? labels.bond : labels.bondInbound)[t.bond],
      ...this.told(t.telling, t.sources, lang),
      ...this.bondNote(t, lang),
      sources: this.citations(t.sources),
    };
  }

  /**
   * A bond set apart from derived kinship: one a character asserts (with its speaker), or one the telling denies,
   * leaves under a condition or only foretells (with its status). The tie as it is said, and for a parent the role
   * and parentage said.
   */
  private setApartLink(t: SetApartLink & { speaker?: string; status?: QualifiedLink['status'] }, lang: Lang) {
    const labels = lang === 'hi' ? hiLabels : enLabels;
    const speaker = t.speaker ? this.person(t.speaker, lang) : undefined;
    return {
      ...this.tieLink(t, lang),
      ...(t.status ? { status: t.status, statusLabel: labels.bondStatus[t.status] } : {}),
      ...(speaker ? { speaker, saidBy: labels.saidBy.replace('{speaker}', speaker.name) } : {}),
      ...(t.role ? { role: t.role } : {}),
      ...(t.parentage ? { parentage: t.parentage, parentageLabel: labels.parentage[t.parentage] } : {}),
      ...(t.patronymic ? { patronymic: true } : {}),
      ...this.marriage(t, lang),
    };
  }

  /** How an entity comes into the world, when a telling says it is not by an ordinary birth. */
  origin(id: string, lang: Lang = 'en') {
    const origin = this.entities.get(id)?.origin;
    if (!origin) return undefined;
    const hi = lang === 'hi' ? this.hiEntities.get(id)?.originNote : undefined;
    return { mode: origin.mode, modeLabel: (lang === 'hi' ? hiLabels : enLabels).originMode[origin.mode], ...this.told(origin.telling, origin.sources, lang), ...(origin.note ? { note: hi ?? origin.note } : {}), sources: this.citations(origin.sources) };
  }

  private ancestor(ref: AncestorRef, lang: Lang) {
    return 'entity' in ref ? this.person(ref.entity, lang) : { node: ref.node, name: nameIn(ref.name, lang), lineage: ref.lineage };
  }

  /**
   * The ways from a person up to the root of their house in one telling: the bonds upwards through the father in
   * law (else the begetter, else the mother) to the first member of a recitation, then each recitation to its root.
   * A begetter who is not the father in law stands `alongside` the step he belongs to.
   */
  ancestry(focus: string, telling: string, lang: Lang = 'en') {
    const labels = lang === 'hi' ? hiLabels : enLabels;
    return ancestryPaths(this.kinship, this.data.lineages, focus, telling).map((path) => ({
      ...(path.lineage ? { lineage: path.lineage } : {}),
      complete: path.complete,
      steps: path.steps.map((step) => ({
        ...this.ancestor(step.ref, lang),
        ...(step.via?.kind === 'bond' ? { via: { kind: 'bond', role: step.via.role, parentage: step.via.parentage, parentageLabel: labels.parentage[step.via.parentage], ...this.told(step.via.telling, step.via.sources, lang) } } : {}),
        ...(step.via?.kind === 'lineage' ? { via: { kind: 'lineage', lineage: step.via.lineage, link: step.via.link, linkLabel: labels.lineageLink[step.via.link], ...(step.via.locator ? { locator: step.via.locator } : {}) } } : {}),
        ...(step.alongside.length ? { alongside: step.alongside.map((l) => this.kinLink(l, lang)) } : {}),
      })),
    }));
  }

  /**
   * The family around an entity: the entity first, then the people within `depth` steps along parent, child and
   * spouse ties, each with its parents, spouses, siblings, children, co-spouses, in-laws and other bonds. Every tie
   * names the telling that states it; with `telling`, only that telling's ties. Empty when no bond names the entity.
   */
  family(focus: string, options: { telling?: string; depth?: number }, lang: Lang = 'en') {
    return familyAround(this.kinship, focus, options).map(({ id, distance, family }) => ({
      ...this.person(id, lang),
      distance,
      parents: family.parents.map((l) => this.kinLink(l, lang)),
      spouses: family.spouses.map((l) => this.kinLink(l, lang)),
      siblings: family.siblings.map((l) => this.kinLink(l, lang)),
      children: family.children.map((l) => this.kinLink(l, lang)),
      coSpouses: family.coSpouses.map((l) => this.kinLink(l, lang)),
      inLaws: family.inLaws.map((l) => this.kinLink(l, lang)),
      siblingsInLaw: family.siblingsInLaw.map((l) => this.kinLink(l, lang)),
      cousins: family.cousins.map((l) => this.kinLink(l, lang)),
      bonds: family.ties.map((t) => this.tieLink(t, lang)),
      asserted: family.asserted.map((t) => this.setApartLink(t, lang)),
      qualified: family.qualified.map((t) => this.setApartLink(t, lang)),
      ...(this.origin(id, lang) ? { origin: this.origin(id, lang) } : {}),
    }));
  }

  /** One recitation, its members in order: an entity with its name and page, or a name-only node with the name as recited. */
  lineage(l: ExportLineage, lang: Lang = 'en') {
    return {
      id: l.id,
      kind: l.kind ?? 'recitation',
      ...this.told(l.telling, [l.source], lang),
      context: this.text('lineage', l.id, l.context, lang),
      source: this.citations([l.source])[0],
      members: l.members.map((m, i) => ({
        position: i + 1,
        ...(m.link ? { link: m.link, linkLabel: (lang === 'hi' ? hiLabels : enLabels).lineageLink[m.link] } : {}),
        ...('entity' in m ? { entity: this.person(m.entity, lang) } : { node: m.node, name: m.name }),
        ...(m.parent ? { parent: m.parent } : {}),
        ...(m.mother ? { mother: 'entity' in m.mother ? { entity: this.person(m.mother.entity, lang) } : m.mother } : {}),
        ...(m.begetter ? { begetter: 'entity' in m.begetter ? { entity: this.person(m.begetter.entity, lang) } : m.begetter } : {}),
        ...(m.locator ? { locator: m.locator } : {}),
        ...(m.alignKey ? { alignKey: m.alignKey } : {}),
      })),
      ...(l.sharedBonds ? { sharedBonds: l.sharedBonds.map((b) => ({ ...b, target: this.person(b.target, lang), label: (lang === 'hi' ? hiLabels : enLabels).bond[b.bond] })) } : {}),
      review: l.review,
    };
  }

  /**
   * Every recitation of a house, and their alignment: one row per figure, one cell per recitation, null where a
   * recitation does not name the figure. A row's name is the entity's, or the node's name in the first recitation that has it.
   */
  house(house: string, lang: Lang = 'en') {
    const recitations = this.lineagesOfHouse.get(house) ?? [];
    const alignment = alignLineages(house, recitations);
    const nodeName = (key: string) => {
      const node = recitations.flatMap((l) => l.members).find((m): m is Extract<LineageMemberLike, { node: string }> => 'node' in m && alignmentKey(m) === key);
      return node ? nameIn(node.name, lang) : key;
    };
    return {
      house: this.houseRef(house, lang),
      lineages: recitations.map((l) => this.lineage(l, lang)),
      alignment: {
        lineages: alignment.lineages,
        rows: alignment.rows.map((row) => ({ key: row.key, name: row.entity ? this.person(row.key, lang).name : nodeName(row.key), ...(row.entity ? { url: this.person(row.key, lang).url } : {}), cells: row.cells })),
      },
    };
  }

  /* ----- Search ----- */

  private buildSearch(): void {
    const add = (kind: RecordKind, id: string, fields: readonly string[]) => this.docs.push({ kind, id, words: fieldWords(fields.map(tokenize)) });
    for (const e of this.data.entities) {
      add('entity', e.id, [
        e.names.en,
        [e.names.iast, e.names.native, ...e.aliases.map((a) => a.split('.')[1] ?? a)].filter(Boolean).join(' '),
        // A shared name finds everyone who bears it and is the exact name of nobody, so it is not in namesOf.
        [...(e.names.shared ?? []), e.names.qualifier ?? ''].join(' '),
        [...e.tags, e.region ?? '', e.location?.name ?? ''].join(' '),
        e.summary,
      ]);
    }
    for (const [ref, a] of this.articles) add('article', ref, [a.title, [...a.tags, a.category].join(' '), a.summary]);
    for (const s of this.data.sources) add('source', s.id, [s.title, [...s.authors, ...s.editors, s.corpus ?? ''].join(' '), [String(s.year ?? ''), s.journal ?? '', s.publisher ?? '', s.id.slice(4)].join(' '), s.note ?? '']);
    for (const p of this.data.learningPaths) add('learning-path', p.id, [p.title, [...p.tags, p.level].join(' '), `${p.summary} ${p.goals.join(' ')}`]);
    for (const d of this.data.debates) add('debate', d.id, [d.title, `${d.question} ${d.tags.join(' ')}`, `${d.summary} ${d.positions.map((p) => p.label).join(' ')}`]);
  }

  /** The names a query may be exactly, normalized; with `withHindi`, the Hindi one too. */
  private namesOf({ kind, id }: SearchDoc, withHindi: boolean): string[] {
    const names = this.entities.get(id)?.names;
    const own = kind === 'entity' ? [names?.en, names?.iast, names?.native].filter((n): n is string => Boolean(n)) : [this.name({ kind, id })];
    const hindi = withHindi ? (kind === 'entity' ? this.hiEntities.get(id)?.name : kind === 'article' ? this.hiArticles.get(id)?.title : undefined) : undefined;
    return [...own, ...(hindi ? [hindi] : [])].map(normalizeText);
  }

  /** Whether a record passes the filters of a search. */
  private passes({ kind, id }: SearchDoc, filter: { type?: RecordType; kind?: Kind; lens?: LensFilter }): boolean {
    const e = kind === 'entity' ? this.entities.get(id) : undefined;
    if (filter.type && (e ? e.type : kind) !== filter.type) return false;
    if (filter.kind && e?.kind !== filter.kind) return false;
    if (!filter.lens) return true;
    if (kind === 'debate') return this.debates.get(id)?.positions.some((p) => p.lens === filter.lens) ?? false;
    return (e?.datings ?? (kind === 'article' ? this.articles.get(id)?.datings : undefined) ?? []).some((d) => lensOf(d.method) === filter.lens);
  }

  /**
   * Records matching every word of the query (a word matches a whole word of the record, or the start of one when it
   * has three letters or more), best first: names weigh most, then alternative names, tags and places, then summaries;
   * a name that is the whole query, or holds it, ranks higher still. Hindi names and summaries are searched when
   * searchLang says so, whatever has been read, so a query always has the same results.
   */
  search(query: string, filter: { type?: RecordType; kind?: Kind; lens?: LensFilter } = {}, lang: Lang = 'en'): { ref: RecordRef; score: number }[] {
    const words = [...new Set(tokenize(query))];
    if (!words.length) return [];
    const withHindi = searchLang(query, lang) === 'hi';
    if (withHindi) this.requireHindi();
    const phrase = normalizeText(query.trim());
    const hits: { ref: RecordRef; score: number; name: string }[] = [];
    /** What the best place of a word is worth: a whole word counts its field, the start of a longer one (from three letters) a part of it. */
    const worth = (word: string, text: FieldWords, weights: readonly number[]) => {
      const whole = fieldOfWord(text, word);
      const start = word.length >= 3 ? fieldOfStart(text, word) : -1;
      return Math.max(whole === -1 ? 0 : weights[whole], start === -1 ? 0 : weights[start] * 0.6);
    };
    for (const doc of this.docs) {
      let score = 0;
      for (const w of words) {
        const best = Math.max(worth(w, doc.words, WEIGHTS[doc.kind]), withHindi && doc.hindi ? worth(w, doc.hindi, HINDI_WEIGHTS[doc.kind] ?? []) : 0);
        score = best ? score + best : -1;
        if (score === -1) break;
      }
      if (score === -1 || !this.passes(doc, filter)) continue;
      const names = this.namesOf(doc, withHindi);
      if (names.some((n) => n === phrase)) score += 30;
      else if (names.some((n) => n.includes(phrase))) score += 10;
      if (doc.id === query.trim()) score += 100;
      hits.push({ ref: { kind: doc.kind, id: doc.id }, score, name: names[0] ?? doc.id });
    }
    const order: Record<RecordKind, number> = { entity: 0, article: 1, debate: 2, 'learning-path': 3, source: 4 };
    hits.sort((a, b) => b.score - a.score || order[a.ref.kind] - order[b.ref.kind] || a.name.length - b.name.length || a.ref.id.localeCompare(b.ref.id));
    return hits.map(({ ref, score }) => ({ ref, score }));
  }

  /* ----- Timeline ----- */

  /**
   * Entities with a dating that overlaps [from, to] (astronomical years, inclusive), or lies within it when `contained`,
   * each with the best such dating.
   * Sorted by the start of that dating, then by name.
   */
  timeline(from: number, to: number, filter: { type?: EntityType; kind?: Kind; lens?: LensFilter; contained?: boolean } = {}) {
    const out: { entity: ExportEntity; dating: ExportDating }[] = [];
    const matches = (r: YearRange) => (filter.contained ? r.earliest >= from && r.latest <= to : r.earliest <= to && r.latest >= from);
    for (const e of this.data.entities) {
      if (filter.type && e.type !== filter.type) continue;
      if (filter.kind && e.kind !== filter.kind) continue;
      const overlapping = e.datings.filter((d) => (!filter.lens || lensOf(d.method) === filter.lens) && matches(d.range));
      const best = this.ranked(overlapping)[0];
      if (best) out.push({ entity: e, dating: best });
    }
    out.sort((a, b) => a.dating.range.earliest - b.dating.range.earliest || a.dating.range.latest - b.dating.range.latest || a.entity.names.en.localeCompare(b.entity.names.en));
    return out;
  }

  /* ----- Citing ----- */

  /** How to cite a record of the archive: the page, the site, the licence. */
  citeRecord(ref: RecordRef, accessed: string, lang: Lang = 'en') {
    const title = this.name(ref, lang);
    const url = this.url(ref, lang);
    const year = accessed.slice(0, 4);
    const text = `"${title}." ${SITE_NAME}. ${url}. Licensed ${DATA_LICENSE} (${DATA_LICENSE_URL}). Accessed ${accessed}.`;
    const key = `thebharatrepo-${ref.id.replace(/[^a-z0-9]+/gi, '-')}`.replace(/-+$/, '');
    const bibtex = [
      `@misc{${key},`,
      `  title = {${title.replace(/[{}]/g, '')}},`,
      `  author = {{${SITE_NAME}}},`,
      `  howpublished = {\\url{${url}}},`,
      `  year = {${year}},`,
      `  note = {Licensed ${DATA_LICENSE}. Accessed ${accessed}},`,
      `}`,
    ].join('\n');
    return { title, url, text, bibtex, license: DATA_LICENSE, licenseUrl: DATA_LICENSE_URL, accessed };
  }
}

/** Astronomical year (1 BCE = 0) to the historical numbering the tools speak (1 BCE = -1, no year 0). */
export function historicalYear(astro: number): number {
  return astro <= 0 ? astro - 1 : astro;
}

/** Historical year (negative for BCE, no year 0) to astronomical. */
export function astronomicalYear(year: number): number {
  return year < 0 ? year + 1 : year;
}

export function gradeLabel(grade: Grade): string {
  return GRADE_LABELS[grade];
}
