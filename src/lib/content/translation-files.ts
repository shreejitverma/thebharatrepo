/**
 * Where the open data export keeps translations: one file per language and record type, such as
 * translations/hi/event.json, beside archive.json in /data/. archive.json lists them in `translationFiles`.
 *
 * Why by record type as well as by language: in December 2026 the Hindi of 3,350 entities was 12.0 of the 25 MiB
 * Cloudflare allows a file, so one file per language would have been full at twice the archive. The largest file by
 * type (events) was 5.6 MiB, which leaves room for four times as much. The type of a record never changes without its
 * id changing, so a translation never moves between files.
 *
 * No node or Next.js imports: the Cloudflare Worker reads these files too (src/lib/mcp/worker.ts).
 */

import type { Locale } from '../../i18n/locales';
import { ENTITY_TYPES } from './labels';

/** The record types translations are filed under: an entity's type, or the kind of any other translated record. */
export const TRANSLATED_RECORDS = [...ENTITY_TYPES, 'article', 'source', 'learning-path', 'order-of-battle', 'lineage', 'house', 'telling', 'cluster'] as const;
export type TranslatedRecords = (typeof TRANSLATED_RECORDS)[number];

/** The directory of translation files, under /data/. The export owns everything in it. */
export const TRANSLATIONS_DIR = 'translations';

/** A translation file's path under /data/. A language and record type with no translation has no file. */
export function translationFileName(language: Locale, records: TranslatedRecords): string {
  return `${TRANSLATIONS_DIR}/${language}/${records}.json`;
}

/** The language and record type of a translation file from its path under /data/, or null for any other file. */
export function parseTranslationFileName(file: string): { language: string; records: TranslatedRecords } | null {
  const m = /^translations\/([a-z]{2,3})\/([a-z-]+)\.json$/.exec(file);
  return m && (TRANSLATED_RECORDS as readonly string[]).includes(m[2]) ? { language: m[1], records: m[2] as TranslatedRecords } : null;
}

/** An entry of archive.json's `translationFiles`: a file, what it holds, and the digest that ties it to this archive. */
export interface TranslationFileRef {
  language: string;
  records: TranslatedRecords;
  /** Path relative to archive.json. */
  file: string;
  /** Translated records in the file. */
  count: number;
  bytes: number;
  sha256: string;
}
