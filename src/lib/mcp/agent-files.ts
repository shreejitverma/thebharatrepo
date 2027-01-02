/**
 * The archive as the agent endpoints read it, made from the open data export at build time (scripts/build-cloudflare.ts). The export is
 * one document with everything in it, too much for the 128 MB of a Worker isolate as the archive grows (measured in
 * docs/deploy/cloudflare.md, "How the MCP server reads the archive"). So it is split by when it is needed:
 *
 *   /agents/archive.json              what every answer may need, held in memory: each entity's names, summary, datings in short, relations
 *                                     and bonds, and every source, article, debate, learning path, telling and lineage whole.
 *   /agents/translations/hi/*.json    the same of the Hindi text, read when a request first needs it.
 *   /agents/records/<pack>.json       the whole record of each entity with its Hindi text, in 512 packs filed by a hash of the id (packOf),
 *                                     read for the one entity get_entity is asked for, and not kept.
 *
 * Every pack entry has the digest that archive.json lists for the entity, so a record of another build is refused and never
 * mixed with this one's. Build time only, but for the names and types, which the Worker shares.
 */

import { createHash } from 'node:crypto';
import { packOf } from '../hash';
import type { EntityFileRef } from '../content/entity-files';
import { ARCHIVE_SCHEMA_VERSION, ENTITY_TYPES, RECORD_PACKS, answersWith, slimEntity, slimTranslationFile, type ArchiveExport, type ExportEntity, type ExportEntityTranslation, type RecordPack, type TranslationFileExport } from './archive';

const json = (value: unknown) => JSON.stringify(value);
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Every file, by site path. `read` gives a file of the export by its path under /data/, as scripts/data-export.ts wrote it.
 */
export function agentArchiveFiles(read: (file: string) => string): Map<string, string> {
  const listed = JSON.parse(read('archive.json')) as Omit<ArchiveExport, 'entities'> & { entities?: ExportEntity[]; entityFiles?: EntityFileRef[] };
  // In files by type once the open data is split (src/lib/content/entity-files.ts); in the order of their ids either way.
  const entities = listed.entities ?? (listed.entityFiles ?? []).flatMap((ref) => (JSON.parse(read(ref.file)) as { entities: ExportEntity[] }).entities).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!entities.length) throw new Error('the open data export has no entities');
  const archive: ArchiveExport = { ...listed, entities };
  const files = new Map<string, string>();
  // Only the text the server answers with (answersWith): not that of sources and learning paths, which it has in English alone, nor of
  // orders of battle and clusters, which it does not answer about.
  const translations = archive.translationFiles
    .filter((ref) => answersWith(ref.records))
    .map((ref) => {
      const file = JSON.parse(read(ref.file)) as TranslationFileExport;
      // The text of an entity, for its whole record: a telling, house or lineage has an id too, and is not an entity.
      const entityText = (ENTITY_TYPES as readonly string[]).includes(ref.records);
      return { ref, file, byId: new Map(entityText ? file.translations.flatMap((t) => ('id' in t ? [[t.id, t as ExportEntityTranslation] as const] : [])) : []) };
    });
  const packs = new Map<string, RecordPack>(Array.from({ length: RECORD_PACKS }, (_, i) => [i.toString(16).padStart(3, '0'), {}]));
  const digests = new Map<string, string>();
  const placeOfSource = new Map(archive.sources.map((s, i) => [s.id, i]));
  for (const entity of archive.entities) {
    const translated = Object.fromEntries(translations.flatMap(({ ref, byId }) => (byId.has(entity.id) ? [[ref.language, byId.get(entity.id)]] : []))) as RecordPack[string]['translated'];
    const digest = sha256(json([entity, translated])).slice(0, 12);
    digests.set(entity.id, digest);
    (packs.get(packOf(entity.id, RECORD_PACKS)) as RecordPack)[entity.id] = { digest, entity, translated };
  }
  const translationFiles = translations.map(({ ref, file }) => {
    const text = json(slimTranslationFile({ ...file, schemaVersion: ARCHIVE_SCHEMA_VERSION }));
    files.set(`agents/${ref.file}`, text);
    return { ...ref, bytes: Buffer.byteLength(text), sha256: sha256(text) };
  });
  const { license, sources, articles, debates, learningPaths, tellings, lineages, houses } = archive;
  files.set('agents/archive.json', json({ schemaVersion: ARCHIVE_SCHEMA_VERSION, license, entities: archive.entities.map((e) => slimEntity(e, digests.get(e.id) as string, placeOfSource)), sources, articles, debates, learningPaths, tellings, lineages, houses, translationFiles } satisfies ArchiveExport));
  for (const [name, pack] of packs) files.set(`agents/records/${name}.json`, json(pack));
  return files;
}
