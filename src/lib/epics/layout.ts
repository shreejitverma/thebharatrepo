/**
 * The layered layout of a family tree, computed when the site is built (docs/ramayana/design.md, decision 7).
 *
 * 1. Generations by birth depth (houses.ts, generations): a child sits a row below its deepest parent, spouses share
 *    a row, and a parent with no parents of their own sits just above their highest child.
 * 2. Units: the persons of a row joined by marriage are one unit, kept side by side. A person with several spouses
 *    stands in the middle, the spouses alternating left and right.
 * 3. Order: barycentric sweeps, down and up, sort each row's units by the mean position of their parents (going
 *    down) or children (going up), ties kept in the previous order, so the result is deterministic.
 * 4. Position: each pass asks every unit for the x that centres it over its children (up) or under its parents
 *    (down) and places the row by isotonic regression (pool adjacent violators): the positions closest to those
 *    wishes, in least squares, that keep the row's order and its minimum gaps. Nothing in a row can overlap.
 * 5. Junctions: every marriage gets a junction node between the spouses, which descent lines start from. Where the lines
 *    themselves run, and how far apart the rows stand for them, is routing.ts.
 *
 * Pure and deterministic: the same input gives the same output, whatever order its arrays come in.
 */

import { generations } from './houses';

export const NODE_W = 152;
/** Three lines of text (text.ts, boxText) clear of the collapse button on the lower edge. */
export const NODE_H = 64;
/** Between spouses, wide enough for the junction mark; a couple whose line carries a wider mark stands farther apart (LayoutInput.marriages). */
export const SPOUSE_GAP = 28;
/** Between units of one row. */
export const UNIT_GAP = 28;
export const ROW_GAP = 76;
export const ROW_H = NODE_H + ROW_GAP;
export const MARGIN = 24;

export interface LayoutInput {
  /** Every person the tree draws. `group` (a house) only seeds the first order, so a house starts together. */
  nodes: readonly { id: string; group?: number }[];
  /** child -> parent links. A `doubtful` one gives way where the links contradict each other (houses.ts, generations). */
  parents: readonly { child: string; parent: string; doubtful?: boolean }[];
  /** `gap` is the room the couple's line needs between them when they stand side by side, if more than SPOUSE_GAP. */
  marriages: readonly { a: string; b: string; gap?: number }[];
}

export interface PlacedNode {
  id: string;
  /** Left edge and top. */
  x: number;
  y: number;
  gen: number;
}

export interface PlacedJunction {
  /** "<a>+<b>", the two ids in order. */
  id: string;
  a: string;
  b: string;
  x: number;
  y: number;
  /** True when the spouses stand side by side, so the marriage line is straight. */
  adjacent: boolean;
}

export interface Layout {
  width: number;
  height: number;
  nodes: Map<string, PlacedNode>;
  junctions: Map<string, PlacedJunction>;
  /** Rows, top first, each the node ids left to right. */
  rows: string[][];
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function junctionId(a: string, b: string): string {
  return a < b ? `${a}+${b}` : `${b}+${a}`;
}

/** One unit: persons of a row joined by marriage, in left-to-right order. */
interface Unit {
  members: string[];
  width: number;
  /** Offset of each member's centre from the unit's left edge. */
  offset: Map<string, number>;
  key: string;
}

function makeUnit(members: string[], gapOf: (a: string, b: string) => number): Unit {
  const offset = new Map<string, number>();
  let width = 0;
  members.forEach((m, i) => {
    if (i) width += gapOf(members[i - 1], m);
    offset.set(m, width + NODE_W / 2);
    width += NODE_W;
  });
  return { members, width, offset, key: [...members].sort(compare)[0] };
}

/** Orders a marriage component: the most married person in the middle, spouses alternating left and right; others by breadth from there. */
function arrange(component: string[], spouses: ReadonlyMap<string, readonly string[]>, rank: (id: string) => number): string[] {
  if (component.length === 1) return component;
  const inside = new Set(component);
  const degree = (id: string) => (spouses.get(id) ?? []).filter((s) => inside.has(s)).length;
  const centre = [...component].sort((a, b) => degree(b) - degree(a) || rank(a) - rank(b) || compare(a, b))[0];
  const line: string[] = [centre];
  const placed = new Set([centre]);
  const queue = [centre];
  let right = true;
  while (queue.length) {
    const id = queue.shift()!;
    const next = (spouses.get(id) ?? []).filter((s) => inside.has(s) && !placed.has(s)).sort((a, b) => rank(a) - rank(b) || compare(a, b));
    for (const s of next) {
      placed.add(s);
      queue.push(s);
      // Beside the person they married, on the side with room: alternate around the centre.
      const at = line.indexOf(id);
      if (id === centre) {
        if (right) line.splice(line.length, 0, s);
        else line.unshift(s);
        right = !right;
      } else if (at === 0) line.unshift(s);
      else if (at === line.length - 1) line.push(s);
      else line.splice(at + (at < line.indexOf(centre) ? 0 : 1), 0, s);
    }
  }
  for (const id of component) if (!placed.has(id)) line.push(id);
  return line;
}

/**
 * Pool adjacent violators: positions as close as possible (least squares, weighted) to `want`, in the given order,
 * each at least `gap[i]` after the one before it.
 */
export function placeRow(want: readonly number[], weight: readonly number[], gap: readonly number[]): number[] {
  // Shift out the gaps, so the constraint becomes z non-decreasing.
  const shift: number[] = [];
  let acc = 0;
  for (let i = 0; i < want.length; i++) {
    if (i > 0) acc += gap[i];
    shift.push(acc);
  }
  const blocks: { sum: number; weight: number; count: number }[] = [];
  for (let i = 0; i < want.length; i++) {
    blocks.push({ sum: (want[i] - shift[i]) * weight[i], weight: weight[i], count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.weight <= last.sum / last.weight) break;
      blocks.pop();
      prev.sum += last.sum;
      prev.weight += last.weight;
      prev.count += last.count;
    }
  }
  const out: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.count; k++) out.push(b.sum / b.weight + shift[out.length]);
  return out;
}

export function layoutTree(input: LayoutInput): Layout {
  const ids = [...new Set(input.nodes.map((n) => n.id))].sort(compare);
  const idSet = new Set(ids);
  const group = new Map(input.nodes.map((n) => [n.id, n.group ?? 0]));
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const firm = new Set<string>();
  for (const { child, parent, doubtful } of input.parents) {
    if (!doubtful) firm.add(`${child} ${parent}`);
    if (!idSet.has(child) || !idSet.has(parent) || child === parent) continue;
    if (!(parentsOf.get(child) ?? []).includes(parent)) parentsOf.set(child, [...(parentsOf.get(child) ?? []), parent].sort(compare));
    if (!(childrenOf.get(parent) ?? []).includes(child)) childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child].sort(compare));
  }
  const spouses = new Map<string, string[]>();
  const marriages = new Map<string, { a: string; b: string; gap: number }>();
  for (const { a, b, gap } of input.marriages) {
    if (!idSet.has(a) || !idSet.has(b) || a === b) continue;
    const [x, y] = a < b ? [a, b] : [b, a];
    marriages.set(junctionId(x, y), { a: x, b: y, gap: Math.max(SPOUSE_GAP, gap ?? 0, marriages.get(junctionId(x, y))?.gap ?? 0) });
    for (const [p, q] of [[x, y], [y, x]]) if (!(spouses.get(p) ?? []).includes(q)) spouses.set(p, [...(spouses.get(p) ?? []), q].sort(compare));
  }

  const gen = generations(ids, (id) => parentsOf.get(id) ?? [], (id) => spouses.get(id) ?? [], (child, parent) => !firm.has(`${child} ${parent}`));
  const depth = Math.max(0, ...gen.values()) + 1;

  // Units per row: marriage components within the row.
  const initialRank = (id: string) => group.get(id) ?? 0;
  const rows: Unit[][] = Array.from({ length: depth }, () => []);
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const g = gen.get(id)!;
    const component: string[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const x = stack.pop()!;
      component.push(x);
      for (const s of spouses.get(x) ?? []) {
        if (seen.has(s) || gen.get(s) !== g) continue;
        seen.add(s);
        stack.push(s);
      }
    }
    rows[g].push(makeUnit(arrange(component.sort(compare), spouses, initialRank), (a, b) => marriages.get(junctionId(a, b))?.gap ?? SPOUSE_GAP));
  }
  const unitGroup = (u: Unit) => Math.min(...u.members.map((m) => group.get(m) ?? 0));
  for (const row of rows) row.sort((a, b) => unitGroup(a) - unitGroup(b) || compare(a.key, b.key));

  // Barycentric ordering on ranks.
  const rankOf = new Map<string, number>();
  const rerank = () => {
    for (const row of rows) {
      let r = 0;
      for (const u of row) for (const m of u.members) rankOf.set(m, r++);
    }
  };
  rerank();
  const sweep = (row: Unit[], neighbours: (id: string) => readonly string[]) => {
    const keyed = row.map((u, i) => {
      const ranks = u.members.flatMap((m) => neighbours(m).map((n) => rankOf.get(n)!));
      return { u, i, bary: ranks.length ? ranks.reduce((s, x) => s + x, 0) / ranks.length : undefined };
    });
    // A unit with no neighbours keeps its place relative to its row: it takes the barycentre of its old position.
    const anchored = keyed.map((k) => ({ ...k, bary: k.bary ?? rankOf.get(k.u.members[0])! }));
    anchored.sort((a, b) => a.bary - b.bary || a.i - b.i);
    return anchored.map((k) => k.u);
  };
  const parentsIn = (id: string) => parentsOf.get(id) ?? [];
  const childrenIn = (id: string) => childrenOf.get(id) ?? [];
  for (let pass = 0; pass < 6; pass++) {
    for (let g = 1; g < depth; g++) {
      rows[g] = sweep(rows[g], parentsIn);
      rerank();
    }
    for (let g = depth - 2; g >= 0; g--) {
      rows[g] = sweep(rows[g], childrenIn);
      rerank();
    }
  }
  for (let g = 1; g < depth; g++) {
    rows[g] = sweep(rows[g], parentsIn);
    rerank();
  }

  // Positions: pack, then alternate passes that centre units over their children and under their parents.
  const left = new Map<Unit, number>();
  const unitOf = new Map<string, Unit>();
  for (const row of rows) {
    let x = 0;
    for (const u of row) {
      left.set(u, x);
      for (const m of u.members) unitOf.set(m, u);
      x += u.width + UNIT_GAP;
    }
  }
  const centre = (id: string) => left.get(unitOf.get(id)!)! + unitOf.get(id)!.offset.get(id)!;
  /** Where the descent from a set of parents starts: their junction if two of them married, else their mean centre. */
  const anchor = (parents: readonly string[]) => (parents.length ? parents.reduce((s, p) => s + centre(p), 0) / parents.length : undefined);

  const place = (row: Unit[], wish: (u: Unit) => { x: number; w: number } | undefined) => {
    if (!row.length) return;
    const want: number[] = [];
    const weight: number[] = [];
    const gap: number[] = [];
    row.forEach((u, i) => {
      const w = wish(u);
      want.push(w ? w.x : left.get(u)!);
      weight.push(w ? w.w : 0.05);
      gap.push(i === 0 ? 0 : row[i - 1].width + UNIT_GAP);
    });
    placeRow(want, weight, gap).forEach((x, i) => left.set(row[i], x));
  };
  const down = (u: Unit) => {
    const wishes = u.members.flatMap((m) => {
      const a = anchor(parentsIn(m));
      return a === undefined ? [] : [a - u.offset.get(m)!];
    });
    return wishes.length ? { x: wishes.reduce((s, x) => s + x, 0) / wishes.length, w: wishes.length } : undefined;
  };
  const up = (u: Unit) => {
    const wishes = u.members.flatMap((m) => {
      const kids = childrenIn(m);
      if (!kids.length) return [];
      const mean = kids.reduce((s, c) => s + centre(c), 0) / kids.length;
      return [mean - u.offset.get(m)!];
    });
    return wishes.length ? { x: wishes.reduce((s, x) => s + x, 0) / wishes.length, w: wishes.length } : undefined;
  };
  for (let pass = 0; pass < 8; pass++) {
    for (let g = depth - 2; g >= 0; g--) place(rows[g], up);
    for (let g = 1; g < depth; g++) place(rows[g], down);
  }
  for (let g = depth - 2; g >= 0; g--) place(rows[g], up);

  const minX = Math.min(...[...left.values()]);
  const round = (v: number) => Math.round(v * 2) / 2;
  const nodes = new Map<string, PlacedNode>();
  let width = 0;
  rows.forEach((row, g) => {
    for (const u of row) {
      const x0 = left.get(u)! - minX + MARGIN;
      u.members.forEach((m) => {
        const x = round(x0 + u.offset.get(m)! - NODE_W / 2);
        nodes.set(m, { id: m, x, y: MARGIN + g * ROW_H, gen: g });
        width = Math.max(width, x + NODE_W + MARGIN);
      });
    }
  });
  const junctions = new Map<string, PlacedJunction>();
  for (const [id, { a, b }] of [...marriages].sort(([x], [y]) => compare(x, y))) {
    const na = nodes.get(a)!;
    const nb = nodes.get(b)!;
    const sameRow = na.gen === nb.gen;
    const ua = unitOf.get(a)!;
    const adjacent = sameRow && ua === unitOf.get(b) && Math.abs(ua.members.indexOf(a) - ua.members.indexOf(b)) === 1;
    const [l, r] = na.x <= nb.x ? [na, nb] : [nb, na];
    const x = adjacent ? (l.x + NODE_W + r.x) / 2 : (l.x + r.x + NODE_W) / 2;
    const y = adjacent ? l.y + NODE_H / 2 : Math.max(l.y, r.y) + NODE_H + 10;
    junctions.set(id, { id, a, b, x: round(x), y: round(y), adjacent });
  }
  return { width: Math.max(width, MARGIN * 2 + NODE_W), height: MARGIN * 2 + depth * ROW_H - ROW_GAP, nodes, junctions, rows: rows.map((row) => row.flatMap((u) => u.members)) };
}
