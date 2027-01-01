import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stringify as csv } from 'csv-stringify/sync';
import { z } from 'zod';
import { publishedDebates } from '../src/lib/content/debates';
import { primaryDating, summarizeDatings } from '../src/lib/content/lens';
import {
  CONTENT_DIR, ROOT, assembleContent, readContentRecords,
  type ArticleMetadata, type ContentGraph,
} from '../src/lib/content/load';
import {
  DATA_LICENSE, DATA_LICENSE_URL, DATA_SCHEMA_VERSION, ManifestSchema, RETIRED_DATA_FILES,
  type DataFile, type Manifest,
} from '../src/lib/content/open-data';
import {
  ArticleFrontmatterSchema, CATEGORIES, ClusterSchema, CorpusSchema, CorrectionSchema, DatingProfileSchema, DebateSchema, EntitySchema, HouseSchema, LearningPathSchema, LineageSchema,
  ORDER_OF_BATTLE_FILE, OrderOfBattleSchema, SLUG, SOURCE_ID, SourceSchema, TellingSchema,
} from '../src/lib/content/schema';
import {
  ArticleTranslationFrontmatterSchema, EntityTranslationSchema, LABEL_FILES, LABEL_REGISTRIES, LabelTranslationSchema, LearningPathTranslationSchema, LineageTranslationSchema, OrderOfBattleTranslationSchema, SourceTranslationSchema,
  type TranslationSet, type TranslationRecord,
} from '../src/lib/content/translations';
import { ARTICLE_REF, ENTITY_TYPES } from '../src/lib/content/schema';
import {
  TRANSLATED_RECORDS, TRANSLATIONS_DIR, translationFileName, type TranslatedRecords, type TranslationFileRef,
} from '../src/lib/content/translation-files';
import { ENTITY_FILES_DIR, entityFileName, parseEntityFileName, type EntityFileRef } from '../src/lib/content/entity-files';
import { switches } from '../src/lib/hosting/switches';
import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from '../src/i18n/locales';
import type { ContentCommitDate } from './content-commit-date';

const ArticleMetadataSchema = ArticleFrontmatterSchema.extend({
  category: z.enum(CATEGORIES),
  slug: z.string().regex(SLUG),
  file: z.string(),
  inlineCitations: z.array(z.strictObject({ id: z.string().regex(SOURCE_ID), locator: z.string().optional() })),
}).refine((article) => article.file === `_content/${article.category}/${article.slug}.md`, {
  path: ['file'],
  message: 'article file must match its category and slug',
});

/**
 * Owner rule: a debate reaches the public only when it is published, and the export is public. The schema
 * itself rejects an unpublished debate, so a draft cannot be exported, or re-imported, by any path.
 */
const PublishedDebateSchema = DebateSchema.refine((debate) => debate.published, {
  path: ['published'],
  message: 'only published debates belong in the export',
});

/** An article translation as exported: its text metadata, like the English articles, without the body. */
const ArticleTranslationMetadataSchema = ArticleTranslationFrontmatterSchema.extend({
  ref: z.string().regex(ARTICLE_REF, 'article references look like history/maurya-empire'),
});

const TranslationLanguage = z.enum(LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE) as [Locale, ...Locale[]]);

const translationFile = <R extends z.ZodType<TranslatedRecords>, T extends z.ZodType>(records: R, translation: T) =>
  z.strictObject({
    schemaVersion: z.literal(DATA_SCHEMA_VERSION),
    license: z.literal(DATA_LICENSE),
    language: TranslationLanguage,
    /** The type of the records translated here. */
    records,
    translations: z.array(translation).min(1),
  });

/**
 * A translation file: the translations of one type of record into one language. Each carries text only and names the
 * record it translates (`id`, or `ref` for an article) and the digest of the English text it was made from (`basis`).
 */
const TranslationFileSchema = z.discriminatedUnion('records', [
  translationFile(z.enum(ENTITY_TYPES), EntityTranslationSchema),
  translationFile(z.literal('article'), ArticleTranslationMetadataSchema),
  translationFile(z.literal('source'), SourceTranslationSchema),
  translationFile(z.literal('learning-path'), LearningPathTranslationSchema),
  translationFile(z.literal('order-of-battle'), OrderOfBattleTranslationSchema),
  translationFile(z.literal('lineage'), LineageTranslationSchema),
  translationFile(z.enum(LABEL_REGISTRIES), LabelTranslationSchema),
]);
type TranslationFile = z.infer<typeof TranslationFileSchema>;

/** Where a translation file is and which one it is: a reader that checks `sha256` cannot mix two versions of the export. */
const TranslationFileRefSchema = z.strictObject({
  language: TranslationLanguage,
  records: z.enum(TRANSLATED_RECORDS),
  /** Path relative to archive.json. */
  file: z.string(),
  count: z.number().int().positive(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).refine((ref) => ref.file === translationFileName(ref.language, ref.records), {
  path: ['file'],
  message: 'a translation file is named by its language and record type',
}) satisfies z.ZodType<TranslationFileRef>;

/**
 * archive.json is a pure function of the validated content, so its bytes change only when content does.
 * The content commit date, which depends on the checkout's git history, lives in manifest.json alone.
 */
const ArchiveSchema = z.strictObject({
  schemaVersion: z.literal(DATA_SCHEMA_VERSION),
  license: z.literal(DATA_LICENSE),
  entities: z.array(EntitySchema),
  sources: z.array(SourceSchema),
  articles: z.array(ArticleMetadataSchema),
  corrections: z.array(CorrectionSchema),
  debates: z.array(PublishedDebateSchema),
  learningPaths: z.array(LearningPathSchema),
  /** The registry of tellings, the default first. Bonds (on entities), attestations, claims and lineages name a telling by its id. */
  tellings: z.array(TellingSchema),
  /** Every recitation of a house's line. Kinship itself is in each entity's `bonds`. */
  lineages: z.array(LineageSchema),
  /** The Kaalchakra's wheel clusters. */
  clusters: z.array(ClusterSchema),
  /** The story corpora an entity's `corpus` names. */
  corpora: z.array(CorpusSchema),
  /** The houses a lineage's `house` names. */
  houses: z.array(HouseSchema),
  /** The traditional reckonings and phases an entity's `datingProfile` names; the entity's datings already hold the expanded result. */
  datingProfiles: z.array(DatingProfileSchema),
  /** The order of battle of each war that has one: sides, akshauhinis, leaders, and those who joined neither side. */
  ordersOfBattle: z.array(OrderOfBattleSchema),
  /** The translations of these records, one file per language and record type. A pair with no translation has no file. */
  translationFiles: z.array(TranslationFileRefSchema),
});

/** Where the entities of one type are, when they are not in archive.json (src/lib/content/entity-files.ts). */
const EntityFileRefSchema = z.strictObject({
  type: z.enum(ENTITY_TYPES),
  /** Path relative to archive.json. */
  file: z.string(),
  count: z.number().int().positive(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).refine((ref) => ref.file === entityFileName(ref.type), { path: ['file'], message: 'an entity file is named by its type' }) satisfies z.ZodType<EntityFileRef>;

const EntityFileSchema = z.strictObject({
  schemaVersion: z.literal(DATA_SCHEMA_VERSION),
  license: z.literal(DATA_LICENSE),
  type: z.enum(ENTITY_TYPES),
  entities: z.array(EntitySchema).min(1),
}).refine((f) => f.entities.every((e) => e.type === f.type), { path: ['entities'], message: 'an entity file holds the entities of its type' });

/** archive.json without the entities, which are in the files `entityFiles` lists. */
const SplitArchiveSchema = ArchiveSchema.omit({ entities: true }).extend({ entityFiles: z.array(EntityFileRefSchema) });

/** archive.json and the entity files beside it: the whole archive as one file, or split by type with the switch `entityFiles`. */
function archiveFiles(archive: z.infer<typeof ArchiveSchema>): Record<string, string> {
  if (!switches().entityFiles) return { 'archive.json': json(archive) };
  const { entities, ...rest } = archive;
  const files: Record<string, string> = {};
  const entityFiles: EntityFileRef[] = [];
  for (const type of ENTITY_TYPES) {
    const own = entities.filter((e) => e.type === type);
    if (!own.length) continue;
    const contents = json({ schemaVersion: DATA_SCHEMA_VERSION, license: DATA_LICENSE, type, entities: own });
    files[entityFileName(type)] = contents;
    entityFiles.push({ type, file: entityFileName(type), count: own.length, bytes: Buffer.byteLength(contents), sha256: sha256(contents) });
  }
  return { 'archive.json': json({ ...rest, entityFiles }), ...files };
}

/** The whole archive from archive.json and, where it lists them, its entity files, each checked against its entry there. */
function importArchive(actual: ReadonlyMap<string, Buffer>): z.infer<typeof ArchiveSchema> {
  const parsed = parseJson(actual.get('archive.json') as Buffer, 'archive.json');
  if (!switches().entityFiles) return ArchiveSchema.parse(parsed);
  const { entityFiles, ...rest } = SplitArchiveSchema.parse(parsed);
  const unlisted = [...actual.keys()].filter((name) => parseEntityFileName(name) && !entityFiles.some((ref) => ref.file === name));
  if (unlisted.length) throw new Error(`archive.json does not list ${unlisted.join(', ')}`);
  const entities = entityFiles.flatMap((ref) => {
    const contents = actual.get(ref.file);
    if (!contents) throw new Error(`archive.json lists ${ref.file}, which manifest.json does not`);
    if (contents.length !== ref.bytes || sha256(contents) !== ref.sha256) throw new Error(`${ref.file} is not the file archive.json lists`);
    const file = EntityFileSchema.parse(parseJson(contents, ref.file));
    if (file.type !== ref.type || file.entities.length !== ref.count) throw new Error(`${ref.file} holds other entities than archive.json says`);
    return file.entities;
  });
  return { ...rest, entities: entities.sort(byId) };
}

/** The JSON Schema of archive.json, with that of a translation file under `$defs.translationFile`. */
function jsonSchema() {
  const split = switches().entityFiles;
  const archive = z.toJSONSchema(split ? SplitArchiveSchema : ArchiveSchema, { io: 'output' });
  const entityFile = split ? z.toJSONSchema(EntityFileSchema, { io: 'output' }) : null;
  delete entityFile?.$schema;
  const translation = z.toJSONSchema(TranslationFileSchema, { io: 'output' });
  delete translation.$schema;
  // A "#/..." reference inside the nested schema would point at the archive's root instead.
  if (archive.$defs || JSON.stringify([translation, entityFile]).includes('"$ref"')) throw new Error('schema.json: the generated schemas now share definitions; merge their $defs');
  return { ...archive, $defs: { translationFile: translation, ...(entityFile ? { entityFile } : {}) } };
}

/** Keys are sorted, so the bytes depend only on the content. `indent` is for the small files people open to read. */
function json(value: unknown, indent?: number): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
      : item,
  indent) + '\n';
}
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const byId = <T extends { id: string }>(a: T, b: T) => compare(a.id, b.id);

function assertValid(graph: ContentGraph<ArticleMetadata>, context: string) {
  if (graph.errors.length) {
    throw new Error(`${context} failed content validation:\n${graph.errors.map(({ file, message }) => `  ${file}: ${message}`).join('\n')}`);
  }
}

export function loadPublicContent(): ContentGraph {
  const { records, errors } = readContentRecords([CONTENT_DIR], path.join(ROOT, '_content'));
  return assembleContent(records, errors);
}

/**
 * The usable translations of one type of record, sorted by the record (see assembleTranslations: a stale one that no
 * longer fits its record is not exported).
 */
function translationsOf(set: TranslationSet, records: TranslatedRecords): unknown[] {
  switch (records) {
    case 'article':
      return [...set.articles.values()]
        .map(({ data }) => ({ ref: data.ref, basis: data.basis, title: data.title, summary: data.summary, review: data.review }))
        .sort((a, b) => compare(a.ref, b.ref));
    case 'source':
      return [...set.sources.values()].map((t) => t.data).sort(byId);
    case 'learning-path':
      return [...set.learningPaths.values()].map((t) => t.data).sort(byId);
    case 'order-of-battle':
      return [...set.ordersOfBattle.values()].map((t) => t.data).sort(byId);
    case 'lineage':
      return [...set.lineages.values()].map((t) => t.data).sort(byId);
    case 'house':
    case 'telling':
    case 'cluster':
      return [...set.labels.values()].filter((t) => t.registry === records).map((t) => t.data).sort(byId);
    default:
      return [...set.entities.values()].map((t) => t.data).filter((t) => t.id.startsWith(`${records}.`)).sort(byId);
  }
}

function artifactContents(graph: ContentGraph<ArticleMetadata>, commit: ContentCommitDate) {
  assertValid(graph, 'Archive');
  const entities = [...graph.entities.values()].sort(byId);
  const sources = [...graph.sources.values()].sort(byId);
  const articles = graph.articles.map((article) => {
    const metadata = { ...article } as ArticleMetadata & { body?: string };
    delete metadata.body;
    return metadata;
  }).sort((a, b) => compare(a.file, b.file));
  const corrections = graph.corrections;
  // The loader adds slug and file to these records; the export carries the authored record, and its id gives both back.
  const authored = <T extends { slug: string; file: string }>(doc: T): Omit<T, 'slug' | 'file'> => {
    const record: Partial<T> = { ...doc };
    delete record.slug;
    delete record.file;
    return record as Omit<T, 'slug' | 'file'>;
  };
  const debates = publishedDebates(graph.debates).map(authored).sort(byId);
  const learningPaths = graph.learningPaths.map(authored).sort(byId);
  const tellings = [...graph.tellings.values()];
  const lineages = graph.lineages.map(authored).sort(byId);
  const clusters = graph.clusters;
  const corpora = [...graph.corpora.values()];
  const houses = [...graph.houses.values()];
  const datingProfiles = [...graph.datingProfiles.values()];
  const ordersOfBattle = [...graph.ordersOfBattle.values()];
  const translationFiles: Record<string, string> = {};
  const translationRefs: TranslationFileRef[] = [];
  for (const [language, set] of [...graph.translations].sort(([a], [b]) => compare(a, b))) {
    for (const records of TRANSLATED_RECORDS) {
      const translations = translationsOf(set, records);
      if (!translations.length) continue;
      const file = translationFileName(language, records);
      // Compact, like archive.json.
      const contents = json(TranslationFileSchema.parse({ schemaVersion: DATA_SCHEMA_VERSION, license: DATA_LICENSE, language, records, translations }));
      translationFiles[file] = contents;
      translationRefs.push({ language, records, file, count: translations.length, bytes: Buffer.byteLength(contents), sha256: sha256(contents) });
    }
  }
  const datings = entities.flatMap((entity) => {
    const primary = primaryDating(entity.datings);
    return entity.datings.map((dating, index) => ({
      entityId: entity.id,
      ordinal: index + 1,
      primary: String(dating === primary),
      method: dating.method,
      grade: dating.grade,
      earliest: dating.range.earliest,
      latest: dating.range.latest,
      best: dating.range.best,
      precision: dating.range.precision,
      circa: String(dating.range.circa),
      label: dating.label,
      note: dating.note,
      sources: JSON.stringify(dating.sources),
    }));
  });
  const counts = {
    entities: entities.length, sources: sources.length, articles: articles.length,
    corrections: corrections.length, datings: datings.length,
    debates: debates.length, learningPaths: learningPaths.length,
  };
  const csvOptions = { header: true, record_delimiter: 'windows' } as const;
  const files: Record<DataFile, string> & Record<string, string> = {
    // Compact: indentation was a fifth of the file, which Cloudflare limits to 25 MiB.
    ...(archiveFiles(ArchiveSchema.parse({
      schemaVersion: DATA_SCHEMA_VERSION, license: DATA_LICENSE, entities, sources, articles, corrections, debates, learningPaths, tellings, lineages, clusters, corpora, houses, datingProfiles, ordersOfBattle, translationFiles: translationRefs,
    })) as Record<'archive.json', string>),
    'entities.csv': csv(entities.map((entity) => ({
      id: entity.id, type: entity.type, kind: entity.kind, name: entity.names.en, primaryDate: summarizeDatings(entity.datings),
      summary: entity.summary, region: entity.region, reviewStatus: entity.review.status,
    })), { ...csvOptions, columns: ['id', 'type', 'kind', 'name', 'primaryDate', 'summary', 'region', 'reviewStatus'] }),
    'datings.csv': csv(datings, {
      ...csvOptions,
      columns: ['entityId', 'ordinal', 'primary', 'method', 'grade', 'earliest', 'latest', 'best', 'precision', 'circa', 'label', 'note', 'sources'],
    }),
    'schema.json': json(jsonSchema(), 2),
    ...translationFiles,
  };
  const manifest: Manifest = ManifestSchema.parse({
    schemaVersion: DATA_SCHEMA_VERSION,
    license: DATA_LICENSE,
    licenseUrl: DATA_LICENSE_URL,
    contentCommitDate: commit.date,
    contentCommitDateNote: commit.note,
    counts,
    sha256: Object.fromEntries(Object.entries(files).map(([name, contents]) => [name, sha256(contents)])),
    bytes: Object.fromEntries(Object.entries(files).map(([name, contents]) => [name, Buffer.byteLength(contents)])),
  });
  return { manifest, files: { ...files, 'manifest.json': json(manifest, 2) } as Record<string, string> };
}

/** Every file under the directories the export owns (translations, entities by type), by its path in the bundle. */
function ownedFilesIn(dir: string): string[] {
  return [TRANSLATIONS_DIR, ENTITY_FILES_DIR].map((name) => path.join(dir, name)).filter((root) => fs.existsSync(root))
    .flatMap((root) => fs.readdirSync(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/**
 * Writes the bundle into `dir`, replacing only the files the export owns. Rerunning with the same content
 * and commit date rewrites identical bytes.
 */
export function writeDataExport(dir: string, graph: ContentGraph<ArticleMetadata>, commit: ContentCommitDate) {
  const { files, manifest } = artifactContents(graph, commit);
  fs.mkdirSync(dir, { recursive: true });
  const staging = fs.mkdtempSync(path.join(path.dirname(dir), '.data-export-'));
  try {
    for (const [name, contents] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(staging, name)), { recursive: true });
      fs.writeFileSync(path.join(staging, name), contents);
    }
    // manifest.json is the last key, so an interrupted write cannot advertise checksums for files not yet in place.
    for (const name of Object.keys(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.renameSync(path.join(staging, name), path.join(dir, name));
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  for (const name of RETIRED_DATA_FILES) fs.rmSync(path.join(dir, name), { force: true });
  // A translation file whose last translation is gone, or the entity files of an export made with them.
  for (const name of ownedFilesIn(dir)) if (!(name in files)) fs.rmSync(path.join(dir, name));
  const entityDir = path.join(dir, ENTITY_FILES_DIR);
  if (fs.existsSync(entityDir) && !fs.readdirSync(entityDir).length) fs.rmdirSync(entityDir);
  return manifest;
}

function parseJson(contents: Buffer, name: string): unknown {
  try {
    return JSON.parse(contents.toString('utf8'));
  } catch (error) {
    throw new Error(`${name} is not valid JSON`, { cause: error });
  }
}

function readExportFile(dir: string, name: string): Buffer {
  try {
    return fs.readFileSync(path.join(dir, name));
  } catch (error) {
    throw new Error(`${name} is missing from ${dir}. Run npm run data:export to regenerate it.`, { cause: error });
  }
}

/** Reads the translation files archive.json lists, each checked against its entry there. */
function importTranslationFiles(refs: readonly TranslationFileRef[], actual: ReadonlyMap<string, Buffer>): TranslationFile[] {
  const listed = new Set(refs.map((ref) => ref.file));
  const unlisted = [...actual.keys()].filter((name) => name.startsWith(`${TRANSLATIONS_DIR}/`) && !listed.has(name));
  if (unlisted.length) throw new Error(`archive.json does not list ${unlisted.join(', ')}`);
  return refs.map((ref) => {
    const contents = actual.get(ref.file);
    if (!contents) throw new Error(`archive.json lists ${ref.file}, which manifest.json does not`);
    if (contents.length !== ref.bytes || sha256(contents) !== ref.sha256) throw new Error(`${ref.file} is not the file archive.json lists`);
    const parsed = TranslationFileSchema.parse(parseJson(contents, ref.file));
    if (parsed.language !== ref.language || parsed.records !== ref.records || parsed.translations.length !== ref.count) {
      throw new Error(`${ref.file} holds other translations than archive.json says`);
    }
    return parsed;
  });
}

/** The loader's records from a translation file: what the content files it was exported from hold. */
function translationRecords(file: TranslationFile): TranslationRecord[] {
  const locale = file.language;
  const dir = `content/i18n/${locale}`;
  switch (file.records) {
    case 'article':
      // The export carries no article bodies, in either language, so a re-imported translation has none to check.
      return file.translations.map((data) => ({ locale, kind: 'articles', file: `${dir}/articles/${data.ref}.md`, data: { ...data, body: '', inlineCitations: [], links: [] } }));
    case 'source':
      return file.translations.map((data) => ({ locale, kind: 'sources', file: `${dir}/sources/${data.id.slice(4)}.yaml`, data }));
    case 'learning-path':
      return file.translations.map((data) => ({ locale, kind: 'learning', file: `${dir}/learning/${data.id.slice('learn.'.length)}.yaml`, data }));
    case 'order-of-battle':
      return file.translations.map((data) => ({ locale, kind: 'orders-of-battle', file: `${dir}/orders-of-battle/${data.id.slice('event.'.length)}.yaml`, data }));
    case 'lineage':
      return file.translations.map((data) => ({ locale, kind: 'lineages', file: `${dir}/lineages/${data.id.slice('lineage.'.length)}.yaml`, data }));
    case 'house':
    case 'telling':
    case 'cluster': {
      const registry = file.records;
      return file.translations.map((data) => ({ locale, kind: 'labels', registry, file: `${dir}/${LABEL_FILES[registry]}`, data }));
    }
    default:
      return file.translations.map((data) => ({ locale, kind: 'entities', file: `${dir}/entities/${data.id.replace('.', '/')}.yaml`, data }));
  }
}

/**
 * Proves the published bundle round-trips: checksums match the manifest, archive.json and the translation files it
 * lists re-import through the Zod schemas and the loader's integrity checks, the re-import regenerates every file byte for byte,
 * and the bundle equals what the current content and commit date produce.
 */
export function verifyDataExport(dir: string, current: ContentGraph<ArticleMetadata>, commit: ContentCommitDate) {
  const expected = artifactContents(current, commit);
  const manifestFile = readExportFile(dir, 'manifest.json');
  const manifest = ManifestSchema.parse(parseJson(manifestFile, 'manifest.json'));
  const actual = new Map<string, Buffer>([['manifest.json', manifestFile]]);
  for (const [name, digest] of Object.entries(manifest.sha256)) {
    const contents = readExportFile(dir, name);
    if (sha256(contents) !== digest) throw new Error(`${name} does not match the manifest SHA-256`);
    if (contents.length !== manifest.bytes[name]) throw new Error(`${name} does not have the size the manifest gives`);
    actual.set(name, contents);
  }
  const stray = ownedFilesIn(dir).filter((name) => !actual.has(name));
  if (stray.length) throw new Error(`manifest.json does not list ${stray.join(', ')}. Run npm run data:export to regenerate the bundle.`);

  const imported = importArchive(actual);
  const reloaded = assembleContent({
    entities: imported.entities.map((data) => ({ data, file: `content/entities/${data.id.replace('.', '/')}.yaml` })),
    sources: imported.sources.map((data) => ({ data, file: `content/sources/${data.id.slice(4)}.yaml` })),
    articles: imported.articles,
    corrections: imported.corrections.map((data) => ({ data, file: 'content/corrections.yaml' })),
    debates: imported.debates.map((data) => ({ ...data, slug: data.id.slice('debate.'.length), file: `content/debates/${data.id.slice('debate.'.length)}.yaml` })),
    learningPaths: imported.learningPaths.map((data) => ({ ...data, slug: data.id.slice('learn.'.length), file: `content/learning/${data.id.slice('learn.'.length)}.yaml` })),
    tellings: imported.tellings.map((data) => ({ data, file: 'content/tellings.yaml' })),
    lineages: imported.lineages.map((data) => ({ ...data, slug: data.id.slice('lineage.'.length), file: `content/lineages/${data.id.slice('lineage.'.length)}.yaml` })),
    clusters: imported.clusters.map((data) => ({ data, file: 'content/clusters.yaml' })),
    corpora: imported.corpora.map((data) => ({ data, file: 'content/corpora.yaml' })),
    houses: imported.houses.map((data) => ({ data, file: 'content/houses.yaml' })),
    datingProfiles: imported.datingProfiles.map((data) => ({ data, file: 'content/dating-profiles.yaml' })),
    ordersOfBattle: imported.ordersOfBattle.map((data) => ({ data, file: `content/${ORDER_OF_BATTLE_FILE}` })),
    translations: importTranslationFiles(imported.translationFiles, actual).flatMap(translationRecords),
  });
  assertValid(reloaded, 'Export re-import');
  const roundTrip = artifactContents(reloaded, {
    date: manifest.contentCommitDate, note: manifest.contentCommitDateNote,
  } as ContentCommitDate);
  for (const name of new Set([...Object.keys(expected.files), ...actual.keys()])) {
    const actualFile = actual.get(name);
    if (!actualFile?.equals(Buffer.from(roundTrip.files[name] ?? ''))) {
      throw new Error(`${name} changed during re-import. Run npm run data:export to regenerate it.`);
    }
    if (!actualFile.equals(Buffer.from(expected.files[name] ?? ''))) {
      throw new Error(`${name} differs from the current validated content. Run npm run data:export to regenerate it.`);
    }
  }
  return expected.manifest;
}
