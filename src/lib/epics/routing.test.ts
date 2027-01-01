/**
 * The lines of a tree (routing.ts), tested as properties: every child's line leads to one couple or parent and to nobody
 * else. Over generated families, a family shaped like the case that failed, and every house the real content draws.
 */

import { describe, expect, it } from 'vitest';
import { loadContentUncached } from '../content/load';
import { hubData } from './hub-data';
import { HUBS } from './hubs';
import { junctionId, layoutTree, NODE_H, NODE_W, type Layout, type LayoutInput } from './layout';
import { COLUMN_CLEAR, routeTree, type Descent } from './routing';

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The straight runs of a path of M, V, H and C. */
function segments(d: string): Segment[] {
  const out: Segment[] = [];
  let x = 0;
  let y = 0;
  for (const [, command, args] of d.matchAll(/([MVHC])([^MVHC]*)/g)) {
    const n = args.trim().split(/\s+/).map(Number);
    if (command === 'M' || command === 'C') [x, y] = n.slice(-2);
    else {
      const next = command === 'V' ? { x, y: n[0] } : { x: n[0], y };
      out.push({ x1: x, y1: y, x2: next.x, y2: next.y });
      ({ x, y } = next);
    }
  }
  return out;
}

const overlap = (a1: number, a2: number, b1: number, b2: number) => Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));
/** Two runs that read as one line: along the same line, or so near that a reader cannot tell, over some length. */
const merged = (p: Segment, q: Segment) =>
  (p.x1 === p.x2 && q.x1 === q.x2 && Math.abs(p.x1 - q.x1) < COLUMN_CLEAR - 0.5 && overlap(p.y1, p.y2, q.y1, q.y2) > 0) || (p.y1 === p.y2 && q.y1 === q.y2 && Math.abs(p.y1 - q.y1) < COLUMN_CLEAR && overlap(p.x1, p.x2, q.x1, q.x2) > 0);

interface Line {
  source: string;
  child: string;
  parents: readonly string[];
  d: string;
}

/** Every way the lines of a tree could mislead: empty when each child's line leads to its own source only. */
function misleading(nodes: Iterable<{ id: string; x: number; y: number }>, lines: readonly Line[], lanes: readonly { id: string; y: number; from: number; to: number }[]): string[] {
  const boxes = [...nodes];
  const drawn = lines.map((l) => ({ ...l, runs: segments(l.d) }));
  const found: string[] = [];
  drawn.forEach((a, i) => {
    for (const b of drawn.slice(i + 1)) if (a.source !== b.source && a.runs.some((p) => b.runs.some((q) => merged(p, q)))) found.push(`${a.source}>${a.child} runs along ${b.source}>${b.child}`);
    for (const n of boxes) {
      if (n.id === a.child || a.parents.includes(n.id)) continue;
      if (a.runs.some((p) => Math.max(p.x1, p.x2) > n.x && Math.min(p.x1, p.x2) < n.x + NODE_W && Math.max(p.y1, p.y2) > n.y && Math.min(p.y1, p.y2) < n.y + NODE_H)) found.push(`${a.source}>${a.child} runs through ${n.id}`);
    }
    // A bus along the edge of a row would read as the edge, or as a line to every box it passes.
    for (const p of a.runs) if (p.y1 === p.y2 && boxes.some((n) => overlap(p.x1, p.x2, n.x, n.x + NODE_W) > 0 && Math.min(Math.abs(p.y1 - n.y), Math.abs(p.y1 - n.y - NODE_H)) < 8)) found.push(`${a.source}>${a.child} runs along the edge of a row`);
    // A line that starts on a marriage lane starts on its own.
    const [start] = a.runs;
    for (const lane of lanes) if (lane.id !== a.source && Math.abs(lane.y - start.y1) < 1 && start.x1 > lane.from && start.x1 < lane.to) found.push(`${a.source}>${a.child} starts on the marriage ${lane.id}`);
  });
  lanes.forEach((a, i) => {
    for (const b of lanes.slice(i + 1)) if (Math.abs(a.y - b.y) < COLUMN_CLEAR && overlap(a.from, a.to, b.from, b.to) > 0) found.push(`marriages ${a.id} and ${b.id} share a line`);
  });
  return found;
}

function lanesOf(layout: Layout) {
  const centre = (id: string) => layout.nodes.get(id)!.x + NODE_W / 2;
  return [...layout.junctions.values()]
    .filter((j) => !j.adjacent && layout.nodes.get(j.a)!.gen === layout.nodes.get(j.b)!.gen)
    .map((j) => ({ id: j.id, y: j.y, from: Math.min(centre(j.a), centre(j.b)), to: Math.max(centre(j.a), centre(j.b)) }));
}

/** A family routed as buildTree routes it: two married parents share one line, any other parent has one of their own. */
function route(input: LayoutInput) {
  const married = new Set(input.marriages.map((m) => junctionId(m.a, m.b)));
  const parents = new Map<string, string[]>();
  for (const { child, parent } of input.parents) if (child !== parent) parents.set(child, [...new Set([...(parents.get(child) ?? []), parent])].sort());
  const descents: Descent[] = [...parents].flatMap(([child, ps]) => (ps.length === 2 && married.has(junctionId(ps[0], ps[1])) ? [{ parents: ps, child }] : ps.map((p) => ({ parents: [p], child }))));
  const placed = layoutTree(input);
  const routed = routeTree(placed, descents);
  const lines = descents.map((d, i) => ({ source: d.parents.length === 2 ? junctionId(d.parents[0], d.parents[1]) : d.parents[0], child: d.child, parents: d.parents, d: routed.paths[i].d }));
  return { placed, routed, lines, problems: misleading(routed.layout.nodes.values(), lines, lanesOf(routed.layout)) };
}

const people = (...ids: string[]) => ids.map((id) => ({ id }));

describe('the lines of a tree', () => {
  // The case that failed (/mahabharata/tree/kuru): one queen of five brothers, one of whom has another wife. The
  // midpoints of two couples who do not stand side by side fell on one vertical, and all their marriages on one line.
  const polyandry: LayoutInput = {
    nodes: people('q', 'b1', 'b2', 'b3', 'b4', 'b5', 'w2', 'w3', 'c1', 'c2', 'c3', 'c4', 'c5', 'g', 'a'),
    marriages: [...['b1', 'b2', 'b3', 'b4', 'b5'].map((b) => ({ a: 'q', b })), { a: 'b2', b: 'w2' }, { a: 'b3', b: 'w3' }],
    parents: [...[1, 2, 3, 4, 5].flatMap((i) => [{ child: `c${i}`, parent: 'q' }, { child: `c${i}`, parent: `b${i}` }]), { child: 'g', parent: 'b2' }, { child: 'g', parent: 'w2' }, { child: 'a', parent: 'b3' }, { child: 'a', parent: 'w3' }],
  };

  it('gives every couple of a queen with five husbands a marriage line and a drop of its own', () => {
    const { routed, lines, problems } = route(polyandry);
    expect(problems).toEqual([]);
    expect(lanesOf(routed.layout).length).toBeGreaterThan(2);
    // Two couples never start their descent at one place.
    const starts = lines.map((l) => ({ source: l.source, at: l.d.split(/[VH]/)[0] }));
    expect(new Set(starts.map((s) => s.at)).size).toBe(new Set(starts.map((s) => s.source)).size);
  });

  it('is what the unrouted midpoints were not', () => {
    const { placed } = route(polyandry);
    const ys = lanesOf(placed).map((l) => l.y);
    expect(new Set(ys).size).toBeLessThan(ys.length);
  });

  it('leads a child of two separate fathers to each by a line of its own', () => {
    const { lines, problems } = route({ nodes: people('f', 'g', 'c'), marriages: [], parents: [{ child: 'c', parent: 'f' }, { child: 'c', parent: 'g' }] });
    expect(problems).toEqual([]);
    expect(new Set(lines.map((l) => segments(l.d).at(-1)!.x1)).size).toBe(2);
  });

  it('passes a row between by a free column, never through a box', () => {
    // The father stands two rows above the child, whose mother is three generations deep, straight over a cousin.
    const { problems } = route({
      nodes: people('r', 'm1', 'm2', 'f', 'x', 'y', 'c'),
      marriages: [],
      parents: [{ child: 'm1', parent: 'r' }, { child: 'x', parent: 'r' }, { child: 'y', parent: 'r' }, { child: 'm2', parent: 'm1' }, { child: 'c', parent: 'm2' }, { child: 'c', parent: 'r' }, { child: 'f', parent: 'x' }],
    });
    expect(problems).toEqual([]);
  });

  it('holds on generated families, with every row and lane below the one above', () => {
    let seed = 11;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let round = 0; round < 60; round++) {
      const generationsOf = Array.from({ length: 3 + Math.floor(rand() * 3) }, (_, g) => Array.from({ length: 2 + Math.floor(rand() * 7) }, (_, i) => `g${g}p${i}`));
      const marriages: { a: string; b: string }[] = [];
      const parents: { child: string; parent: string }[] = [];
      generationsOf.forEach((row, g) => {
        for (let k = 0; k < row.length; k++) if (rand() < 0.7) marriages.push({ a: row[k], b: row[Math.floor(rand() * row.length)] });
        if (g === 0) return;
        const above = generationsOf[g - 1];
        for (const child of row) {
          const couples = marriages.filter((m) => above.includes(m.a) && m.a !== m.b);
          if (couples.length && rand() < 0.7) {
            const { a, b } = couples[Math.floor(rand() * couples.length)];
            parents.push({ child, parent: a }, { child, parent: b });
          } else if (rand() < 0.6) parents.push({ child, parent: above[Math.floor(rand() * above.length)] });
        }
      });
      const { routed, problems } = route({ nodes: people(...generationsOf.flat()), marriages: marriages.filter((m) => m.a !== m.b), parents });
      expect(problems, `round ${round}`).toEqual([]);
      const ys = [...new Set([...routed.layout.nodes.values()].sort((a, b) => a.gen - b.gen).map((n) => n.y))];
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(NODE_H);
      for (const l of lanesOf(routed.layout)) expect(l.y).toBeLessThan(routed.layout.height);
    }
  });

  it('is the same whatever order the family comes in', () => {
    const reversed = { nodes: [...polyandry.nodes].reverse(), marriages: [...polyandry.marriages].reverse(), parents: [...polyandry.parents].reverse() };
    const paths = (input: LayoutInput) => route(input).lines.map((l) => `${l.source}>${l.child} ${l.d}`).sort();
    expect(paths(reversed)).toEqual(paths(polyandry));
  });
});

describe('the trees of the real houses', () => {
  const g = loadContentUncached();
  for (const hub of HUBS) {
    const d = hubData(g, hub);
    it.each([['every house together', d.combined] as const, ...d.trees])(`${hub.id}, %s: every line leads to one couple or parent`, (_name, t) => {
      const lines = t.edges.filter((e) => e.kind === 'descent' && !e.d.includes('C')).map((e) => ({ source: e.parents!.length === 2 ? junctionId(e.parents![0], e.parents![1]) : e.parents![0], child: e.child!, parents: e.parents!, d: e.d }));
      const lanes = t.edges
        .filter((e) => e.kind === 'marriage' && e.d.includes('V'))
        .map((e) => {
          const run = segments(e.d).find((s) => s.y1 === s.y2)!;
          return { id: junctionId(e.spouses![0], e.spouses![1]), y: run.y1, from: Math.min(run.x1, run.x2), to: Math.max(run.x1, run.x2) };
        });
      expect(misleading(t.nodes, lines, lanes)).toEqual([]);
    });
  }
});
