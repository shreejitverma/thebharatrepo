/** The index behind the MCP search (agent-index.ts): over the fictional Fixture epic, and over the real content. */

import { describe, expect, it } from 'vitest';
import { epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { loadContentUncached } from '../content/load';
import { exactKey } from '../search/normalise';
import { buildAgentIndex } from './agent-index';
import { LINEAGE_NAME_TYPE, createAgentSearch } from './agent-search';

describe('the index of the Fixture epic', () => {
  const graph = epicGraph();
  const index = buildAgentIndex(graph);
  const search = createAgentSearch(index);

  it('has each figure only a lineage names, with the lineage that names it', () => {
    // Fixture Dovan is a name-only member of the prose recitation (fixture-lunar-prose.yaml).
    expect(search.search('Fixture Dovan')[0]).toEqual({
      title: 'Fixture Dovan',
      type: LINEAGE_NAME_TYPE,
      label: 'Name in a lineage',
      summary: 'Named only in a lineage: Fixture Lunar house (test fixture). The archive has no record of this figure. To read the line, call get_lineage with id lineage.fixture-lunar-prose.',
      url: 'https://www.thebharatrepo.com/mahabharata/lineages/fixture-lunar-prose#member-fixture-dovan',
      lineage: 'lineage.fixture-lunar-prose',
    });
    const entities = new Set([...graph.entities.values()].map((e) => exactKey(e.names.en)));
    for (const r of index.records.filter((x) => x.type === LINEAGE_NAME_TYPE)) expect(entities.has(exactKey(r.title)), r.title).toBe(false);
  });

  it('finds everyone who shares a name, each with their qualifier', () => {
    const found = search.search('Fixture Prince').map((r) => [r.url.split('/').pop(), r.qualifier]);
    expect(found).toContainEqual(['fixture-ivar', 'son of Fixture Elin and the sky god']);
    expect(found.map(([slug]) => slug)).toEqual(expect.arrayContaining(['garen', 'kesh', 'ivar'].map((n) => f(n).replace('person.', ''))));
  });
});

describe('the index of the real content', () => {
  const graph = loadContentUncached();
  const index = buildAgentIndex(graph);
  const search = createAgentSearch(index);

  it('names for every figure of a lineage one that get_lineage has and that names the figure', () => {
    const lineages = new Map(graph.lineages.map((l) => [l.id, new Set(l.members.flatMap((m) => ('node' in m ? [m.name.en] : [])))]));
    const figures = index.records.filter((r) => r.type === LINEAGE_NAME_TYPE);
    expect(figures.length).toBeGreaterThan(0);
    for (const r of figures) expect(lineages.get(r.lineage!)?.has(r.title), `${r.title} in ${r.lineage}`).toBe(true);
    expect(new Set(figures.map((r) => r.path)).size).toBe(figures.length);
  });

  it('puts every record that bears a name before the figures only a lineage gives it to', () => {
    const titles = new Set(index.records.filter((r) => r.type === LINEAGE_NAME_TYPE).map((r) => r.title));
    const shared = [...graph.entities.values()].filter((e) => titles.has(e.names.en)).slice(0, 12);
    for (const e of shared) {
      const types = search.search(e.names.en, { limit: 50 }).map((r) => r.type);
      expect(types[0], e.names.en).not.toBe(LINEAGE_NAME_TYPE);
      expect(types, e.names.en).toContain(LINEAGE_NAME_TYPE);
    }
  });
});
