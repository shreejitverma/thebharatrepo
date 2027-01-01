/** How the lines of a family tree read as text: in the drawing's line names and in the list. */

import { fmt } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';
import type { Parentage } from '@/lib/content/labels';
import { tellersOf } from '@/lib/epics/spoken';
import type { TreeBond, TreeEdge } from '@/lib/epics/tree';
import { saidBy, type tellingLabeller } from '@/lib/epics/view';

/**
 * Which tellings contest the bonds a line draws to one person: 'all' when every bond to them on the line is contested,
 * the ids of the contesting tellings when only some tellings of the line contest it, else null.
 */
export function contestOf(bonds: TreeBond[]): 'all' | string[] | null {
  const contested = bonds.filter((b) => b.contested);
  if (!contested.length) return null;
  return contested.length === bonds.length ? 'all' : [...new Set(contested.map((b) => b.telling))];
}

/** A contest as text: "contested in the telling", or "contested in <telling>" for the tellings that contest it. */
function contestText(contest: 'all' | string[] | null, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string | null {
  if (!contest) return null;
  if (contest === 'all') return i18n.t.labels.bondStatus.contested;
  return fmt(i18n.t.epic.tree.contestedIn, { telling: contest.map((tid) => telling(tid).label).join(', ') });
}

/** The bonds a line draws to one parent, by the parentage they give. */
function bondsByParentage(e: TreeEdge, pid: string): Map<Parentage, TreeBond[]> {
  const out = new Map<Parentage, TreeBond[]>();
  for (const b of e.bonds) {
    if (b.to !== pid) continue;
    const parentage = b.parentage ?? 'birth';
    out.set(parentage, [...(out.get(parentage) ?? []), b]);
  }
  return out;
}

/** How a line holds for one parent on it in one parentage. */
export interface Hold {
  /** "as begetter"; null when it is simply by birth. */
  term: string | null;
  contest: 'all' | string[] | null;
  /** Who gives this parentage, when the line's bonds give the parent more than one: the characters, or for the narrator's bonds the tellings. */
  speakers: string[];
  tellings: string[];
}

/** How a line holds for one parent on it: once, or once for each parentage its bonds give. */
export function parentHolds(e: TreeEdge, pid: string, i18n: PageI18n): Hold[] {
  const groups = [...bondsByParentage(e, pid)];
  const several = groups.length > 1;
  return groups.map(([parentage, bonds]) => ({
    term: several || parentage !== 'birth' ? i18n.t.labels.parentage[parentage] : null,
    contest: contestOf(bonds),
    speakers: several ? tellersOf(bonds) : [],
    tellings: several && !e.spoken ? [...new Set(bonds.map((b) => b.telling))] : [],
  }));
}

/** A parent's name with how the bond holds, when it is not simply by birth and stated: "Fixture Hesh, as begetter". */
function parentName(e: TreeEdge, pid: string, person: (id: string) => { name: string }, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string {
  const holds = parentHolds(e, pid, i18n).map(({ term, contest, speakers, tellings }) =>
    [
      term,
      speakers.length ? saidBy(speakers, person, i18n) : null,
      tellings.length ? fmt(i18n.t.epic.tree.toldIn, { telling: tellings.map((tid) => telling(tid).label).join(', ') }) : null,
      contestText(contest, i18n, telling),
    ]
      .filter(Boolean)
      .join(', '),
  );
  return [person(pid).name, holds.join('; '), tellsText(e, person, i18n, pid)].filter(Boolean).join(', ');
}

/**
 * Who tells a spoken line, as text ("as Lomasha tells it"): for the whole line when its parents have the same tellers,
 * else for one parent at a time (`pid`). Null for a line the narrator states, and for a parent whose tellers give
 * different parentages: each parentage then names its own (parentHolds).
 */
export function tellsText(e: TreeEdge, person: (id: string) => { name: string }, i18n: PageI18n, pid?: string): string | null {
  if (!e.spoken) return null;
  const split = (e.parents ?? []).filter((p) => bondsByParentage(e, p).size > 1);
  if (pid !== undefined && split.includes(pid)) return null;
  const perParent = (e.parents ?? []).map((p) => tellersOf(e.bonds.filter((b) => b.to === p)));
  const same = !split.length && perParent.every((ids) => ids.length === perParent[0].length && ids.every((x) => perParent[0].includes(x)));
  if (same !== (pid === undefined)) return null;
  return saidBy(tellersOf(pid === undefined ? e.bonds : e.bonds.filter((b) => b.to === pid)), person, i18n);
}

/** The accessible name of a line: who it joins, how, who tells it when only a character does and, for a line of another telling, in which telling. */
export function edgeTitle(e: TreeEdge, person: (id: string) => { name: string }, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string {
  const x = i18n.t.epic.tree;
  const said = tellsText(e, person, i18n);
  const told = (said ? `; ${said}` : '') + (e.variant ? `; ${fmt(i18n.t.epic.telling.asToldIn, { telling: e.tellings.map((tid) => telling(tid).label).join(', ') })}` : '');
  if (e.kind === 'marriage') {
    const contest = contestText(contestOf(e.bonds), i18n, telling);
    return `${person(e.spouses![0]).name}, ${fmt(x.married, { name: person(e.spouses![1]).name })}${contest ? `, ${contest}` : ''}${told}`;
  }
  const parents = e.parents!.map((p) => parentName(e, p, person, i18n, telling));
  return `${person(e.child!).name}, ${fmt(x.childOf, { names: parents.join('; ') })}${told}`;
}
