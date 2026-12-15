import { describe, expect, it } from 'vitest';
import { RELATED_RECORDS_LIMIT, relatedRecords, type RelatedEntity } from './related-records';
import { loadContentUncached } from './load';

type Method = RelatedEntity['datings'][number]['method'];

function entity(id: string, from: number, to: number, opts: { relations?: string[]; sources?: string[]; method?: Method } = {}): RelatedEntity {
  return {
    id,
    type: id.split('.')[0] as RelatedEntity['type'],
    relations: (opts.relations ?? []).map((target) => ({ kind: 'related-to' as const, target })),
    datings: [{ method: opts.method ?? 'scholarly-consensus', grade: 'B', range: { earliest: from, latest: to, precision: 'year' }, sources: opts.sources ?? [] }] as never,
    claims: [],
    extents: undefined,
    routes: undefined,
  };
}

function graph(list: RelatedEntity[]) {
  const entities = new Map(list.map((e) => [e.id, e]));
  const inbound = new Map<string, { from: string }[]>();
  for (const e of list) for (const r of e.relations) inbound.set(r.target, [...(inbound.get(r.target) ?? []), { from: e.id }]);
  return { entities, inbound };
}

describe('related records', () => {
  const g = graph([
    entity('event.kalinga-war', -262, -261, { relations: ['polity.maurya'], sources: ['src.thapar', 'src.survey'] }),
    entity('polity.maurya', -322, -185),
    entity('person.ashoka', -268, -232, { relations: ['polity.maurya'] }),
    entity('event.third-council', -250, -250, { relations: ['polity.maurya', 'site.pataliputra'] }),
    entity('event.edicts', -262, -230, { sources: ['src.thapar'] }),
    entity('artifact.pillar', -250, -250, { relations: ['site.pataliputra'] }),
    entity('event.mughal', 1526, 1526, { sources: ['src.survey'] }),
    entity('event.gupta', 320, 320),
    entity('event.mauryan-coin', -300, -200),
    entity('cosmology.kali-yuga', -3101, 1000, { method: 'traditional-puranic', sources: ['src.survey'] }),
    entity('site.pataliputra', -490, 500, { relations: ['event.kalinga-war'] }),
    entity('event.harappa', -2600, -1900, { sources: ['src.survey'] }),
  ]);
  const ids = (id: string, limit?: number) => relatedRecords(g.entities, g.inbound, id, limit).map((r) => `${r.id}:${r.reason}`);

  it('ranks a shared polity first, then another shared connection, then shared sources, then same-type records of the period', () => {
    expect(ids('event.kalinga-war')).toEqual([
      // Both connected to the Maurya Empire; the council also shares Pataliputra, a direct connection linked on the page already.
      'event.third-council:polity',
      'person.ashoka:polity',
      'artifact.pillar:connection',
      // Shares the specific source and overlaps; the others share only the survey, nearest in time first. A Puranic
      // reckoning is never near a scholarly dating.
      'event.edicts:sources',
      'event.mughal:sources',
      'event.harappa:sources',
      'cosmology.kali-yuga:sources',
      // Fills up with events of the same period.
      'event.mauryan-coin:period',
    ]);
  });

  it('never lists the record itself or a record it is connected to, and honours the limit', () => {
    const list = relatedRecords(g.entities, g.inbound, 'event.kalinga-war').map((r) => r.id);
    expect(list).not.toContain('event.kalinga-war');
    expect(list).not.toContain('polity.maurya');
    expect(list).not.toContain('site.pataliputra');
    expect(ids('event.kalinga-war', 2)).toEqual(['event.third-council:polity', 'person.ashoka:polity']);
    expect(relatedRecords(g.entities, g.inbound, 'event.no-such-thing')).toEqual([]);
  });

  it('reads relations from both ends', () => {
    // The council declares nothing about Ashoka or the war: both reach it through the Maurya Empire.
    expect(ids('event.third-council').slice(0, 2)).toEqual(['event.kalinga-war:polity', 'person.ashoka:polity']);
    expect(ids('person.ashoka')).toContain('event.third-council:polity');
    expect(ids('artifact.pillar')).toEqual(['event.third-council:connection', 'event.kalinga-war:connection']);
  });

  it('is the same on every call, and gives nearly every real record a full list', () => {
    const real = loadContentUncached();
    const first = [...real.entities.keys()].map((id) => relatedRecords(real.entities, real.inbound, id));
    const again = [...real.entities.keys()].map((id) => relatedRecords(real.entities, real.inbound, id).slice());
    expect(again).toEqual(first);
    for (const [i, id] of [...real.entities.keys()].entries()) {
      expect(first[i].length).toBeLessThanOrEqual(RELATED_RECORDS_LIMIT);
      expect(first[i].map((r) => r.id)).not.toContain(id);
    }
    const full = first.filter((list) => list.length === RELATED_RECORDS_LIMIT).length;
    expect(full / first.length).toBeGreaterThan(0.99);
  });
});
