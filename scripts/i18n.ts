/**
 * Translation tooling.
 *
 *   npm run i18n:status [-- <locale>] [--missing <kind>] [--limit <n>]
 *       Coverage of each language: translated records per kind, stale translations, and what awaits review.
 *       --missing lists the records of one kind (entities, sources, learning, articles, orders-of-battle, lineages, labels) that have no translation.
 *
 *   npm run i18n:scaffold -- <locale> <id>... [--out <content root>] [--force]
 *       Writes a translation file for each record, filled with the English text to replace and the `basis`
 *       digest of that text. An id is an entity id (person.ashoka), a source id (src.x), a learning path id
 *       (learn.x), an article reference (history/maurya-empire), a lineage id (lineage.x), order-of-battle:<the war's event id>,
 *       or house:<id>, telling:<id> or cluster:<id>, whose rows are added to that registry's file. --out writes into another content root,
 *       relative to the repository root or absolute, for example staging/<batch> (default: content).
 *
 * The file formats and the workflow are in docs/i18n.md.
 */

import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import YAML from 'yaml';
import { ROOT, loadContentUncached, type ContentGraph } from '../src/lib/content/load';
import { awaitingReview } from '../src/lib/content/labels';
import { registryKey } from '../src/lib/content/corpus-rules';
import { LABEL_FILES, LABEL_REGISTRIES, TRANSLATION_KINDS, articleText, basisOf, entityText, labelKey, labelRows, labelText, learningPathText, lineageText, orderKey, orderText, sourceText, type TextTree, type TranslationKind } from '../src/lib/content/translations';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, isLocale, type Locale } from '../src/i18n/locales';

const TARGETS = LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE);

function fail(message: string, code = 2): never {
  console.log(`error: ${message}`);
  process.exit(code);
}

/** Every record of a kind that has text to translate, by its key in the TranslationSet: the id scaffold takes, and the English text. */
function translatable(g: ContentGraph, kind: TranslationKind): Map<string, { id: string; text: TextTree }> {
  const rows = (records: [key: string, text: TextTree, id?: string][]) => new Map(records.map(([key, text, id = key]) => [key, { id, text }]));
  switch (kind) {
    case 'entities':
      return rows([...g.entities].map(([id, e]) => [id, entityText(e)]));
    case 'sources':
      return rows([...g.sources].filter(([, s]) => s.note).map(([id, s]) => [id, sourceText(s)]));
    case 'learning':
      return rows(g.learningPaths.map((p) => [p.id, learningPathText(p)]));
    case 'articles':
      return rows(g.articles.map((a) => [`${a.category}/${a.slug}`, articleText(a)]));
    case 'orders-of-battle':
      return rows([...g.ordersOfBattle].map(([war, o]) => [war, orderText(o), orderKey(war)]));
    case 'lineages':
      return rows(g.lineages.map((l) => [l.id, lineageText(l)]));
    case 'labels':
      return rows(LABEL_REGISTRIES.flatMap((registry) => [...labelRows(g, registry).values()].map((row): [string, TextTree, string] => [labelKey(registry, row.id), labelText(row), registryKey(registry, row.id)])));
  }
}

const setKey = { entities: 'entities', sources: 'sources', learning: 'learningPaths', articles: 'articles', 'orders-of-battle': 'ordersOfBattle', lineages: 'lineages', labels: 'labels' } as const;

function status(args: string[]) {
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const missing = flag('--missing');
  const limit = Number(flag('--limit') ?? 50);
  const positional = args.filter((a, i) => !a.startsWith('--') && !['--missing', '--limit'].includes(args[i - 1]));
  if (positional.length > 1 || positional.some((l) => !isLocale(l) || l === DEFAULT_LOCALE)) fail(`usage: npm run i18n:status [-- <locale>] [--missing <kind>] [--limit <n>]; locales: ${TARGETS.join(', ') || '(none besides English)'}`);
  if (missing !== undefined && !(TRANSLATION_KINDS as readonly string[]).includes(missing)) fail(`--missing takes one of ${TRANSLATION_KINDS.join(', ')}`);
  if (!Number.isInteger(limit) || limit < 1) fail('--limit takes a positive integer');

  const g = loadContentUncached();
  if (g.errors.length) fail(`${g.errors.length} content problem(s); run npm run content:validate`, 1);
  const locales = positional.length ? (positional as Locale[]) : TARGETS;
  if (!locales.length) {
    console.log('languages: 0 besides English');
    console.log('help: add a language to src/i18n/locales.ts (docs/i18n.md)');
    return;
  }

  for (const locale of locales) {
    const set = g.translations.get(locale);
    console.log(`${locale} (${LOCALES[locale].name}):`);
    const stale: string[] = [];
    const awaiting: string[] = [];
    for (const kind of TRANSLATION_KINDS) {
      const all = translatable(g, kind);
      const done = set?.[setKey[kind]] ?? new Map();
      const pct = all.size ? Math.round((100 * done.size) / all.size) : 100;
      console.log(`  ${kind}: ${done.size} of ${all.size} translated (${pct}%)`);
      for (const [key, t] of done) {
        const { id, text } = all.get(key)!;
        if (t.stale) stale.push(`${id} ${t.file} (basis is now ${basisOf(text)})`);
        if (awaitingReview(t.data.review.status)) awaiting.push(`${id} ${t.file}`);
      }
      if (missing === kind) {
        const ids = [...all].filter(([key]) => !done.has(key)).map(([, { id }]) => id).sort();
        console.log(`  missing ${kind}[${ids.length}]${ids.length > limit ? ` (first ${limit}; --limit <n> for more)` : ''}:`);
        for (const id of ids.slice(0, limit)) console.log(`    ${id}`);
      }
    }
    console.log(`  stale[${stale.length}]${stale.length ? ':' : ''}`);
    for (const s of stale) console.log(`    ${s}`);
    console.log(`  awaiting review[${awaiting.length}]${awaiting.length ? ':' : ''}`);
    for (const a of awaiting.slice(0, limit)) console.log(`    ${a}`);
    if (awaiting.length > limit) console.log(`    ...and ${awaiting.length - limit} more`);
  }
  console.log('help: npm run i18n:status -- <locale> --missing entities lists what to translate next; npm run i18n:scaffold -- <locale> <id>... writes the files');
}

function scaffold(args: string[]) {
  const outIdx = args.indexOf('--out');
  const out = outIdx >= 0 ? args[outIdx + 1] : 'content';
  const force = args.includes('--force');
  const [locale, ...ids] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  if (!locale || !isLocale(locale) || locale === DEFAULT_LOCALE || !ids.length || !out) {
    fail(`usage: npm run i18n:scaffold -- <locale> <id>... [--out <content root>] [--force]; locales: ${TARGETS.join(', ') || '(none besides English)'}`);
  }
  const g = loadContentUncached();
  if (g.errors.length) fail(`${g.errors.length} content problem(s); run npm run content:validate`, 1);

  const review = { status: 'draft', author: '<model or person>' };
  const dir = path.resolve(ROOT, out, 'i18n', locale);
  const written: string[] = [];
  for (const id of ids) {
    let file: string;
    let body: string;
    const yaml = (text: object, of = id) => YAML.stringify({ id: of, basis: basisOf(text as TextTree), ...text, review }, { lineWidth: 100 });
    const entity = g.entities.get(id);
    const source = g.sources.get(id);
    const lp = g.learningPaths.find((p) => p.id === id);
    const article = g.articles.find((a) => `${a.category}/${a.slug}` === id);
    const lineage = g.lineages.find((l) => l.id === id);
    const registry = LABEL_REGISTRIES.find((name) => id.startsWith(`${name}:`));
    const order = [...g.ordersOfBattle.values()].find((o) => orderKey(o.war) === id);
    if (entity) {
      file = path.join(dir, 'entities', `${id.replace('.', '/')}.yaml`);
      body = yaml(entityText(entity));
    } else if (source) {
      if (!source.note) fail(`${id} has no note; a source's bibliographic fields are not translated`, 1);
      file = path.join(dir, 'sources', `${id.slice('src.'.length)}.yaml`);
      body = yaml(sourceText(source));
    } else if (lp) {
      file = path.join(dir, 'learning', `${lp.slug}.yaml`);
      body = yaml(learningPathText(lp));
    } else if (article) {
      file = path.join(dir, 'articles', `${id}.md`);
      body = matter.stringify(article.body, { basis: basisOf(articleText(article)), title: article.title, summary: article.summary, review });
    } else if (order) {
      file = path.join(dir, 'orders-of-battle', `${order.war.slice('event.'.length)}.yaml`);
      body = yaml(orderText(order), order.war);
    } else if (lineage) {
      file = path.join(dir, 'lineages', `${id.slice('lineage.'.length)}.yaml`);
      body = yaml(lineageText(lineage));
    } else if (registry) {
      // A row of a list, so it is added to the file and never replaces it.
      const row = labelRows(g, registry).get(id.slice(registry.length + 1)) ?? fail(`${id}: no such row in content/${LABEL_FILES[registry]}`, 1);
      file = path.join(dir, LABEL_FILES[registry]);
      const rows = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (((YAML.parse(rows) ?? []) as { id: string }[]).some((r) => r.id === row.id)) fail(`${path.relative(ROOT, file)} already has ${row.id}; edit it there`, 1);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, rows + YAML.stringify([{ id: row.id, basis: basisOf(labelText(row)), ...labelText(row), review }], { lineWidth: 100 }));
      written.push(`${path.relative(ROOT, file)} (${row.id})`);
      continue;
    } else fail(`${id} is not an entity id, source id, learning path id, lineage id, article reference (<category>/<slug>), order of battle (${orderKey('event.<slug>')}) or registry row (${registryKey('house', 'house.<slug>')})`, 1);
    if (fs.existsSync(file) && !force) fail(`${path.relative(ROOT, file)} exists; edit it, or pass --force to replace it with a fresh scaffold`, 1);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    written.push(path.relative(ROOT, file));
  }
  console.log(`scaffolded[${written.length}]:`);
  for (const f of written) console.log(`  ${f}`);
  console.log(`help: replace every English value with ${LOCALES[locale as Locale].name}; keep keys, list order, citations and basis. Then run npm run content:validate (it rejects text left in English).`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'status') status(rest);
else if (command === 'scaffold') scaffold(rest);
else fail('usage: tsx scripts/i18n.ts status|scaffold ... (npm run i18n:status, npm run i18n:scaffold)');
