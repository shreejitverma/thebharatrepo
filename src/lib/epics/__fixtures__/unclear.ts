/** What a reader of a drawn tree could be misled by, for the tests of the layout, the routing and the marks. */

import { NODE_H, NODE_W } from '../layout';
import { badgeWidth, TOGGLE } from '../marks';
import { bezierAt, type Point } from '../routing';
import type { TreeEdge, TreeModel } from '../tree';

/** Points along a path of M, V, H and C, close enough together that none skips a box. */
export function pointsOf(d: string): Point[] {
  const out: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  for (const [, command, args] of d.matchAll(/([MVHC])([^MVHC]*)/g)) {
    const n = args.trim().split(/\s+/).map(Number);
    if (command === 'M') at = { x: n[0], y: n[1] };
    else if (command === 'C') {
      const [p1, p2, p3] = [0, 2, 4].map((i) => ({ x: n[i], y: n[i + 1] }));
      for (let k = 1; k <= 80; k++) out.push(bezierAt(k / 80, at, p1, p2, p3));
      at = p3;
    } else {
      const to = command === 'H' ? { x: n[0], y: at.y } : { x: at.x, y: n[0] };
      for (let k = 1; k <= 20; k++) out.push({ x: at.x + ((to.x - at.x) * k) / 20, y: at.y + ((to.y - at.y) * k) / 20 });
      at = to;
    }
  }
  return out;
}

const inside = (n: Point, p: Point) => p.x > n.x + 0.5 && p.x < n.x + NODE_W - 0.5 && p.y > n.y + 0.5 && p.y < n.y + NODE_H - 0.5;
const persons = (e: TreeEdge) => (e.kind === 'marriage' ? e.spouses! : [e.child!, ...e.parents!]);
const label = (e: TreeEdge) => persons(e).join(' ');
const endOf = (e: TreeEdge) => pointsOf(e.d).at(-1)!;

/** Everything about the lines and the marks of a tree that could mislead: a line through a box, or a mark that lies on a box, another mark, a junction or the button of a branch. */
export function unclear(t: TreeModel): string[] {
  const found: string[] = [];
  const marks: { who: string; kind: string; left: number; right: number; y: number }[] = [];
  for (const e of t.edges) {
    if (e.quote) marks.push({ who: label(e), kind: 'quotation mark', left: e.quote.x - 6, right: e.quote.x + 6, y: e.quote.y });
    if (e.badge) {
      const half = badgeWidth(e.badge.ns.join(',')) / 2;
      marks.push({ who: label(e), kind: 'badge', left: e.badge.x - half, right: e.badge.x + half, y: e.badge.y });
    }
    const points = pointsOf(e.d);
    for (const n of t.nodes) if (points.some((p) => inside(n, p))) found.push(`the ${e.d.includes('C') ? 'curve' : 'line'} ${label(e)} runs through ${n.id}`);
  }
  for (const m of marks) for (const n of t.nodes) if (m.right > n.x && m.left < n.x + NODE_W && m.y + 6 > n.y && m.y - 6 < n.y + NODE_H) found.push(`the ${m.kind} of ${m.who} lies on ${n.id}`);
  // The dot of a junction the drawing shows, and the button on the lower edge of a box.
  const round = [...t.junctions.filter((j) => !j.variant).map((j) => ({ what: `the junction ${j.id}`, x: j.x, y: j.y, r: 4.5 })), ...t.nodes.filter((n) => n.collapsible).map((n) => ({ what: `the button of ${n.id}`, x: n.x + TOGGLE.dx, y: n.y + TOGGLE.dy, r: TOGGLE.r }))];
  for (const m of marks) for (const o of round) if (m.right > o.x - o.r && m.left < o.x + o.r && Math.abs(m.y - o.y) < 6 + o.r) found.push(`the ${m.kind} of ${m.who} lies on ${o.what}`);
  marks.forEach((a, i) => {
    for (const b of marks.slice(i + 1)) if (a.right > b.left && a.left < b.right && Math.abs(a.y - b.y) < 12) found.push(`the ${a.kind} of ${a.who} lies on the ${b.kind} of ${b.who}`);
  });
  const ends = new Map<string, TreeEdge>();
  for (const e of t.edges.filter((x) => x.kind === 'descent')) {
    // The lines of one couple, or one parent, to a child may meet; those of two never do.
    const { x } = endOf(e);
    const key = `${e.child} ${x}`;
    const other = ends.get(key);
    if (other && other.parents!.join() !== e.parents!.join()) found.push(`${label(e)} and ${label(other)} end at one point`);
    ends.set(key, e);
  }
  return found;
}
