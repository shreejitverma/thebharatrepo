/**
 * schema.org structured data (JSON-LD) for the site's pages: the WebSite with its search, archive records, articles,
 * sources, learning paths and the open data Dataset. Pure functions of the content, rendered by components/JsonLd.
 *
 * Choices:
 * - Every record page is a WebPage (a CreativeWork, so it can carry `citation`, `license` and `temporalCoverage`) whose
 *   `mainEntity` is the record itself, typed by what it is: Person, Event, LandmarksOrHistoricalBuildings for sites,
 *   CreativeWork for texts and artifacts, AdministrativeArea for a polity with a known territory (a place or an
 *   extent) and Organization for one without, and Thing for traditions, concepts and cosmology.
 * - Dates are written as text (`temporalCoverage`, the page's own label such as "c. 268 to 232 BCE"), since schema.org
 *   dates cannot express BCE years or ranges with circa. Only an Event wholly in the Common Era also gets ISO
 *   `startDate` and `endDate` years.
 * - Source identifiers are written only as verified (content/verification.json): a DOI or ISBN always passes the build
 *   gate, a URL only when it is the source's sole identifier.
 * - Languages: a page's data is built from the graph the page renders (getGraph(locale), a LocalizedGraph), so its
 *   text is the page's text. URLs are the page's own language's URLs (/hi/... on a Hindi page). `inLanguage` is the
 *   language the record's text is actually in: the page's language for a translation, English for a record shown in
 *   the English fallback (whose canonical URL is then the English page; see alternates() in src/i18n/server.ts).
 *   Each language edition is its own WebSite node (WEBSITE_ID for English, websiteId(locale) for the others), with its
 *   own search; the Organization is one.
 */

import type { Article, LearningPathDoc } from '../content/load';
import type { LocalizedGraph } from '../content/translations';
import { articleRef } from '../content/translations';
import { citationId, type CitationRef, type Entity, type Source } from '../content/schema';
import { HOUSEHOLD_PARENTAGES, isTraditional } from '../content/labels';
import { rankDatings, summarizeDatings } from '../content/lens';
import { buildReferences, toCitationUse } from '../content/references';
import { entityHref, sourceHref } from '../content/hrefs';
import { learnHref, pathPlacement, resolveSteps } from '../content/learning';
import { placementLabel } from '../content/debates';
import { commonsKey, servedPicture } from '../content/media';
import { sourceIdentifiers, verifiedImage, type VerifiedImage } from '../content/verification';
import { DATA_FILES, DATA_LICENSE_URL, fileDescription, translationFilesDescription, entityFilesOf, translationFilesByLanguage, type DataFile, type Manifest } from '../content/open-data';
import { ENTITY_FILES_DESCRIPTION, parseEntityFileName } from '../content/entity-files';
import { SITE_NAME, SITE_URL } from '../content/site-url';
import { DEFAULT_LOCALE, LOCALES, localePath, type Locale } from '../../i18n/locales';
import { getMessages, timeFormat } from '../../i18n/messages';
import { articleHref } from './pages';
import { OG_HEIGHT, OG_WIDTH, type OgImage } from '../seo/og';
import { familyInTelling, kinshipOf } from '../content/kinship';
import { primaryTellingOf } from '../epics/corpus';

export type JsonLd = { [key: string]: unknown };

const CONTEXT = 'https://schema.org';

/**
 * What the builders read from the graph a page renders: its records, its language and the language of each record's
 * text, and for kinship the tellings and lineages (a graph without them gives no kinship).
 */
type Graph = Pick<LocalizedGraph, 'entities' | 'sources' | 'locale' | 'lang'> & Partial<Pick<LocalizedGraph, 'tellings' | 'lineages'>>;

/** Absolute URL of a language-free site path in a language: /archive in Hindi is https://.../hi/archive. */
export function pageUrl(locale: Locale, path: string): string {
  const local = localePath(locale, path);
  return local === '/' ? `${SITE_URL}/` : `${SITE_URL}${local}`;
}

/** The WebSite node of a language edition, identified by its home page. */
export function websiteId(locale: Locale): string {
  return `${pageUrl(locale, '/')}#website`;
}

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = websiteId(DEFAULT_LOCALE);

const organizationRef = { '@id': ORGANIZATION_ID };

/**
 * The Organization as a reference that also names it: Google reads an `author`, `creator` or `provider` by its own
 * `name` and `url`, and does not resolve an `@id` to a node that is not on the same page (the full node is only on the
 * home page).
 */
const organizationByName = { '@type': 'Organization', '@id': ORGANIZATION_ID, name: SITE_NAME, url: `${SITE_URL}/` };

const organization: JsonLd = {
  '@type': 'Organization',
  '@id': ORGANIZATION_ID,
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/icon.svg`,
  sameAs: ['https://github.com/shreejitverma/thebharatrepo'],
};

/** Drops undefined values, nulls and empty arrays, at any depth, so no property is written without a value. */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map(compact).filter((v) => v !== undefined && v !== null) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const c = compact(v);
      if (c === undefined || c === null || (Array.isArray(c) && c.length === 0)) continue;
      out[k] = c;
    }
    return out as T;
  }
  return value;
}

/**
 * JSON for an inline <script type="application/ld+json">: "<", ">" and "&" are escaped as JSON unicode escapes, so
 * no text in the content (such as "</script>") can end the script element early. JSON.parse reads it back unchanged.
 */
export function jsonLdHtml(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/* ---------- The site ---------- */

/** The site in one language, with that language's search; the site's name and description from its message catalogue. */
export function websiteJsonLd(locale: Locale): JsonLd {
  const { site } = getMessages(locale).common;
  return compact({
    '@context': CONTEXT,
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': websiteId(locale),
        url: pageUrl(locale, '/'),
        name: site.name,
        description: site.description,
        inLanguage: LOCALES[locale].htmlLang,
        license: DATA_LICENSE_URL,
        publisher: organizationRef,
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${pageUrl(locale, '/search')}?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
      organization,
    ],
  });
}

/* ---------- Sources ---------- */

function sourceType(s: Source): string {
  switch (s.type) {
    case 'book':
    case 'translation':
    case 'reference-work':
    case 'primary-text':
      return 'Book';
    case 'book-chapter':
      return 'Chapter';
    case 'journal-article':
      return 'ScholarlyArticle';
    case 'dataset':
      return 'Dataset';
    case 'web':
      return 'WebPage';
    case 'excavation-report':
    case 'government-record':
      return 'Report';
    case 'manuscript':
      return 'Manuscript';
    default:
      return 'CreativeWork';
  }
}

/** A cited work as schema.org describes it, with its verified identifiers. */
export function sourceNode(s: Source, id?: string): JsonLd {
  const ids = sourceIdentifiers(s);
  const verified = (kind: string) => ids.find((i) => i.kind === kind && i.href);
  const doi = verified('DOI');
  const isbn = verified('ISBN');
  const oclc = verified('OCLC');
  const url = verified('URL');
  const type = sourceType(s);
  return compact({
    '@type': type,
    '@id': id,
    name: s.title,
    author: s.authors.map((name) => ({ '@type': 'Person', name })),
    editor: s.editors.map((name) => ({ '@type': 'Person', name })),
    datePublished: s.year !== undefined ? isoYear(s.year) : undefined,
    publisher: s.publisher ? { '@type': 'Organization', name: s.publisher } : undefined,
    isPartOf: s.journal ? { '@type': 'Periodical', name: s.journal } : undefined,
    volumeNumber: s.journal ? undefined : s.volume,
    pagination: s.pages,
    // isbn is a Book property; on other types the ISBN is written as an identifier.
    isbn: isbn && type === 'Book' ? isbn.value : undefined,
    identifier: [
      doi ? { '@type': 'PropertyValue', propertyID: 'DOI', value: doi.value } : undefined,
      isbn && type !== 'Book' ? { '@type': 'PropertyValue', propertyID: 'ISBN', value: isbn.value } : undefined,
      oclc ? { '@type': 'PropertyValue', propertyID: 'OCLC', value: oclc.value } : undefined,
    ],
    sameAs: [doi?.href, oclc?.href],
    url: url?.href,
  });
}

/**
 * The source record page: the work itself, described by this page. A source page is interface text around
 * bibliographic fields that are never translated, so it is a page of its own in every language (its own canonical
 * URL; only the English one may be indexed, src/lib/seo/indexing.ts): the page is in the page's language whatever
 * the language of the work.
 */
export function sourcePageJsonLd(locale: Locale, s: Source): JsonLd {
  const page = pageUrl(locale, sourceHref(s.id));
  return compact({
    '@context': CONTEXT,
    ...sourceNode(s, `${page}#work`),
    mainEntityOfPage: { '@type': 'WebPage', '@id': page, url: page, inLanguage: LOCALES[locale].htmlLang, isPartOf: { '@id': websiteId(locale) } },
  });
}

/** Every source cited by these references, once each, in order of first use. */
function citations(g: Pick<Graph, 'sources'>, refs: Iterable<CitationRef>): JsonLd[] {
  const seen = new Set<string>();
  const out: JsonLd[] = [];
  for (const ref of refs) {
    const id = citationId(ref);
    const s = g.sources.get(id);
    if (!s || seen.has(id)) continue;
    seen.add(id);
    out.push(sourceNode(s));
  }
  return out;
}

/* ---------- Archive records ---------- */

/**
 * The record's identity elsewhere, for `sameAs`: its Wikidata item (verified by the build gate). A Wikipedia article
 * would be added here only if the content recorded one; it records none, so none is guessed from the QID.
 */
export function entitySameAs(e: Pick<Entity, 'wikidata'>): string[] {
  return e.wikidata ? [`https://www.wikidata.org/wiki/${e.wikidata}`] : [];
}

/** A short reference to another archive record (an article's subject, a text's author): its type, name, page and identity. */
function entityRef(g: Graph, e: Entity): JsonLd {
  return { '@type': entitySchemaType(e), name: e.names.en, url: pageUrl(g.locale, entityHref(e.id)), sameAs: entitySameAs(e) };
}

/** The schema.org type of an archive record (see the module comment). */
export function entitySchemaType(e: Pick<Entity, 'type' | 'location' | 'extents'>): string {
  switch (e.type) {
    case 'person':
      return 'Person';
    case 'event':
      return 'Event';
    case 'site':
      return 'LandmarksOrHistoricalBuildings';
    case 'text':
    case 'artifact':
      return 'CreativeWork';
    case 'polity':
      return e.location || e.extents?.length ? 'AdministrativeArea' : 'Organization';
    default:
      return 'Thing';
  }
}

/**
 * A person's parents, children, spouses and siblings as schema.org Person references, from the telling the page
 * shows first only (src/lib/epics/corpus.ts): the default telling for the Ramayana. Only household parentage
 * (HOUSEHOLD_PARENTAGES) is kept; divine, boon, emanation and begetter parentage is left out: schema.org's `parent` is
 * a parent in the plain sense. Other tellings are on the page itself.
 */
function kinJsonLd(g: Graph, e: Entity): JsonLd {
  if (e.type !== 'person' || !g.tellings || !g.lineages) return {};
  const telling = primaryTellingOf({ entities: g.entities, tellings: g.tellings, lineages: g.lineages }, e);
  const all = kinshipOf({ entities: g.entities, tellings: g.tellings, lineages: g.lineages }).get(e.id);
  if (!telling || !all) return {};
  const f = familyInTelling(all, telling);
  const refs = (ids: readonly string[]) =>
    [...new Set(ids)]
      .map((id) => g.entities.get(id))
      .filter((o): o is Entity => o !== undefined && o.type === 'person')
      .map((o) => ({ '@type': 'Person', name: o.names.en, url: pageUrl(g.locale, entityHref(o.id)) }));
  return {
    parent: refs(f.parents.filter((l) => l.parentage && HOUSEHOLD_PARENTAGES.includes(l.parentage)).map((l) => l.id)),
    children: refs(f.children.filter((l) => l.parentage && HOUSEHOLD_PARENTAGES.includes(l.parentage)).map((l) => l.id)),
    spouse: refs(f.spouses.map((l) => l.id)),
    sibling: refs(f.siblings.map((l) => l.id)),
  };
}

function geo(location: NonNullable<Entity['location']>): JsonLd {
  return { '@type': 'GeoCoordinates', latitude: location.lat, longitude: location.lon };
}

/** An ISO year for schema.org dates, only for a Common Era year (schema.org dates cannot express BCE). */
function isoYear(year: number): string | undefined {
  return year >= 1 && year <= 9999 ? String(Math.round(year)).padStart(4, '0') : undefined;
}

/**
 * The picture of a record. From the site's own host it is an ImageObject, with the credit and licence page that image search shows;
 * while it is Wikimedia's own file, its address, as before.
 */
function entityImage(img: VerifiedImage, image: NonNullable<Entity['image']>): string | JsonLd {
  const own = servedPicture(commonsKey(image.commons));
  if (!own) return img.thumb;
  return compact({
    '@type': 'ImageObject',
    contentUrl: own.src,
    width: own.width,
    height: own.height,
    creditText: `${image.credit}, Wikimedia Commons, ${img.license}`,
    // The file's page on Commons states the licence and how to reuse the original.
    license: img.pageUrl,
    acquireLicensePage: img.pageUrl,
  });
}

export function entityJsonLd(g: Graph, e: Entity): JsonLd {
  const page = pageUrl(g.locale, entityHref(e.id));
  const type = entitySchemaType(e);
  const img = e.image ? verifiedImage(e.image.commons) : null;
  const primary = rankDatings(e.datings, (d) => isTraditional(d.method))[0];
  const place = e.location ? { '@type': 'Place', name: e.location.name, geo: geo(e.location) } : undefined;
  const authors = type === 'CreativeWork'
    ? e.relations
        .filter((r) => r.kind === 'authored-by')
        .map((r) => g.entities.get(r.target))
        .filter((a) => a !== undefined)
        .map((a) => entityRef(g, a))
    : [];
  const record = compact({
    '@type': type,
    '@id': `${page}#record`,
    name: e.names.en,
    alternateName: [e.names.iast, e.names.native, ...(e.names.alternates ?? [])].filter((n, i, all) => n && all.indexOf(n) === i),
    description: e.summary,
    url: page,
    sameAs: entitySameAs(e),
    image: img && e.image ? entityImage(img, e.image) : undefined,
    // Places carry their coordinates; an event or a person is located at a place.
    geo: type === 'LandmarksOrHistoricalBuildings' || type === 'AdministrativeArea' ? (e.location ? geo(e.location) : undefined) : undefined,
    location: type === 'Event' ? place : undefined,
    startDate: type === 'Event' && !isTraditional(primary.method) && primary.range.earliest >= 1 ? isoYear(primary.range.earliest) : undefined,
    endDate: type === 'Event' && !isTraditional(primary.method) && primary.range.earliest >= 1 ? isoYear(primary.range.latest) : undefined,
    author: authors,
    ...kinJsonLd(g, e),
  });
  const refs = [...e.datings, ...e.claims, ...(e.extents ?? []), ...(e.routes ?? [])].flatMap((x) => x.sources);
  return compact({
    '@context': CONTEXT,
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': page,
        url: page,
        name: e.names.en,
        description: e.summary,
        inLanguage: g.lang(e.id),
        isPartOf: { '@id': websiteId(g.locale) },
        publisher: organizationByName,
        license: DATA_LICENSE_URL,
        temporalCoverage: summarizeDatings(e.datings, timeFormat(g.locale)),
        mainEntity: { '@id': `${page}#record` },
        breadcrumb: { '@id': breadcrumbId(page) },
        citation: citations(g, refs),
      },
      record,
    ],
  });
}

/* ---------- Articles ---------- */

/**
 * An article. `image` is its Open Graph image (src/lib/seo/og.ts), 1200 x 630: Google recommends an image for an
 * Article, and the archive's articles have no picture of their own.
 */
export function articleJsonLd(g: Graph, a: Article, image?: OgImage): JsonLd {
  const page = pageUrl(g.locale, articleHref(a));
  const refs = buildReferences(a.inlineCitations, a.datings.flatMap((d) => d.sources.map(toCitationUse)));
  return compact({
    '@context': CONTEXT,
    '@type': 'Article',
    '@id': `${page}#article`,
    headline: a.title,
    description: a.summary,
    image: image ? { '@type': 'ImageObject', url: `${SITE_URL}${image.path}`, width: OG_WIDTH, height: OG_HEIGHT, caption: image.alt } : undefined,
    url: page,
    mainEntityOfPage: { '@type': 'WebPage', '@id': page, isPartOf: { '@id': websiteId(g.locale) }, breadcrumb: { '@id': breadcrumbId(page) } },
    datePublished: a.date,
    dateModified: a.updated ?? a.date,
    // Google's Article guidelines recommend an author with a name and a url; the archive's articles are written and
    // reviewed as the archive's, so the author is the Organization.
    author: organizationByName,
    publisher: organizationByName,
    inLanguage: g.lang(articleRef(a)),
    isAccessibleForFree: true,
    license: DATA_LICENSE_URL,
    articleSection: getMessages(g.locale).labels.category[a.category],
    keywords: a.tags,
    temporalCoverage: summarizeDatings(a.datings, timeFormat(g.locale)),
    about: a.entities
      .map((id) => g.entities.get(id))
      .filter((e) => e !== undefined)
      .map((e) => entityRef(g, e)),
    citation: citations(g, refs.map((r) => r.id)),
  });
}

/* ---------- Learning paths ---------- */

export function learningJsonLd(g: Graph & Pick<LocalizedGraph, 'articles'>, p: LearningPathDoc): JsonLd {
  const page = pageUrl(g.locale, learnHref(p));
  const place = pathPlacement(g, p);
  const t = getMessages(g.locale);
  const level = t.labels.readingLevel[p.level];
  return compact({
    '@context': CONTEXT,
    '@type': 'Course',
    '@id': `${page}#course`,
    name: p.title,
    description: p.summary,
    url: page,
    provider: organizationByName,
    inLanguage: g.lang(p.id),
    isAccessibleForFree: true,
    license: DATA_LICENSE_URL,
    educationalLevel: level,
    audience: { '@type': 'EducationalAudience', audienceType: p.audience },
    teaches: p.goals,
    temporalCoverage: place ? placementLabel(place, timeFormat(g.locale)) : undefined,
    syllabusSections: resolveSteps(g, p).map((s) => ({ '@type': 'Syllabus', name: s.title, description: s.step.note, url: pageUrl(g.locale, s.href) })),
    hasPart: p.quiz.length
      ? {
          '@type': 'Quiz',
          name: `${p.title}: ${t.learn.path.quiz}`,
          educationalLevel: level,
          hasPart: p.quiz.map((q) => {
            const correct = q.choices.find((c) => c.correct)!;
            return {
              '@type': 'Question',
              eduQuestionType: 'Multiple choice',
              text: q.question,
              acceptedAnswer: { '@type': 'Answer', text: correct.text, comment: { '@type': 'Comment', text: correct.explanation } },
              suggestedAnswer: q.choices.filter((c) => !c.correct).map((c) => ({ '@type': 'Answer', text: c.text, comment: { '@type': 'Comment', text: c.explanation } })),
              citation: citations(g, q.sources),
            };
          }),
        }
      : undefined,
  });
}

/* ---------- Breadcrumbs ---------- */

/** One step of a breadcrumb trail: its name in the page's language and its language-free site path. */
export interface Crumb {
  name: string;
  path: string;
}

function breadcrumbId(page: string): string {
  return `${page}#breadcrumb`;
}

/**
 * The breadcrumb trail of a page as a BreadcrumbList (Google's breadcrumb rich result): the home page, then each
 * crumb, ending with the page itself; positions count from 1 and every item is an absolute URL in the page's language.
 * The trail is the visible one, with the home page in front and the page at the end.
 */
export function breadcrumbJsonLd(locale: Locale, crumbs: readonly Crumb[]): JsonLd {
  if (!crumbs.length) throw new Error('a breadcrumb trail needs the page itself');
  const trail: Crumb[] = [{ name: getMessages(locale).common.site.name, path: '/' }, ...crumbs];
  return compact({
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId(pageUrl(locale, crumbs[crumbs.length - 1].path)),
    itemListElement: trail.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: pageUrl(locale, c.path) })),
  });
}

/* ---------- Open data ---------- */

const ENCODING: Record<DataFile | 'manifest.json', string> = {
  'archive.json': 'application/json',
  'entities.csv': 'text/csv',
  'datings.csv': 'text/csv',
  'schema.json': 'application/schema+json',
  'manifest.json': 'application/json',
};

/**
 * The open data, described on the /data page of a language. The Dataset is one, whatever the page's language: its
 * description is English like its records, and `inLanguage` lists English and every language the translation files are in.
 */
export function datasetJsonLd(
  manifest: Manifest,
  { sizes = {}, locale = DEFAULT_LOCALE, languages = [DEFAULT_LOCALE] }: { sizes?: Partial<Record<string, number>>; locale?: Locale; languages?: readonly Locale[] } = {},
): JsonLd {
  const file = (name: string, label: string, description: string, encodingFormat: string) => ({
    '@type': 'DataDownload',
    name: `${label} (${name})`,
    description,
    encodingFormat,
    contentUrl: `${SITE_URL}/data/${name}`,
    contentSize: sizes[name] !== undefined ? `${sizes[name]} bytes` : undefined,
  });
  return compact({
    '@context': CONTEXT,
    '@type': 'Dataset',
    '@id': `${SITE_URL}/data#dataset`,
    name: `${SITE_NAME} open data`,
    description:
      'Every entity (people, events, texts, sites, polities, artifacts, traditions, concepts, cosmology) in The Bharat Repo archive of the history of Bharat, with its datings, evidence grades from A (directly attested) to E (speculative), claims, relations and cited sources, plus the sources, article metadata, corrections, learning paths and published debates.',
    url: pageUrl(locale, '/data'),
    license: DATA_LICENSE_URL,
    isAccessibleForFree: true,
    creator: organizationByName,
    publisher: organizationByName,
    inLanguage: languages.map((l) => LOCALES[l].htmlLang),
    version: String(manifest.schemaVersion),
    dateModified: manifest.contentCommitDate ?? undefined,
    spatialCoverage: { '@type': 'Place', name: 'Indian subcontinent' },
    keywords: ['India', 'Bharat', 'history', 'chronology', 'archaeology', 'Sanatana Dharma', 'evidence grades', 'open data'],
    variableMeasured: ['dating method', 'evidence grade', 'earliest year', 'latest year', 'precision'],
    distribution: [
      ...(Object.keys(DATA_FILES) as DataFile[]).map((name) => file(name, DATA_FILES[name].label, fileDescription(name, manifest), ENCODING[name])),
      ...entityFilesOf(manifest).map((name) => file(name, `Entities, ${parseEntityFileName(name)}`, ENTITY_FILES_DESCRIPTION, 'application/json')),
      ...[...translationFilesByLanguage(manifest)].flatMap(([language, files]) =>
        files.map(({ file: name, records }) => file(name, `Translations, ${LOCALES[language as Locale].htmlLang}, ${records}`, translationFilesDescription(manifest), 'application/json')),
      ),
      file('manifest.json', 'Manifest', 'The schema version, licence, record counts, content date, and the size and SHA-256 checksum of every other file.', ENCODING['manifest.json']),
    ],
  });
}
