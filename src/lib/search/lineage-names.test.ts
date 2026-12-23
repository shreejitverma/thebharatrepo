/** The search records of name-only lineage members (lineage-names.ts), over the fictional Fixture epic and the real content. */

import { describe, expect, it } from 'vitest';
import { epicGraph } from '../content/__fixtures__/fixture-epic';
import { loadContentUncached } from '../content/load';
import { localizeGraph } from '../content/translations';
import { FACET_OPTIONS } from './facets';
import { LINEAGE_NAME_KIND, lineageNameRecords } from './lineage-names';
import { exactHash, exactKey, lookupValues } from './normalise';
import { HOUSE_FILTER } from './pagefind';

describe('search records of name-only lineage members', () => {
  const g = epicGraph();
  const nodes = g.lineages.flatMap((l) => l.members.flatMap((m) => ('node' in m ? [{ house: l.house, name: m.name.en }] : [])));

  it('has one record for each name of each house, and none for a member with a record of its own', () => {
    const records = lineageNameRecords(localizeGraph(g, 'en'));
    expect(nodes.length).toBeGreaterThan(0);
    expect(records).toHaveLength(new Set(nodes.map((n) => `${n.house} ${exactKey(n.name)}`)).size);
    const entities = new Set([...g.entities.values()].map((e) => e.names.en));
    expect(records.filter((r) => entities.has(r.meta.title))).toEqual([]);
    expect(new Set(records.map((r) => r.url)).size).toBe(records.length);
  });

  it('opens the line on the lineage page, and names the house', () => {
    const l = g.lineages.find((x) => x.members.some((m) => 'node' in m))!;
    const m = l.members.find((x) => 'node' in x) as { node: string; name: { en: string } };
    const url = `/mahabharata/lineages/${l.id.replace('lineage.', '')}#member-${m.node}`;
    const en = lineageNameRecords(localizeGraph(g, 'en')).find((r) => r.url === url)!;
    expect(en.meta).toEqual({ title: m.name.en, kind: LINEAGE_NAME_KIND });
    expect(en.filters[HOUSE_FILTER]).toEqual([g.houses.get(l.house)!.label]);
    expect(lineageNameRecords(localizeGraph(g, 'hi')).map((r) => r.url)).toContain(`/hi${url}`);
  });

  it('is searched by its names alone: neither its text nor its metadata, which Pagefind also matches, names the house', () => {
    for (const r of lineageNameRecords(localizeGraph(g, 'en'))) {
      expect(r.content.startsWith(r.meta.title)).toBe(true);
      expect([r.content, ...Object.values(r.meta)].join(' ')).not.toMatch(/house|telling/i);
    }
  });

  it('is found by its exact name after every record that bears it: its values carry a mark of their own', () => {
    for (const r of lineageNameRecords(localizeGraph(g, 'en'))) {
      const [title, alias, shared, nameOnly] = lookupValues(exactHash(exactKey(r.meta.title)));
      expect(r.filters.exact).toContain(nameOnly);
      for (const other of [title, alias, shared]) expect(r.filters.exact).not.toContain(other);
    }
    expect(FACET_OPTIONS.kind.map((o) => o.value)).toContain(LINEAGE_NAME_KIND);
  });

  it('is one record for a name several lineages of one house give', () => {
    const real = localizeGraph(loadContentUncached(), 'en');
    const records = lineageNameRecords(real);
    expect(new Set(records.map((r) => r.url)).size).toBe(records.length);
    expect(records.length).toBeLessThan(real.lineages.flatMap((l) => l.members.filter((m) => 'node' in m)).length);
    // A hash collision between two names would pin the wrong one; the build checks it against the pages' names too.
    const keys = [...new Set(records.flatMap((r) => r.keys))];
    expect(new Set(keys.map(exactHash)).size).toBe(keys.length);
  });
});
