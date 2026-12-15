/**
 * How the epic pages name and link the persons of a family or tree (personRef) and the houses of a hub (houseLabel),
 * over the fictional Fixture epic of e2e/fixtures/content (__fixtures__/fixture-epic.ts). The expected names, slugs and
 * labels are the ones the fixture files write (lineages/fixture-rival-sons.yaml, houses.yaml).
 */

import { describe, expect, it } from 'vitest';
import { kinshipOf, nodeRef } from '../content/kinship';
import type { ContentGraph } from '../content/load';
import { localizeGraph } from '../content/translations';
import { HOUSE, familyGraph } from '../content/__fixtures__/family';
import { LUNAR, epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { houseLabel, personRef } from './view';

const CATALOGUE = 'lineage.fixture-rival-sons';
const href = (path: string) => path;

/** The Fixture epic in its own corpus alone, which no hub gathers. */
function outOfEveryHub(): ContentGraph {
  const g = epicGraph();
  return { ...g, entities: new Map([...g.entities].map(([id, e]) => [id, e.corpus ? { ...e, corpus: e.corpus.filter((c) => c !== 'mahabharata') } : e])) };
}

/** The Fixture epic with Fixture Tovan, the one entity of the catalogue, moved into the Ramayana hub's corpus. */
function inRamayanaHub(): ContentGraph {
  const g = epicGraph();
  const tovan = g.entities.get(f('tovan'))!;
  return { ...g, entities: new Map([...g.entities, [tovan.id, { ...tovan, corpus: ['ramayana'] }]]) };
}

describe('personRef', () => {
  it('links an entity to its archive page', () => {
    const g = localizeGraph(epicGraph(), 'en');
    expect(personRef(g, f('ulan'), href)).toMatchObject({ name: 'Fixture Ulan', href: '/archive/person/fixture-ulan' });
  });

  it('names a catalogue member by the name the catalogue gives, and links it nowhere when no hub shows the catalogue', () => {
    // Without the mahabharata corpus the Fixture epic's own corpus has no hub, so its catalogue has no lineage page.
    const g = localizeGraph(outOfEveryHub(), 'en');
    const ref = personRef(g, nodeRef(CATALOGUE, 'fixture-second-son'), href);
    expect(ref.name).toBe('Fixture Second Son');
    expect(ref.href).toBeUndefined();
  });

  it("links a catalogue member to its line on the Mahabharata hub, whose corpus the Fixture epic's entities list second", () => {
    const g = localizeGraph(epicGraph(), 'en');
    expect(personRef(g, nodeRef(CATALOGUE, 'fixture-second-son'), href)).toMatchObject({
      name: 'Fixture Second Son',
      href: '/mahabharata/lineages/fixture-rival-sons#member-fixture-second-son',
    });
  });

  it("links a catalogue member to its line on the lineage's hub page, never to the archive", () => {
    const g = localizeGraph(inRamayanaHub(), 'en');
    expect(personRef(g, nodeRef(CATALOGUE, 'fixture-fourth-son'), href)).toMatchObject({
      name: 'Fixture Fourth Son',
      href: '/ramayana/lineages/fixture-rival-sons#member-fixture-fourth-son',
    });
  });

  it('names and links every child and sibling the kinship derives from a catalogue', () => {
    const g = localizeGraph(inRamayanaHub(), 'en');
    const kinship = kinshipOf(g);
    const ids = [...kinship.get(f('ulan'))!.children, ...kinship.get(f('tovan'))!.siblings].map((l) => l.id);
    const refs = ids.filter((id) => id.startsWith(`${CATALOGUE}#`)).map((id) => personRef(g, id, href));
    expect(refs.map((r) => r.name).sort()).toEqual(['Fixture Fourth Son', 'Fixture Fourth Son', 'Fixture Second Son', 'Fixture Second Son', 'Fixture Third Son', 'Fixture Third Son']);
    for (const r of refs) expect(r.href).toMatch(/^\/ramayana\/lineages\/fixture-rival-sons#member-fixture-/);
  });
});

describe('houseLabel', () => {
  it('names a house by its registry row, an older entity house by its entity, and anything else by its id', () => {
    expect(houseLabel(epicGraph(), LUNAR)).toBe('Fixture Lunar house (test fixture)');
    expect(houseLabel(familyGraph(), HOUSE)).toBe('Test fixture: the first house');
    expect(houseLabel(epicGraph(), 'house.fixture-unknown')).toBe('house.fixture-unknown');
  });
});
