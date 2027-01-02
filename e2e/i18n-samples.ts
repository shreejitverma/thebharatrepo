/**
 * Untranslated records for the English-fallback tests of e2e/i18n.spec.ts, chosen from the build under test.
 *
 * The Hindi translation of the corpus grows wave by wave until every record is translated, so a record named in
 * a test as untranslated stops being so and the test breaks. These helpers pick the subject at test time from
 * the build's open data export (/data/archive.json), whose `translationFiles` list the files of every usable
 * translation: a record without one is shown in the English fallback (docs/i18n.md, Content).
 * The choice is deterministic: the first by id among the records that suit every fallback test.
 *
 * Once every real entity is translated, the entity tests use the e2e fixture entity instead
 * (e2e/fixtures/content/entities/event/e2e-untranslated-fixture.yaml), which no language translates and which
 * only `npm run build:e2e` loads; the export never carries it, so it is named here. The article tests always use
 * the e2e fixture article (e2e/fixtures/content/_content/science/e2e-untranslated-fixture.md), read from the
 * fixture root's own articles by the same build: every real article is already translated, and the fixture's body
 * links the site, so the link check always has something to check.
 */
import { expect, type APIRequestContext } from '@playwright/test';
import { entryText } from './kaalchakra-fixture';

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
  /** The English title, which the fallback page shows as its heading. */
  title: string;
  /** The English page; the Hindi one is under /hi. */
  path: string;
}

interface Archive {
  entities: { id: string; names: { en: string }; datings: unknown[] }[];
  translationFiles: { language: string; file: string }[];
}

export const FIXTURE_ENTITY: EntitySample = {
  id: 'event.e2e-untranslated-fixture',
  name: 'Test fixture: an entry without a translation',
  path: '/archive/event/e2e-untranslated-fixture',
};

/** The never-translated e2e fixture article, the subject of every article fallback test. */
export const FIXTURE_ARTICLE: ArticleSample = {
  ref: 'science/e2e-untranslated-fixture',
  title: 'Test fixture: an article without a translation',
  path: '/science/e2e-untranslated-fixture',
};

const entityPath = (id: string) => `/archive/${id.replace('.', '/')}`;
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Every entity of the open data: in archive.json, or in its files by type when the export is split (src/lib/content/entity-files.ts). */
export async function exportedEntities<T>(request: APIRequestContext): Promise<T[]> {
  const read = async (file: string) => {
    const res = await request.get(`/data/${file}`);
    expect(res.ok(), `/data/${file}`).toBe(true);
    return (await res.json()) as { entities?: T[]; entityFiles?: { file: string }[] };
  };
  const archive = await read('archive.json');
  return archive.entities ?? (await Promise.all((archive.entityFiles ?? []).map(async ({ file }) => (await read(file)).entities ?? []))).flat();
}

/** Ids (or article refs) with a usable Hindi translation, from the translation files archive.json lists. */
async function translatedIntoHindi(request: APIRequestContext, { translationFiles }: Archive): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const { file } of translationFiles.filter((f) => f.language === 'hi')) {
    const res = await request.get(`/data/${file}`);
    expect(res.ok(), `/data/${file}`).toBe(true);
    for (const t of ((await res.json()) as { translations: { id?: string; ref?: string }[] }).translations) ids.add((t.id ?? t.ref)!);
  }
  return ids;
}

/** Read once per worker; a failed read is not kept, so it fails only the test that made it. */
const cache: { archive?: Archive; entity?: EntitySample } = {};

/** The build's open data export. */
async function readArchive(request: APIRequestContext): Promise<Archive> {
  if (!cache.archive) {
    const res = await request.get('/data/archive.json');
    expect(res.ok(), '/data/archive.json').toBe(true);
    const archive = (await res.json()) as Omit<Archive, 'entities'>;
    const entities = await exportedEntities<Archive['entities'][number]>(request);
    cache.archive = { ...archive, entities };
  }
  return cache.archive;
}

/**
 * An entity with no Hindi translation that has datings and a Kaalchakra entry, so it is on the archive list and
 * in the Kaalchakra: the first such entity by id, or the fixture entity once every real entity is translated.
 */
export async function untranslatedEntity(request: APIRequestContext): Promise<EntitySample> {
  if (cache.entity) return cache.entity;
  const archive = await readArchive(request);
  const translated = await translatedIntoHindi(request, archive);
  const candidates = archive.entities.filter((e) => !translated.has(e.id) && e.datings.length > 0).sort((a, b) => byKey(a.id, b.id));
  for (const e of candidates) {
    if (await entryText(request, e.id)) return (cache.entity = { id: e.id, name: e.names.en, path: entityPath(e.id) });
  }
  expect(await entryText(request, FIXTURE_ENTITY.id), 'every real entity is translated and the fixture entity is not in this build: build with `npm run build:e2e`').toBeTruthy();
  return (cache.entity = FIXTURE_ENTITY);
}
