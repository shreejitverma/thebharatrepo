/**
 * Houses: how the persons of a hub are grouped into family trees.
 *
 * A named house is the house a recitation names (a lineage's `house`, such as polity.ikshvaku-dynasty). Its seeds are
 * the entities its recitations name, each in the first house (by id) that names it; a house none of whose lineages
 * names a person (a catalogue of names alone) has no members and no tree, though its lineages are still the hub's.
 * Every other person of the hub belongs to the house of their household father (HOUSEHOLD_PARENTAGES: birth, legal,
 * adoptive, foster, ritual or unstated, in the corpus's primary telling first, and within a telling a birth or legal
 * father before any other, since a house descends on that line), or failing one with a house, of their household
 * mother. Bonds only a telling of another hub's corpus states (a registry row whose `corpus` another hub
 * gathers) group nobody on this hub, neither into a house nor into a family, though its trees still draw them: the
 * Mahabharata's Daksha, father of Vinata, does not make her of the Lunar line on the Ramayana hub.
 * Divine, boon, emanation and begetter parents make nobody a member of a house: the Ramayana's
 * divine fathers are not of the Ikshvaku line, and a son a god begets on a queen is of her husband's house, his
 * father in law.
 *
 * A house of the registry may name a `root` (content/houses.yaml), the person a younger line begins with, such as the
 * Kuru house of Hastinapura from Shantanu within the Lunar line. The root and every person whose house is traced to
 * the root by the rule above (household father, or failing one with a house, household mother) are of the rooted
 * house, even when the recitation of an older line names them and would seed them in its house. Persons above the
 * root stay where the recitations put them, and the rooted house's own recitations still seed it. Where one root
 * descends from another (nested roots), the trace stops at the first root it meets, so the nearer root's house wins.
 * A rooted house with members is a named house of the hub even before a recitation of its own is entered.
 *
 * Persons left without a house who are kin to one another by birth, adoption or marriage form a family of their own,
 * named after its eldest root ("the family of Janaka" until Videha's recitation is entered). A person kin only to
 * members of houses (a queen who married in, a deity who fathered a prince) is drawn in those houses' trees and is in
 * no family of their own.
 *
 * A tree draws a house's members, their spouses and all their parents, so every bond of a member is on it.
 *
 * What a character tells (spoken.ts) makes nobody a member of a house or a family: the grouping is the narrator's.
 * It only adds persons to the drawings. A house's tree also draws the parents, spouses and children a character gives
 * a member, one step from the member, and the combined tree every person of the corpus a character gives a parent, a
 * spouse or a child, with that kin, so a person known only from speech (the Mahabharata's Nala) has a tree. Only
 * tellings of this hub count here (hubHears): what a character of the Ramayana says adds nobody to a tree of the
 * Mahabharata.
 *
 * Pure functions over the content graph and its derived kinship.
 */

import type { ContentGraph } from '../content/load';
import type { Family, KinLink } from '../content/kinship';
import { HOUSEHOLD_PARENTAGES, LEGAL_LINE, type Parentage } from '../content/labels';
import { lineagesByHouse } from '../content/lineages';
import { HUBS, hubForCorpus, type Hub } from './hubs';
import { corpusTellings, inCorpus } from './corpus';
import { spokenKin } from './spoken';

type Graph = Pick<ContentGraph, 'entities' | 'tellings' | 'lineages' | 'houses'>;

export interface House {
  /** The house entity a recitation names, or for a family no recitation names, its root person's id. */
  id: string;
  /** True for a house a recitation names; false for a family grouped from the bonds alone. */
  named: boolean;
  /** For a family: its root person, the eldest without parents in it. */
  root?: string;
  /** The persons of the house, by generation and then id. */
  members: string[];
  /** Everyone its tree draws: the members, their spouses and their parents, and the kin a character gives a member, by id. */
  drawn: string[];
  /** The recitations of a named house, the primary telling's first. */
  lineages: string[];
}

export interface HubHouses {
  /** Named houses first (by id), then families (by root id). */
  houses: House[];
  /** person id -> the house it is a member of. */
  houseOf: Map<string, string>;
  /** Every person a hub tree draws (the combined tree), by id. */
  persons: string[];
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The family links of a person: parents, spouses and children, in every telling. */
function links(f: Family | undefined) {
  return f ? [...f.parents, ...f.spouses, ...f.children] : [];
}

/**
 * The lineages of a hub: those whose house is a row of the houses registry in its corpus, or that name an entity of its
 * corpus as a member or as the target of a bond the lineage gives every member (a catalogue's sharedBonds). A lineage
 * whose house is a registry row of another hub's corpus is that hub's alone, even when it names a figure the corpora
 * share (the Mahabharata's recitals of the Bhrigu line name the Ramayana's Bhrigu).
 */
export function hubLineages<L extends Graph['lineages'][number]>(g: { entities: Graph['entities']; houses: ReadonlyMap<string, { corpus: string }>; lineages: readonly L[] }, hub: Pick<Hub, 'corpus'>): L[] {
  const ofCorpus = (id: string) => {
    const e = g.entities.get(id);
    return e !== undefined && inCorpus(e, hub.corpus);
  };
  return g.lineages.filter((l) => {
    const corpus = g.houses.get(l.house)?.corpus;
    if (corpus === hub.corpus) return true;
    if (ofOtherHub(corpus, hub)) return false;
    return l.members.some((m) => 'entity' in m && ofCorpus(m.entity)) || (l.sharedBonds ?? []).some((b) => ofCorpus(b.target));
  });
}

/** Whether a registry row's corpus is one another hub gathers: a corpus no hub gathers (a test fixture's) is nobody's. */
function ofOtherHub(corpus: string | undefined, hub: Pick<Hub, 'corpus'>): boolean {
  return corpus !== undefined && corpus !== hub.corpus && hubForCorpus(corpus) !== undefined;
}

/**
 * Whether a hub's trees draw what the characters of a telling say: all but the tellings of another hub, by the corpus
 * the registry gives the row, or failing one by its text (the Valmiki rows name the Ramayana's text and no corpus).
 */
export function hubHears(g: { tellings: ReadonlyMap<string, { corpus?: string; text?: string }> }, hub: Pick<Hub, 'corpus'>): (telling: string) => boolean {
  return (telling) => {
    const row = g.tellings.get(telling);
    const corpus = row?.corpus ?? HUBS.find((h) => row?.text !== undefined && h.texts.includes(row.text))?.corpus;
    return !ofOtherHub(corpus, hub);
  };
}

/**
 * Generation of each person by birth depth: 0 for a person with no parent in the set, else one more than their
 * deepest parent, spouses levelled to the deeper of the two. Parents who are roots sit just above their highest child.
 * Uses household parents first and every other parent where it creates no loop. Shared with the tree layout.
 *
 * Two tellings, or two characters, can contradict each other: a parent who is also a descendant, a spouse who stands
 * above or below by birth. What would close a loop is left out of the count, the links `doubtful` names first (what a
 * character says, beside what a narrator does), so the depth is always the least that the rest allows.
 */
export function generations(persons: readonly string[], parentsOf: (id: string) => readonly string[], spousesOf: (id: string) => readonly string[], doubtful: (child: string, parent: string) => boolean = () => false): Map<string, number> {
  const ids = [...new Set(persons)].sort(compare);
  const inSet = new Set(ids);
  // Persons who share a generation are one class, named by one of them; `above` has the classes of a class's parents.
  const classOf = new Map(ids.map((id) => [id, id]));
  const above = new Map(ids.map((id) => [id, new Set<string>()]));
  const members = new Map(ids.map((id) => [id, [id]]));
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set([from]);
    const stack = [from];
    while (stack.length) {
      const x = stack.pop()!;
      if (x === to) return true;
      for (const p of above.get(x)!) {
        if (seen.has(p)) continue;
        seen.add(p);
        stack.push(p);
      }
    }
    return false;
  };
  const links = ids.flatMap((child) => parentsOf(child).filter((p) => inSet.has(p) && p !== child).map((parent) => ({ child, parent, doubtful: doubtful(child, parent) })));
  const children = new Map<string, string[]>();
  for (const { child, parent } of [...links.filter((l) => !l.doubtful), ...links.filter((l) => l.doubtful)]) {
    children.set(parent, [...(children.get(parent) ?? []), child]);
    if (!reaches(parent, child)) above.get(child)!.add(parent);
  }
  // Spouses share a generation, unless one stands above the other by birth or by other marriages: those stay apart.
  for (const id of ids) {
    for (const s of [...spousesOf(id)].sort(compare)) {
      if (!inSet.has(s)) continue;
      const [a, b] = [classOf.get(id)!, classOf.get(s)!];
      if (a === b || reaches(a, b) || reaches(b, a)) continue;
      for (const m of members.get(b)!) classOf.set(m, a);
      members.get(a)!.push(...members.get(b)!);
      for (const p of above.get(b)!) above.get(a)!.add(p);
      for (const ps of above.values()) if (ps.delete(b)) ps.add(a);
      above.delete(b);
    }
  }
  const depths = new Map<string, number>();
  const depth = (c: string): number => {
    const known = depths.get(c);
    if (known !== undefined) return known;
    const d = Math.max(-1, ...[...above.get(c)!].map(depth)) + 1;
    depths.set(c, d);
    return d;
  };
  const gen = new Map(ids.map((id) => [id, depth(classOf.get(id)!)]));
  // A root parent (no parents of their own, married to nobody in the set) sits just above their highest child.
  for (const id of ids) {
    if (parentsOf(id).some((p) => inSet.has(p)) || spousesOf(id).some((s) => inSet.has(s))) continue;
    const kids = children.get(id) ?? [];
    if (kids.length) gen.set(id, Math.max(0, Math.min(...kids.map((c) => gen.get(c)!)) - 1));
  }
  return gen;
}

/** The houses of a hub (see the module comment). */
export function hubHouses(g: Graph, kinship: ReadonlyMap<string, Family>, hub: Pick<Hub, 'corpus'>): HubHouses {
  const order = corpusTellings(g, hub.corpus);
  const rank = (t: string) => {
    const i = order.indexOf(t);
    return i < 0 ? order.length : i;
  };
  const lineages = hubLineages(g, hub);
  const byHouse = lineagesByHouse(lineages, order);
  /** The tellings that group the hub's persons: every telling but those of another hub's corpus. */
  const ours = (l: KinLink) => !ofOtherHub(g.tellings.get(l.telling)?.corpus, hub);
  const hears = hubHears(g, hub);
  const hubLinks = (id: string) => links(kinship.get(id)).filter(ours);

  // The persons of the hub: corpus persons with any family link, and every entity a recitation names.
  const core = new Set<string>();
  for (const e of g.entities.values()) if (e.type === 'person' && inCorpus(e, hub.corpus) && hubLinks(e.id).length) core.add(e.id);
  for (const l of lineages) for (const m of l.members) if ('entity' in m && g.entities.get(m.entity)?.type === 'person') core.add(m.entity);

  // Seeds: each person a recitation names, in the first house that names them.
  const seedOf = new Map<string, string>();
  for (const [house, ls] of byHouse) for (const l of ls) for (const m of l.members) if ('entity' in m && core.has(m.entity) && !seedOf.has(m.entity)) seedOf.set(m.entity, house);
  // Roots: the person each rooted house of the corpus begins with (registry order decides a root two rows name).
  const rootOf = new Map<string, string>();
  for (const h of g.houses.values()) if (h.root && h.corpus === hub.corpus && core.has(h.root) && !rootOf.has(h.root)) rootOf.set(h.root, h.id);

  /** Household parents of a person, father first, in telling order, a birth or legal parent before any other. */
  const legal = (p: Parentage | undefined) => p !== undefined && LEGAL_LINE.includes(p);
  const household = (id: string) =>
    [...(kinship.get(id)?.parents ?? [])]
      .filter((l) => ours(l) && l.parentage && HOUSEHOLD_PARENTAGES.includes(l.parentage))
      .sort((a, b) => (a.term === b.term ? 0 : a.term === 'father' ? -1 : 1) || rank(a.telling) - rank(b.telling) || Number(legal(b.parentage)) - Number(legal(a.parentage)) || compare(a.id, b.id));
  /** A person's house, and whether it was traced to a root (which outranks a seed) or given by a recitation. */
  interface Line {
    house: string;
    rooted: boolean;
  }
  const lines = new Map<string, Line>();
  const resolving = new Set<string>();
  const resolve = (id: string): Line | undefined => {
    const known = lines.get(id);
    if (known) return known;
    const root = rootOf.get(id);
    if (root) {
      const line = { house: root, rooted: true };
      lines.set(id, line);
      return line;
    }
    if (resolving.has(id)) return undefined;
    resolving.add(id);
    let inherited: Line | undefined;
    for (const p of household(id)) {
      inherited = core.has(p.id) ? resolve(p.id) : undefined;
      if (inherited) break;
    }
    resolving.delete(id);
    const seed = seedOf.get(id);
    const found = inherited?.rooted ? inherited : seed ? { house: seed, rooted: false } : inherited;
    if (found) lines.set(id, found);
    return found;
  };
  const houseOf = new Map<string, string>();
  for (const id of [...core].sort(compare)) {
    const line = resolve(id);
    if (line) houseOf.set(id, line.house);
  }

  // Families: kin without a house, joined by any family link to one another.
  const homeless = [...core].filter((id) => !houseOf.has(id)).sort(compare);
  const homelessSet = new Set(homeless);
  const families: string[][] = [];
  const placed = new Set<string>();
  for (const start of homeless) {
    if (placed.has(start)) continue;
    const component: string[] = [];
    const stack = [start];
    placed.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      component.push(id);
      for (const l of hubLinks(id)) {
        if (!homelessSet.has(l.id) || placed.has(l.id)) continue;
        placed.add(l.id);
        stack.push(l.id);
      }
    }
    if (component.length > 1) families.push(component.sort(compare));
  }

  const parentIds = (id: string) => [...new Set((kinship.get(id)?.parents ?? []).map((l) => l.id))];
  const spouseIds = (id: string) => [...new Set((kinship.get(id)?.spouses ?? []).map((l) => l.id))];
  const drawnFor = (members: readonly string[]) => {
    const out = new Set(members);
    for (const id of members) for (const other of [...parentIds(id), ...spouseIds(id)]) out.add(other);
    return [...out].sort(compare);
  };
  /** The kin only a character of the hub's own tellings gives a person. */
  const spokenIds = (id: string) => {
    const { parents, spouses, children } = spokenKin(kinship.get(id), order[0]);
    return [...parents, ...spouses, ...children].filter((l) => hears(l.telling)).map((l) => l.id);
  };
  const withSpoken = (drawn: readonly string[], members: readonly string[]) => [...new Set([...drawn, ...members.flatMap(spokenIds)])].sort(compare);
  const byGeneration = (members: string[], drawn: string[]) => {
    const gen = generations(drawn, parentIds, spouseIds);
    return [...members].sort((a, b) => gen.get(a)! - gen.get(b)! || compare(a, b));
  };

  const houses: House[] = [];
  for (const house of [...new Set([...byHouse.keys(), ...rootOf.values()])].sort(compare)) {
    const members = [...core].filter((id) => houseOf.get(id) === house);
    if (!members.length) continue;
    const drawn = drawnFor(members);
    houses.push({ id: house, named: true, members: byGeneration(members, drawn), drawn: withSpoken(drawn, members), lineages: (byHouse.get(house) ?? []).map((l) => l.id) });
  }
  for (const members of families) {
    const drawn = drawnFor(members);
    const gen = generations(drawn, parentIds, spouseIds);
    const inFamily = new Set(members);
    const descendants = (id: string) => {
      const seen = new Set<string>();
      const stack = [id];
      while (stack.length) for (const c of kinship.get(stack.pop()!)?.children ?? []) {
        if (!inFamily.has(c.id) || seen.has(c.id)) continue;
        seen.add(c.id);
        stack.push(c.id);
      }
      return seen.size;
    };
    const roots = members.filter((id) => !parentIds(id).some((p) => inFamily.has(p)));
    const root = [...roots].sort((a, b) => gen.get(a)! - gen.get(b)! || descendants(b) - descendants(a) || compare(a, b))[0];
    houses.push({ id: root, named: false, root, members: byGeneration(members, drawn), drawn: withSpoken(drawn, members), lineages: [] });
  }
  houses.sort((a, b) => Number(b.named) - Number(a.named) || compare(a.id, b.id));
  for (const h of houses) if (!h.named) for (const id of h.members) houseOf.set(id, h.id);

  const persons = new Set<string>();
  for (const id of core) for (const x of drawnFor([id])) persons.add(x);
  for (const e of g.entities.values()) {
    if (e.type !== 'person' || !inCorpus(e, hub.corpus)) continue;
    const kin = spokenIds(e.id);
    if (kin.length) for (const x of [e.id, ...kin]) persons.add(x);
  }
  return { houses, houseOf, persons: [...persons].sort(compare) };
}
