/**
 * The open data bundle served from /data/: its files, licence and manifest shape. Shared by the
 * exporter (scripts/data-export.ts) and the /data page, which reads the generated manifest at build time.
 */

import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { switches } from '../hosting/switches';
import { parseEntityFileName } from './entity-files';
import { DATA_LICENSE, DATA_LICENSE_URL } from './site-url';
import { parseTranslationFileName, type TranslatedRecords } from './translation-files';

/**
 * Version 2 added `translations` to archive.json (text of entities, sources, learning paths and article
 * metadata in other languages). Every field of version 1 is unchanged.
 *
 * Version 3 added kinship and tellings: the top-level lists `tellings`, `lineages` and `clusters`, and on records
 * the optional fields `bonds`, `attested` and `corpus` (entities), `telling` (claims) and `locatorScheme` (sources),
 * with `bonds` in an entity's translation for its bond notes. Every field of version 2 is unchanged, and a record
 * without the new fields is byte for byte what version 2 wrote.
 *
 * Version 4 completed the kinship model for both epics: the top-level lists `corpora`, `houses` and
 * `datingProfiles`; on entities the optional fields `origin`, `sequence`, `battle`, `datingProfile`,
 * `names.qualifier` and `names.shared`; on bonds `speaker`, `status`, `event`, `portion`, `patronymic` and
 * `marriage`, the bond kinds reborn-as, pupil-of, charioteer-of, sworn-friend-of, boon-from, purohita-of and
 * friend-of, the parentages legal, begetter, ritual and unstated, and the kin-of relation twin; on lineages `kind`,
 * `sharedBonds`, a `house` that may be a house id, and on their members `parent`, `mother`, `begetter`, `locator`,
 * `alignKey` and the link `child`; on tellings `corpus`; on sources `locatorShape`; on clusters `rule`; the route
 * kind `journey`; and in an entity's translation `qualifier`, `originNote`, `battleNote` and a bond's `marriage`.
 * Every field of version 3 is unchanged, and a record without the new fields is byte for byte what version 3 wrote.
 *
 * Version 5 added the optional house field `root`, the person a house begins with: the root and the persons descended
 * from the root through household parentage belong to that house. Every field of version 4 is unchanged, and a record
 * without the new field is byte for byte what version 4 wrote.
 *
 * Version 6 added the top-level list `ordersOfBattle`: for a war, its sides, their akshauhinis, their leaders and those
 * who joined neither side, each statement with its telling and place. Every field of version 5 is unchanged.
 *
 * Version 7 moved the translations out of archive.json, because they were more than half of it and it was at 90% of the
 * 25 MiB the host allows a file. `translations` is gone from archive.json; in its place `translationFiles` lists one file
 * per language and record type (translation-files.ts), such as translations/hi/event.json, each with its record count,
 * size and SHA-256. A translation file holds `schemaVersion`, `license`, `language`, `records` and `translations`, whose
 * items are exactly those version 6 had in `translations.<code>`: the entities of `translations.hi.entities` are now in
 * the file of their type, and `sources`, `learningPaths` and `articles` in source.json, learning-path.json and
 * article.json. manifest.json lists the files in `sha256`, and gained `bytes`, the size of every file. Every other field
 * of version 6 is unchanged.
 *
 * Version 8 added the record type `order-of-battle` to `translationFiles`: translations/hi/order-of-battle.json holds the
 * notes of each war's order of battle in Hindi, keyed by side and leader. It also added the record types `lineage` (the
 * context of each lineage), `house`, `telling` and `cluster` (the labels of those registries), and in an entity's
 * translation `formations`, the names of a battle day's formations. Every field of version 7 is unchanged.
 */
const WHOLE_ARCHIVE = 8;
/**
 * Version 10 (written only with the switch `entityFiles`; 9 is taken by the schema of deities and weapons, which is not released yet)
 * moves the entities out of archive.json, as version 7 moved the translations: `entities` is gone from it, and `entityFiles` lists one
 * file for each entity type (entity-files.ts), such as entities/person.json, which holds `schemaVersion`, `license`, `type` and
 * `entities`. Every other field of version 8 is unchanged.
 */
const SPLIT_ARCHIVE = 10;
const split = switches().entityFiles;
export const DATA_SCHEMA_VERSION = split ? SPLIT_ARCHIVE : WHOLE_ARCHIVE;
export { DATA_LICENSE, DATA_LICENSE_URL };

/** How the /data page writes a record count: Indian digit grouping, as in "1,027" and "1,02,700". */
export function formatCount(n: number): string {
  return n.toLocaleString('en-IN');
}

function archiveDescription(split: boolean) {
  return split ? 'Every source, article metadata with inline citations, the corrections log, the learning paths, the published debates, the tellings, lineages, wheel clusters, story corpora, houses, dating profiles and orders of battle. The entities are in files of their own, by type, which entityFiles lists. Text is in English; the translations are in files of their own, which translationFiles lists.' : 'Every entity with its datings, claims, relations and kinship bonds, every source, article metadata with inline citations, the corrections log, the learning paths, the published debates, the tellings, lineages, wheel clusters, story corpora, houses, dating profiles and orders of battle. Text is in English; the translations are in files of their own, which translationFiles lists.';
}

export function fileDescription(name: DataFile, manifest: Manifest): string {
  return name === 'archive.json' ? archiveDescription(entityFilesOf(manifest).length > 0) : DATA_FILES[name].description;
}

/** Every file the export writes, besides manifest.json, in the order the /data page lists them. */
export const DATA_FILES = {
  'archive.json': {
    label: 'Full archive',
    format: 'JSON',
    description: archiveDescription(split),
  },
  'entities.csv': {
    label: 'Entities',
    format: 'CSV',
    description: 'One row per entity: identifier, type, kind, English name, primary date, summary, region and review status.',
  },
  'datings.csv': {
    label: 'Datings',
    format: 'CSV',
    description: 'One row per dating, with its method, evidence grade, year range, notes and cited source identifiers.',
  },
  'schema.json': {
    label: 'Archive schema',
    format: 'JSON Schema',
    description: 'The structure of archive.json, and under $defs.translationFile that of a translation file, generated from the validators the files themselves are checked with.',
  },
} as const;
export type DataFile = keyof typeof DATA_FILES;

/** What the translation files are, for the pages and files that list the export. Each file's format is JSON. */
export function translationFilesDescription(manifest: Manifest): string {
  return 'The text of the records in another language, one file per language and record type. Each translation names the record it belongs to by id and the digest of the English text it was made from, and carries text only' +
    (entityFilesOf(manifest).length ? '. Entity datings and grades are in the entity files. Sources are in archive.json.' : ': datings, grades and sources stay in archive.json.');
}

/**
 * Files earlier versions of the export wrote into public/data. The export removes these, and only these,
 * so a stale copy is never deployed. Other files in public/data, such as kaalchakra.json, belong to
 * other build steps and are left untouched.
 */
export const RETIRED_DATA_FILES = ['index.html'] as const;

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().nonnegative();

/** A value for each fixed file of the export, and for each translation file by its path under /data/. */
function perFile<T extends z.ZodType>(value: T) {
  return z
    .object(Object.fromEntries(Object.keys(DATA_FILES).map((name) => [name, value])) as Record<DataFile, T>)
    .catchall(value)
    .refine((files) => Object.keys(files).every((name) => name in DATA_FILES || parseTranslationFileName(name) || parseEntityFileName(name)), 'lists a file the export does not write');
}

export const ManifestSchema = z.strictObject({
  schemaVersion: z.literal(DATA_SCHEMA_VERSION),
  license: z.literal(DATA_LICENSE),
  licenseUrl: z.literal(DATA_LICENSE_URL),
  contentCommitDate: z.iso.datetime().nullable(),
  contentCommitDateNote: z.string().min(1).nullable(),
  counts: z.strictObject({ entities: count, sources: count, articles: count, corrections: count, datings: count, debates: count, learningPaths: count }),
  sha256: perFile(sha256Hex),
  bytes: perFile(count),
}).refine((m) => (m.contentCommitDate === null) !== (m.contentCommitDateNote === null), {
  path: ['contentCommitDateNote'],
  message: 'a note is required exactly when the content commit date is unknown',
}).refine((m) => Object.keys(m.sha256).sort().join() === Object.keys(m.bytes).sort().join(), {
  path: ['bytes'],
  message: 'sha256 and bytes must list the same files',
});
export type Manifest = z.infer<typeof ManifestSchema>;

/** The translation files a manifest lists, by language in the order of the manifest. */
export function translationFilesByLanguage(manifest: Pick<Manifest, 'sha256'>): Map<string, { file: string; records: TranslatedRecords }[]> {
  const out = new Map<string, { file: string; records: TranslatedRecords }[]>();
  for (const file of Object.keys(manifest.sha256)) {
    const parsed = parseTranslationFileName(file);
    if (!parsed) continue;
    const files = out.get(parsed.language) ?? [];
    files.push({ file, records: parsed.records });
    out.set(parsed.language, files);
  }
  return out;
}

/** The entity files a manifest lists; none while the entities are in archive.json. */
export function entityFilesOf(manifest: Pick<Manifest, 'sha256'>): string[] {
  return Object.keys(manifest.sha256).filter((file) => parseEntityFileName(file));
}

export const DATA_DIR = path.join(process.cwd(), 'public', 'data');

/** Reads and validates the generated manifest; throws with the fix when the export has not run. */
export function readManifest(dir = DATA_DIR): Manifest {
  const file = path.join(dir, 'manifest.json');
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`${path.relative(process.cwd(), file)} is missing. Run npm run data:export first.`, { cause: error });
  }
  return ManifestSchema.parse(JSON.parse(text));
}
