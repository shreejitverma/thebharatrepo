/**
 * Loads, validates and cross-links all content.
 *
 * Content lives in git:
 *   content/entities/<type>/<slug>.yaml   one entity per file, id = <type>.<slug>
 *   content/sources/<slug>.yaml           one source per file, id = src.<slug>
 *   content/corrections.yaml              public corrections log
 *   content/debates/<slug>.yaml           debate pages, id = debate.<slug> (validated even when unpublished)
 *   content/learning/<slug>.yaml          learning paths with quizzes, id = learn.<slug>
 *   content/tellings.yaml                 registry of the named tellings of a story (bonds and lineages cite one)
 *   content/lineages/<slug>.yaml          one recitation of a house's line, id = lineage.<slug>
 *   content/clusters.yaml                 registry of the Kaalchakra's wheel clusters
 *   content/corpora.yaml                  registry of the story corpora an entity can belong to
 *   content/houses.yaml                   registry of the houses a lineage belongs to
 *   content/mahabharata/order-of-battle.yaml  the sides, troops and allied kings of a war, one row per war
 *   content/dating-profiles.yaml          traditional reckonings of one anchor event, and phases relative to it
 *   content/locator-shapes/<id>.json      verse counts of an edition, for the locator check (see locators.ts)
 *   _content/<category>/<slug>.md         articles (frontmatter + Markdown with [@src.id, locator] citations)
 *   content/i18n/<locale>/...             translations of the above, one file per record or registry (see translations.ts)
 *
 * loadContent() never throws on bad content: it returns every problem in `errors` so a single run
 * reports everything. Callers decide whether errors are fatal (the build and CI treat them as fatal).
 */

import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import YAML from 'yaml';
import { internalLinks } from './links';
import { checkRelations, type RelationStats } from './relations';
import { checkBonds } from './kinship';
import { checkLineages } from './lineages';
import { checkClusters } from './clusters';
import { describeScheme, locatorMismatch, parseLocatorScheme, shapeProblems, type LocatorScheme, type LocatorShape } from './locators';
import { checkCorpusEntities, checkNames, checkRegistries, registryKey, type RuleProblem } from './corpus-rules';
import { checkOrdersOfBattle, orderStatements } from './order-of-battle';
import { unfinishedFields } from './scaffold-markers';
import { watchContent, type ContentWatch } from './watch';
import { sameTitle, subtitleOnlyOverlap, volumesMatch } from './similarity';
import type { z } from 'zod';
import { DEFAULT_LOCALE, isLocale, type Locale } from '../../i18n/locales';
import { deploymentHost } from '../hosting/target';
import {
  ArticleTranslationFrontmatterSchema,
  EntityTranslationSchema,
  LABEL_FILES,
  LABEL_REGISTRIES,
  LabelTranslationSchema,
  LearningPathTranslationSchema,
  LineageTranslationSchema,
  OrderOfBattleTranslationSchema,
  SourceTranslationSchema,
  TRANSLATION_KINDS,
  assembleTranslations,
  type TranslationRecord,
  type Translations,
} from './translations';
import {
  ArticleFrontmatterSchema,
  CATEGORIES,
  ClusterSchema,
  CorpusSchema,
  CorrectionSchema,
  DatingProfileLineSchema,
  DatingProfileSchema,
  DebateSchema,
  EntitySchema,
  HouseSchema,
  LearningPathSchema,
  LineageSchema,
  LocatorShapeSchema,
  ORDER_OF_BATTLE_FILE,
  OrderOfBattleSchema,
  SourceSchema,
  TellingSchema,
  citationId,
  expandDatingProfile,
  isProfileLine,
  isTraditional,
  type ArticleFrontmatter,
  type CitationRef,
  type Cluster,
  type Corpus,
  type DatingProfile,
  type House,
  type DatingMethod,
  type Correction,
  type Debate,
  type Entity,
  type LearningPath,
  type Lineage,
  type OrderOfBattle,
  type Source,
  type Telling,
} from './schema';

export interface ArticleMetadata extends ArticleFrontmatter {
  slug: string;
  /** Repo-relative path of the source file. */
  file: string;
  category: (typeof CATEGORIES)[number];
  /** Source ids cited inline in the body, in first-use order. */
  inlineCitations: { id: string; locator?: string }[];
}

/** A debate with its file location. `published: false` debates are loaded so they validate, never rendered. */
export interface DebateDoc extends Debate {
  slug: string;
  file: string;
}

export interface LearningPathDoc extends LearningPath {
  slug: string;
  file: string;
}

/** A lineage with its file location. */
export interface LineageDoc extends Lineage {
  slug: string;
  file: string;
}

export interface Article extends ArticleMetadata {
  body: string;
}

export interface ContentProblem {
  file: string;
  message: string;
}

export interface ContentRecord<T> {
  file: string;
  data: T;
}

/** An entity record. Where the entity's datings expand a profile line, `datingIndex` gives, for each loaded dating, the index of the line the author wrote, so a problem names that line. */
export interface EntityRecord extends ContentRecord<Entity> {
  datingIndex?: readonly number[];
}

export interface ContentRecords<T extends ArticleMetadata = Article> {
  entities: EntityRecord[];
  sources: ContentRecord<Source>[];
  articles: T[];
  corrections: ContentRecord<Correction>[];
  /** Every debate file, published or not; each carries its own file path. */
  debates: DebateDoc[];
  learningPaths: LearningPathDoc[];
  /** Every parsed translation file (content/i18n/<locale>/...), not yet checked against its record. */
  translations?: TranslationRecord[];
  /** The rows of every content root's tellings.yaml, in file order. */
  tellings?: ContentRecord<Telling>[];
  lineages?: LineageDoc[];
  /** The rows of every content root's clusters.yaml, in file order. */
  clusters?: ContentRecord<Cluster>[];
  /** The rows of every content root's corpora.yaml, houses.yaml and dating-profiles.yaml, in file order. */
  corpora?: ContentRecord<Corpus>[];
  houses?: ContentRecord<House>[];
  datingProfiles?: ContentRecord<DatingProfile>[];
  /** The rows of every content root's mahabharata/order-of-battle.yaml, in file order. */
  ordersOfBattle?: ContentRecord<OrderOfBattle>[];
  /** Verse counts of editions (locator-shapes/<id>.json). A check aid: never exported, so absent from a re-imported archive. */
  locatorShapes?: ContentRecord<LocatorShape>[];
}

export interface ContentGraph<T extends ArticleMetadata = Article> {
  entities: Map<string, Entity>;
  sources: Map<string, Source>;
  articles: T[];
  corrections: Correction[];
  /** Every debate, published or not, sorted by id. Pages must filter with visibleDebates(). */
  debates: DebateDoc[];
  learningPaths: LearningPathDoc[];
  /** The registry of tellings by id, the default telling first, then in registry order. */
  tellings: Map<string, Telling>;
  /** Every lineage, sorted by id. */
  lineages: LineageDoc[];
  /** The wheel clusters, in registry order. */
  clusters: Cluster[];
  /** The story corpora, the houses and the dating profiles by id, in registry order. */
  corpora: Map<string, Corpus>;
  houses: Map<string, House>;
  datingProfiles: Map<string, DatingProfile>;
  /** The order of battle of each war that has one, by the war's event id, in file order. */
  ordersOfBattle: Map<string, OrderOfBattle>;
  /** entity id -> articles about it */
  articlesByEntity: Map<string, T[]>;
  /** entity id -> entities pointing at it */
  inbound: Map<string, { from: string; kind: string }[]>;
  /** former entity id (alias) -> the live entity it was merged into */
  aliases: Map<string, string>;
  /** former source id (alias) -> the live source that replaced it */
  sourceAliases: Map<string, string>;
  /** The usable translations of each language; pages read them through localizeGraph (translations.ts). */
  translations: Translations;
  errors: ContentProblem[];
  /** Advisory findings that do not fail the build, such as inconsistent relation pairs. */
  warnings: ContentProblem[];
  relationStats: RelationStats;
}

export const ROOT = process.cwd();
export const CONTENT_DIR = path.join(ROOT, 'content');

/**
 * Content roots, colon-separated, relative to the repo root. Default "content".
 * Staging batches validate with CONTENT_ROOTS=content:staging/<batch> so they see published content plus their own.
 */
export function contentRoots(env: Readonly<Record<string, string | undefined>> = process.env): string[] {
  return (env.CONTENT_ROOTS ?? 'content')
    .split(':')
    .filter(Boolean)
    .map((r) => path.join(ROOT, r));
}

/**
 * The end-to-end fixture content, loaded beside the real content by `npm run build:e2e` and the Playwright
 * preview server. Besides the unpublished debate draft it holds a published entity and a published article that
 * are never translated (e2e/i18n-samples.ts), which would show on every list of a build that loads this root.
 */
export const E2E_FIXTURE_ROOT = path.join(ROOT, 'e2e', 'fixtures', 'content');

/**
 * The fixture root's own articles, `_content/<category>/<slug>.md` inside it as in a staging batch. They are read
 * beside the articles root whenever the fixture root is a content root (readContentRecords), never on their own,
 * so the guard on CONTENT_ROOTS (assertFixturesNotDeployed) keeps them out of every deployment too.
 */
export const E2E_FIXTURE_ARTICLES = path.join(E2E_FIXTURE_ROOT, '_content');

/**
 * Throws if a deployment build, for Vercel or Cloudflare, would load any content but content/: the e2e fixture content, which would publish its test
 * records, an invented archive made to test capacity (scripts/synthetic-archive.ts), or a batch still in staging.
 */
export function assertFixturesNotDeployed(env: Readonly<Record<string, string | undefined>> = process.env): void {
  const host = deploymentHost(env);
  if (!host) return;
  if (contentRoots(env).some((root) => path.resolve(root) === E2E_FIXTURE_ROOT)) {
    const build = host === 'Vercel' ? 'npm run build' : 'npm run build:cloudflare';
    throw new Error(`CONTENT_ROOTS names e2e/fixtures/content, whose test records must never be deployed: unset CONTENT_ROOTS for a ${host} build (\`${build}\`), and use \`npm run build:e2e\` or \`npm run build:cloudflare:e2e\` only for the end-to-end tests.`);
  }
  const other = contentRoots(env).find((root) => path.resolve(root) !== path.resolve(CONTENT_DIR));
  if (other) throw new Error(`CONTENT_ROOTS names ${path.relative(ROOT, other)}, and only content/ is ever deployed: unset CONTENT_ROOTS for a ${host} build.`);
}

/**
 * Articles root. ARTICLES_ROOT="" skips articles (used by entity-only staging batches), the e2e fixture articles included.
 * A build that loads the e2e fixture root also reads its articles (E2E_FIXTURE_ARTICLES).
 */
export function articlesDir(): string | null {
  const v = process.env.ARTICLES_ROOT ?? '_content';
  return v === '' ? null : path.join(ROOT, v);
}

/** Matches a citation group such as [@src.a, p. 4] or [@src.a; @src.b, verse 10.129.1]. */
export const CITATION_GROUP = /\[(@src\.[a-z0-9-]+[^\]]*)\]/g;

export function parseCitationGroup(inner: string): { id: string; locator?: string }[] {
  return inner
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^@(src\.[a-z0-9-]+)\s*(?:,\s*(.+))?$/.exec(part);
      if (!m) return { id: `!invalid:${part}` };
      return m[2] ? { id: m[1], locator: m[2].trim() } : { id: m[1] };
    });
}

export function extractCitations(body: string): { id: string; locator?: string }[] {
  const out: { id: string; locator?: string }[] = [];
  for (const m of body.matchAll(CITATION_GROUP)) out.push(...parseCitationGroup(m[1]));
  return out;
}

/** Citation-like text that is not a well-formed group, e.g. "[see @src.x]", "[@ src.x]", a bare "@src.x". */
export function findMalformedCitations(body: string): string[] {
  const stripped = body.replace(CITATION_GROUP, '');
  const out: string[] = [];
  for (const m of stripped.matchAll(/\[[^\]\n]*@\s*src[^\]\n]*\]|@\s*src[._-][\w.-]*/gi)) out.push(m[0]);
  return out;
}

export { internalLinks };

/** Citations inside HTML comments or code are invisible to readers and must not count. */
export function findHiddenCitations(body: string): string[] {
  const hidden: string[] = [];
  const regions = [...body.matchAll(/<!--[\s\S]*?-->|```[\s\S]*?```|`[^`\n]*`/g)].map((m) => m[0]);
  for (const r of regions) for (const m of r.matchAll(CITATION_GROUP)) hidden.push(m[0]);
  return hidden;
}

/**
 * Detects a BCE endpoint one year earlier than the text says: an endpoint equal to -N (that is,
 * "N+1 BCE") while the accompanying text names "N BCE" and no endpoint equals 1 - N. Returns each such N.
 */
export function bceOffByOne(range: { earliest: number; latest: number; best?: number }, text: string): number[] {
  const ends = [range.earliest, range.latest, range.best].filter((x): x is number => x !== undefined);
  const flagged = new Set<number>();
  for (const m of text.replace(/,/g, '').matchAll(/\b(\d{2,6})\s*(?:BCE|BC)\b/g)) {
    const n = Number(m[1]);
    if (ends.includes(-n) && !ends.includes(1 - n)) flagged.add(n);
  }
  return [...flagged];
}

const LABEL_RANGE = /\b(\d{2,5})\s*(BCE|BC|CE|AD)?\s*(?:to|-|–)\s*(\d{2,5})\s*(BCE|BC|CE|AD)\b/gi;

/**
 * A dating label that states one span and no other year, such as "Reign (about 268 to 232 BCE)", is what
 * readers see beside the range, so it must name the range's own endpoints. Labels that name several
 * phases or alternatives are left alone. Returns a message when they disagree.
 */
export function labelRangeMismatch(dating: { label?: string; range: { earliest: number; latest: number } }): string | null {
  const label = (dating.label ?? '').replace(/,(?=\d{3})/g, '');
  const spans = [...label.matchAll(LABEL_RANGE)];
  if (spans.length !== 1 || /\d/.test(label.replace(spans[0][0], ''))) return null;
  const [, a, eraA, b, eraB] = spans[0];
  const astro = (n: string, era: string | undefined) => (era && /^B/i.test(era) ? 1 - Number(n) : Number(n));
  const earliest = astro(a, eraA ?? eraB);
  const latest = astro(b, eraB);
  if (earliest === dating.range.earliest && latest === dating.range.latest) return null;
  return `label "${dating.label}" names a different span from the range; make the label and the range agree`;
}

const CENTURY_ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first'];

function ordinalSuffix(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

/**
 * Detects a CE end year one short of the round year the text gives: a non-traditional latest
 * endpoint of the form N99 CE while the text names "(N+1)00 CE" or the century ending there
 * ("fifth century CE" for 500), and never names the N99 year itself. Returns the round year.
 */
export function ceOffByOne(dating: { method: DatingMethod; range: { latest: number } }, text: string): number[] {
  const { latest } = dating.range;
  if (isTraditional(dating.method) || latest <= 0 || latest % 100 !== 99) return [];
  const round = latest + 1;
  const flat = text.replace(/,/g, '');
  const names = (year: number) => new RegExp(`\\b${year}\\s*(?:CE|AD)\\b`).test(flat);
  if (names(latest)) return [];
  const century = round / 100;
  const ordinals = [`${century}${ordinalSuffix(century)}`, CENTURY_ORDINALS[century - 1]].filter(Boolean).join('|');
  const namesCentury = new RegExp(`\\b(?:${ordinals})[- ]centur(?:y|ies)(?![- ]*(?:BCE|BC)\\b)`, 'i').test(flat);
  return names(round) || namesCentury ? [round] : [];
}

/**
 * Authored datings must write BCE years as strings ("7000 BCE"), never as raw negative numbers.
 * A raw -7000 is the astronomical year 7001 BCE, and authors repeatedly wrote -N meaning N BCE,
 * which no text heuristic can catch reliably. Returns one message per offending endpoint.
 */
export function rawNegativeYears(datings: unknown): string[] {
  if (!Array.isArray(datings)) return [];
  const out: string[] = [];
  datings.forEach((d, i) => {
    const range = (d as { range?: Record<string, unknown> } | null)?.range;
    if (!range || typeof range !== 'object') return;
    for (const key of ['earliest', 'latest', 'best']) {
      const v = range[key];
      if (typeof v === 'number' && v < 0) {
        out.push(`datings[${i}].range.${key}: write "${-v} BCE" or "${1 - v} BCE" as a string, not the raw astronomical year ${v} (${1 - v} BCE)`);
      }
    }
  });
  return out;
}

/**
 * Scholarly deep-time dates are reported as years before present, so they must be written "385 ka" or
 * "1.5 Ma". A string such as "385000 BCE" is read as a calendar year and lands about 2,025 years too
 * early. Calendar figures up to "10000 BCE" stay allowed; traditional reckonings count from 3102 BCE and
 * are exempt. Returns one message per offending endpoint.
 */
export function deepTimeBceYears(datings: unknown): string[] {
  if (!Array.isArray(datings)) return [];
  const out: string[] = [];
  datings.forEach((d, i) => {
    const { method, range } = (d ?? {}) as { method?: unknown; range?: Record<string, unknown> };
    if (!range || typeof range !== 'object' || (typeof method === 'string' && isTraditional(method as DatingMethod))) return;
    for (const key of ['earliest', 'latest', 'best']) {
      const v = range[key];
      const m = typeof v === 'string' ? /^(\d+(?:\.\d+)?)\s*(?:BCE|BC)$/i.exec(v.trim().replace(/,/g, '')) : null;
      if (m && Number(m[1]) > 10000) {
        out.push(`datings[${i}].range.${key}: "${v}" is a deep-time date; write it as years before present ("N ka" or "N Ma") as the cited source reports it`);
      }
    }
  });
  return out;
}

/**
 * Two source records describe the same work: no identifier of the same type conflicts (archive.org and
 * other URLs compare by host and first path segment pair), they share an author or editor (or both have
 * none), both name the same volume or neither names one, so a single volume is never merged with the whole
 * work, and the titles match.
 */
export function sameWork(a: Source, b: Source): boolean {
  const urlKey = (u?: string) => {
    if (!u) return '';
    try {
      const x = new URL(u);
      // Google Books names the volume in its query string, so two different volumes share a path.
      const volume = /(^|\.)books\.google\./.test(x.hostname) ? (x.searchParams.get('id') ?? '') : '';
      return `${x.hostname}/${x.pathname.split('/').filter(Boolean).slice(0, 2).join('/')}${volume && `?id=${volume}`}`.toLowerCase();
    } catch {
      return u;
    }
  };
  const pairs: [string, string][] = [
    [a.doi?.toLowerCase() ?? '', b.doi?.toLowerCase() ?? ''],
    [a.isbn ?? '', b.isbn ?? ''],
    [a.oclc ?? '', b.oclc ?? ''],
    [urlKey(a.url), urlKey(b.url)],
  ];
  if (pairs.some(([x, y]) => x && y && x !== y)) return false;
  // Similar titles by different people are different works ("Early India" by Thapar is not Devadevan's
  // "'Early Medieval' Origins of India"). Editions keep at least one author or editor, and a record with
  // named creators is not the same work as one credited only to an institution.
  const surnames = (s: Source) => new Set([...s.authors, ...s.editors].map((n) => n.trim().split(/\s+/).pop()!.toLowerCase()));
  const sa = surnames(a);
  const sb = surnames(b);
  if (sa.size > 0 !== sb.size > 0) return false;
  if (sa.size > 0 && ![...sa].some((n) => sb.has(n))) return false;
  // Both records are unnumbered or both name the same volume: a numbered volume is never the unnumbered work
  // beside it ("The Ubiquitous Siva" and "The Ubiquitous Siva Volume II"), nor another volume. Unlike a registry
  // lookup, neither record has dropped a volume number, so the rule is strict in both directions. The titles must
  // also match both ways, since sameTitle lets a cited volume match a registry record that omits its number.
  if (!volumesMatch(a.title, b.title)) return false;
  // Two records the archive wrote both carry their work's main title, so words shared only with a subtitle
  // never make them one work.
  if (subtitleOnlyOverlap(a.title, b.title)) return false;
  return sameTitle(a.title, b.title) && sameTitle(b.title, a.title);
}

/** Registry identifiers of a source; two source ids sharing one are the same work registered twice. */
function identifierKeys(s: Source): string[] {
  return [s.doi && `doi:${s.doi.toLowerCase()}`, s.isbn && `isbn:${s.isbn}`, s.oclc && `oclc:${s.oclc}`, s.url && `url:${s.url.replace(/\/+$/, '')}`].filter((k): k is string => Boolean(k));
}

/**
 * Maps every alias to the record (an entity, or a source with `noun: 'source'`) that declares it. An alias is a
 * former id, so it must not be a live id (the redirect would hide that page) and only one record may claim it.
 */
export function resolveAliases(
  records: Iterable<{ id: string; aliases?: readonly string[] }>,
  noun: 'entity' | 'source' = 'entity',
): { aliases: Map<string, string>; problems: { id: string; message: string }[] } {
  const list = [...records];
  const live = new Set(list.map((e) => e.id));
  const aliases = new Map<string, string>();
  const problems: { id: string; message: string }[] = [];
  for (const e of list) {
    for (const a of e.aliases ?? []) {
      if (live.has(a)) problems.push({ id: e.id, message: `alias ${a} collides with a live ${noun} id; an alias names ${noun === 'entity' ? 'an entity' : 'a source id'} that no longer exists` });
      else if (aliases.has(a) && aliases.get(a) !== e.id) problems.push({ id: e.id, message: `alias ${a} is already claimed by ${aliases.get(a)}` });
      else aliases.set(a, e.id);
    }
  }
  return { aliases, problems };
}

/**
 * The entity page lists outbound relations and, automatically, inbound ones, so each pair of entities
 * takes at most one relation: a second relation between the same two entities, in either direction and
 * of any kind, shows the other entity twice on both pages. Also rejects an entity relating to itself.
 * Each problem is filed against the entity that carries the redundant relation.
 */
export function duplicateRelations(entities: Iterable<Pick<Entity, 'id' | 'relations'>>): { id: string; message: string }[] {
  const problems: { id: string; message: string }[] = [];
  const first = new Map<string, { from: string; kind: string; target: string }>();
  for (const e of entities) {
    for (const r of e.relations) {
      if (r.target === e.id) {
        problems.push({ id: e.id, message: `relation ${r.kind} -> ${r.target} points at the entity itself` });
        continue;
      }
      const key = [e.id, r.target].sort().join(' ');
      const prev = first.get(key);
      if (!prev) {
        first.set(key, { from: e.id, kind: r.kind, target: r.target });
        continue;
      }
      if (prev.from === e.id && prev.kind === r.kind) problems.push({ id: e.id, message: `relation ${r.kind} -> ${r.target} is listed twice` });
      else if (prev.from === e.id) problems.push({ id: e.id, message: `relations ${prev.kind} and ${r.kind} both link to ${r.target}; keep one relation per pair of entities and put any detail in its note` });
      else problems.push({ id: e.id, message: `relation ${r.kind} -> ${r.target} duplicates ${prev.from}'s relation ${prev.kind} -> ${e.id}; the site shows inbound relations on both pages, so keep one` });
    }
  }
  return problems;
}

function walk(dir: string, ext: string, strays: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p, ext, strays));
    else if (entry.isFile() && entry.name.endsWith(ext)) out.push(p);
    else if (!entry.name.startsWith('.')) strays.push(p);
  }
  return out.sort();
}

function rel(p: string): string {
  return path.relative(ROOT, p);
}

/** `datingIndex` maps an index into an entity's expanded datings back to the line the author wrote (EntityRecord). */
function formatZod(err: z.ZodError, datingIndex?: readonly number[]): string[] {
  return err.issues.map((i) => {
    const [field, at, ...rest] = i.path;
    const path = datingIndex && field === 'datings' && typeof at === 'number' ? [field, datingIndex[at] ?? at, ...rest] : i.path;
    return `${path.join('.') || '(root)'}: ${i.message}`;
  });
}

function readYaml(file: string, errors: ContentProblem[]): unknown {
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push({ file: rel(file), message: `YAML parse error: ${(e as Error).message}` });
    return undefined;
  }
}

export function readContentRecords(
  roots = contentRoots(),
  artDir = articlesDir(),
): { records: ContentRecords; errors: ContentProblem[] } {
  const errors: ContentProblem[] = [];
  const records: ContentRecords = { entities: [], sources: [], articles: [], corrections: [], debates: [], learningPaths: [] };
  const strays: string[] = [];

  for (const file of roots.flatMap((r) => walk(path.join(r, 'sources'), '.yaml', strays))) {
    const raw = readYaml(file, errors);
    if (raw === undefined) continue;
    const parsed = SourceSchema.safeParse(raw);
    if (parsed.success) records.sources.push({ file: rel(file), data: parsed.data });
    else for (const message of formatZod(parsed.error)) errors.push({ file: rel(file), message });
  }

  // Dating profiles come before the entities: an entity's dating line may name one.
  records.datingProfiles = loadRegistry(roots, 'dating-profiles.yaml', (raw) => DatingProfileSchema.safeParse(raw), errors);
  const profiles = new Map<string, DatingProfile>();
  for (const { data } of records.datingProfiles) if (!profiles.has(data.id)) profiles.set(data.id, data);

  for (const file of roots.flatMap((r) => walk(path.join(r, 'entities'), '.yaml', strays))) {
    const authored = readYaml(file, errors);
    if (authored === undefined) continue;
    const rawDatings = (authored as { datings?: unknown } | null)?.datings;
    for (const message of [...rawNegativeYears(rawDatings), ...deepTimeBceYears(rawDatings)]) {
      errors.push({ file: rel(file), message });
    }
    const expanded = expandProfileLines(authored, profiles);
    if ('problems' in expanded) {
      for (const message of expanded.problems) errors.push({ file: rel(file), message });
      continue;
    }
    const { raw, datingIndex } = expanded;
    const parsed = EntitySchema.safeParse(raw);
    if (parsed.success) records.entities.push({ file: rel(file), data: parsed.data, ...(datingIndex ? { datingIndex } : {}) });
    else for (const message of formatZod(parsed.error, datingIndex)) errors.push({ file: rel(file), message });
  }

  // The e2e fixture root carries its own articles, read with the real ones whenever that root is loaded.
  const loadsFixtures = roots.some((root) => path.resolve(root) === E2E_FIXTURE_ROOT);
  const artDirs = artDir ? [artDir, ...(loadsFixtures ? [E2E_FIXTURE_ARTICLES] : [])] : [];
  for (const dir of artDirs.filter((d) => fs.existsSync(d))) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory() || !(CATEGORIES as readonly string[]).includes(entry.name)) {
        errors.push({ file: rel(path.join(dir, entry.name)), message: `not a category directory; categories are ${CATEGORIES.join(', ')}` });
      }
    }
  }
  for (const [dir, category] of artDirs.flatMap((d) => CATEGORIES.map((c) => [d, c] as const))) {
    for (const file of walk(path.join(dir, category), '.md', strays)) {
      const relFile = rel(file);
      if (path.dirname(file) !== path.join(dir, category)) {
        errors.push({ file: relFile, message: 'articles must sit directly in their category directory' });
        continue;
      }
      let article: ReturnType<typeof matter>;
      try {
        article = matter(fs.readFileSync(file, 'utf8'));
      } catch (error) {
        errors.push({ file: relFile, message: `cannot read Markdown frontmatter: ${(error as Error).message}` });
        continue;
      }
      const { data, content } = article;
      for (const m of [...rawNegativeYears(data.datings), ...deepTimeBceYears(data.datings)]) errors.push({ file: relFile, message: m });
      const parsed = ArticleFrontmatterSchema.safeParse(data);
      if (!parsed.success) {
        for (const m of formatZod(parsed.error)) errors.push({ file: relFile, message: m });
        continue;
      }
      for (const h of findHiddenCitations(content)) errors.push({ file: relFile, message: `citation inside a comment or code is invisible to readers: ${h}` });
      const visible = content.replace(/<!--[\s\S]*?-->|```[\s\S]*?```|`[^`\n]*`/g, '');
      for (const m of findMalformedCitations(visible)) errors.push({ file: relFile, message: `malformed citation "${m}"; use [@src.id] or [@src.id, locator]` });
      const inlineCitations = extractCitations(visible);
      records.articles.push({ ...parsed.data, slug: path.basename(file, '.md'), file: relFile, category, body: content, inlineCitations });
    }
  }

  for (const correctionsFile of roots.map((r) => path.join(r, 'corrections.yaml')).filter((f) => fs.existsSync(f))) {
    const raw = readYaml(correctionsFile, errors);
    if (raw === undefined || raw === null) continue;
    if (!Array.isArray(raw)) {
      errors.push({ file: rel(correctionsFile), message: 'corrections.yaml must be a list' });
      continue;
    }
    raw.forEach((c, i) => {
      const parsed = CorrectionSchema.safeParse(c);
      if (parsed.success) records.corrections.push({ file: rel(correctionsFile), data: parsed.data });
      else for (const m of formatZod(parsed.error)) errors.push({ file: rel(correctionsFile), message: `[${i}] ${m}` });
    });
  }

  records.debates = loadDebates(roots, errors, strays);
  records.learningPaths = loadLearningPaths(roots, errors, strays);
  records.tellings = loadRegistry(roots, 'tellings.yaml', (raw) => TellingSchema.safeParse(raw), errors);
  records.clusters = loadRegistry(roots, 'clusters.yaml', (raw) => ClusterSchema.safeParse(raw), errors);
  records.corpora = loadRegistry(roots, 'corpora.yaml', (raw) => CorpusSchema.safeParse(raw), errors);
  records.houses = loadRegistry(roots, 'houses.yaml', (raw) => HouseSchema.safeParse(raw), errors);
  records.ordersOfBattle = loadRegistry(roots, ORDER_OF_BATTLE_FILE, (raw) => OrderOfBattleSchema.safeParse(raw), errors);
  records.locatorShapes = loadLocatorShapes(roots, errors);
  records.lineages = loadTyped(roots, 'lineages', 'lineage', (raw) => LineageSchema.safeParse(raw), errors, strays);
  records.translations = loadTranslations(roots, errors, strays);

  for (const p of strays) errors.push({ file: rel(p), message: 'unexpected file: entities, sources and lineages must be .yaml, articles must be .md' });
  return { records, errors };
}

/** Apply the shared integrity checks to parsed authoring files or re-imported archive records. */
export function assembleContent<T extends ArticleMetadata>(
  records: ContentRecords<T>,
  errors: ContentProblem[] = [],
  focus?: ReadonlySet<string>,
): ContentGraph<T> {
  const entities = new Map<string, Entity>();
  const sources = new Map<string, Source>();
  const entityFile = new Map<string, string>();
  const sourceFile = new Map<string, string>();
  const workIds = new Map<string, string>();
  const articles = records.articles;
  const corrections = records.corrections.map(({ data }) => data).sort((a, b) => b.date.localeCompare(a.date));

  function reportConflict(file: string, otherFile: string, message: string) {
    errors.push({ file, message });
    if (otherFile !== file && focus?.has(otherFile)) errors.push({ file: otherFile, message: `${message} (conflicts with ${file})` });
  }

  for (const { file, data: source } of records.sources) {
    for (const message of unfinishedFields(source)) errors.push({ file, message });
    const expected = `src.${path.basename(file, '.yaml')}`;
    if (source.id !== expected) errors.push({ file, message: `id ${source.id} must match filename (${expected})` });
    const prev = sources.get(source.id);
    if (prev) {
      // A staging root may independently register the same work under the same id.
      if (!sameWork(prev, source)) {
        reportConflict(file, sourceFile.get(source.id)!, `source id ${source.id} already names a different work (identifiers or title differ)`);
      }
      continue;
    }
    sources.set(source.id, source);
    sourceFile.set(source.id, file);
    for (const key of identifierKeys(source)) {
      const other = workIds.get(key);
      if (other) reportConflict(file, sourceFile.get(other)!, `${key} already identifies ${other}; cite one source id per work`);
      else workIds.set(key, source.id);
    }
  }

  /** Entity id -> its EntityRecord datingIndex, so a problem names a dating by the line the author wrote. */
  const datingIndexes = new Map<string, readonly number[]>();

  for (const { file, data: entity, datingIndex } of records.entities) {
    if (datingIndex) datingIndexes.set(entity.id, datingIndex);
    const { datings, ...rest } = entity;
    const unfinished = [...unfinishedFields(rest), ...datings.flatMap((d, i) => unfinishedFields(d, `datings[${datingIndex?.[i] ?? i}]`))];
    for (const message of unfinished) errors.push({ file, message });
    const text = [entity.summary, entity.summaries?.kids, entity.summaries?.teen, ...entity.claims.map((c) => c.text)].join(' ');
    // A dating profile's datings are computed from its reckonings, not typed, so the typing-slip checks pass them by:
    // a phase one year after an epoch would otherwise read as that epoch written one year out.
    checkDatingYears(file, entity.datings, text, entity.datingProfile ? (d) => isTraditional(d.method) : undefined, datingIndex);
    const expected = `${path.basename(path.dirname(file))}.${path.basename(file, '.yaml')}`;
    if (entity.id !== expected) errors.push({ file, message: `id ${entity.id} must match path (${expected})` });
    const previous = entityFile.get(entity.id);
    if (previous) reportConflict(file, previous, `duplicate entity id ${entity.id}`);
    entities.set(entity.id, entity);
    entityFile.set(entity.id, file);
  }

  function checkDatingYears(file: string, datings: Entity['datings'], text: string, skip?: (d: Entity['datings'][number]) => boolean, index?: readonly number[]) {
    datings.forEach((d, i) => {
      if (skip?.(d)) return;
      const at = `datings[${index?.[i] ?? i}]`;
      const context = `${text} ${d.label ?? ''} ${d.note ?? ''}`;
      for (const n of bceOffByOne(d.range, context)) {
        errors.push({ file, message: `${at}: endpoint is written as "${n + 1} BCE" but the text says "${n} BCE"; check which is meant` });
      }
      for (const n of ceOffByOne(d, context)) {
        errors.push({ file, message: `${at}: latest is written as "${n - 1} CE" but the text gives ${n} CE (or the century ending then); a CE year needs no BCE-style shift` });
      }
      const mismatch = labelRangeMismatch(d);
      if (mismatch) errors.push({ file, message: `${at}: ${mismatch}` });
    });
  }

  const articleFiles = new Set<string>();
  const articleRefs = new Set<string>();
  for (const article of articles) {
    if (articleFiles.has(article.file)) errors.push({ file: article.file, message: 'duplicate article path' });
    articleFiles.add(article.file);
    // Two articles roots (the e2e fixture articles beside the real ones) must not both hold a page's address.
    const ref = `${article.category}/${article.slug}`;
    if (articleRefs.has(ref)) errors.push({ file: article.file, message: `duplicate article ${ref}: another article has the same category and slug` });
    articleRefs.add(ref);
    if (article.inlineCitations.length === 0) errors.push({ file: article.file, message: 'article body cites no sources; use [@src.id, locator]' });
    checkDatingYears(article.file, article.datings, article.summary);
  }

  // Cross-reference checks.
  const { aliases: sourceAliases, problems: sourceAliasProblems } = resolveAliases(sources.values(), 'source');
  for (const p of sourceAliasProblems) errors.push({ file: sourceFile.get(p.id) ?? p.id, message: p.message });
  const schemes = new Map<string, LocatorScheme>();
  for (const s of sources.values()) {
    const parsed = s.locatorScheme ? parseLocatorScheme(s.locatorScheme) : undefined;
    if (parsed?.ok) schemes.set(s.id, parsed.scheme);
  }
  // Verse counts of editions, by shape id: the second level of the locator check (locators.ts). A source names its
  // shape, so one shape serves every source record of the same numbering and no shape file names a source.
  const shapes = new Map<string, LocatorShape>();
  const shapeFile = new Map<string, string>();
  for (const { file, data: shape } of records.locatorShapes ?? []) {
    if (path.basename(file) !== `${shape.id}.json`) errors.push({ file, message: `a locator shape is named after its id: ${shape.id} belongs in locator-shapes/${shape.id}.json` });
    else if (shapes.has(shape.id)) reportConflict(file, shapeFile.get(shape.id)!, `duplicate locator shape id ${shape.id}`);
    else {
      shapes.set(shape.id, shape);
      shapeFile.set(shape.id, file);
    }
  }
  const shapeOf = new Map<string, LocatorShape>();
  const usedShapes = new Set<string>();
  for (const source of sources.values()) {
    if (!source.locatorShape) continue;
    const shape = shapes.get(source.locatorShape);
    usedShapes.add(source.locatorShape);
    // A re-imported archive carries no shape files (records.locatorShapes is absent), so there the name alone stands.
    if (!shape) {
      if (records.locatorShapes) errors.push({ file: sourceFile.get(source.id)!, message: `locatorShape: unknown locator shape ${source.locatorShape}; shapes are the files of locator-shapes/` });
    } else if (shape.scheme !== source.locatorScheme) {
      errors.push({ file: sourceFile.get(source.id)!, message: `locatorShape: shape ${shape.id} is written in the ${shape.scheme} scheme, and the source's locatorScheme is ${source.locatorScheme}` });
    } else shapeOf.set(source.id, shape);
  }
  const unusedShapes = [...shapes.keys()].filter((id) => !usedShapes.has(id));

  /**
   * A cited source must exist under its live id, a locator must fit the source's locator scheme when it has one,
   * and where the source names a shape the cited chapter and verse must exist in the edition.
   */
  const checkSource = (file: string, where: string, id: string, locator?: string) => {
    if (id.startsWith('!invalid:')) errors.push({ file, message: `${where}: malformed citation "${id.slice(9)}"` });
    else if (sourceAliases.has(id)) errors.push({ file, message: `${where}: ${id} is a former id of ${sourceAliases.get(id)}; cite that id` });
    else if (!sources.has(id)) errors.push({ file, message: `${where}: unknown source ${id}` });
    else if (locator !== undefined && schemes.has(id)) {
      const scheme = schemes.get(id)!;
      const misfit = locatorMismatch(scheme, locator);
      if (misfit !== null) errors.push({ file, message: `${where}: locator "${locator}" does not fit the locator scheme of ${id} (${describeScheme(scheme)})${misfit === locator ? '' : `: "${misfit}"`}` });
      const shape = shapeOf.get(id);
      if (scheme.named && shape) for (const problem of shapeProblems(scheme.named, locator, shape)) errors.push({ file, message: `${where}: ${id}: locator ${problem}` });
    }
  };
  const cite = (file: string, where: string, ref: CitationRef) => checkSource(file, where, citationId(ref), typeof ref === 'string' ? undefined : ref.locator);

  // Tellings: one registry over every content root, the default first.
  const tellingFile = new Map<string, string>();
  const tellingRows = new Map<string, Telling>();
  for (const { file, data: telling } of records.tellings ?? []) {
    if (tellingRows.has(telling.id)) {
      reportConflict(file, tellingFile.get(telling.id)!, `duplicate telling id ${telling.id}`);
      continue;
    }
    tellingRows.set(telling.id, telling);
    tellingFile.set(telling.id, file);
    telling.editions.forEach((id, i) => checkSource(file, `telling ${telling.id}: editions[${i}]`, id));
    for (const id of telling.editions.filter((x, i, all) => all.indexOf(x) !== i)) errors.push({ file, message: `telling ${telling.id}: edition ${id} is listed twice` });
  }
  // The registry's own default is the default telling that belongs to no corpus, and where every default belongs to
  // a corpus, the first of them. Each corpus has one default of its own at most (checkRegistries).
  const allDefaults = [...tellingRows.values()].filter((t) => t.default);
  const defaults = allDefaults.some((t) => !t.corpus) ? allDefaults.filter((t) => !t.corpus) : allDefaults.slice(0, 1);
  if (tellingRows.size > 0 && defaults.length !== 1) {
    const file = tellingFile.get((defaults[1] ?? [...tellingRows.values()][0]).id)!;
    errors.push({ file, message: defaults.length === 0 ? 'no telling is the default; mark exactly one row default: true' : `${defaults.length} tellings are marked default (${defaults.map((t) => t.id).join(', ')}); exactly one is` });
  }
  const tellings = new Map([...defaults.slice(0, 1), ...[...tellingRows.values()].filter((t) => t !== defaults[0])].map((t) => [t.id, t]));
  const tellingIds: ReadonlySet<string> = new Set(tellings.keys());
  const checkTelling = (file: string, where: string, id: string) => {
    if (!tellingIds.has(id)) errors.push({ file, message: `${where}: unknown telling ${id}; tellings are registered in content/tellings.yaml` });
  };

  const { aliases, problems: aliasProblems } = resolveAliases(entities.values());
  const bondProblems = checkBonds(entities.values(), tellingIds);
  for (const p of [...aliasProblems, ...duplicateRelations(entities.values()), ...bondProblems.filter((b) => !b.warning)]) errors.push({ file: entityFile.get(p.id) ?? p.id, message: p.message });
  const unknownEntity = (id: string) => (aliases.has(id) ? `${id} (merged into ${aliases.get(id)}; link to that id)` : id);

  const inbound = new Map<string, { from: string; kind: string }[]>();
  for (const e of entities.values()) {
    const file = entityFile.get(e.id) ?? e.id;
    e.datings.forEach((d, i) => d.sources.forEach((s) => cite(file, `datings[${datingIndexes.get(e.id)?.[i] ?? i}]`, s)));
    e.claims.forEach((c, i) => {
      c.sources.forEach((s) => cite(file, `claims[${i}]`, s));
      if (c.telling) checkTelling(file, `claims[${i}]`, c.telling);
    });
    e.extents?.forEach((x, i) => x.sources.forEach((s) => cite(file, `extents[${i}]`, s)));
    e.routes?.forEach((r, i) => r.sources.forEach((s) => cite(file, `routes[${i}]`, s)));
    e.bonds?.forEach((b, i) => b.sources.forEach((s) => cite(file, `bonds[${i}]`, s)));
    e.origin?.sources.forEach((s) => cite(file, 'origin', s));
    e.battle?.formations.forEach((f, i) => f.sources.forEach((s) => cite(file, `battle.formations[${i}]`, s)));
    const attestedIn = new Set<string>();
    e.attested?.forEach((a, i) => {
      checkSource(file, `attested[${i}]`, a.source, a.locator);
      checkTelling(file, `attested[${i}]`, a.telling);
      const key = `${a.telling} ${a.source} ${a.locator ?? ''}`;
      if (attestedIn.has(key)) errors.push({ file, message: `attested[${i}]: ${a.telling} at ${a.source}${a.locator ? `, ${a.locator}` : ''} is listed twice` });
      attestedIn.add(key);
    });
    for (const r of e.relations) {
      if (!entities.has(r.target)) errors.push({ file, message: `relation ${r.kind} -> unknown entity ${unknownEntity(r.target)}` });
      else {
        const list = inbound.get(r.target) ?? [];
        list.push({ from: e.id, kind: r.kind });
        inbound.set(r.target, list);
      }
    }
  }

  const articlesByEntity = new Map<string, T[]>();
  for (const a of articles) {
    const file = a.file;
    a.datings.forEach((d, i) => d.sources.forEach((s) => cite(file, `datings[${i}]`, s)));
    a.inlineCitations.forEach((c) => checkSource(file, 'body', c.id, c.locator));
    for (const id of a.entities) {
      if (!entities.has(id)) errors.push({ file, message: `unknown entity ${unknownEntity(id)}` });
      const list = articlesByEntity.get(id) ?? [];
      list.push(a);
      articlesByEntity.set(id, list);
    }
  }

  // Internal links in article bodies must reach a live entity, an article, a category index or a published debate.
  // Checked only where the bodies are present: a re-imported archive carries article metadata without them.
  const articlePaths = new Set([...CATEGORIES.map((c) => `/${c}`), ...articles.map((a) => `/${a.category}/${a.slug}`)]);
  const publishedDebatePaths = new Set(records.debates.filter((d) => d.published).map((d) => `/debates/${d.slug}`));
  for (const a of articles) {
    const body = (a as { body?: unknown }).body;
    for (const href of typeof body === 'string' ? internalLinks(body) : []) {
      const m = /^\/archive\/([a-z]+)\/([a-z0-9-]+)$/.exec(href);
      if (m) {
        const id = `${m[1]}.${m[2]}`;
        if (!entities.has(id)) errors.push({ file: a.file, message: `link ${href} -> unknown entity ${unknownEntity(id)}` });
      } else if (href.startsWith('/debates/') && !publishedDebatePaths.has(href)) {
        errors.push({ file: a.file, message: `link ${href} does not reach a published debate; a draft debate is never linked` });
      } else if (href.startsWith('/archive/') || ((CATEGORIES as readonly string[]).includes(href.split('/')[1]) && !articlePaths.has(href))) {
        errors.push({ file: a.file, message: `link ${href} does not reach an entity or article` });
      }
    }
  }

  for (const { file, data } of records.corrections) {
    data.sources.forEach((s) => cite(file, data.target, s));
  }

  const debates = records.debates;
  const learningPaths = records.learningPaths;
  const articleKeys = new Set(articles.map((a) => `${a.category}/${a.slug}`));
  for (const d of debates) {
    d.commonGround.forEach((ev, j) => ev.sources.forEach((s) => cite(d.file, `commonGround[${j}]`, s)));
    d.positions.forEach((p, i) => {
      p.evidence.forEach((ev, j) => ev.sources.forEach((s) => cite(d.file, `positions[${i}].evidence[${j}]`, s)));
      p.proponents.forEach((pr, j) => pr.work && cite(d.file, `positions[${i}].proponents[${j}].work`, pr.work));
    });
    for (const id of d.relatedEntities) if (!entities.has(id)) errors.push({ file: d.file, message: `relatedEntities: unknown entity ${id}` });
    for (const ref of d.relatedArticles) if (!articleKeys.has(ref)) errors.push({ file: d.file, message: `relatedArticles: unknown article ${ref}` });
  }
  for (const lp of learningPaths) {
    lp.steps.forEach((st, i) => {
      if (st.article && !articleKeys.has(st.article)) errors.push({ file: lp.file, message: `steps[${i}]: unknown article ${st.article}` });
      if (!st.entity) return;
      const e = entities.get(st.entity);
      if (!e) errors.push({ file: lp.file, message: `steps[${i}]: unknown entity ${st.entity}` });
      else if (lp.level !== 'adult' && !e.summaries?.[lp.level]) {
        errors.push({ file: lp.file, message: `steps[${i}]: ${st.entity} has no ${lp.level} summary; every entity on a ${lp.level} path needs one` });
      }
    });
    lp.quiz.forEach((q, i) => q.sources.forEach((s) => cite(lp.file, `quiz[${i}] (${q.id})`, s)));
  }

  for (const [id, telling] of tellings) {
    if (telling.text && !entities.has(telling.text)) errors.push({ file: tellingFile.get(id)!, message: `telling ${id}: text: unknown entity ${unknownEntity(telling.text)}` });
    else if (telling.text && entities.get(telling.text)!.type !== 'text') errors.push({ file: tellingFile.get(id)!, message: `telling ${id}: text: ${telling.text} is not a text entity` });
  }

  const lineages = records.lineages ?? [];
  const lineageFile = new Map(lineages.map((l) => [l.id, l.file]));
  // The registries of corpora, houses and dating profiles, each over every content root.
  /** The file of each record a corpus rule can be filed against: entities and registry rows. */
  const ruleFile = new Map<string, string>(entityFile);
  for (const [id, file] of tellingFile) ruleFile.set(registryKey('telling', id), file);
  const register = <T extends { id: string }>(rows: ContentRecord<T>[] | undefined, registry: 'corpus' | 'house' | 'dating-profile', noun: string) => {
    const into = new Map<string, T>();
    for (const { file, data } of rows ?? []) {
      if (into.has(data.id)) reportConflict(file, ruleFile.get(registryKey(registry, data.id))!, `duplicate ${noun} id ${data.id}`);
      else {
        into.set(data.id, data);
        ruleFile.set(registryKey(registry, data.id), file);
      }
    }
    return into;
  };
  const corpora = register(records.corpora, 'corpus', 'corpus');
  const houses = register(records.houses, 'house', 'house');
  const datingProfiles = register(records.datingProfiles, 'dating-profile', 'dating profile');
  for (const p of datingProfiles.values()) {
    for (const r of p.reckonings) r.sources.forEach((s) => cite(ruleFile.get(registryKey('dating-profile', p.id))!, `dating profile ${p.id}: reckoning ${r.id}`, s));
  }

  for (const l of lineages) {
    cite(l.file, 'source', l.source);
    l.sharedBonds?.forEach((b, i) => b.sources?.forEach((s) => cite(l.file, `sharedBonds[${i}]`, s)));
    // A member's own locator is a place in the lineage's source.
    l.members.forEach((m, i) => {
      if (m.locator !== undefined) checkSource(l.file, `members[${i}]`, l.source.id, m.locator);
    });
  }
  for (const p of checkLineages(lineages, entities, tellingIds, new Set(houses.keys()))) errors.push({ file: lineageFile.get(p.id) ?? p.id, message: p.message });

  const clusterRows = records.clusters ?? [];
  const clusters = clusterRows.map(({ data }) => data);
  const clusterFile = clusterRows[0]?.file ?? 'content/clusters.yaml';
  const clusterCheck = checkClusters(clusters, entities.values());
  for (const message of clusterCheck.errors) errors.push({ file: clusterFile, message });
  for (const { file, data } of clusterRows) ruleFile.set(registryKey('cluster', data.id), file);

  const ordersOfBattle = new Map<string, OrderOfBattle>();
  for (const { file, data } of records.ordersOfBattle ?? []) {
    const key = registryKey('order-of-battle', data.war);
    if (ordersOfBattle.has(data.war)) reportConflict(file, ruleFile.get(key)!, `duplicate order of battle of ${data.war}; a war has one`);
    else {
      ordersOfBattle.set(data.war, data);
      ruleFile.set(key, file);
    }
    for (const { where, telling, sources } of orderStatements(data)) {
      checkTelling(file, `${data.war}: ${where}`, telling);
      for (const s of sources) cite(file, `${data.war}: ${where}`, s);
    }
  }

  const registries = { corpora, tellings, houses, datingProfiles, clusters };
  const names = checkNames(entities.values());
  const orders = checkOrdersOfBattle(ordersOfBattle, entities, unknownEntity);
  const filed = (problems: RuleProblem[]) => problems.map((p) => ({ file: ruleFile.get(p.key) ?? p.key, message: p.message }));
  errors.push(...filed([...checkRegistries(registries, entities), ...checkCorpusEntities(entities, registries, unknownEntity), ...orders.errors, ...names.errors]));

  const relations = checkRelations(entities.values());
  const warnings = [...relations.warnings, ...bondProblems.filter((b) => b.warning)].map((w) => ({ file: entityFile.get(w.id) ?? w.id, message: w.message })).concat(clusterCheck.warnings.map((message) => ({ file: clusterFile, message })));
  warnings.push(...filed([...names.warnings, ...orders.warnings]));
  for (const id of unusedShapes) warnings.push({ file: shapeFile.get(id)!, message: `no source names locator shape ${id} (locatorShape: ${id}), so nothing is checked against it` });
  const translations = assembleTranslations(records.translations ?? [], { entities, sources, articles, learningPaths, ordersOfBattle, lineages, houses, tellings, clusters }, errors, warnings);

  return { entities, sources, articles, corrections, debates, learningPaths, tellings, lineages, clusters, corpora, houses, datingProfiles, ordersOfBattle, articlesByEntity, inbound, aliases, sourceAliases, translations, errors, warnings, relationStats: relations.stats };
}

/* ---------- Debates and learning paths ---------- */

/** Reads <root>/<dir>/<slug>.yaml for every root, validates each file and checks that its id is <prefix>.<slug>. */
function loadTyped<T extends { id: string }>(roots: string[], dir: string, prefix: string, parse: (raw: unknown) => z.ZodSafeParseResult<T>, errors: ContentProblem[], strays: string[]) {
  const out: (T & { slug: string; file: string })[] = [];
  const seen = new Set<string>();
  for (const file of roots.flatMap((r) => walk(path.join(r, dir), '.yaml', strays))) {
    const relFile = rel(file);
    if (path.basename(path.dirname(file)) !== dir) {
      errors.push({ file: relFile, message: `${dir} files must sit directly in content/${dir}/` });
      continue;
    }
    const raw = readYaml(file, errors);
    if (raw === undefined) continue;
    // Debate positions and learning path focus carry optional ranges; the same rule as entity datings applies.
    for (const m of rawNegativeYears((raw as { positions?: unknown } | null)?.positions)) errors.push({ file: relFile, message: m.replace(/^datings/, 'positions') });
    const focus = (raw as { focus?: unknown } | null)?.focus;
    if (focus) for (const m of rawNegativeYears([{ range: focus }])) errors.push({ file: relFile, message: m.replace(/^datings\[0\]\.range/, 'focus') });
    const parsed = parse(raw);
    if (!parsed.success) {
      for (const m of formatZod(parsed.error)) errors.push({ file: relFile, message: m });
      continue;
    }
    const slugName = path.basename(file, '.yaml');
    const expected = `${prefix}.${slugName}`;
    if (parsed.data.id !== expected) errors.push({ file: relFile, message: `id ${parsed.data.id} must match filename (${expected})` });
    if (seen.has(parsed.data.id)) {
      errors.push({ file: relFile, message: `duplicate id ${parsed.data.id}` });
      continue;
    }
    seen.add(parsed.data.id);
    out.push({ ...parsed.data, slug: slugName, file: relFile });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Reads <root>/<name> for every root: a registry file holding a list of rows. Rows are validated one by one, so a bad
 * row is reported with its position and the others still load.
 */
function loadRegistry<T>(roots: string[], name: string, parse: (raw: unknown) => z.ZodSafeParseResult<T>, errors: ContentProblem[]): ContentRecord<T>[] {
  const out: ContentRecord<T>[] = [];
  for (const file of roots.map((r) => path.join(r, name)).filter((f) => fs.existsSync(f))) {
    const raw = readYaml(file, errors);
    if (raw === undefined || raw === null) continue;
    if (!Array.isArray(raw)) {
      errors.push({ file: rel(file), message: `${name} must be a list` });
      continue;
    }
    raw.forEach((row, i) => {
      const parsed = parse(row);
      if (parsed.success) out.push({ file: rel(file), data: parsed.data });
      else for (const m of formatZod(parsed.error)) errors.push({ file: rel(file), message: `[${i}] ${m}` });
    });
  }
  return out;
}

/**
 * Replaces the dating line `{ profile, phase }` of an authored entity with the datings that phase of the profile
 * stands for, in place, and records which profile and phase they came from (`datingProfile`). An entity names one
 * profile line at most. Returns the problems instead when the line cannot be expanded; the entity is then not
 * loaded, since its datings are unknown.
 */
export function expandProfileLines(authored: unknown, profiles: ReadonlyMap<string, DatingProfile>): { raw: unknown; datingIndex?: number[] } | { problems: string[] } {
  if (typeof authored !== 'object' || authored === null || Array.isArray(authored)) return { raw: authored };
  const entity = authored as { datings?: unknown; datingProfile?: unknown };
  if (entity.datingProfile !== undefined) {
    return { problems: ['datingProfile is written by the loader; among the datings write the line { profile: <id>, phase: <id> } instead'] };
  }
  if (!Array.isArray(entity.datings) || !entity.datings.some(isProfileLine)) return { raw: authored };
  const lines = entity.datings.filter(isProfileLine);
  if (lines.length > 1) return { problems: [`datings: ${lines.length} dating profile lines; an entity takes its traditional datings from one profile and one phase`] };
  const index = entity.datings.findIndex(isProfileLine);
  const line = DatingProfileLineSchema.safeParse(lines[0]);
  if (!line.success) return { problems: formatZod(line.error).map((m) => `datings[${index}]: ${m}`) };
  const profile = profiles.get(line.data.profile);
  if (!profile) return { problems: [`datings[${index}]: unknown dating profile ${line.data.profile}; profiles are registered in content/dating-profiles.yaml`] };
  const datings = expandDatingProfile(profile, line.data.phase);
  if (!datings) return { problems: [`datings[${index}]: dating profile ${profile.id} has no phase ${line.data.phase}; its phases are ${profile.phases.map((p) => p.id).join(', ')}`] };
  return {
    raw: { ...entity, datings: entity.datings.flatMap((d) => (isProfileLine(d) ? datings : [d])), datingProfile: line.data },
    datingIndex: entity.datings.flatMap((d, i) => (isProfileLine(d) ? datings.map(() => i) : [i])),
  };
}

/** Reads <root>/locator-shapes/<id>.json for every root. */
function loadLocatorShapes(roots: string[], errors: ContentProblem[]): ContentRecord<LocatorShape>[] {
  const out: ContentRecord<LocatorShape>[] = [];
  for (const dir of roots.map((r) => path.join(r, 'locator-shapes')).filter((d) => fs.existsSync(d))) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      const file = path.join(dir, entry.name);
      if (!entry.isFile() || !entry.name.endsWith('.json')) {
        errors.push({ file: rel(file), message: 'unexpected file: locator-shapes holds one <shape-id>.json per edition' });
        continue;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (e) {
        errors.push({ file: rel(file), message: `JSON parse error: ${(e as Error).message}` });
        continue;
      }
      const parsed = LocatorShapeSchema.safeParse(raw);
      if (parsed.success) out.push({ file: rel(file), data: parsed.data });
      else for (const m of formatZod(parsed.error)) errors.push({ file: rel(file), message: m });
    }
  }
  return out;
}

function loadDebates(roots: string[], errors: ContentProblem[], strays: string[]): DebateDoc[] {
  return loadTyped(roots, 'debates', 'debate', (raw) => DebateSchema.safeParse(raw), errors, strays);
}

function loadLearningPaths(roots: string[], errors: ContentProblem[], strays: string[]): LearningPathDoc[] {
  return loadTyped(roots, 'learning', 'learn', (raw) => LearningPathSchema.safeParse(raw), errors, strays);
}

/* ---------- Translations (<root>/i18n/<locale>/...) ---------- */

/**
 * Reads every translation file of every content root and validates its own schema; whether it fits the record
 * it translates is checked in assembleContent. A file's path names its target, so a translation cannot sit
 * under one record's name and replace another's text.
 */
function loadTranslations(roots: string[], errors: ContentProblem[], strays: string[]): TranslationRecord[] {
  const out: TranslationRecord[] = [];
  const zod = (file: string, err: z.ZodError) => {
    for (const m of formatZod(err)) errors.push({ file, message: m });
  };
  for (const dir of roots.map((r) => path.join(r, 'i18n')).filter((d) => fs.existsSync(d))) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const localeDir = path.join(dir, entry.name);
      if (!entry.isDirectory() || !isLocale(entry.name) || entry.name === DEFAULT_LOCALE) {
        errors.push({ file: rel(localeDir), message: `not a translation directory: content/i18n/ holds one directory per language in src/i18n/locales.ts other than ${DEFAULT_LOCALE}` });
        continue;
      }
      const locale: Locale = entry.name;
      const directories: readonly string[] = TRANSLATION_KINDS.filter((kind) => kind !== 'labels');
      const files: readonly string[] = Object.values(LABEL_FILES);
      for (const kind of fs.readdirSync(localeDir, { withFileTypes: true })) {
        if (kind.name.startsWith('.')) continue;
        if (!(kind.isDirectory() ? directories : files).includes(kind.name)) {
          errors.push({ file: rel(path.join(localeDir, kind.name)), message: `unexpected entry; a language directory holds ${[...directories, ...files].join(', ')}` });
        }
      }
      for (const registry of LABEL_REGISTRIES) {
        for (const row of loadRegistry([localeDir], LABEL_FILES[registry], (raw) => LabelTranslationSchema.safeParse(raw), errors)) out.push({ locale, kind: 'labels', registry, ...row });
      }

      for (const file of walk(path.join(localeDir, 'entities'), '.yaml', strays)) {
        const raw = readYaml(file, errors);
        if (raw === undefined) continue;
        const parsed = EntityTranslationSchema.safeParse(raw);
        if (!parsed.success) zod(rel(file), parsed.error);
        else if (parsed.data.id !== `${path.basename(path.dirname(file))}.${path.basename(file, '.yaml')}` || path.dirname(path.dirname(file)) !== path.join(localeDir, 'entities')) {
          errors.push({ file: rel(file), message: `id ${parsed.data.id} must match path (i18n/${locale}/entities/<type>/<slug>.yaml)` });
        } else out.push({ locale, kind: 'entities', file: rel(file), data: parsed.data });
      }

      for (const [sub, prefix, schema, kind] of [
        ['sources', 'src', SourceTranslationSchema, 'sources'],
        ['learning', 'learn', LearningPathTranslationSchema, 'learning'],
        ['orders-of-battle', 'event', OrderOfBattleTranslationSchema, 'orders-of-battle'],
        ['lineages', 'lineage', LineageTranslationSchema, 'lineages'],
      ] as const) {
        for (const file of walk(path.join(localeDir, sub), '.yaml', strays)) {
          const raw = readYaml(file, errors);
          if (raw === undefined) continue;
          const parsed = schema.safeParse(raw);
          if (!parsed.success) zod(rel(file), parsed.error);
          else if (parsed.data.id !== `${prefix}.${path.basename(file, '.yaml')}` || path.dirname(file) !== path.join(localeDir, sub)) {
            errors.push({ file: rel(file), message: `id ${parsed.data.id} must match filename (i18n/${locale}/${sub}/<slug>.yaml)` });
          } else out.push({ locale, kind, file: rel(file), data: parsed.data } as TranslationRecord);
        }
      }

      for (const file of walk(path.join(localeDir, 'articles'), '.md', strays)) {
        const relFile = rel(file);
        const category = path.basename(path.dirname(file));
        if (path.dirname(path.dirname(file)) !== path.join(localeDir, 'articles') || !(CATEGORIES as readonly string[]).includes(category)) {
          errors.push({ file: relFile, message: `article translations sit at i18n/${locale}/articles/<category>/<slug>.md` });
          continue;
        }
        let article: ReturnType<typeof matter>;
        try {
          article = matter(fs.readFileSync(file, 'utf8'));
        } catch (error) {
          errors.push({ file: relFile, message: `cannot read Markdown frontmatter: ${(error as Error).message}` });
          continue;
        }
        const parsed = ArticleTranslationFrontmatterSchema.safeParse(article.data);
        if (!parsed.success) {
          zod(relFile, parsed.error);
          continue;
        }
        const { content } = article;
        for (const h of findHiddenCitations(content)) errors.push({ file: relFile, message: `citation inside a comment or code is invisible to readers: ${h}` });
        const visible = content.replace(/<!--[\s\S]*?-->|```[\s\S]*?```|`[^`\n]*`/g, '');
        for (const m of findMalformedCitations(visible)) errors.push({ file: relFile, message: `malformed citation "${m}"; use [@src.id] or [@src.id, locator]` });
        out.push({
          locale,
          kind: 'articles',
          file: relFile,
          data: { ...parsed.data, ref: `${category}/${path.basename(file, '.md')}`, body: content, inlineCitations: extractCitations(visible), links: internalLinks(content) },
        });
      }
    }
  }
  return out;
}

export function loadContentUncached(): ContentGraph {
  const { records, errors } = readContentRecords();
  return assembleContent(records, errors);
}

let cache: { graph: ContentGraph; watch?: ContentWatch; generation: number } | undefined;

/**
 * Cached loader for use inside Next.js. A page calls it several times per render (metadata, page, header, footer,
 * the Kaalchakra index), and a load reads and validates every content file, seconds at 2,000+ entities.
 * Under `next dev` the cache is rebuilt after any file under a content root or the articles root changes, so
 * content edits show on the next request; it was once rebuilt on every call, which made each dev request
 * re-read the corpus eight or nine times and take tens of seconds.
 */
export function loadContent(): ContentGraph {
  if (process.env.NODE_ENV !== 'development') {
    cache ??= { graph: loadContentUncached(), generation: 0 };
    return cache.graph;
  }
  const watch = watchContent([...contentRoots(), articlesDir()].filter((d): d is string => d !== null));
  if (!watch.healthy || cache?.watch !== watch || cache.generation !== watch.generation) {
    // The load is synchronous, so a change made while it runs is counted after it and triggers the next rebuild.
    cache = { graph: loadContentUncached(), watch, generation: watch.generation };
  }
  return cache.graph;
}

/** Throws with every problem listed when content is invalid. Used by the Next.js build. */
export function loadContentOrThrow(): ContentGraph {
  const g = loadContent();
  if (g.errors.length > 0) {
    const lines = g.errors.slice(0, 50).map((e) => `  ${e.file}: ${e.message}`);
    const more = g.errors.length > 50 ? `\n  ...and ${g.errors.length - 50} more` : '';
    throw new Error(`Content validation failed with ${g.errors.length} problem(s):\n${lines.join('\n')}${more}\nRun npm run content:validate`);
  }
  return g;
}
