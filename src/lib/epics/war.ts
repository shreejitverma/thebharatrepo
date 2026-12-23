/**
 * The war view of a hub (/<hub>/war): the days of each war of a corpus in order, with who commanded each side, how
 * each side was arrayed and who fell, and the fate of every warrior the days name (docs/mahabharata/design.md,
 * decision 10; STYLE.md section 25).
 *
 * Generic over any corpus: a day is an event of the corpus that carries a `battle` block, its war is the event it is
 * `part-of`, and a death is a narrator's `slain-by` bond (stated or contested, never one a character only asserts and
 * never one denied or foretold) whose `event` names the day. Nothing here is authored for the view: it is read from
 * the records, so a war appears as its days are entered.
 *
 * Pure functions over the content graph and its derived kinship. Ids only; names are filled in when a page renders.
 */

import type { BondCitation, Family } from '../content/kinship';
import type { BattleSide, Entity, Leader, OrderOfBattle } from '../content/schema';
import { inCorpus } from './corpus';

type Battle = NonNullable<Entity['battle']>;

export interface WarDeath {
  /** The person who falls: the author of the slain-by bond. */
  victim: string;
  /** The person the bond names as the slayer. */
  slayer: string;
  telling: string;
  sources: BondCitation[];
  contested?: true;
  note?: string;
}

export interface WarDay {
  /** The event that is the day. */
  id: string;
  day: number;
  commanders: Battle['commanders'];
  formations: Battle['formations'];
  note?: string;
  /** The sides the day names, in the order of battle's order, else as its commanders and formations first name them. */
  sides: string[];
  deaths: WarDeath[];
}

export interface Warrior {
  id: string;
  /** The sides the person commands on any day, in day order; for one who commands none, the sides the order of battle lists them on. */
  sides: string[];
  /** The days the person commands a side. */
  commanded: { day: number; side: string }[];
  /** Whom the person slays, and on which day. */
  slew: { day: number; victim: string; telling: string }[];
  /** The days the person falls, by whose hand, in each telling that says so. Empty when no day records a death. */
  fell: { day: number; slayer: string; telling: string; contested?: true }[];
  /**
   * Deaths the person's own record gives on none of these days: in the night raid after the last day, years later, or in
   * a bond that names no event. Told apart, so a card never says that nobody records the death of one who is slain.
   */
  elsewhere: { slayer: string; telling: string; event?: string; contested?: true }[];
  /** The first day the person is named. */
  first: number;
}

export interface War {
  /** The event the days are part of; undefined for days that name no war. */
  id: string | undefined;
  /** The war's order of battle (content/mahabharata/order-of-battle.yaml), when it has one. */
  order?: OrderOfBattle;
  days: WarDay[];
  /** Everyone the days name as a commander, a slayer or one who falls: by first day, then id. */
  warriors: Warrior[];
}

type Graph = { entities: ReadonlyMap<string, Pick<Entity, 'id' | 'type' | 'corpus' | 'battle' | 'relations' | 'sequence'>>; ordersOfBattle?: ReadonlyMap<string, OrderOfBattle> };

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The war a day belongs to: the event it is part of. */
function warOf(e: Pick<Entity, 'relations'>, g: Graph): string | undefined {
  return e.relations.find((r) => r.kind === 'part-of' && g.entities.get(r.target)?.type === 'event')?.target;
}

/**
 * The wars of a corpus, each with its days in order (by day, then story order, then id). Wars are ordered by their
 * own place in the story, then id; days that name no war come last, as one group. A war with an order of battle is
 * listed even before its first day is entered.
 */
export function corpusWars(g: Graph, kinship: ReadonlyMap<string, Family>, corpus: string): War[] {
  const days = [...g.entities.values()].filter((e) => e.type === 'event' && e.battle && inCorpus(e, corpus));
  const orders = new Map([...(g.ordersOfBattle ?? [])].filter(([id]) => inCorpus(g.entities.get(id) ?? {}, corpus)));
  if (!days.length && !orders.size) return [];

  // Deaths by the day they happen: every narrator's slain-by bond naming a day, from the victim's side.
  const deathsOn = new Map<string, WarDeath[]>();
  const deathsOf = new Map<string, Warrior['elsewhere']>();
  for (const [id, f] of kinship) {
    for (const t of f.ties) {
      if (t.bond !== 'slain-by' || t.direction !== 'outbound') continue;
      deathsOf.set(id, [...(deathsOf.get(id) ?? []), { slayer: t.id, telling: t.telling, ...(t.event ? { event: t.event } : {}), ...(t.contested ? { contested: true } : {}) }]);
      if (!t.event) continue;
      const death: WarDeath = { victim: id, slayer: t.id, telling: t.telling, sources: t.sources, ...(t.contested ? { contested: true } : {}), ...(t.note ? { note: t.note } : {}) };
      deathsOn.set(t.event, [...(deathsOn.get(t.event) ?? []), death]);
    }
  }

  const byWar = new Map<string | undefined, WarDay[]>([...orders.keys()].map((id) => [id, []]));
  for (const e of days) {
    const b = e.battle!;
    const sides = [...new Set([...b.commanders.map((c) => c.side), ...b.formations.map((f) => f.side)])];
    const deaths = (deathsOn.get(e.id) ?? []).sort((x, y) => compare(x.victim, y.victim) || compare(x.slayer, y.slayer) || compare(x.telling, y.telling));
    const day: WarDay = { id: e.id, day: b.day, commanders: b.commanders, formations: b.formations, ...(b.note ? { note: b.note } : {}), sides, deaths };
    const war = warOf(e, g);
    byWar.set(war, [...(byWar.get(war) ?? []), day]);
  }

  const storyOrder = (id: string | undefined) => {
    const s = id ? g.entities.get(id)?.sequence : undefined;
    return s ? s.book * 1e6 + s.order : Infinity;
  };
  const wars = [...byWar].sort(([a], [b]) => (a === undefined ? 1 : 0) - (b === undefined ? 1 : 0) || storyOrder(a) - storyOrder(b) || compare(a ?? '', b ?? ''));
  return wars.map(([id, ds]) => {
    ds.sort((a, b) => a.day - b.day || storyOrder(a.id) - storyOrder(b.id) || compare(a.id, b.id));
    const order = id ? orders.get(id) : undefined;
    // A war with an order of battle lists its sides in that order on every day, so the two stand in the same place throughout.
    const place = new Map(order?.sides.map((s, i) => [s.side, i]));
    if (order) for (const d of ds) d.sides.sort((a, b) => (place.get(a) ?? place.size) - (place.get(b) ?? place.size));
    return { id, ...(order ? { order } : {}), days: ds, warriors: warriors(ds, order, deathsOf) };
  });
}

/**
 * Everyone the days of one war name, with what the days say of them, the side the order of battle lists them on, and
 * the deaths their records give (`deathsOf`, by person) on none of these days.
 */
export function warriors(days: readonly WarDay[], order?: OrderOfBattle, deathsOf?: ReadonlyMap<string, Warrior['elsewhere']>): Warrior[] {
  const out = new Map<string, Warrior>();
  const of = (id: string, day: number) => {
    let w = out.get(id);
    if (!w) out.set(id, (w = { id, sides: [], commanded: [], slew: [], fell: [], elsewhere: [], first: day }));
    w.first = Math.min(w.first, day);
    return w;
  };
  for (const d of days) {
    for (const c of d.commanders) {
      const w = of(c.person, d.day);
      w.commanded.push({ day: d.day, side: c.side });
      if (!w.sides.includes(c.side)) w.sides.push(c.side);
    }
    for (const death of d.deaths) {
      of(death.victim, d.day).fell.push({ day: d.day, slayer: death.slayer, telling: death.telling, ...(death.contested ? { contested: true } : {}) });
      of(death.slayer, d.day).slew.push({ day: d.day, victim: death.victim, telling: death.telling });
    }
  }
  const dayIds = new Set(days.map((d) => d.id));
  for (const w of out.values()) w.elsewhere = (deathsOf?.get(w.id) ?? []).filter((x) => !x.event || !dayIds.has(x.event));
  for (const s of order?.sides ?? []) {
    for (const { person } of s.leaders) {
      const w = person ? out.get(person) : undefined;
      if (w && !w.commanded.length && !w.sides.includes(s.side)) w.sides.push(s.side);
    }
  }
  return [...out.values()].sort((a, b) => a.first - b.first || compare(a.id, b.id));
}

/** Every day of every war of a corpus. */
export function warDayCount(wars: readonly War[]): number {
  return wars.reduce((n, w) => n + w.days.length, 0);
}

/** Whether a war view has anything to show: a day or an order of battle. */
export function warHasContent(wars: readonly War[]): boolean {
  return wars.some((w) => w.days.length > 0 || w.order !== undefined);
}

/** A side's leaders as the view lists them: who commands the host, then the divisions, then everyone else, each in file order. */
export function leadersByCommand(side: Pick<BattleSide, 'leaders'>): { commanders: Leader[]; others: Leader[] } {
  const of = (command: 'host' | 'division') => side.leaders.filter((l) => l.command?.of === command);
  return { commanders: [...of('host'), ...of('division')], others: side.leaders.filter((l) => !l.command) };
}

/** Day numbers as runs of consecutive days, so that ten days of command read as one span: 1, 2, 3, 5 is [1, 3] and [5, 5]. */
export function dayRuns(days: readonly number[]): [from: number, to: number][] {
  const runs: [number, number][] = [];
  for (const d of [...new Set(days)].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && d === last[1] + 1) last[1] = d;
    else runs.push([d, d]);
  }
  return runs;
}

/**
 * Items that say the same thing of different people, gathered under one key in order of first appearance: the several
 * slayers of one warrior on one day in one telling, or everyone one warrior slays on a day.
 */
export function gather<T>(items: readonly T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return [...groups.values()];
}
