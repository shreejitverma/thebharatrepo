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
 * a bus line with the main descent.
 *
 * Spoken lines: a bond only a character states (spoken.ts) is drawn on a line of its own class, `spoken`, whatever its
 * parentage, with the speaker on each of its bonds. It never shares a line with a bond the narrator states: a tie the
 * narrator of its telling, or of the primary telling, states between the same two persons is the narrator's line alone. Spoken
 * lines come first in the model, so they are drawn beneath, and where one runs along the narrator's line from the same
 * parents the narrator's shows. The routing (routing.ts) treats a spoken main line as any other.
 *
 * Pure and deterministic; the model is serialisable (the build writes it as JSON beside the page).
 */

import type { AssertedLink, BondCitation, Family, KinLink } from '../content/kinship';
import type { BondRole, Parentage } from '../content/labels';
import { junctionId, layoutTree, NODE_H, NODE_W } from './layout';
import { routeTree } from './routing';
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
  note?: string;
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
  /** For a variant edge: where its badge sits (the middle of the line) and the number of each of its tellings in TreeModel.tellings, counted from 1, in order. */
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
  /** The marks of the marriages, one per couple; a marriage only a character states has its quotation mark instead. */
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

/** The point halfway along a cubic Bezier curve. */
function bezierMid(p0: number, p1: number, p2: number, p3: number): number {
  return (p0 + 3 * p1 + 3 * p2 + p3) / 8;
}

const r = (v: number) => Math.round(v * 2) / 2;

/** Where a curve meets its child's top, from the child's centre: secondary styles to the left, a variant main line to the right. */
const CURVE_END: Readonly<Record<EdgeStyle | 'variant', number>> = { birth: 18, adoptive: 18, variant: 18, divine: -18, begetter: -34, ritual: -50 };

/** Where a spoken curve meets its child's top, from the centre: outside every other line, on the side it comes from, so it crosses none of them. */
const SPOKEN_END = 62;
/** How far above the child the quotation mark of a square spoken line stands. */
const QUOTE_RISE = 8;
/** How far a spoken marriage line stands from the line another telling's narrator draws between the same two. */
const SPOKEN_OFFSET = 14;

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
  // Links of every telling, a character's too, place children; divine parents are placed too, as roots above.
  const placed = layoutTree({
    nodes: persons.map((id) => ({ id, group: houseIndex(id) })),
    parents: persons.flatMap((id) => parentIds(id).map((parent) => ({ child: id, parent }))),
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
  /** Where a bond is stated and how its telling holds it. */
  const statement = (l: KinLink | AssertedLink) => ({
    telling: l.telling,
    sources: l.sources ?? [],
    ...(l.note ? { note: l.note } : {}),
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

  // Geometry: the routing moves rows apart where their lines need room, so it comes before any position is read.
  const squares = list.filter(square);
  const { layout, paths, dropX } = routeTree(placed, squares.map((e) => ({ parents: e.parents!, child: e.child! })));
  squares.forEach((e, i) => (e.d = paths[i]));
  const node = (id: string) => layout.nodes.get(id)!;
  const centreX = (id: string) => node(id).x + NODE_W / 2;
  const tellings = [...new Set(list.flatMap((e) => e.tellings))].sort(byTelling);
  /** The couples a narrator marries. */
  const narrated = new Set(list.filter((e) => e.kind === 'marriage' && !e.spoken).map((e) => junctionId(e.spouses![0], e.spouses![1])));
  /** The numbers a badge shows: each of the edge's tellings in the model's list, counted from 1, in order. */
  const tellingNumbers = (e: TreeEdge) => e.tellings.map((t) => tellings.indexOf(t) + 1).sort((a, b) => a - b);
  list.forEach((e, i) => {
    e.id = `e${i}`;
    if (e.kind === 'marriage') {
      const [a, b] = e.spouses!;
      const j = layout.junctions.get(junctionId(a, b))!;
      const [l, rt] = node(a).x <= node(b).x ? [node(a), node(b)] : [node(b), node(a)];
      let mid: { x: number; y: number };
      if (j.adjacent) {
        e.d = `M${r(l.x + NODE_W)} ${r(l.y + NODE_H / 2)}H${r(rt.x)}`;
        mid = { x: (l.x + NODE_W + rt.x) / 2, y: l.y + NODE_H / 2 };
      } else if (l.gen === rt.gen) {
        e.d = `M${r(l.x + NODE_W / 2)} ${r(l.y + NODE_H)}V${j.y}H${r(rt.x + NODE_W / 2)}V${r(rt.y + NODE_H)}`;
        mid = { x: (l.x + rt.x + NODE_W) / 2, y: j.y };
      } else {
        const [x0, y0, x3, y3] = [l.x + NODE_W / 2, l.y + NODE_H, rt.x + NODE_W / 2, rt.y];
        e.d = `M${r(x0)} ${r(y0)}C${r(x0)} ${j.y + 20} ${r(x3)} ${j.y - 20} ${r(x3)} ${r(y3)}`;
        mid = { x: bezierMid(x0, x0, x3, x3), y: bezierMid(y0, j.y + 20, j.y - 20, y3) };
      }
      if (e.spoken && narrated.has(junctionId(a, b))) {
        // Another telling's narrator marries the two as well: the spoken line runs beside that one, not under it.
        if (j.adjacent) {
          const y = l.y + NODE_H / 2 - SPOKEN_OFFSET;
          e.d = `M${r(l.x + NODE_W)} ${r(y)}H${r(rt.x)}`;
          mid = { ...mid, y };
        } else {
          const [x0, y0, x3, y3] = [l.x + NODE_W / 2 + SPOKEN_OFFSET, l.y + NODE_H, rt.x + NODE_W / 2 - SPOKEN_OFFSET, rt.y + (l.gen === rt.gen ? NODE_H : 0)];
          const [y1, y2] = l.gen === rt.gen ? [j.y + 20, j.y + 20] : [j.y + 20, j.y - 20];
          e.d = `M${r(x0)} ${r(y0)}C${r(x0)} ${y1} ${r(x3)} ${y2} ${r(x3)} ${r(y3)}`;
          mid = { x: bezierMid(x0, x0, x3, x3), y: bezierMid(y0, y1, y2, y3) };
        }
      }
      // On the junction, which the routing may have moved along the line, unless a narrator's marriage has it.
      if (e.spoken) e.quote = { x: narrated.has(junctionId(a, b)) || l.gen !== rt.gen ? r(mid.x) : j.x, y: r(mid.y) };
      if (e.variant) e.badge = { x: r(mid.x + (e.spoken ? SPOKEN_OFFSET : 0)), y: r(mid.y), ns: tellingNumbers(e) };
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
      sy = j.y;
    } else {
      sx = r(dropX.get(e.parents![0]) ?? centreX(e.parents![0]));
      sy = node(e.parents![0]).y + NODE_H;
    }
    if (!square(e)) {
      // A secondary curve ends a little to the side of the child's top, so it never hides a square line arriving
      // there: each secondary style on a side and at a distance of its own, so a begetter and a deity never meet.
      const ex = r(cx + (e.spoken ? Math.sign(sx - cx || 1) * SPOKEN_END : CURVE_END[e.variant && !SECONDARY_STYLES.has(e.style) ? 'variant' : e.style]));
      const dy = Math.max(30, (cy - sy) / 2);
      e.d = `M${sx} ${sy}C${sx} ${r(sy + dy)} ${ex} ${r(cy - dy)} ${ex} ${cy}`;
      const mid = { x: r(bezierMid(sx, sx, ex, ex)), y: r(bezierMid(sy, sy + dy, cy - dy, cy)) };
      if (e.spoken) e.quote = mid;
      if (e.variant) e.badge = { ...mid, x: mid.x + (e.spoken ? SPOKEN_OFFSET : 0), ns: tellingNumbers(e) };
    } else if (e.spoken) {
      // Over the child, where the line is this child's alone, whatever it shares on the way.
      e.quote = { x: Number(/(?:H|^M)([\d.]+)[^H]*$/.exec(e.d)![1]), y: cy - QUOTE_RISE };
    }
    e.hiddenBy = [...new Set([...hiddenBy.get(e.child!)!, ...e.parents!.flatMap((p) => [...hiddenBy.get(p)!])])].sort(compare);
  });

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

