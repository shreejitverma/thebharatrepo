/**
 * A family tree as drawn: the layout of layout.ts plus every bond between the persons drawn, grouped into the edges
 * the drawing shows, with their geometry, their tellings and what collapsing a branch hides.
 *
 * Edges:
 *   descent   from the junction of two married parents (or from one parent) down to a child. One edge carries every
 *             bond it stands for: the father's and the mother's, in every telling that states the same parentage.
 *   marriage  between two spouses, through their junction; one edge for every telling that marries them.
 * Styles come from the parentage (PARENTAGE_STYLE): the main line (birth, or a father in law beside a birth mother)
 * solid; adoption or fostering a double line; a human begetter beside the father in law a long dash; a deity's share,
 * a boon or an emanation dotted; a birth of a parent's rite dash and dot. An edge no bond of the primary telling states
 * is a variant, drawn dashed and grey with a numbered badge naming its telling. Main-line and adoptive edges of the
 * primary telling are drawn square; secondary and variant edges as curves, so they read as secondary and never share
 * a bus line with the main descent. Both are routed clear of every box (routing.ts), and the quotation mark and the badge
 * a line carries stand on it clear of every box and of one another (marks.ts).
 *
 * Spoken lines: a bond only a character states (spoken.ts) is drawn on a line of its own class, `spoken`, whatever its
 * parentage, with the speaker on each of its bonds. It never shares a line with a bond the narrator states: a tie the
 * narrator of its telling, or of the primary telling, states between the same two persons is the narrator's line alone. Spoken
 * lines come first in the model, so they are drawn beneath, and where one runs along the narrator's line from the same
 * parents the narrator's shows. The routing (routing.ts) treats a spoken main line as any other.
 *
 * Pure and deterministic; the model is serialisable (the build writes it as JSON beside the page).
 */

import type { AssertedLink, BondCitation, BondOrigin, Family, KinLink } from '../content/kinship';
import type { BondRole, Parentage } from '../content/labels';
import { junctionId, layoutTree } from './layout';
import { markWidth, placeMarks, type Mark } from './marks';
import { routeTree, type RoutedLine } from './routing';
import { spokenKin } from './spoken';

export type EdgeStyle = 'birth' | 'adoptive' | 'begetter' | 'divine' | 'ritual';

/** Every style, in the order a key lists them. */
export const EDGE_STYLES: readonly EdgeStyle[] = ['birth', 'adoptive', 'begetter', 'divine', 'ritual'];

export interface TreeBond {
  bond: 'child-of' | 'spouse-of';
  /** The child of a child-of bond, or the first spouse. */
  from: string;
  /** The parent, or the other spouse. */
  to: string;
  role?: BondRole;
  parentage?: Parentage;
  telling: string;
  sources: BondCitation[];
  /** In English; `authored` finds its translation. */
  note?: string;
  /** The record the bond is authored on and its place among that record's bonds. */
  authored?: BondOrigin;
  /** The telling itself contests this bond (status: contested). */
  contested?: true;
  /** The character who says so, on a bond the narrator does not state. */
  speaker?: string;
}

export interface TreeEdge {
  id: string;
  kind: 'descent' | 'marriage';
  style: EdgeStyle;
  /** No bond of the primary telling states it. */
  variant: boolean;
  /** Only characters state it: every bond has its speaker. */
  spoken?: true;
  /** For a marriage in a combined tree: the spouses belong to different houses. */
  joinsHouses?: boolean;
  /** descent: the child; marriage: the two spouses. */
  child?: string;
  parents?: string[];
  spouses?: [string, string];
  tellings: string[];
  bonds: TreeBond[];
  /** SVG path data. */
  d: string;
  /** For a spoken edge: where its quotation mark sits. */
  quote?: { x: number; y: number };
  /** For a variant edge: where its badge sits and the number of each of its tellings in TreeModel.tellings, counted from 1, in order. */
  badge?: { x: number; y: number; ns: number[] };
  /** Collapsing any of these persons hides the edge. */
  hiddenBy: string[];
}

export interface TreeNode {
  id: string;
  x: number;
  y: number;
  gen: number;
  /** Index of the person's house in TreeModel.houses, when they have one. */
  house?: number;
  tellings: string[];
  hiddenBy: string[];
  /** Has descendants in this tree, so the branch can be collapsed. */
  collapsible: boolean;
}

export interface TreeModel {
  width: number;
  height: number;
  primary: string | undefined;
  /** Tellings of the drawn edges, primary first, then registry order. */
  tellings: string[];
  /** House ids, in the order nodes index them. */
  houses: string[];
  nodes: TreeNode[];
  /** The marks of the marriages a narrator states, one per couple. The drawing shows a dot; a `variant` has its badge in that place, as a marriage only a character states has its quotation mark. */
  junctions: { id: string; x: number; y: number; tellings: string[]; hiddenBy: string[]; variant: boolean }[];
  edges: TreeEdge[];
}

/** The telling a tree is opened in: its corpus's own, where the tree has a line of it, else every telling. */
export function openingTelling(model: Pick<TreeModel, 'primary' | 'tellings'>): string | undefined {
  return model.primary !== undefined && model.tellings.includes(model.primary) ? model.primary : undefined;
}

export interface TreeInput {
  /** The persons to draw. */
  persons: readonly string[];
  kinship: ReadonlyMap<string, Family>;
  /** Telling ids in display order, the primary first. */
  tellingOrder: readonly string[];
  /** person -> house id, for colouring and for marking marriages between houses. */
  houseOf?: ReadonlyMap<string, string>;
  /** Houses in the order they seed the layout. */
  houseOrder?: readonly string[];
  /** Whether the drawing shows what the characters of a telling say; those of every telling when left out. */
  hears?: (telling: string) => boolean;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * How each parentage is drawn. A lookup table, so a new parentage kind is a new row here and a stroke in CSS, with no
 * change to the layout. The legal line (birth, legal) and the rest of the household a house descends through
 * (unstated) draw as the main line, so a father in law and a birth mother share one line from their marriage; the
 * parents who make no household (a begetter, a deity, a boon, an emanation) and a parent of whose rite the child is
 * born draw as secondary curves. An unknown kind draws as a secondary curve, so it is never mistaken for the main line.
 */
export const PARENTAGE_STYLE: Readonly<Record<Parentage, EdgeStyle>> = {
  birth: 'birth',
  legal: 'birth',
  unstated: 'birth',
  adoptive: 'adoptive',
  foster: 'adoptive',
  begetter: 'begetter',
  divine: 'divine',
  boon: 'divine',
  emanation: 'divine',
  ritual: 'ritual',
};

/** Styles drawn as secondary curves beside the main descent. */
export const SECONDARY_STYLES: ReadonlySet<EdgeStyle> = new Set(['begetter', 'divine', 'ritual']);

export function edgeStyle(parentage: Parentage | undefined): EdgeStyle {
  return parentage === undefined ? 'birth' : ((PARENTAGE_STYLE as Record<string, EdgeStyle | undefined>)[parentage] ?? 'divine');
}

/** Where a curve meets its child's top, from the child's centre: secondary styles to the left, a variant main line to the right. */
const CURVE_END: Readonly<Record<EdgeStyle | 'variant', number>> = { birth: 18, adoptive: 18, variant: 18, divine: -18, begetter: -34, ritual: -50 };

/** Where a spoken curve meets its child's top, from the centre: outside every other line, on the side it comes from, so it crosses none of them. */
const SPOKEN_END = 62;
/** Around the mark of a couple who stand side by side, so that it touches neither. */
const MARK_MARGIN = 3;
/** How much deeper a crowded space gets before the tree is routed again. */
const ROOM_STEP = 12;

export function buildTree(input: TreeInput): TreeModel {
  const persons = [...new Set(input.persons)].sort(compare);
  const drawn = new Set(persons);
  const primary = input.tellingOrder[0];
  const rank = (t: string) => {
    const i = input.tellingOrder.indexOf(t);
    return i < 0 ? input.tellingOrder.length : i;
  };
  const byTelling = (a: string, b: string) => rank(a) - rank(b) || compare(a, b);
  const fam = (id: string) => input.kinship.get(id);
  const parentLinks = (id: string): KinLink[] => (fam(id)?.parents ?? []).filter((l) => drawn.has(l.id));
  const spouseLinks = (id: string): KinLink[] => (fam(id)?.spouses ?? []).filter((l) => drawn.has(l.id));
  // What only characters state between the persons drawn.
  const spoken = new Map(
    persons.map((id) => {
      const kin = spokenKin(fam(id), primary);
      const shown = (l: AssertedLink) => drawn.has(l.id) && (input.hears?.(l.telling) ?? true);
      return [id, { parents: kin.parents.filter(shown), spouses: kin.spouses.filter(shown) }] as const;
    }),
  );
  const parentIds = (id: string) => [...parentLinks(id), ...spoken.get(id)!.parents].map((l) => l.id);
  const spouseIds = (id: string) => [...spouseLinks(id), ...spoken.get(id)!.spouses].map((l) => l.id);

  // Layout: every parent link places the child below the parent; every marriage keeps the spouses in one unit.
  const houseOrder = input.houseOrder ?? [];
  const houseIndex = (id: string) => {
    const h = input.houseOf?.get(id);
    const i = h === undefined ? -1 : houseOrder.indexOf(h);
    return i < 0 ? houseOrder.length : i;
  };
  const marriagePairs = new Map<string, { a: string; b: string }>();
  for (const id of persons) for (const s of spouseIds(id)) marriagePairs.set(junctionId(id, s), id < s ? { a: id, b: s } : { a: s, b: id });

  // Descent edges, keyed by where they start, the child and the style.
  const edges = new Map<string, TreeEdge>();
  const add = (key: string, make: () => TreeEdge, bonds: TreeBond[]) => {
    let e = edges.get(key);
    if (!e) edges.set(key, (e = make()));
    for (const b of bonds) {
      e.bonds.push(b);
      if (!e.tellings.includes(b.telling)) e.tellings.push(b.telling);
    }
  };
  /** Where a bond is stated and how its telling holds it. */
  const statement = (l: KinLink | AssertedLink) => ({
    telling: l.telling,
    sources: l.sources ?? [],
    ...(l.note ? { note: l.note, ...(l.authored ? { authored: l.authored } : {}) } : {}),
    ...(l.contested ? { contested: true as const } : {}),
  });
  const bondOf = (child: string, l: KinLink): TreeBond => ({
    bond: 'child-of',
    from: child,
    to: l.id,
    role: l.term === 'father' || l.term === 'mother' ? l.term : undefined,
    parentage: l.parentage,
    ...statement(l),
  });
  for (const child of persons) {
    const links = parentLinks(child);
    const groups = new Map<string, KinLink[]>();
    // One group per telling and style: a father in law and a birth mother are one main line from their junction.
    for (const l of links) {
      const key = `${l.telling} ${edgeStyle(l.parentage)}`;
      groups.set(key, [...(groups.get(key) ?? []), l]);
    }
    for (const group of groups.values()) {
      const fathers = group.filter((l) => l.term === 'father');
      const mothers = group.filter((l) => l.term === 'mother');
      const used = new Set<KinLink>();
      // A father and a mother who married (in any telling) share one descent line from their junction.
      for (const f of fathers) {
        const m = mothers.find((x) => !used.has(x) && marriagePairs.has(junctionId(f.id, x.id)));
        if (!m) continue;
        used.add(f).add(m);
        const parents = [f.id, m.id].sort(compare);
        const style = edgeStyle(f.parentage);
        add(`d ${junctionId(f.id, m.id)} ${child} ${style}`, () => ({ id: '', kind: 'descent', style, variant: false, child, parents, tellings: [], bonds: [], d: '', hiddenBy: [] }), [bondOf(child, f), bondOf(child, m)]);
      }
      for (const l of group) {
        if (used.has(l)) continue;
        const style = edgeStyle(l.parentage);
        add(`d ${l.id} ${child} ${style}`, () => ({ id: '', kind: 'descent', style, variant: false, child, parents: [l.id], tellings: [], bonds: [], d: '', hiddenBy: [] }), [bondOf(child, l)]);
      }
    }
  }
  // Spoken descents, one group per telling: a parent several characters name, or name in two ways, is on it once, on
  // the main line if anyone puts them there, with a bond for each statement.
  for (const child of persons) {
    const byTellingOf = new Map<string, Map<string, AssertedLink[]>>();
    for (const l of spoken.get(child)!.parents) {
      const parents = byTellingOf.get(l.telling) ?? new Map<string, AssertedLink[]>();
      byTellingOf.set(l.telling, parents.set(l.id, [...(parents.get(l.id) ?? []), l]));
    }
    for (const parents of byTellingOf.values()) {
      const said = [...parents].map(([id, links]) => {
        const styles = links.map((l) => edgeStyle(l.parentage));
        const style = styles.find((x) => !SECONDARY_STYLES.has(x)) ?? styles[0];
        return { id, role: links[0].role, style, bonds: links.map((l): TreeBond => ({ bond: 'child-of', from: child, to: l.id, role: l.role, parentage: l.parentage, ...statement(l), speaker: l.speaker })) };
      });
      const used = new Set<string>();
      const line = (ids: string[], style: EdgeStyle, bonds: TreeBond[]) =>
        add(`s ${ids.join('+')} ${child} ${style}`, () => ({ id: '', kind: 'descent', style, variant: false, spoken: true, child, parents: ids, tellings: [], bonds: [], d: '', hiddenBy: [] }), bonds);
      for (const f of said.filter((x) => x.role === 'father')) {
        const m = said.find((x) => x.role === 'mother' && x.style === f.style && !used.has(x.id) && marriagePairs.has(junctionId(f.id, x.id)));
        if (!m) continue;
        used.add(f.id).add(m.id);
        line([f.id, m.id].sort(compare), f.style, [...f.bonds, ...m.bonds]);
      }
      for (const p of said) if (!used.has(p.id)) line([p.id], p.style, p.bonds);
    }
  }
  for (const [jid, { a, b }] of [...marriagePairs].sort(([x], [y]) => compare(x, y))) {
    const wedding = (l: KinLink | AssertedLink): TreeBond => ({ bond: 'spouse-of', from: l.authored?.on ?? a, to: l.authored?.on === b ? a : b, ...statement(l) });
    const bonds = spouseLinks(a).filter((l) => l.id === b).map(wedding);
    const said = spoken.get(a)!.spouses.filter((l) => l.id === b).map((l) => ({ ...wedding(l), speaker: l.speaker }));
    const ha = input.houseOf?.get(a);
    const hb = input.houseOf?.get(b);
    const marriage = (): TreeEdge => ({ id: '', kind: 'marriage', style: 'birth', variant: false, spouses: [a, b], tellings: [], bonds: [], d: '', hiddenBy: [], ...(ha && hb && ha !== hb ? { joinsHouses: true } : {}) });
    if (bonds.length) add(`m ${jid}`, marriage, bonds);
    if (said.length) add(`s ${jid}`, () => ({ ...marriage(), spoken: true }), said);
  }

  // Collapse: a person is hidden when any of their ancestors in the tree is collapsed; a spouse who married in,
  // with no parents here, is hidden with the person they married.
  const parentsOf = (id: string) => [...new Set(parentIds(id))];
  const ancestors = new Map<string, Set<string>>();
  const ancestry = (id: string, seen = new Set<string>()): Set<string> => {
    const known = ancestors.get(id);
    if (known) return known;
    if (seen.has(id)) return new Set();
    seen.add(id);
    const out = new Set<string>();
    for (const p of parentsOf(id)) {
      out.add(p);
      for (const a of ancestry(p, seen)) out.add(a);
    }
    ancestors.set(id, out);
    return out;
  };
  for (const id of persons) ancestry(id);
  const hiddenBy = new Map<string, Set<string>>();
  for (const id of persons) hiddenBy.set(id, new Set(ancestors.get(id)));
  for (const id of persons) {
    if (parentsOf(id).length) continue;
    for (const s of spouseIds(id)) for (const a of ancestors.get(s) ?? []) if (a !== id) hiddenBy.get(id)!.add(a);
  }
  const hasDescendants = new Set<string>();
  for (const id of persons) for (const p of parentsOf(id)) hasDescendants.add(p);

  const list = [...edges.values()].sort((x, y) => {
    if (x.spoken !== y.spoken) return x.spoken ? -1 : 1;
    const kx = x.kind === 'marriage' ? `0 ${x.spouses!.join(' ')}` : `1 ${x.child} ${x.parents!.join(' ')} ${x.style}`;
    const ky = y.kind === 'marriage' ? `0 ${y.spouses!.join(' ')}` : `1 ${y.child} ${y.parents!.join(' ')} ${y.style}`;
    return compare(kx, ky);
  });
  // Square lines are the first telling's main descent; the rest are curves.
  const square = (e: TreeEdge) => e.kind === 'descent' && !e.variant && !SECONDARY_STYLES.has(e.style);
  for (const e of list) {
    e.tellings.sort(byTelling);
    e.variant = primary === undefined || !e.tellings.includes(primary);
    e.bonds.sort((a, b) => byTelling(a.telling, b.telling) || compare(a.to, b.to));
  }

  const tellings = [...new Set(list.flatMap((e) => e.tellings))].sort(byTelling);
  list.forEach((e, i) => {
    e.id = `e${i}`;
    const ends = e.kind === 'descent' ? [e.child!, ...e.parents!] : e.spouses!;
    e.hiddenBy = [...new Set(ends.flatMap((p) => [...hiddenBy.get(p)!]))].sort(compare);
  });

  // The marks: what each line carries is known before the boxes are placed, and couples stand apart to fit theirs.
  const couple = (e: TreeEdge) => junctionId(e.spouses![0], e.spouses![1]);
  /** A badge has the number of each of the line's tellings in the model's list, counted from 1, in order. */
  const markOf = (e: TreeEdge): Mark => ({ quote: !!e.spoken, ...(e.variant ? { ns: e.tellings.map((t) => tellings.indexOf(t) + 1).sort((a, b) => a - b) } : {}) });
  const marked = list.filter((e) => e.spoken || e.variant).map((e) => ({ e, mark: markOf(e) }));
  const gaps = new Map<string, number>();
  for (const { e, mark } of marked) if (e.kind === 'marriage') gaps.set(couple(e), Math.max(gaps.get(couple(e)) ?? 0, markWidth(mark) + 2 * MARK_MARGIN));

  // Links of every telling, a character's too, place children; divine parents are placed too, as roots above.
  const placed = layoutTree({
    nodes: persons.map((id) => ({ id, group: houseIndex(id) })),
    parents: persons.flatMap((id) => [...parentLinks(id).map((l) => ({ child: id, parent: l.id })), ...spoken.get(id)!.parents.map((l) => ({ child: id, parent: l.id, doubtful: true }))]),
    marriages: [...marriagePairs].map(([id, pair]) => ({ ...pair, gap: gaps.get(id) })),
  });

  // Geometry: the routing moves rows apart where their lines and marks need room, so no position is read before it.
  const squares = list.filter(square);
  // A secondary curve ends a little to the side of the child's top, so it never hides a square line arriving there: each
  // secondary style on a side and at a distance of its own, so a begetter and a deity never meet.
  const curved = list.filter((e) => e.kind === 'descent' && !square(e));
  const weddings = list.filter((e) => e.kind === 'marriage');
  /** The couples a narrator marries: a character's line for them runs beside the narrator's. */
  const narrated = new Set(weddings.filter((e) => !e.spoken).map(couple));
  const route = (room: readonly number[]) =>
    routeTree(
      placed,
      squares.map((e) => ({ parents: e.parents!, child: e.child!, marked: e.spoken })),
      curved.map((e) => ({ parents: e.parents!, child: e.child!, ...(e.spoken ? { end: SPOKEN_END, sided: true } : { end: CURVE_END[e.variant && !SECONDARY_STYLES.has(e.style) ? 'variant' : e.style] }) })),
      weddings.map((e) => ({ a: e.spouses![0], b: e.spouses![1], beside: e.spoken && narrated.has(couple(e)), mark: markWidth(markOf(e)) })),
      room,
    );
  const lines = new Map<TreeEdge, RoutedLine>();
  const dotted = new Set(weddings.filter((e) => !e.spoken && !e.variant).map(couple));
  const room = placed.rows.map(() => 0).concat(0);
  let routes = route(room);
  for (;;) {
    [squares, curved, weddings].forEach((edges, kind) => edges.forEach((e, i) => lines.set(e, [routes.paths, routes.curves, routes.marriages][kind][i])));
    const { marks, crowded } = placeMarks(
      marked.map(({ e, mark }) => ({ mark, line: lines.get(e)! })),
      routes.layout,
      { junctions: [...routes.layout.junctions.values()].filter((j) => dotted.has(j.id)), collapsible: hasDescendants },
    );
    marked.forEach(({ e, mark }, i) => {
      if (marks[i].quote) e.quote = marks[i].quote;
      if (mark.ns) e.badge = { ...marks[i].badge!, ns: [...mark.ns] };
    });
    if (!crowded.size) break;
    for (const g of crowded) room[g] += ROOM_STEP;
    routes = route(room);
  }
  for (const [e, line] of lines) e.d = line.d;
  const { layout } = routes;
  const node = (id: string) => layout.nodes.get(id)!;

  const nodeTellings = new Map<string, Set<string>>();
  for (const e of list) for (const id of e.kind === 'marriage' ? e.spouses! : [e.child!, ...e.parents!]) for (const t of e.tellings) nodeTellings.set(id, (nodeTellings.get(id) ?? new Set()).add(t));
  const houses = houseOrder.filter((h) => persons.some((id) => input.houseOf?.get(id) === h));

  return {
    width: layout.width,
    height: layout.height,
    primary,
    tellings,
    houses,
    nodes: persons.map((id) => {
      const n = node(id);
      const h = input.houseOf?.get(id);
      const hi = h === undefined ? -1 : houses.indexOf(h);
      return {
        id,
        x: n.x,
        y: n.y,
        gen: n.gen,
        ...(hi >= 0 ? { house: hi } : {}),
        tellings: [...(nodeTellings.get(id) ?? [])].sort(byTelling),
        hiddenBy: [...hiddenBy.get(id)!].sort(compare),
        collapsible: hasDescendants.has(id),
      };
    }),
    junctions: [...layout.junctions.values()].flatMap((j) => {
      const e = list.find((x) => x.kind === 'marriage' && !x.spoken && junctionId(x.spouses![0], x.spouses![1]) === j.id);
      return e ? [{ id: j.id, x: j.x, y: j.y, tellings: e.tellings, hiddenBy: e.hiddenBy, variant: e.variant }] : [];
    }),
    edges: list,
  };
}

