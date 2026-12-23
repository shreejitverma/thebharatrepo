/**
 * The open data bundle served from /data/: its files, licence and manifest shape. Shared by the
 * exporter (scripts/data-export.ts) and the /data page, which reads the generated manifest at build time.
 */

import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DATA_LICENSE, DATA_LICENSE_URL } from './site-url';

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
 */
export const DATA_SCHEMA_VERSION = 6;
export { DATA_LICENSE, DATA_LICENSE_URL };

/** How the /data page writes a record count: Indian digit grouping, as in "1,027" and "1,02,700". */
export function formatCount(n: number): string {
  return n.toLocaleString('en-IN');
}

/** Every file the export writes, besides manifest.json, in the order the /data page lists them. */
export const DATA_FILES = {
  'archive.json': {
    label: 'Full archive',
    format: 'JSON',
    description: 'Every entity with its datings, claims, relations and kinship bonds, every source, article metadata with inline citations, the corrections log, the learning paths, the published debates, the tellings, lineages, wheel clusters, story corpora, houses, dating profiles and orders of battle, and the translations of these records.',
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
    description: 'The structure of archive.json, generated from the validators the archive itself is checked with.',
  },
} as const;
export type DataFile = keyof typeof DATA_FILES;

/**
 * Files earlier versions of the export wrote into public/data. The export removes these, and only these,
 * so a stale copy is never deployed. Other files in public/data, such as kaalchakra.json, belong to
 * other build steps and are left untouched.
 */
export const RETIRED_DATA_FILES = ['index.html'] as const;

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().nonnegative();

export const ManifestSchema = z.strictObject({
  schemaVersion: z.literal(DATA_SCHEMA_VERSION),
  license: z.literal(DATA_LICENSE),
  licenseUrl: z.literal(DATA_LICENSE_URL),
  contentCommitDate: z.iso.datetime().nullable(),
  contentCommitDateNote: z.string().min(1).nullable(),
  counts: z.strictObject({ entities: count, sources: count, articles: count, corrections: count, datings: count, debates: count, learningPaths: count }),
  sha256: z.strictObject(Object.fromEntries(Object.keys(DATA_FILES).map((name) => [name, sha256Hex])) as Record<DataFile, typeof sha256Hex>),
}).refine((m) => (m.contentCommitDate === null) !== (m.contentCommitDateNote === null), {
  path: ['contentCommitDateNote'],
  message: 'a note is required exactly when the content commit date is unknown',
});
export type Manifest = z.infer<typeof ManifestSchema>;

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
