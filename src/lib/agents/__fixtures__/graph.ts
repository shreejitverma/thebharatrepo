/** Small content graphs for the agent-file tests. fixtureGraph: the phase3 fixture (a person, an article, a source, a learning path, one published and one draft debate) plus an event related to the person. */

import path from 'node:path';
import { assembleContent, readContentRecords, type ContentGraph } from '../../content/load';
import { EntitySchema } from '../../content/schema';

export const FIXTURE_DIR = path.join(__dirname, '../../content/__fixtures__/phase3');

export function fixtureGraph(): ContentGraph {
  const { records, errors } = readContentRecords([path.join(FIXTURE_DIR, 'content')], path.join(FIXTURE_DIR, '_content'));
  for (const article of records.articles) article.file = `_content/${article.category}/${article.slug}.md`;
  records.entities.push({
    file: 'content/entities/event/thing.yaml',
    data: EntitySchema.parse({
      id: 'event.thing',
      type: 'event',
      kind: 'event',
      names: { en: 'A thing <happened>' },
      summary: 'A fixture event that points at the fixture person through a relation, with </script> in its text.',
      location: { name: 'Pataliputra', lat: 25.61, lon: 85.14 },
      datings: [{ method: 'documentary', range: { earliest: 1947, latest: 1948, precision: 'day', circa: false }, grade: 'A', sources: [{ id: 'src.doe-2001-a-book', locator: 'p. 7' }] }],
      claims: [{ text: 'The thing happened in public, as the book records.', grade: 'B', sources: ['src.doe-2001-a-book'] }],
      relations: [{ kind: 'related-to', target: 'person.someone', note: 'A fixture relation' }],
      review: { status: 'draft' },
    }),
  });
  const g = assembleContent(records, errors);
  if (g.errors.length) throw new Error(`fixture graph: ${g.errors.map((e) => `${e.file}: ${e.message}`).join('; ')}`);
  return g;
}

export const I18N_FIXTURE_DIR = path.join(__dirname, '../../content/__fixtures__/i18n');

/** The i18n fixture: a person, an article, a source and a learning path, each with a Hindi translation (content/i18n/hi). */
export function i18nFixtureGraph(): ContentGraph {
  const { records, errors } = readContentRecords([path.join(I18N_FIXTURE_DIR, 'content')], path.join(I18N_FIXTURE_DIR, '_content'));
  const g = assembleContent(records, errors);
  if (g.errors.length) throw new Error(`i18n fixture graph: ${g.errors.map((e) => `${e.file}: ${e.message}`).join('; ')}`);
  return g;
}
