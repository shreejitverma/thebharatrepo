/**
 * Validates all content against the schemas and cross-references.
 * Usage: tsx scripts/content-validate.ts [--report]
 * Exit code 1 when any problem is found.
 */

import { nasalSpellingWarnings } from '../src/lib/content/hindi-spelling';
import { contentRoots, loadContentUncached } from '../src/lib/content/load';
import { loadMedia, readLock } from '../src/lib/content/media';
import { orderStatements } from '../src/lib/content/order-of-battle';
import { GRADES, KINDS, ORDER_OF_BATTLE_FILE, citationId, isTraditional } from '../src/lib/content/schema';
import { allTranslations } from '../src/lib/content/translations';

const g = loadContentUncached();
const media = loadMedia(contentRoots());
g.errors.push(...media.problems);
// A record the last media-sync did not verify has nothing to show yet: the page says so in words, and so does this.
const { pictures } = readLock();
const unsynced = [...media.records.keys()].filter((id) => !Object.hasOwn(pictures, id));
g.warnings.push(...unsynced.map((id) => ({ file: `content/media/${id.slice('media.'.length)}.yaml`, message: `${id} is not in content/media.lock.json: run scripts/media-sync.ts (docs/media.md)` })));
const hindi = g.translations.get('hi');
// The names of figures only a lineage or an order of battle names are shown as Hindi text, so they are spelled as the translations are.
const shownNames = (file: string, record: unknown) => ({ file, data: [...JSON.stringify(record).matchAll(/"native":"([^"]+)"/g)].map((m) => m[1]) });
if (hindi) g.warnings.push(...nasalSpellingWarnings([...allTranslations(hindi), ...g.lineages.map((l) => shownNames(l.file, l.members)), ...[...g.ordersOfBattle.values()].map((o) => shownNames(`content/${ORDER_OF_BATTLE_FILE}`, o))]));
const report = process.argv.includes('--report');
const scopeIdx = process.argv.indexOf('--scope');
const scope = scopeIdx > 0 ? process.argv[scopeIdx + 1] : undefined;
if (scope) {
  g.errors = g.errors.filter((e) => e.file.startsWith(scope));
  g.warnings = g.warnings.filter((e) => e.file.startsWith(scope));
}

if (report) {
  const ents = [...g.entities.values()];
  const datings = ents.flatMap((e) => e.datings);
  const byGrade = Object.fromEntries(GRADES.map((gr) => [gr, datings.filter((d) => d.grade === gr).length]));
  const byKind = Object.fromEntries(KINDS.map((k) => [k, ents.filter((e) => e.kind === k).length]));
  const scholarly = datings.filter((d) => !isTraditional(d.method));
  const ab = scholarly.filter((d) => d.grade === 'A' || d.grade === 'B').length;
  const cited = new Set<string>();
  for (const e of ents) for (const d of [...e.datings, ...e.claims, ...(e.extents ?? []), ...(e.routes ?? []), ...(e.bonds ?? []), ...(e.origin ? [e.origin] : []), ...(e.battle?.formations ?? [])]) for (const s of d.sources) cited.add(citationId(s));
  for (const e of ents) for (const a of e.attested ?? []) cited.add(a.source);
  for (const t of g.tellings.values()) for (const id of t.editions) cited.add(id);
  for (const l of g.lineages) for (const s of [l.source, ...(l.sharedBonds ?? []).flatMap((b) => b.sources ?? [])]) cited.add(s.id);
  for (const p of g.datingProfiles.values()) for (const r of p.reckonings) for (const s of r.sources) cited.add(citationId(s));
  for (const o of g.ordersOfBattle.values()) for (const st of orderStatements(o)) for (const s of st.sources) cited.add(s.id);
  for (const a of g.articles) {
    for (const c of a.inlineCitations) cited.add(c.id);
    for (const d of a.datings) for (const s of d.sources) cited.add(citationId(s));
  }
  const unused = [...g.sources.keys()].filter((id) => !cited.has(id));

  console.log('report:');
  console.log(`  entities: ${ents.length}`);
  console.log(`  articles: ${g.articles.length}`);
  console.log(`  sources: ${g.sources.size} (${unused.length} unused)`);
  console.log(`  corrections: ${g.corrections.length}`);
  console.log(`  datings: ${datings.length} (${scholarly.length} scholarly, ${datings.length - scholarly.length} traditional)`);
  console.log(`  scholarly datings graded A or B: ${scholarly.length ? Math.round((100 * ab) / scholarly.length) : 0}%`);
  console.log(`  by grade: ${Object.entries(byGrade).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  console.log(`  by kind: ${Object.entries(byKind).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  console.log(`  entities with image: ${ents.filter((e) => e.image).length}, with wikidata: ${ents.filter((e) => e.wikidata).length}`);
  console.log(`  entities with kids summary: ${ents.filter((e) => e.summaries?.kids).length}`);
  if (unused.length) console.log(`  unused sources: ${unused.join(', ')}`);
  const located = ents.filter((e) => e.location).length;
  console.log(`  entities with a place: ${located}, with an extent: ${ents.filter((e) => e.extents?.length).length}, with a route: ${ents.filter((e) => e.routes?.length).length}`);
  console.log(`  entities with relations (either direction): ${ents.filter((e) => e.relations.length || g.inbound.get(e.id)?.length).length}`);
  const byRelation = Object.entries(g.relationStats.byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  console.log(`  relations by kind: ${byRelation}`);
}

// Relation consistency is advisory: it is reported on every run and never fails the build.
const rs = g.relationStats;
console.log(
  `relations: ${rs.declared} declared, ${rs.facts} distinct; ${rs.unknownTargets} unknown targets, ${rs.contradictions} contradictory pairs, ${rs.selfRelations} self relations, ${rs.duplicates} duplicates`,
);
console.log(
  `  inverse pairs: ${rs.inverse.bothSides} declared on both records, ${rs.inverse.oneSide} on one; symmetric: ${rs.symmetric.bothSides} on both records, ${rs.symmetric.oneSide} on one (one side is enough; the site shows inbound relations)`,
);
if (g.warnings.length) {
  console.log(`content:validate: ${g.warnings.length} warning(s), not failing the build`);
  for (const w of g.warnings) console.log(`  warning: ${w.file}: ${w.message}`);
}

// Warnings never fail the build: names in IAST and native script are added as entities are reviewed.
const ents = [...g.entities.values()];
const noIast = ents.filter((e) => !e.names.iast).length;
const noNative = ents.filter((e) => !e.names.native).length;
if (noIast || noNative) {
  console.log(`content:validate warning: ${noIast} of ${ents.length} entities have no names.iast, ${noNative} have no names.native (counts only; not an error)`);
}
// Translations (content/i18n/<locale>/): how much of each kind every language has, and how many are stale.
for (const [locale, set] of g.translations) {
  console.log(
    `content:validate translations (${locale}): ${set.entities.size} entities, ${set.articles.size} articles, ${set.learningPaths.size} learning paths, ${set.sources.size} source notes, ${set.ordersOfBattle.size} orders of battle, ${set.lineages.size} lineages, ${set.labels.size} labels; ${allTranslations(set).filter((t) => t.stale).length} stale (npm run i18n:status for coverage)`,
  );
}
const bonds = ents.reduce((n, e) => n + (e.bonds?.length ?? 0), 0);
console.log(`content:validate kinship: ${g.tellings.size} tellings, ${bonds} bonds on ${ents.filter((e) => e.bonds).length} entities, ${g.lineages.length} lineages, ${g.clusters.length} wheel clusters`);
console.log(`content:validate corpora: ${g.corpora.size} corpora, ${g.houses.size} houses, ${g.datingProfiles.size} dating profiles; ${ents.filter((e) => e.corpus).length} entities in a corpus`);
const unpublished = g.debates.filter((d) => !d.published).length;
console.log(`content:validate debates: ${g.debates.length} (${g.debates.length - unpublished} published, ${unpublished} awaiting owner approval); learning paths: ${g.learningPaths.length}`);

if (g.errors.length === 0) {
  console.log(`content:validate ok: ${g.entities.size} entities, ${g.sources.size} sources, ${g.articles.length} articles`);
} else {
  console.log(`content:validate: ${g.errors.length} problem(s)`);
  for (const e of g.errors) console.log(`  ${e.file}: ${e.message}`);
  process.exit(1);
}
