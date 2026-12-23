/**
 * The war view's data (war.ts) and the parts of the hub the Mahabharata added (hub-data.ts, hubs.ts), over the
 * fictional Fixture epic of e2e/fixtures/content (__fixtures__/fixture-epic.ts), whose entities list the mahabharata
 * corpus second. The expected days, commanders and deaths are the ones the fixture files write
 * (entities/event/fixture-war-day-01.yaml, and the slain-by bonds of fixture-osha.yaml and fixture-tovan.yaml).
 */

import { describe, expect, it } from 'vitest';
import { publicPages } from '../agents/pages';
import { familyGraph } from '../content/__fixtures__/family';
import { MAIN, VARIANT, epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { kinshipOf } from '../content/kinship';
import type { ContentGraph } from '../content/load';
import { hubData, hubHasContent, hubStory, hubTellings } from './hub-data';
import { MAHABHARATA, RAMAYANA, warHref } from './hubs';
import { corpusWars, dayRuns, gather, leadersByCommand, warDayCount, warHasContent, warriors, type WarDay } from './war';

const DAY = 'event.fixture-war-day-01';
const WAR = 'event.fixture-war';

describe('the war of a corpus', () => {
  const g = epicGraph();
  const kinship = kinshipOf(g);

  it('reads the days of each war from the events with a battle block, and the deaths from the slain-by bonds naming a day', () => {
    const wars = corpusWars(g, kinship, 'mahabharata');
    expect(wars.map((w) => w.id)).toEqual([WAR]);
    const [day] = wars[0].days;
    expect(day).toMatchObject({ id: DAY, day: 1, sides: ['fixture-lunar', 'fixture-rival'], note: 'Both commanders are named before the first charge.' });
    expect(day.commanders).toEqual([
      { side: 'fixture-lunar', person: f('garen') },
      { side: 'fixture-rival', person: f('tovan') },
    ]);
    expect(day.formations.map((x) => [x.side, x.name, x.sources[0].locator])).toEqual([
      ['fixture-lunar', 'Fixture wedge', '1.1.87'],
      ['fixture-rival', 'Fixture crescent', '1.1.88'],
    ]);
    expect(day.deaths.map((d) => [d.victim, d.slayer, d.telling, d.sources[0].locator])).toEqual([
      [f('osha'), f('kesh'), MAIN, '1.1.68'],
      [f('tovan'), f('ivar'), MAIN, '1.1.83'],
    ]);
    // The same war from the corpus the fixture lists first: the view is generic over any corpus with battle days.
    expect(corpusWars(g, kinship, 'fixture-epic')).toEqual(wars);
    expect(warDayCount(wars)).toBe(1);
  });

  it('gives each warrior the days name their sides, their slain and their fate, and assumes no death no day records', () => {
    const [war] = corpusWars(g, kinship, 'mahabharata');
    const fate = Object.fromEntries(war.warriors.map((w) => [w.id, w]));
    expect(war.warriors.map((w) => w.id)).toEqual([f('garen'), f('ivar'), f('kesh'), f('osha'), f('tovan')]);
    expect(fate[f('garen')]).toMatchObject({ sides: ['fixture-lunar'], commanded: [{ day: 1, side: 'fixture-lunar' }], slew: [], fell: [] });
    expect(fate[f('tovan')]).toMatchObject({ sides: ['fixture-rival'], fell: [{ day: 1, slayer: f('ivar'), telling: MAIN }] });
    expect(fate[f('ivar')]).toMatchObject({ sides: [], slew: [{ day: 1, victim: f('tovan'), telling: MAIN }], fell: [] });
    // A death a sage only foretells (Fixture Arv, slain-by status foretold) is no death of the war.
    expect(fate[f('arv')]).toBeUndefined();
  });

  it('orders days by their number and groups them by the war they are part of', () => {
    const day = g.entities.get(DAY)!;
    const later = { ...day, id: 'event.fixture-war-day-02', battle: { ...day.battle!, day: 2 } };
    const loose = { ...day, id: 'event.fixture-skirmish', relations: [], battle: { ...day.battle!, day: 1 } };
    const more: ContentGraph = { ...g, entities: new Map([...g.entities, [later.id, later], [loose.id, loose]]) };
    const wars = corpusWars(more, kinship, 'mahabharata');
    expect(wars.map((w) => [w.id, w.days.map((d) => d.id)])).toEqual([
      [WAR, [DAY, 'event.fixture-war-day-02']],
      [undefined, ['event.fixture-skirmish']],
    ]);
    // The deaths name day 1, so the second day has none.
    expect(wars[0].days[1].deaths).toEqual([]);
  });

  it('is empty for a corpus with no battle days', () => {
    expect(corpusWars(familyGraph(), kinshipOf(familyGraph()), 'ramayana')).toEqual([]);
    expect(warriors([])).toEqual([]);
  });
});

describe('a war with an order of battle', () => {
  const g = epicGraph();
  const kinship = kinshipOf(g);
  const without = (test: (id: string) => boolean): ContentGraph => ({ ...g, entities: new Map([...g.entities].filter(([id]) => !test(id))) });

  it('carries it, and is shown, indexed and linked before its first day is entered', () => {
    expect(corpusWars(g, kinship, 'mahabharata')[0].order).toBe(g.ordersOfBattle.get(WAR));
    const early = without((id) => id === DAY);
    const [war] = corpusWars(early, kinship, 'mahabharata');
    expect(war).toMatchObject({ id: WAR, days: [], warriors: [] });
    expect(war.order).toBeDefined();
    expect(warHasContent([war])).toBe(true);
    expect(publicPages(early).map((p) => p.path)).toContain(warHref(MAHABHARATA));
    // With neither a day nor an order of battle there is no war to show, and the page is out of the sitemap.
    const none: ContentGraph = { ...early, entities: new Map(early.entities), ordersOfBattle: new Map() };
    expect(corpusWars(none, kinship, 'mahabharata')).toEqual([]);
    expect(publicPages(none).map((p) => p.path)).not.toContain(warHref(MAHABHARATA));
  });

  it('is of the corpus of its war only', () => {
    expect(corpusWars(g, kinship, 'ramayana')).toEqual([]);
  });

  it('lists the sides of every day in its own order', () => {
    const day = g.entities.get(DAY)!;
    const turned = { ...day, battle: { ...day.battle!, commanders: [...day.battle!.commanders].reverse(), formations: [] } };
    const sides = (graph: ContentGraph) => corpusWars(graph, kinship, 'mahabharata')[0].days[0].sides;
    const swapped: ContentGraph = { ...g, entities: new Map([...g.entities, [DAY, turned]]) };
    expect(sides(swapped)).toEqual(['fixture-lunar', 'fixture-rival']);
    expect(sides({ ...swapped, ordersOfBattle: new Map() })).toEqual(['fixture-rival', 'fixture-lunar']);
  });

  it('gives a slayer who commands no day the side it lists, and never a second side to one who commands', () => {
    const [war] = corpusWars(g, kinship, 'mahabharata');
    const sides = Object.fromEntries(war.warriors.map((w) => [w.id, w.sides]));
    expect(sides).toEqual({ [f('garen')]: ['fixture-lunar'], [f('kesh')]: ['fixture-lunar'], [f('tovan')]: ['fixture-rival'], [f('ivar')]: [], [f('osha')]: [] });
  });

  it('puts who commands the host first, then the divisions, then the rest', () => {
    const side = g.ordersOfBattle.get(WAR)!.sides[0];
    const { commanders, others } = leadersByCommand({ leaders: [...side.leaders].reverse() });
    expect(commanders.map((l) => l.person)).toEqual([f('garen'), f('kesh')]);
    expect(others.map((l) => l.name?.en)).toEqual(['Fixture Sumar']);
  });
});

describe('a war of many days', () => {
  const day = (n: number, deaths: WarDay['deaths'] = []): WarDay => ({ id: `event.day-${n}`, day: n, commanders: [{ side: 'a', person: 'person.x' }], formations: [], sides: ['a'], deaths });

  it('reads consecutive days as one run', () => {
    expect(dayRuns([])).toEqual([]);
    expect(dayRuns([3, 1, 2, 2, 5, 17, 18])).toEqual([[1, 3], [5, 5], [17, 18]]);
  });

  it('gathers what says the same thing of several people, in order of first appearance', () => {
    expect(gather([1, 4, 3, 6], (n) => String(n % 2))).toEqual([[1, 3], [4, 6]]);
  });

  it('keeps a death the record gives on none of the days apart, with its event when it names one', () => {
    const deathsOf = new Map([
      ['person.x', [{ slayer: 'person.y', telling: MAIN, event: 'event.night-raid' }, { slayer: 'person.z', telling: MAIN, event: 'event.day-2' }]],
      ['person.unnamed', [{ slayer: 'person.y', telling: MAIN }]],
    ]);
    const all = warriors([day(1), day(2, [{ victim: 'person.x', slayer: 'person.z', telling: MAIN, sources: [] }])], undefined, deathsOf);
    expect(all.map((w) => w.id)).toEqual(['person.x', 'person.z']);
    expect(all[0]).toMatchObject({ fell: [{ day: 2, slayer: 'person.z' }], elsewhere: [{ slayer: 'person.y', event: 'event.night-raid' }] });
    expect(all[1].elsewhere).toEqual([]);
  });
});

describe('the Mahabharata hub', () => {
  it('gathers the Fixture epic in the end-to-end build: houses, trees, lineages, the war and its tellings', () => {
    const g = epicGraph();
    const d = hubData(g, MAHABHARATA);
    expect(d.primary).toBe(MAIN);
    expect(d.listedTellings).toEqual([MAIN, VARIANT]);
    expect(d.named.map((h) => h.id)).toEqual(['house.fixture-lunar', 'house.fixture-rival']);
    expect(d.lineages.map((l) => l.id).sort()).toEqual(['lineage.fixture-lunar-prose', 'lineage.fixture-lunar-verse', 'lineage.fixture-rival-sons']);
    expect(warDayCount(d.wars)).toBe(1);
    expect(hubHasContent(d)).toBe(true);
    const paths = publicPages(g).map((x) => x.path);
    expect(paths).toEqual(expect.arrayContaining(['/mahabharata', warHref(MAHABHARATA), '/mahabharata/tree', '/mahabharata/lineages/compare/fixture-lunar']));
    // The Ramayana hub has no war view.
    expect(hubData(g, RAMAYANA).wars).toEqual([]);
  });

  it('is noindex and out of the sitemap while its corpus has nothing to show, and so is its war', () => {
    const g = familyGraph();
    const d = hubData(g, MAHABHARATA);
    expect(hubHasContent(d)).toBe(false);
    expect(publicPages(g).map((x) => x.path).filter((x) => x.startsWith('/mahabharata'))).toEqual([]);
  });

  it('lists the story book by book from the sequence that names its corpus, never a person', () => {
    const g = epicGraph();
    // The fixture's events are ordered in the Fixture epic's own corpus, so the Mahabharata's books are empty.
    expect(hubStory(g, MAHABHARATA).flat()).toEqual([]);
    const inMbh = (id: string, book: number, order: number) => {
      const e = g.entities.get(id)!;
      return [id, { ...e, sequence: { corpus: 'mahabharata', book, order } }] as const;
    };
    const told: ContentGraph = { ...g, entities: new Map([...g.entities, inMbh(DAY, 6, 2), inMbh(WAR, 6, 1), inMbh(f('garen'), 1, 1)]) };
    const story = hubStory(told, MAHABHARATA);
    expect(story).toHaveLength(18);
    expect(story[5]).toEqual([WAR, DAY]);
    expect(story.flat()).not.toContain(f('garen'));
  });

  it('lists the tellings of its texts, but not a telling of another epic told inside one of them', () => {
    const tellings = new Map([
      ['valmiki-ce', { id: 'valmiki-ce', label: 'Valmiki', family: 'valmiki' as const, text: 'text.valmiki-ramayana', editions: ['src.x'] }],
      ['mbh-ramopakhyana', { id: 'mbh-ramopakhyana', label: 'Ramopakhyana', family: 'epic-purana' as const, text: 'text.mahabharata', corpus: 'ramayana', editions: ['src.x'] }],
      ['mbh-ce', { id: 'mbh-ce', label: 'Mahabharata', family: 'critical' as const, text: 'text.mahabharata', editions: ['src.x'] }],
      ['harivamsha-ce', { id: 'harivamsha-ce', label: 'Harivamsha', family: 'epic-supplement' as const, corpus: 'mahabharata', editions: ['src.x'] }],
    ]);
    expect(hubTellings({ tellings }, MAHABHARATA, [])).toEqual(['mbh-ce', 'harivamsha-ce']);
    expect(hubTellings({ tellings }, RAMAYANA, [])).toEqual(['valmiki-ce', 'mbh-ramopakhyana']);
    // A telling the corpus's records cite is listed whatever its text.
    expect(hubTellings({ tellings }, MAHABHARATA, ['valmiki-ce'])).toEqual(['valmiki-ce', 'mbh-ce', 'harivamsha-ce']);
  });
});
