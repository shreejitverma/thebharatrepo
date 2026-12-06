import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { SourceSchema, type Entity, type Source } from '../content/schema';
import type { Manifest } from '../content/open-data';
import {
  ORGANIZATION_ID,
  WEBSITE_ID,
  articleJsonLd,
  compact,
  datasetJsonLd,
  entityJsonLd,
  entitySchemaType,
  jsonLdHtml,
  learningJsonLd,
  sourceNode,
  sourcePageJsonLd,
  websiteJsonLd,
  type JsonLd,
} from './jsonld';
import { fixtureGraph } from './__fixtures__/graph';

const SITE = 'https://www.thebharatrepo.com';

/** A real source, whose identifiers carry real verification results from content/verification.json. */
function realSource(slug: string): Source {
  return SourceSchema.parse(YAML.parse(fs.readFileSync(path.join(process.cwd(), 'content', 'sources', `${slug}.yaml`), 'utf8')));
}

/** No property without a value anywhere: what compact() promises and validators reject. */
function expectNoEmptyValues(value: unknown, at = '$') {
  if (Array.isArray(value)) {
    expect(value.length, at).toBeGreaterThan(0);
    value.forEach((v, i) => expectNoEmptyValues(v, `${at}[${i}]`));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      expect(v, `${at}.${k}`).not.toBeUndefined();
      expect(v, `${at}.${k}`).not.toBeNull();
      expectNoEmptyValues(v, `${at}.${k}`);
    }
  }
}

function graphNode(data: JsonLd, type: string): JsonLd {
  const node = (data['@graph'] as JsonLd[]).find((n) => n['@type'] === type);
  expect(node, type).toBeDefined();
  return node!;
}

describe('JSON-LD', () => {
  const g = fixtureGraph();

  it('describes the site with a search action', () => {
    const data = websiteJsonLd('A description of the site.');
    expectNoEmptyValues(data);
    expect(data['@context']).toBe('https://schema.org');
    const site = graphNode(data, 'WebSite');
    expect(site).toMatchObject({ '@id': WEBSITE_ID, url: `${SITE}/`, name: 'The Bharat Repo', publisher: { '@id': ORGANIZATION_ID } });
    expect(site.potentialAction).toEqual({
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    });
    expect(graphNode(data, 'Organization')).toMatchObject({ '@id': ORGANIZATION_ID, name: 'The Bharat Repo' });
  });

  it('types each archive record by what it is', () => {
    const t = (e: Partial<Entity>) => entitySchemaType(e as Entity);
    expect(t({ type: 'person' })).toBe('Person');
    expect(t({ type: 'event' })).toBe('Event');
    expect(t({ type: 'site' })).toBe('LandmarksOrHistoricalBuildings');
    expect(t({ type: 'text' })).toBe('CreativeWork');
    expect(t({ type: 'artifact' })).toBe('CreativeWork');
    expect(t({ type: 'polity', location: { name: 'Pataliputra', lat: 25.6, lon: 85.1 } })).toBe('AdministrativeArea');
    expect(t({ type: 'polity' })).toBe('Organization');
    for (const type of ['tradition', 'concept', 'cosmology'] as const) expect(t({ type })).toBe('Thing');
  });

  it('describes an entity page as a WebPage about the record, with its citations and licence', () => {
    const data = entityJsonLd(g, g.entities.get('event.thing')!);
    expectNoEmptyValues(data);
    const page = graphNode(data, 'WebPage');
    expect(page).toMatchObject({
      '@id': `${SITE}/archive/event/thing`,
      isPartOf: { '@id': WEBSITE_ID },
      license: 'https://creativecommons.org/licenses/by-sa/4.0/',
      temporalCoverage: '1947 to 1948 CE',
      mainEntity: { '@id': `${SITE}/archive/event/thing#record` },
    });
    expect(page.citation).toEqual([{ '@type': 'Book', name: 'A Book About Things', author: [{ '@type': 'Person', name: 'Jane Doe' }], datePublished: '2001', publisher: { '@type': 'Organization', name: 'Test Press' } }]);
    const event = graphNode(data, 'Event');
    expect(event).toMatchObject({
      '@id': `${SITE}/archive/event/thing#record`,
      name: 'A thing <happened>',
      url: `${SITE}/archive/event/thing`,
      startDate: '1947',
      endDate: '1948',
      location: { '@type': 'Place', name: 'Pataliputra', geo: { '@type': 'GeoCoordinates', latitude: 25.61, longitude: 85.14 } },
    });
    // A BCE dating cannot be written as a schema.org date, so a person keeps it as text only.
    const person = entityJsonLd(g, g.entities.get('person.someone')!);
    expect(graphNode(person, 'Person')).toMatchObject({ name: 'Someone', alternateName: ['Kaścit', 'कश्चित्'] });
    expect(graphNode(person, 'Person').startDate).toBeUndefined();
    expect(graphNode(person, 'WebPage').temporalCoverage).toBe('c. 268 to 233 BCE');
  });

  it('describes an article with its dates, publisher, subjects and citations', () => {
    const data = articleJsonLd(g, g.articles[0]);
    expectNoEmptyValues(data);
    expect(data).toMatchObject({
      '@type': 'Article',
      headline: 'Fixture article',
      url: `${SITE}/history/fixture`,
      datePublished: '2026-01-01',
      dateModified: '2026-01-01',
      author: { '@type': 'Organization', '@id': ORGANIZATION_ID },
      publisher: { '@type': 'Organization', '@id': ORGANIZATION_ID },
      articleSection: 'History',
      isAccessibleForFree: true,
      about: [{ '@type': 'Person', name: 'Someone', url: `${SITE}/archive/person/someone` }],
    });
    expect(data.citation).toHaveLength(1);
  });

  it('describes a source by its type with only verified identifiers', () => {
    const book = sourceNode(realSource('achaya-1994-indian-food'));
    expect(book).toMatchObject({ '@type': 'Book', name: 'Indian Food: A Historical Companion', isbn: '9780195634488', datePublished: '1994' });
    const doiBook = sourceNode(realSource('lahiri-2015-ashoka-ancient-india'));
    expect(doiBook).toMatchObject({ '@type': 'Book', identifier: [{ '@type': 'PropertyValue', propertyID: 'DOI', value: '10.4159/9780674915237' }], sameAs: ['https://doi.org/10.4159/9780674915237'] });
    const article = sourceNode(realSource('abbott-2023-bahu-begam'));
    expect(article).toMatchObject({ '@type': 'ScholarlyArticle', isPartOf: { '@type': 'Periodical', name: 'Modern Asian Studies' }, pagination: '458-486' });
    // The fixture's ISBN has no verification record, so it is not claimed.
    const unverified = sourceNode(g.sources.get('src.doe-2001-a-book')!);
    expect(unverified.isbn).toBeUndefined();
    expect(unverified.identifier).toBeUndefined();
    const page = sourcePageJsonLd(g.sources.get('src.doe-2001-a-book')!);
    expectNoEmptyValues(page);
    expect(page).toMatchObject({ '@context': 'https://schema.org', '@type': 'Book', '@id': `${SITE}/sources/doe-2001-a-book#work`, mainEntityOfPage: { '@id': `${SITE}/sources/doe-2001-a-book` } });
  });

  it('describes a learning path as a Course with its quiz', () => {
    const data = learningJsonLd(g, g.learningPaths[0]);
    expectNoEmptyValues(data);
    expect(data).toMatchObject({
      '@type': 'Course',
      name: 'A fixture path',
      provider: { '@type': 'Organization', '@id': ORGANIZATION_ID },
      educationalLevel: 'Teen',
      teaches: ['Explain how the fixture person is dated.'],
    });
    expect(data.syllabusSections).toHaveLength(2);
    const quiz = data.hasPart as JsonLd;
    expect(quiz['@type']).toBe('Quiz');
    expect((quiz.hasPart as JsonLd[])[0]).toMatchObject({
      '@type': 'Question',
      text: 'How is the fixture person dated?',
      acceptedAnswer: { '@type': 'Answer', text: 'By an inscription' },
      suggestedAnswer: [{ '@type': 'Answer', text: 'By a guess' }],
    });
  });

  it('describes the open data as a Dataset with a download per file and its licence', () => {
    const manifest: Manifest = {
      schemaVersion: 1,
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      contentCommitDate: '2026-12-01T00:00:00.000Z',
      contentCommitDateNote: null,
      counts: { entities: 2, sources: 1, articles: 1, corrections: 0, datings: 2, debates: 1, learningPaths: 1 },
      sha256: { 'archive.json': 'a'.repeat(64), 'entities.csv': 'b'.repeat(64), 'datings.csv': 'c'.repeat(64), 'schema.json': 'd'.repeat(64) },
    };
    const data = datasetJsonLd(manifest, { 'archive.json': 100 });
    expectNoEmptyValues(data);
    expect(data).toMatchObject({ '@type': 'Dataset', url: `${SITE}/data`, license: 'https://creativecommons.org/licenses/by-sa/4.0/', dateModified: '2026-12-01T00:00:00.000Z', isAccessibleForFree: true });
    expect(String(data.description).length).toBeGreaterThanOrEqual(50);
    const downloads = data.distribution as JsonLd[];
    expect(downloads.map((d) => [d.contentUrl, d.encodingFormat])).toEqual([
      [`${SITE}/data/archive.json`, 'application/json'],
      [`${SITE}/data/entities.csv`, 'text/csv'],
      [`${SITE}/data/datings.csv`, 'text/csv'],
      [`${SITE}/data/schema.json`, 'application/schema+json'],
      [`${SITE}/data/manifest.json`, 'application/json'],
    ]);
    expect(downloads[0].contentSize).toBe('100 bytes');
    expect(datasetJsonLd({ ...manifest, contentCommitDate: null, contentCommitDateNote: 'unknown' }).dateModified).toBeUndefined();
  });

  it('serialises safely inside a script element and drops empty values', () => {
    const html = jsonLdHtml(entityJsonLd(g, g.entities.get('event.thing')!));
    expect(html).not.toMatch(/[<>&]/);
    expect(JSON.parse(html)['@graph'][1].name).toBe('A thing <happened>');
    expect(JSON.parse(html)['@graph'][0].description).toContain('</script>');
    expect(compact({ a: undefined, b: [], c: [undefined, 1], d: { e: null }, f: 0, g: '' })).toEqual({ c: [1], d: {}, f: 0, g: '' });
  });
});
