/**
 * Untranslated records for the English-fallback tests of e2e/i18n.spec.ts, chosen from the build under test.
 *
 * The Hindi translation of the corpus grows wave by wave until every record is translated, so a record named in
 * a test as untranslated stops being so and the test breaks. These helpers pick the subject at test time from
 * the build's open data export (/data/archive.json), which carries every usable translation under
 * `translations.<code>`: a record without one is shown in the English fallback (docs/i18n.md, Content).
 * The choice is deterministic: the first by id among the records that suit every fallback test (for articles,
 * those whose body links the site come first, so the link check has something to check).
 *
 * Once every real entity is translated, the entity tests use the e2e fixture entity instead
 * (e2e/fixtures/content/entities/event/e2e-untranslated-fixture.yaml), which no language translates and which
 * only `npm run build:e2e` loads; the export never carries it, so it is named here. Articles have no fixture,
 * because articles are read from one directory (ARTICLES_ROOT) with no fixture root: once every article is
 * translated, the article fallback tests skip and say so.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';

export interface EntitySample {
  id: string;
  /** The English name, which the fallback page shows as its heading. */
  name: string;
  /** The English page; the Hindi one is under /hi. */
  path: string;
}

export interface ArticleSample {
  /** "<category>/<slug>", as translations write it. */
  ref: string;
  path: string;
}

interface Archive {
  entities: { id: string; names: { en: string }; datings: unknown[] }[];
  articles: { category: string; slug: string; file: string }[];
  translations: Record<string, { entities: { id: string }[]; articles: { ref: string }[] } | undefined>;
}

export const FIXTURE_ENTITY: EntitySample = {
  id: 'event.e2e-untranslated-fixture',
  name: 'Test fixture: an entry without a translation',
  path: '/archive/event/e2e-untranslated-fixture',
};

/** The reason an article fallback test skips once every article is translated. */
export const NO_UNTRANSLATED_ARTICLE = 'every article has a Hindi translation, and articles have no fixture root (e2e/i18n-samples.ts)';

const entityPath = (id: string) => `/archive/${id.replace('.', '/')}`;
/** A Kaalchakra entry's English text file: the entity is in the Kaalchakra, and so on the archive list. */
const kaalchakraEntry = (id: string) => `/data/kaalchakra/${id}.json`;
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Read once per worker; a failed read is not kept, so it fails only the test that made it. */
const cache: { archive?: Archive; entity?: EntitySample; article?: ArticleSample | null } = {};

/** The build's open data export. */
async function readArchive(request: APIRequestContext): Promise<Archive> {
  if (!cache.archive) {
    const res = await request.get('/data/archive.json');
    expect(res.ok(), '/data/archive.json').toBe(true);
    cache.archive = (await res.json()) as Archive;
  }
  return cache.archive;
}

/**
 * An entity with no Hindi translation that has datings and a Kaalchakra entry, so it is on the archive list and
 * in the Kaalchakra: the first such entity by id, or the fixture entity once every real entity is translated.
 */
export async function untranslatedEntity(request: APIRequestContext): Promise<EntitySample> {
  if (cache.entity) return cache.entity;
  const { entities, translations } = await readArchive(request);
  const translated = new Set((translations.hi?.entities ?? []).map((t) => t.id));
  const candidates = entities.filter((e) => !translated.has(e.id) && e.datings.length > 0).sort((a, b) => byKey(a.id, b.id));
  for (const e of candidates) {
    if ((await request.get(kaalchakraEntry(e.id))).ok()) return (cache.entity = { id: e.id, name: e.names.en, path: entityPath(e.id) });
  }
  expect((await request.get(kaalchakraEntry(FIXTURE_ENTITY.id))).ok(), 'every real entity is translated and the fixture entity is not in this build: build with `npm run build:e2e`').toBe(true);
  return (cache.entity = FIXTURE_ENTITY);
}

/** Whether an article's English body links another page of the site, so the fallback test has links to check. */
function linksTheSite(file: string): boolean {
  return /\]\(\/[^)]/.test(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
}

/**
 * An article with no Hindi translation, preferring one whose body links other pages of the site: the first such
 * article by reference, or null once every article is translated.
 */
export async function untranslatedArticle(request: APIRequestContext): Promise<ArticleSample | null> {
  if (cache.article !== undefined) return cache.article;
  const { articles, translations } = await readArchive(request);
  const translated = new Set((translations.hi?.articles ?? []).map((t) => t.ref));
  const [first] = articles
    .map((a) => ({ ref: `${a.category}/${a.slug}`, file: a.file }))
    .filter((a) => !translated.has(a.ref))
    .map((a) => ({ ...a, links: linksTheSite(a.file) }))
    .sort((a, b) => Number(b.links) - Number(a.links) || byKey(a.ref, b.ref));
  return (cache.article = first ? { ref: first.ref, path: `/${first.ref}` } : null);
}
