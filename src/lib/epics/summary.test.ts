/**
 * Which hubs the home page and the footer link, what a hub's card counts, and the journeys a hub's route section shows.
 *
 * The counts are the fixture content's own (e2e/fixtures/content): the first fixture family is eleven persons of the
 * ramayana corpus, none of them an episode; the Fixture epic is twenty-six persons and two events of the mahabharata
 * corpus, whose story sequence is of the fixture-epic corpus, so the Mahabharata hub has no episode of it.
 */

import { describe, expect, it } from 'vitest';
import { familyGraph, p } from '../content/__fixtures__/family';
import { epicGraph } from '../content/__fixtures__/fixture-epic';
import type { ContentGraph } from '../content/load';
import type { Entity, Route } from '../content/schema';
import { MAHABHARATA, RAMAYANA } from './hubs';
import { hubJourneys, hubSummary, linkedHubs } from './summary';

/** A graph with more entities: a copy of a fixture person stripped to a record of the given type, corpus and fields. */
function withEntities(g: ContentGraph, extra: (Partial<Entity> & Pick<Entity, 'id' | 'type'>)[]): ContentGraph {
  const base = g.entities.get(p('heir'))!;
  const entities = new Map(g.entities);
  for (const e of extra) entities.set(e.id, { ...base, bonds: undefined, attested: undefined, claims: [], relations: [], sequence: undefined, routes: undefined, ...e } as Entity);
  return { ...g, entities };
}

const route = (kind: Route['kind'], label: string): Route => ({ label, kind, path: [[82.2, 26.8], [80.8, 7.9]], grade: 'D', sources: [{ id: 'src.e2e-fixture-first-recension' }] }) as Route;

describe('linkedHubs', () => {
  it("links a hub whose corpus has entities, counting what its page lists", () => {
    expect(linkedHubs(familyGraph()).map((s) => ({ hub: s.hub.id, records: s.records, characters: s.characters, episodes: s.episodes }))).toEqual([{ hub: 'ramayana', records: 11, characters: 11, episodes: 0 }]);
    expect(linkedHubs(epicGraph()).map((s) => ({ hub: s.hub.id, records: s.records, characters: s.characters, episodes: s.episodes }))).toEqual([{ hub: 'mahabharata', records: 28, characters: 26, episodes: 0 }]);
  });

  it('counts the episodes of the story, and an entity of the corpus outside it only as a record', () => {
    const g = withEntities(familyGraph(), [
      { id: 'event.e2e-fixture-episode-one', type: 'event', corpus: ['ramayana'], sequence: { corpus: 'ramayana', book: 2, order: 1 } },
      { id: 'event.e2e-fixture-episode-two', type: 'event', corpus: ['ramayana'], sequence: { corpus: 'ramayana', book: 5, order: 3 } },
      { id: 'concept.e2e-fixture-unsequenced', type: 'concept', corpus: ['ramayana'] },
    ]);
    expect(hubSummary(g, RAMAYANA)).toMatchObject({ records: 14, characters: 11, episodes: 2 });
  });

  it('leaves out a hub whose corpus has entities but whose page has nothing to show', () => {
    // A concept of the corpus is no episode, character, lineage or telling: /mahabharata stays out of search engines.
    const bare = withEntities(familyGraph(), [{ id: 'concept.e2e-fixture-mahabharata-note', type: 'concept', corpus: ['mahabharata'] }]);
    expect(hubSummary(bare, MAHABHARATA)).toMatchObject({ records: 1, characters: 0, episodes: 0 });
    expect(linkedHubs(bare).map((s) => s.hub.id)).toEqual(['ramayana']);
    const told = withEntities(bare, [{ id: 'event.e2e-fixture-mahabharata-episode', type: 'event', corpus: ['mahabharata'], sequence: { corpus: 'mahabharata', book: 1, order: 1 } }]);
    expect(linkedHubs(told).map((s) => s.hub.id)).toEqual(['ramayana', 'mahabharata']);
  });
});

describe('hubJourneys', () => {
  it('has none while no entity of the corpus carries a journey', () => {
    const g = withEntities(familyGraph(), [{ id: 'event.e2e-fixture-road', type: 'event', corpus: ['ramayana'], routes: [route('trade', 'A road')] }]);
    expect(hubJourneys(g, RAMAYANA)).toEqual([]);
  });

  it("lists the corpus's journeys in story order, then those the story does not place, and no other corpus's", () => {
    const g = withEntities(familyGraph(), [
      { id: 'event.e2e-fixture-return', type: 'event', corpus: ['ramayana'], sequence: { corpus: 'ramayana', book: 6, order: 9 }, routes: [route('journey', 'The return')] },
      { id: 'event.e2e-fixture-exile', type: 'event', corpus: ['ramayana'], sequence: { corpus: 'ramayana', book: 2, order: 35 }, routes: [route('trade', 'A road'), route('journey', 'The exile')] },
      { id: 'event.e2e-fixture-wandering', type: 'event', corpus: ['ramayana'], routes: [route('journey', 'A wandering')] },
      { id: 'event.e2e-fixture-pilgrimage', type: 'event', corpus: ['ramayana'], sequence: { corpus: 'ramayana', book: 1, order: 1 }, routes: [route('pilgrimage', 'A pilgrimage')] },
      { id: 'event.e2e-fixture-other-journey', type: 'event', corpus: ['mahabharata'], routes: [route('journey', 'Elsewhere')] },
    ]);
    expect(hubJourneys(g, RAMAYANA)).toEqual(['event.e2e-fixture-exile', 'event.e2e-fixture-return', 'event.e2e-fixture-wandering']);
    expect(hubJourneys(g, MAHABHARATA)).toEqual(['event.e2e-fixture-other-journey']);
  });
});
