/**
 * The order of battle (order-of-battle.ts and OrderOfBattleSchema) over the fictional Fixture epic of
 * e2e/fixtures/content, whose mahabharata/order-of-battle.yaml gives one war two sides, a name-only king, a variant
 * telling's own count and someone who joins neither side.
 */

import { describe, expect, it } from 'vitest';
import { EDITION, MAIN, VARIANT, epicGraph, epicRecords, f } from './__fixtures__/fixture-epic';
import { assembleContent } from './load';
import { checkOrdersOfBattle, orderRows, orderStatements } from './order-of-battle';
import { OrderOfBattleSchema, type OrderOfBattle } from './schema';

const WAR = 'event.fixture-war';
const at = (locator: string) => [{ id: EDITION, locator }];
const leader = { person: f('garen'), telling: MAIN, sources: at('1.1.63') };
const base = {
  war: WAR,
  sides: [
    { side: 'fixture-lunar', name: { en: 'One' }, leaders: [leader] },
    { side: 'fixture-rival', name: { en: 'Two' }, leaders: [{ name: { en: 'Nobody Known' }, telling: MAIN, sources: at('1.1.64') }] },
  ],
};
const issues = (raw: unknown) => {
  const r = OrderOfBattleSchema.safeParse(raw);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};
const withSide = (patch: Record<string, unknown>) => ({ ...base, sides: [{ ...base.sides[0], ...patch }, base.sides[1]] });

describe('the order of battle schema', () => {
  it('accepts sides whose leaders are persons or names only', () => {
    expect(issues(base)).toEqual([]);
  });

  it('needs a person or a name, never both and never neither', () => {
    expect(issues(withSide({ leaders: [{ ...leader, name: { en: 'Garen' } }] }))[0]).toMatch(/sides\.0\.leaders\.0: name either a person/);
    expect(issues(withSide({ leaders: [{ telling: MAIN, sources: at('1.1.1') }] }))[0]).toMatch(/name either a person/);
  });

  it('needs every statement cited with a locator', () => {
    expect(issues(withSide({ leaders: [{ person: f('garen'), telling: MAIN }] }))).toEqual(['sides.0.leaders.0.sources: cite where the telling puts this leader on the side']);
    expect(issues(withSide({ leaders: [{ ...leader, sources: [EDITION] }] }))).not.toEqual([]);
    expect(issues(withSide({ leaders: [{ ...leader, akshauhinis: { count: 1 } }] }))).not.toEqual([]);
    expect(issues(withSide({ strength: [{ telling: MAIN, akshauhinis: 2 }] }))).not.toEqual([]);
    expect(issues(withSide({ leaders: [{ person: f('garen'), telling: MAIN, akshauhinis: { count: 1, sources: at('1.1.1') } }] }))).toEqual([]);
  });

  it('counts akshauhinis in whole numbers from one', () => {
    for (const count of [0, 1.5, -1]) expect(issues(withSide({ leaders: [{ ...leader, akshauhinis: { count, sources: at('1.1.1') } }] }))).not.toEqual([]);
  });

  it('lists a side, a leader and a total once per telling, and nobody both on a side and apart', () => {
    expect(issues({ ...base, sides: [base.sides[0], base.sides[0]] })[0]).toMatch(/side fixture-lunar is listed twice/);
    expect(issues({ ...base, sides: [base.sides[0]] })[0]).toMatch(/at least two sides/);
    expect(issues(withSide({ leaders: [leader, leader] }))[0]).toMatch(/person\.fixture-garen is listed twice on side fixture-lunar/);
    expect(issues(withSide({ leaders: [leader, { ...leader, telling: VARIANT }] }))).toEqual([]);
    const total = { telling: MAIN, akshauhinis: 2, sources: at('1.1.1') };
    expect(issues(withSide({ strength: [total, total] }))[0]).toMatch(/two totals in telling fixture-main/);
    expect(issues({ ...base, apart: [leader] })[0]).toMatch(/is on a side in telling fixture-main/);
    expect(issues({ ...base, apart: [{ ...leader, telling: VARIANT }] })).toEqual([]);
  });
});

describe('the order of battle in the content graph', () => {
  const graphWith = (order: unknown) => assembleContent({ ...epicRecords(), ordersOfBattle: [{ file: 'order.yaml', data: OrderOfBattleSchema.parse(order) }] }, []);
  const said = (order: unknown) => graphWith(order).errors.map((e) => `${e.file}: ${e.message}`);

  it('loads the fixture by its war with no problem', () => {
    const g = epicGraph();
    expect(g.errors).toEqual([]);
    expect([...g.ordersOfBattle.keys()]).toEqual([WAR]);
    const o = g.ordersOfBattle.get(WAR)!;
    expect(orderRows(o).map((r) => r.person ?? r.name!.en)).toEqual([f('garen'), f('kesh'), 'Fixture Sumar', f('tovan'), 'Fixture Orvane', f('hesh')]);
    expect(orderStatements(o)).toHaveLength(10);
  });

  it('rejects an unknown war, person, telling, source and a locator the edition does not have', () => {
    expect(said({ ...base, war: 'event.nowhere' })).toContain('order.yaml: war: unknown entity event.nowhere');
    expect(said(withSide({ leaders: [{ ...leader, person: f('nobody') }] }))).toContain(`order.yaml: ${WAR}: sides[0].leaders[0]: unknown entity ${f('nobody')}`);
    expect(said(withSide({ leaders: [{ ...leader, telling: 'no-such' }] })).join()).toMatch(/sides\[0\]\.leaders\[0\]: unknown telling no-such/);
    expect(said(withSide({ leaders: [{ ...leader, sources: [{ id: 'src.none', locator: '1.1.1' }] }] })).join()).toMatch(/unknown source src\.none/);
    expect(said(withSide({ leaders: [{ ...leader, command: { of: 'host', sources: at('1.1.999') } }] })).join()).toMatch(/sides\[0\]\.leaders\[0\].*1\.1\.999/);
  });

  it('rejects a war of no story corpus, whose order of battle no page would show', () => {
    const records = structuredClone(epicRecords());
    const war = records.entities.find((x) => x.data.id === WAR)!.data;
    Object.assign(war, { corpus: undefined, attested: undefined, sequence: undefined, datingProfile: undefined, datings: [] });
    expect(assembleContent(records, []).errors.map((e) => e.message)).toContain(`war: ${WAR} belongs to no story corpus, so no hub shows its order of battle`);
  });

  it('rejects a second order of battle of one war', () => {
    const data = OrderOfBattleSchema.parse(base);
    const g = assembleContent({ ...epicRecords(), ordersOfBattle: [{ file: 'a.yaml', data }, { file: 'b.yaml', data }] }, []);
    expect(g.errors).toEqual([{ file: 'b.yaml', message: `duplicate order of battle of ${WAR}; a war has one` }]);
  });

  it('rejects a battle day that names a side the order of battle does not', () => {
    const order = { ...base, sides: [{ ...base.sides[0], side: 'fixture-moon' }, base.sides[1]] };
    expect(said(order).join()).toMatch(/battle: side fixture-lunar is not a side of event\.fixture-war; its order of battle names fixture-moon, fixture-rival/);
  });

  it('warns when a name-only leader has a record, and says nothing of a namesake in another corpus', () => {
    const g = epicGraph();
    const order = (en: string): ReadonlyMap<string, OrderOfBattle> => new Map([[WAR, OrderOfBattleSchema.parse(withSide({ leaders: [{ name: { en }, telling: MAIN, sources: at('1.1.1') }] }))]]);
    expect(checkOrdersOfBattle(order('fixture  Garen'), g.entities).warnings.map((w) => w.message)).toEqual([
      `${WAR}: sides[0].leaders[0]: "fixture  Garen" is a name of ${f('garen')}; write person: ${f('garen')} if it is the same figure`,
    ]);
    const garen = g.entities.get(f('garen'))!;
    const elsewhere = new Map([...g.entities, [garen.id, { ...garen, corpus: ['another'] }] as const]);
    expect(checkOrdersOfBattle(order('Fixture Garen'), elsewhere).warnings).toEqual([]);
  });
});
