/**
 * The entities of the open data export in files of their own, one for each entity type, such as entities/person.json beside archive.json in /data/
 * (`entityFiles` in src/lib/hosting/switches.ts). archive.json then lists them in `entityFiles`, as it lists the translations.
 *
 * Why: archive.json is 10.7 MiB at 3,445 entities, nine tenths of it the entities, and Cloudflare takes no file over 25 MiB. It
 * passes that at about 9,400. By type the largest file (events) holds under half of them, and is within the limit until about 20,000.
 *
 * No node or Next.js imports.
 */

import { ENTITY_TYPES, type EntityType } from './labels';

/** The directory of entity files, under /data/. The export owns everything in it. */
export const ENTITY_FILES_DIR = 'entities';

export function entityFileName(type: EntityType): string {
  return `${ENTITY_FILES_DIR}/${type}.json`;
}

/** The type of an entity file from its path under /data/, or null for any other file. */
export function parseEntityFileName(file: string): EntityType | null {
  const type = /^entities\/([a-z]+)\.json$/.exec(file)?.[1];
  return ENTITY_TYPES.find((t) => t === type) ?? null;
}

/** An entry of archive.json's `entityFiles`: a file, what it holds, and the digest that ties it to this archive. */
export interface EntityFileRef {
  type: EntityType;
  /** Path relative to archive.json. */
  file: string;
  count: number;
  bytes: number;
  sha256: string;
}

/** What the entity files are, for the pages and files that list the export. Each file's format is JSON. */
export const ENTITY_FILES_DESCRIPTION = 'The entities, one file for each type, with their datings, claims, relations and kinship bonds. archive.json has everything else and lists these files in entityFiles.';
