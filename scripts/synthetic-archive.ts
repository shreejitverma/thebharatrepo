/**
 * Writes an invented archive of any size to a folder outside the repository, to see what breaks when the content grows: the build, the file
 * count, the search index, the agents' memory (docs/deploy/cloudflare.md, "Capacity").
 *
 *   npx tsx scripts/synthetic-archive.ts <folder> <records>        for example ../synthetic 10000
 *   CONTENT_ROOTS=content:../synthetic npx tsx scripts/content-validate.ts
 *
 * The open data export and the agents' files read content/ alone, so to measure those, copy the folder's contents into content/ of a second clone.
 *
 * It copies the real records until the two together are the number asked for, each copy under an invented name and id, with its
 * Hindi text, its relations turned to other copies, and as many sources for each record as there are now. So the copies have the lengths, citations
 * and scripts of real records. What ties a record to one story or one outside fact is left out (bonds, corpus, pictures, Wikidata).
 *
 * The result is nonsense that looks like history. It must never be published: the folder is refused inside the repository, and
 * a build for deployment accepts no content root but content/ (assertFixturesNotDeployed in src/lib/content/load.ts).
 */

import fs from 'node:fs';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { CONTENT_DIR, ROOT } from '../src/lib/content/load';

/** A small seeded generator (mulberry32), so that the same call writes the same archive. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Syllables in Latin, IAST and Devanagari: an invented name reads the same in all three. */
const SYLLABLES: readonly [string, string, string][] = [
  ['ka', 'ka', 'क'], ['ga', 'ga', 'ग'], ['cha', 'ca', 'च'], ['ja', 'ja', 'ज'], ['ta', 'ta', 'त'], ['da', 'da', 'द'], ['na', 'na', 'न'], ['pa', 'pa', 'प'], ['ba', 'ba', 'ब'], ['ma', 'ma', 'म'],
  ['ya', 'ya', 'य'], ['ra', 'ra', 'र'], ['la', 'la', 'ल'], ['va', 'va', 'व'], ['sha', 'śa', 'श'], ['sa', 'sa', 'स'], ['ha', 'ha', 'ह'], ['ki', 'ki', 'कि'], ['ri', 'rī', 'री'], ['mu', 'mu', 'मु'],
  ['ku', 'ku', 'कु'], ['dha', 'dha', 'ध'], ['bha', 'bha', 'भ'], ['ni', 'nī', 'नी'], ['vi', 'vi', 'वि'], ['su', 'su', 'सु'], ['de', 'de', 'दे'], ['go', 'go', 'गो'], ['ti', 'ti', 'ति'], ['ma', 'mā', 'मा'],
];

interface Name { en: string; iast: string; native: string }

function inventedNames(rand: () => number): () => Name {
  const used = new Set<string>();
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
  return () => {
    for (;;) {
      const parts = Array.from({ length: 4 + Math.floor(rand() * 2) }, () => SYLLABLES[Math.floor(rand() * SYLLABLES.length)]);
      const en = capital(parts.map((p) => p[0]).join(''));
      if (used.has(en)) continue;
      used.add(en);
      return { en, iast: capital(parts.map((p) => p[1]).join('')), native: parts.map((p) => p[2]).join('') };
    }
  };
}

type Doc = Record<string, unknown>;

function yamlFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.yaml')).sort();
}

function write(file: string, doc: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stringify(doc, { lineWidth: 0, aliasDuplicateObjects: false }));
}

/** The Hindi of a real record, or null when it has none. */
function hindiOf({ id, type }: { id: string; type: string }): Doc | null {
  const file = path.join(CONTENT_DIR, 'i18n', 'hi', 'entities', type, `${id.split('.')[1]}.yaml`);
  return fs.existsSync(file) ? (parse(fs.readFileSync(file, 'utf8')) as Doc) : null;
}

function main(): void {
  const [folder, size] = process.argv.slice(2);
  const wanted = Number(size);
  const out = path.resolve(folder ?? '');
  if (!folder || !Number.isInteger(wanted) || wanted < 1) throw new Error('usage: npx tsx scripts/synthetic-archive.ts <folder outside the repository> <records in all>');
  if (!path.relative(ROOT, out).startsWith('..')) throw new Error(`${out} is inside the repository, where an invented archive must never be`);
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} is not empty`);

  const rand = random(20270101);
  const name = inventedNames(rand);
  const entities = yamlFiles(path.join(CONTENT_DIR, 'entities')).map((file) => parse(fs.readFileSync(path.join(CONTENT_DIR, 'entities', file), 'utf8')) as Doc & { id: string; type: string; names: Record<string, unknown> });
  const sources = yamlFiles(path.join(CONTENT_DIR, 'sources')).map((file) => parse(fs.readFileSync(path.join(CONTENT_DIR, 'sources', file), 'utf8')) as Doc & { id: string; title: string });
  const copies = Math.max(0, wanted - entities.length);
  // A copied source stands in for its original in the copies of the records that cite it, as far as the copies of sources reach.
  const sourceCopies = Math.round((copies * sources.length) / entities.length);
  const plain = sources.filter((s) => !s.corpus && !s.aliases);
  const sourceIds = new Map<string, string[]>();
  for (let i = 0; i < sourceCopies; i++) {
    const original = plain[i % plain.length];
    const { en } = name();
    const id = `${original.id.replace(/-synthetic.*$/, '')}-synthetic-${i}`;
    // One identifier of its own, which nobody will resolve (example.org is reserved for examples).
    const copy: Doc = { ...original, id, title: `${en}: ${original.title}`, url: `https://example.org/synthetic/${i}` };
    for (const field of ['doi', 'isbn', 'oclc']) delete copy[field];
    write(path.join(out, 'sources', `${id.slice('src.'.length)}.yaml`), copy);
    sourceIds.set(original.id, [...(sourceIds.get(original.id) ?? []), id]);
  }

  // A record of a story takes its datings from the story (a dating profile); its copy, which belongs to none, takes those of another record.
  const dated = entities.filter((e) => !e.corpus && !e.datingProfile);
  const position = new Map(entities.map((e, i) => [e.id, i]));
  const idOf = (original: string, round: number) => `${original}-synthetic-${round}`;
  for (let i = 0; i < copies; i++) {
    const original = entities[i % entities.length];
    const round = Math.floor(i / entities.length);
    const named = name();
    const swap = <T>(value: T): T => {
      // Each citation of a copied source, and each relation, goes to a copy.
      if (Array.isArray(value)) return value.map(swap) as T;
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)])) as T;
      if (typeof value === 'string' && sourceIds.has(value)) return ((list) => list[(i + round) % list.length])(sourceIds.get(value) as string[]) as T;
      return value;
    };
    const { relations = [], ...rest } = original as Doc & { relations?: { kind: string; target: string }[] };
    const doc: Doc = { ...swap(rest), id: idOf(original.id, round), names: { en: named.en, iast: named.iast, native: named.native }, relations: relations.filter((r) => r.kind === 'related-to').map((r) => ({ ...r, target: (position.get(r.target) ?? Infinity) < copies - round * entities.length ? idOf(r.target, round) : r.target })) };
    const lender = original.corpus || original.datingProfile ? dated[(i * 7) % dated.length] : null;
    if (lender) doc.datings = swap(lender.datings);
    for (const field of ['aliases', 'bonds', 'corpus', 'attested', 'origin', 'battle', 'datingProfile', 'sequence', 'image', 'wikidata', 'extents', 'routes', 'cluster']) delete doc[field];
    write(path.join(out, 'entities', original.type, `${idOf(original.id, round).split('.')[1]}.yaml`), doc);

    const hindi = hindiOf(original);
    if (!hindi) continue;
    // The labels of borrowed datings are borrowed too: a list of another length sets the whole translation aside.
    if (lender) hindi.datings = hindiOf(lender)?.datings;
    for (const field of ['bonds', 'originNote', 'imageAlt', 'extents', 'routes', 'qualifier', 'battleNote', 'formations']) delete hindi[field];
    write(path.join(out, 'i18n', 'hi', 'entities', original.type, `${idOf(original.id, round).split('.')[1]}.yaml`), { ...hindi, id: doc.id, name: named.native });
  }
  console.log(`synthetic-archive: ${copies} records and ${sourceCopies} sources in ${out}; with content/ that is ${entities.length + copies} records and ${sources.length + sourceCopies} sources`);
}

try {
  main();
} catch (error) {
  console.log(`error: synthetic-archive: ${(error as Error).message}`);
  process.exitCode = 1;
}
