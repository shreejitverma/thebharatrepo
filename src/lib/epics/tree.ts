/**
 * A family tree as drawn: the layout of layout.ts plus every bond between the persons drawn, grouped into the edges
 * the drawing shows, with their geometry, their tellings and what collapsing a branch hides.
 *
 * Edges:
 *   descent   from the junction of two married parents (or from one parent) down to a child. One edge carries every
 *             bond it stands for: the father's and the mother's, in every telling that states the same parentage.
 *   marriage  between two spouses, through their junction; one edge for every telling that marries them.
 * Styles: birth; adoptive (adoption or fostering); divine (divine, boon or emanation parentage). An edge no bond of
 * the primary telling states is a variant, drawn dashed. Household edges of the primary telling are drawn square;
 * divine and variant edges as curves, so they read as secondary and never share a bus line with the main descent.
 *
 * Pure and deterministic; the model is serialisable (the build writes it as JSON beside the page).
 */

import type { BondCitation, Family, KinLink } from '../content/kinship';
import type { BondRole, Parentage } from '../content/labels';
import { junctionId, layoutTree, NODE_H, NODE_W, ROW_GAP, type Layout } from './layout';

export type EdgeStyle = 'birth' | 'adoptive' | 'divine';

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
  note?: string;
}

export interface TreeEdge {
  id: string;
  kind: 'descent' | 'marriage';
  style: EdgeStyle;
  /** No bond of the primary telling states it. */
  variant: boolean;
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
  junctions: { id: string; x: number; y: number; tellings: string[]; hiddenBy: string[]; variant: boolean }[];
  edges: TreeEdge[];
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
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * How each parentage is drawn. A lookup table, so a new parentage kind (a legal father, a begetter, a ritual birth)
 * is a new row here and a stroke in CSS, with no change to the layout. An unknown kind draws as a secondary curve,
 * so it is never mistaken for the main line.
 */
export const PARENTAGE_STYLE: Readonly<Record<string, EdgeStyle>> = {
  birth: 'birth',
  adoptive: 'adoptive',
  foster: 'adoptive',
  divine: 'divine',
  boon: 'divine',
  emanation: 'divine',
};

export function edgeStyle(parentage: Parentage | undefined): EdgeStyle {
  return parentage === undefined ? 'birth' : (PARENTAGE_STYLE[parentage] ?? 'divine');
}

const r = (v: number) => Math.round(v * 2) / 2;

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

  // Layout: every parent link places the child below the parent; every marriage keeps the spouses in one unit.
  const houseOrder = input.houseOrder ?? [];
  const houseIndex = (id: string) => {
    const h = input.houseOf?.get(id);
    const i = h === undefined ? -1 : houseOrder.indexOf(h);
    return i < 0 ? houseOrder.length : i;
  };
  const marriagePairs = new Map<string, { a: string; b: string }>();
  for (const id of persons) for (const l of spouseLinks(id)) marriagePairs.set(junctionId(id, l.id), id < l.id ? { a: id, b: l.id } : { a: l.id, b: id });
  // Household links of every telling place children; divine parents are placed too, after them, as roots above.
  const layout: Layout = layoutTree({
    nodes: persons.map((id) => ({ id, group: houseIndex(id) })),
    parents: persons.flatMap((id) => parentLinks(id).map((l) => ({ child: id, parent: l.id }))),
    marriages: [...marriagePairs.values()],
  });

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
  const bondOf = (child: string, l: KinLink): TreeBond => ({
    bond: 'child-of',
    from: child,
    to: l.id,
    role: l.term === 'father' || l.term === 'mother' ? l.term : undefined,
    parentage: l.parentage,
    telling: l.telling,
    sources: l.sources ?? [],
    ...(l.note ? { note: l.note } : {}),
  });
  for (const child of persons) {
    const links = parentLinks(child);
    const groups = new Map<string, KinLink[]>();
    for (const l of links) groups.set(`${l.telling} ${l.parentage}`, [...(groups.get(`${l.telling} ${l.parentage}`) ?? []), l]);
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
  for (const [jid, { a, b }] of [...marriagePairs].sort(([x], [y]) => compare(x, y))) {
    const bonds = spouseLinks(a)
      .filter((l) => l.id === b)
      .map((l): TreeBond => ({ bond: 'spouse-of', from: l.authored?.on ?? a, to: l.authored?.on === b ? a : b, telling: l.telling, sources: l.sources ?? [], ...(l.note ? { note: l.note } : {}) }));
    const ha = input.houseOf?.get(a);
    const hb = input.houseOf?.get(b);
    add(`m ${jid}`, () => ({ id: '', kind: 'marriage', style: 'birth', variant: false, spouses: [a, b], tellings: [], bonds: [], d: '', hiddenBy: [], ...(ha && hb && ha !== hb ? { joinsHouses: true } : {}) }), bonds);
  }

  // Collapse: a person is hidden when any of their ancestors in the tree is collapsed; a spouse who married in,
  // with no parents here, is hidden with the person they married.
  const parentsOf = (id: string) => [...new Set(parentLinks(id).map((l) => l.id))];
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
    for (const s of spouseLinks(id)) for (const a of ancestors.get(s.id) ?? []) if (a !== id) hiddenBy.get(id)!.add(a);
  }
  const hasDescendants = new Set<string>();
  for (const id of persons) for (const p of parentsOf(id)) hasDescendants.add(p);

  // Geometry.
  const node = (id: string) => layout.nodes.get(id)!;
  const centreX = (id: string) => node(id).x + NODE_W / 2;
  const list = [...edges.values()].sort((x, y) => {
    const kx = x.kind === 'marriage' ? `0 ${x.spouses!.join(' ')}` : `1 ${x.child} ${x.parents!.join(' ')} ${x.style}`;
    const ky = y.kind === 'marriage' ? `0 ${y.spouses!.join(' ')}` : `1 ${y.child} ${y.parents!.join(' ')} ${y.style}`;
    return compare(kx, ky);
  });
  // Bus lines: each source of square descent in a row gets a level, so two families' horizontal runs never merge.
  const square = (e: TreeEdge) => e.kind === 'descent' && !e.variant && e.style !== 'divine';
  for (const e of list) {
    e.tellings.sort(byTelling);
    e.variant = primary === undefined || !e.tellings.includes(primary);
    e.bonds.sort((a, b) => byTelling(a.telling, b.telling) || compare(a.to, b.to));
  }
  const busLevel = new Map<string, number>();
  const rows = new Map<number, { source: string; from: number; to: number }[]>();
  for (const e of list.filter(square)) {
    const source = e.parents!.length === 2 ? junctionId(e.parents![0], e.parents![1]) : e.parents![0];
    const childRow = node(e.child!).gen;
    const xs = [centreX(e.child!), e.parents!.length === 2 ? layout.junctions.get(source)!.x : centreX(source)];
    const spans = rows.get(childRow) ?? [];
    const existing = spans.find((s) => s.source === source);
    if (existing) {
      existing.from = Math.min(existing.from, ...xs);
      existing.to = Math.max(existing.to, ...xs);
    } else spans.push({ source, from: Math.min(...xs), to: Math.max(...xs) });
    rows.set(childRow, spans);
  }
  for (const [row, spans] of rows) {
    spans.sort((a, b) => a.from - b.from || compare(a.source, b.source));
    const levels: number[] = [];
    for (const s of spans) {
      let level = levels.findIndex((end) => end + 12 < s.from);
      if (level < 0) level = levels.length;
      levels[level] = s.to;
      busLevel.set(`${row} ${s.source}`, level);
    }
  }
  const BUS_STEP = 7;
  list.forEach((e, i) => {
    e.id = `e${i}`;
    if (e.kind === 'marriage') {
      const [a, b] = e.spouses!;
      const j = layout.junctions.get(junctionId(a, b))!;
      const [l, rt] = node(a).x <= node(b).x ? [node(a), node(b)] : [node(b), node(a)];
      if (j.adjacent) e.d = `M${r(l.x + NODE_W)} ${r(l.y + NODE_H / 2)}H${r(rt.x)}`;
      else if (l.gen === rt.gen) e.d = `M${r(l.x + NODE_W / 2)} ${r(l.y + NODE_H)}V${j.y}H${r(rt.x + NODE_W / 2)}V${r(rt.y + NODE_H)}`;
      else e.d = `M${r(l.x + NODE_W / 2)} ${r(l.y + NODE_H)}C${r(l.x + NODE_W / 2)} ${j.y + 20} ${r(rt.x + NODE_W / 2)} ${j.y - 20} ${r(rt.x + NODE_W / 2)} ${r(rt.y)}`;
      e.hiddenBy = [...new Set([...hiddenBy.get(a)!, ...hiddenBy.get(b)!])].sort(compare);
      return;
    }
    const child = node(e.child!);
    const cx = r(child.x + NODE_W / 2);
    const cy = child.y;
    let sx: number;
    let sy: number;
    if (e.parents!.length === 2) {
      const j = layout.junctions.get(junctionId(e.parents![0], e.parents![1]))!;
      sx = j.x;
      sy = j.adjacent ? j.y : j.y;
    } else {
      sx = r(centreX(e.parents![0]));
      sy = node(e.parents![0]).y + NODE_H;
    }
    if (square(e)) {
      const source = e.parents!.length === 2 ? junctionId(e.parents![0], e.parents![1]) : e.parents![0];
      const level = busLevel.get(`${child.gen} ${source}`) ?? 0;
      const bus = r(cy - ROW_GAP / 2 + 6 + level * BUS_STEP - 10);
      e.d = sx === cx ? `M${sx} ${sy}V${cy}` : `M${sx} ${sy}V${bus}H${cx}V${cy}`;
    } else {
      // A secondary curve ends a little to the side of the child's top, so it never hides a square line arriving there.
      const ex = r(cx + (e.style === 'divine' ? -18 : 18));
      const dy = Math.max(30, (cy - sy) / 2);
      e.d = `M${sx} ${sy}C${sx} ${r(sy + dy)} ${ex} ${r(cy - dy)} ${ex} ${cy}`;
    }
    e.hiddenBy = [...new Set([...hiddenBy.get(e.child!)!, ...e.parents!.flatMap((p) => [...hiddenBy.get(p)!])])].sort(compare);
  });

  const nodeTellings = new Map<string, Set<string>>();
  for (const e of list) for (const id of e.kind === 'marriage' ? e.spouses! : [e.child!, ...e.parents!]) for (const t of e.tellings) nodeTellings.set(id, (nodeTellings.get(id) ?? new Set()).add(t));
  const tellings = [...new Set(list.flatMap((e) => e.tellings))].sort(byTelling);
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
    junctions: [...layout.junctions.values()].map((j) => {
      const e = list.find((x) => x.kind === 'marriage' && junctionId(x.spouses![0], x.spouses![1]) === j.id)!;
      return { id: j.id, x: j.x, y: j.y, tellings: e.tellings, hiddenBy: e.hiddenBy, variant: e.variant };
    }),
    edges: list,
  };
}

