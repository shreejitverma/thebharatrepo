/**
 * Merges a staging batch into published content, atomically.
 *
 *   tsx scripts/content-merge-staging.ts staging/<batch> [--dry-run]
 *
 * 1. Validates published content plus the batch together; any problem aborts before anything is written.
 * 2. Plans every write: new sources and entities are added; a source id that already exists is skipped
 *    only when it is the same work (same identifiers and title); any other collision is a conflict.
 *    Entity collisions are always conflicts. Articles replace the published article at the same path.
 *    Translations (i18n/<locale>/...) are added like entities: an existing translation is updated in place in
 *    content/i18n, never overwritten by a batch. Rows of a language's registry labels (i18n/<locale>/houses.yaml and the
 *    like) are appended as the registries' rows are.
 *    Lineages (lineages/<slug>.yaml) and locator shapes (locator-shapes/<slug>.json) are added like entities.
 *    Rows of the registry files (corpora, tellings, houses, dating profiles, clusters, orders of battle) are appended to the
 *    published file, whose comments are kept; step 1 has already rejected a row whose id is published.
 * 3. Aborts on any conflict, otherwise writes everything. Corrections are appended without duplicates.
 * The staging verification cache is never copied: run content:verify-sources after merging.
 */

import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { CATEGORIES, ORDER_OF_BATTLE_FILE } from '../src/lib/content/schema';

const batch = process.argv[2];
const dry = process.argv.includes('--dry-run');
if (!batch || !fs.existsSync(batch)) {
  console.error('usage: tsx scripts/content-merge-staging.ts staging/<batch> [--dry-run]');
  process.exit(2);
}

const ROOT = process.cwd();
const CONTENT = path.join(ROOT, 'content');
const batchArticles = path.join(batch, '_content');
/** The registry list files of the story corpora (src/lib/content/schema.ts). */
const REGISTRY_FILES = ['corpora.yaml', 'tellings.yaml', 'houses.yaml', 'dating-profiles.yaml', 'clusters.yaml', ORDER_OF_BATTLE_FILE];

async function main() {
  // 1. Validate published content plus this batch.
  process.env.CONTENT_ROOTS = `content:${path.relative(ROOT, batch)}`;
  // A batch without articles validates against the published articles, which debates and learning paths link to.
  if (fs.existsSync(batchArticles)) process.env.ARTICLES_ROOT = path.relative(ROOT, batchArticles);
  else delete process.env.ARTICLES_ROOT;
  const { loadContentUncached, sameWork } = await import('../src/lib/content/load');
  const { SourceSchema } = await import('../src/lib/content/schema');
  const g = loadContentUncached();
  if (g.errors.length) {
    console.log(`merge ${batch}: aborted, ${g.errors.length} validation problem(s):`);
    for (const e of g.errors.slice(0, 40)) console.log(`  ${e.file}: ${e.message}`);
    process.exit(1);
  }

  // 2. Plan.
  const walk = (dir: string): string[] =>
    !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.yaml') ? [path.join(dir, e.name)] : []));
  const writes: { from: string; to: string }[] = [];
  const conflicts: string[] = [];
  let skipped = 0;

  const key = (s: Record<string, unknown>) => JSON.stringify([String(s.doi ?? '').toLowerCase(), s.isbn ?? '', s.oclc ?? '', s.url ?? '', String(s.title ?? '').toLowerCase().trim()]);
  for (const file of walk(path.join(batch, 'sources'))) {
    const target = path.join(CONTENT, 'sources', path.basename(file));
    if (fs.existsSync(target)) {
      const a = YAML.parse(fs.readFileSync(file, 'utf8'));
      const b = YAML.parse(fs.readFileSync(target, 'utf8'));
      const pa = SourceSchema.safeParse(a);
      const pb = SourceSchema.safeParse(b);
      if (key(a) === key(b) || (pa.success && pb.success && sameWork(pb.data, pa.data))) skipped++;
      else conflicts.push(`source ${a.id}: staging and published versions differ (identifiers or title)`);
    } else writes.push({ from: file, to: target });
  }
  for (const file of walk(path.join(batch, 'entities'))) {
    const target = path.join(CONTENT, 'entities', path.relative(path.join(batch, 'entities'), file));
    if (fs.existsSync(target)) conflicts.push(`entity ${path.relative(CONTENT, target)} already exists`);
    else writes.push({ from: file, to: target });
  }
  const walkAll = (dir: string): string[] =>
    !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkAll(path.join(dir, e.name)) : e.name.startsWith('.') ? [] : [path.join(dir, e.name)]));
  // A language's registry labels are list files too: their rows are appended like the registries' own.
  const isLabelFile = (file: string) => /^i18n\/[a-z]+\/[a-z-]+\.yaml$/.test(path.relative(batch, file));
  const labelFiles = walkAll(path.join(batch, 'i18n')).filter(isLabelFile).map((file) => path.relative(batch, file));
  for (const file of walkAll(path.join(batch, 'i18n')).filter((f) => !isLabelFile(f))) {
    const target = path.join(CONTENT, 'i18n', path.relative(path.join(batch, 'i18n'), file));
    if (fs.existsSync(target)) conflicts.push(`translation ${path.relative(CONTENT, target)} already exists; update it in place`);
    else writes.push({ from: file, to: target });
  }
  for (const [dir, noun] of [['lineages', 'lineage'], ['locator-shapes', 'locator shape']] as const) {
    for (const file of walkAll(path.join(batch, dir))) {
      const target = path.join(CONTENT, dir, path.relative(path.join(batch, dir), file));
      if (fs.existsSync(target)) conflicts.push(`${noun} ${path.relative(CONTENT, target)} already exists; update it in place`);
      else writes.push({ from: file, to: target });
    }
  }
  const registryRows = [...REGISTRY_FILES, ...labelFiles].flatMap((name) => {
    const file = path.join(batch, name);
    const rows = fs.existsSync(file) ? ((YAML.parse(fs.readFileSync(file, 'utf8')) ?? []) as unknown[]) : [];
    return rows.length ? [{ name, rows }] : [];
  });
  if (fs.existsSync(batchArticles)) {
    for (const cat of fs.readdirSync(batchArticles)) {
      const dir = path.join(batchArticles, cat);
      if (!fs.statSync(dir).isDirectory()) continue;
      if (!(CATEGORIES as readonly string[]).includes(cat)) {
        conflicts.push(`article directory ${cat} is not a category`);
        continue;
      }
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) writes.push({ from: path.join(dir, f), to: path.join(ROOT, '_content', cat, f) });
    }
  }

  // 3. Apply.
  if (conflicts.length) {
    console.log(`merge ${batch}: aborted, ${conflicts.length} conflict(s), nothing written`);
    for (const c of conflicts) console.log(`  CONFLICT ${c}`);
    process.exit(1);
  }
  let corrections = 0;
  const registryCount = registryRows.reduce((n, r) => n + r.rows.length, 0);
  if (!dry) {
    for (const w of writes) {
      fs.mkdirSync(path.dirname(w.to), { recursive: true });
      fs.copyFileSync(w.from, w.to);
    }
    for (const { name, rows } of registryRows) {
      const target = path.join(CONTENT, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      // The document form keeps the published file's comments and the rows already there exactly as written.
      const doc: YAML.Document = YAML.parseDocument(fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '[]\n');
      const list = doc.contents;
      if (!YAML.isSeq(list)) throw new Error(`${path.relative(ROOT, target)} must be a list`);
      list.flow = false;
      for (const row of rows) list.add(doc.createNode(row));
      fs.writeFileSync(target, doc.toString({ lineWidth: 0 }));
    }
    const stagingCorrections = path.join(batch, 'corrections.yaml');
    if (fs.existsSync(stagingCorrections)) {
      const shared = path.join(CONTENT, 'corrections.yaml');
      const into: Record<string, string>[] = fs.existsSync(shared) ? (YAML.parse(fs.readFileSync(shared, 'utf8')) ?? []) : [];
      const seen = new Set(into.map((c) => `${c.date}|${c.target}|${c.before}`));
      for (const c of (YAML.parse(fs.readFileSync(stagingCorrections, 'utf8')) ?? []) as Record<string, string>[]) {
        const k = `${c.date}|${c.target}|${c.before}`;
        if (!seen.has(k)) {
          into.push(c);
          seen.add(k);
          corrections++;
        }
      }
      fs.writeFileSync(shared, YAML.stringify(into, { lineWidth: 0 }));
    }
  }
  console.log(`merge ${batch}${dry ? ' (dry run)' : ''}: ${writes.length} files written, ${skipped} duplicate sources skipped, ${registryCount} registry rows appended, ${corrections} corrections appended. Next: npm run content:verify-sources`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
