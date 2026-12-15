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
import type { Entity } from '../content/schema';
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
  /** The sides the day names, in the order its commanders and formations first name them. */
  sides: string[];
  deaths: WarDeath[];
}

export interface Warrior {
  id: string;
  /** The sides the person commands on any day, in day order. */
  sides: string[];
  /** The days the person commands a side. */
  commanded: { day: number; side: string }[];
  /** Whom the person slays, and on which day. */
  slew: { day: number; victim: string; telling: string }[];
  /** The days the person falls, by whose hand, in each telling that says so. Empty when no day records a death. */
  fell: { day: number; slayer: string; telling: string; contested?: true }[];
  /** The first day the person is named. */
  first: number;
}

export interface War {
  /** The event the days are part of; undefined for days that name no war. */
  id: string | undefined;
  days: WarDay[];
  /** Everyone the days name as a commander, a slayer or one who falls: by first day, then id. */
  warriors: Warrior[];
}

type Graph = { entities: ReadonlyMap<string, Pick<Entity, 'id' | 'type' | 'corpus' | 'battle' | 'relations' | 'sequence'>> };

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The war a day belongs to: the event it is part of. */
function warOf(e: Pick<Entity, 'relations'>, g: Graph): string | undefined {
  return e.relations.find((r) => r.kind === 'part-of' && g.entities.get(r.target)?.type === 'event')?.target;
}

/**
 * The wars of a corpus, each with its days in order (by day, then story order, then id). Wars are ordered by their
 * own place in the story, then id; days that name no war come last, as one group.
 */
export function corpusWars(g: Graph, kinship: ReadonlyMap<string, Family>, corpus: string): War[] {
  const days = [...g.entities.values()].filter((e) => e.type === 'event' && e.battle && inCorpus(e, corpus));
  if (!days.length) return [];

  // Deaths by the day they happen: every narrator's slain-by bond naming a day, from the victim's side.
  const deathsOn = new Map<string, WarDeath[]>();
  for (const [id, f] of kinship) {
    for (const t of f.ties) {
      if (t.bond !== 'slain-by' || t.direction !== 'outbound' || !t.event) continue;
      const death: WarDeath = { victim: id, slayer: t.id, telling: t.telling, sources: t.sources, ...(t.contested ? { contested: true } : {}), ...(t.note ? { note: t.note } : {}) };
      deathsOn.set(t.event, [...(deathsOn.get(t.event) ?? []), death]);
    }
  }

  const byWar = new Map<string | undefined, WarDay[]>();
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
    return { id, days: ds, warriors: warriors(ds) };
  });
}

/** Everyone the days of one war name, with what the days say of them. */
export function warriors(days: readonly WarDay[]): Warrior[] {
  const out = new Map<string, Warrior>();
  const of = (id: string, day: number) => {
    let w = out.get(id);
    if (!w) out.set(id, (w = { id, sides: [], commanded: [], slew: [], fell: [], first: day }));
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
  return [...out.values()].sort((a, b) => a.first - b.first || compare(a.id, b.id));
}

/** Every day of every war of a corpus. */
export function warDayCount(wars: readonly War[]): number {
  return wars.reduce((n, w) => n + w.days.length, 0);
}
