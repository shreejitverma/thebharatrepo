/**
 * Where the lines of a family tree run, once its boxes are placed (layout.ts): so that every child's line leads to one
 * couple, or one parent, and to nobody else.
 *
 * The space under a row holds, from the top: lanes for the marriages of spouses who do not stand side by side, one
 * lane to a marriage wherever two would overlap; then buses, the horizontal runs of descent, one level to a source
 * wherever two would overlap. Between them run verticals: the drop from a couple's junction or a parent's box, and the
 * arrival over each child. No two verticals of different sources share a column in the same space, and none runs
 * through a box: a drop is moved along its marriage line or its box until it is clear, and a line to a lower row turns
 * into a free column to pass the rows between. A row moves down when the space above it needs more lines than fit.
 *
 * The lines that are not square (a deity's share, a variant, what a character says: tree.ts) are curves. A curve bends
 * only in the spaces between rows, where no box stands, and passes each row between its parent and its child by a free
 * column of its own, so it runs through nobody's box either, however far above the child the parent stands. The curves
 * to one child end side by side on its top edge, never on one point: a child of two fathers has two lines to follow.
 *
 * Pure and deterministic.
 */

import { junctionId, MARGIN, NODE_H, NODE_W, ROW_GAP, type Layout } from './layout';

/** From a row's boxes to its first marriage lane, and between lanes. */
const LANE_TOP = 10;
const LANE_STEP = 8;
/** Between bus levels, and from the last bus to the children below. */
const BUS_STEP = 7;
const BUS_END = 14;
/** From the first bus to the children where few buses share a space. */
const BUS_START = 42;
/** Two buses share a level only this far apart. */
const BUS_CLEAR = 12;
/** Two verticals of different sources are at least this far apart. */
export const COLUMN_CLEAR = 5;
/** And this far where a line has the room to move: near enough to be told apart only up close is not enough. */
const COLUMN_ROOMY = 16;
/** Where the lines of a child with several square descents arrive, from its centre: clear of the ends of the secondary curves (CURVE_END in tree.ts). */
const ARRIVALS = [0, 8, -8, 26, -26];
/** And where those arrive that carry a mark just above the child, when there are several: a mark's width apart. */
const MARKED_ARRIVALS = [-26, 26, 40, -40];
/** Between the ends of two curves that would meet a child at one point, and how far from its centre an end may be (the corners are round). */
const END_STEP = 7;
const END_REACH = NODE_W / 2 - 7;

/** A square line of descent: from one parent, or from the junction of a married couple, to a child. */
export interface Descent {
  parents: readonly string[];
  child: string;
  /** It carries a mark where it arrives over the child (the quotation mark of a spoken line). */
  marked?: boolean;
}

/** A curved line of descent, which ends beside the square ones. */
export interface CurvedDescent extends Descent {
  /** Where it meets the child's top, from the centre. */
  end: number;
  /** The end is on the side the line comes from, whichever that is. */
  sided?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface RoutedCurve {
  d: string;
  /** Places on the line for its mark, the best first: all in the spaces between rows. */
  spots: Point[];
}

export interface Routes {
  layout: Layout;
  /** The SVG path of each descent, in the order given. */
  paths: string[];
  /** The curves, in the order given. */
  curves: RoutedCurve[];
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const round = (v: number) => Math.round(v * 2) / 2;
const sourceOf = (d: Descent) => (d.parents.length === 2 ? junctionId(d.parents[0], d.parents[1]) : d.parents[0]);

/** 0, 1, -1, 2, -2 ... steps, up to `reach` from zero: the nearest places first. */
function outward(step: number, reach: number): number[] {
  const out = [0];
  for (let k = 1; k * step <= reach; k++) out.push(k * step, -k * step);
  return out;
}

/** Where along a curve a mark may sit: its middle first. */
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74];

/** The point at `t` along a cubic Bezier curve. */
export function bezierAt(t: number, p0: Point, p1: Point, p2: Point, p3: Point): Point {
  const u = 1 - t;
  const mix = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return { x: round(mix(p0.x, p1.x, p2.x, p3.x)), y: round(mix(p0.y, p1.y, p2.y, p3.y)) };
}

/** The places a mark may sit on a cubic Bezier curve, the middle first. */
export function spotsAlong(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  return ALONG.map((t) => bezierAt(t, p0, p1, p2, p3));
}

/** Gives each span the first level it fits on, `clear` away from the spans already there. Returns the number of levels. */
function assignLevels(spans: { from: number; to: number; level: number }[], clear: number): number {
  const ends: number[] = [];
  for (const s of spans) {
    let level = ends.findIndex((end) => end + clear < s.from);
    if (level < 0) level = ends.length;
    ends[level] = s.to;
    s.level = level;
  }
  return ends.length;
}

export function routeTree(placed: Layout, descents: readonly Descent[], curved: readonly CurvedDescent[] = []): Routes {
  const node = (id: string) => placed.nodes.get(id)!;
  const centre = (id: string) => node(id).x + NODE_W / 2;
  const depth = placed.rows.length;

  // Marriage lanes, by row.
  const lanes = Array.from({ length: depth }, () => [] as { id: string; from: number; to: number; level: number }[]);
  for (const j of placed.junctions.values()) {
    if (j.adjacent || node(j.a).gen !== node(j.b).gen) continue;
    const [from, to] = [centre(j.a), centre(j.b)].sort((a, b) => a - b);
    lanes[node(j.a).gen].push({ id: j.id, from, to, level: 0 });
  }
  const laneCount = lanes.map((row) => {
    row.sort((a, b) => a.from - b.from || a.to - b.to || compare(a.id, b.id));
    return assignLevels(row, BUS_CLEAR);
  });
  const laneOf = new Map(lanes.flat().map((l) => [l.id, l.level]));

  // Nets: a source and those of its children who stand in one row. Space g is the one under row g.
  interface Net {
    source: string;
    from: number;
    to: number;
    children: string[];
    column: number;
    turn?: { from: number; to: number; level: number };
    bus: { from: number; to: number; level: number };
  }
  const nets = new Map<string, Net>();
  const sourceRow = new Map<string, number>();
  const sourcesOf = new Map<string, string[]>();
  const marked = new Set<string>();
  for (const d of descents) {
    const source = sourceOf(d);
    if (d.marked) marked.add(`${source} ${d.child}`);
    const from = Math.max(...d.parents.map((p) => node(p).gen));
    const to = node(d.child).gen;
    sourceRow.set(source, from);
    const key = `${source} ${to}`;
    const net = nets.get(key);
    if (!net) nets.set(key, { source, from, to, children: [d.child], column: 0, bus: { from: 0, to: 0, level: 0 } });
    else if (!net.children.includes(d.child)) net.children.push(d.child);
    if (!(sourcesOf.get(d.child) ?? []).includes(source)) sourcesOf.set(d.child, [...(sourcesOf.get(d.child) ?? []), source].sort(compare));
  }
  const netList = [...nets.values()].sort((a, b) => compare(a.source, b.source) || a.to - b.to);
  const sourceX = (source: string) => placed.junctions.get(source)?.x ?? centre(source);
  const arrivals = new Map<string, number>();
  for (const [child, sources] of sourcesOf) {
    const withMark = sources.filter((s) => marked.has(`${s} ${child}`));
    // One mark has room beside plain lines; several are set apart, in the order their lines come in from the left.
    const plain = withMark.length > 1 ? sources.filter((s) => !withMark.includes(s)) : sources;
    plain.forEach((s, i) => arrivals.set(`${s} ${child}`, ARRIVALS[i] ?? 0));
    if (plain === sources) continue;
    const places = [...(plain.length === 0 && withMark.length % 2 ? [0] : []), ...MARKED_ARRIVALS].slice(0, withMark.length).sort((a, b) => a - b);
    withMark.sort((a, b) => sourceX(a) - sourceX(b) || compare(a, b)).forEach((s, i) => arrivals.set(`${s} ${child}`, places[i] ?? 0));
  }
  const arrival = (source: string, child: string) => round(centre(child) + arrivals.get(`${source} ${child}`)!);

  // Columns in use, by space: the arrivals over children, and the ends of the marriage lines under a row.
  const columns = Array.from({ length: depth }, () => [] as { x: number; source: string }[]);
  for (const [child, sources] of sourcesOf) for (const s of sources) columns[Math.max(0, node(child).gen - 1)].push({ x: arrival(s, child), source: s });
  lanes.forEach((row, g) => row.forEach((l) => columns[g].push({ x: l.from, source: '' }, { x: l.to, source: '' })));
  /** How badly a column at `x` meets the others: a real clash outweighs any number of tight neighbours. */
  const clashes = (x: number, source: string, first: number, last: number) => {
    let n = 0;
    for (let g = first; g <= last; g++) {
      for (const c of columns[g]) {
        if (c.source === source) continue;
        const apart = Math.abs(c.x - x);
        if (apart < COLUMN_CLEAR) n += 1000;
        else if (apart < COLUMN_ROOMY) n++;
      }
    }
    return n;
  };
  /** The nearest place that meets nothing, else the one that meets the least. */
  const clearest = (places: readonly number[], count: (x: number) => number) => {
    let best = places[0];
    let least = Infinity;
    for (const x of places) {
      const n = count(x);
      if (n < least) [best, least] = [x, n];
      if (n === 0) break;
    }
    return best;
  };

  // Drops: those with the least room to move choose first.
  const startOf = (source: string): { x: number; places: number[]; room: number } => {
    const j = placed.junctions.get(source);
    if (!j) return { x: centre(source), places: outward(8, NODE_W / 2 - 12), room: 1 };
    if (j.adjacent) return { x: j.x, places: outward(5, 10), room: 0 };
    const half = Math.abs(centre(j.a) - centre(j.b)) / 2;
    return { x: j.x, places: outward(8, Math.max(0, half - 8)), room: 2 };
  };
  const drop = new Map<string, number>();
  const starts = [...sourceRow.keys()].map((source) => ({ source, ...startOf(source) })).sort((a, b) => a.room - b.room || compare(a.source, b.source));
  for (const s of starts) {
    const row = sourceRow.get(s.source)!;
    const x = clearest(s.places.map((p) => round(s.x + p)), (at) => clashes(at, s.source, row, row));
    drop.set(s.source, x);
    columns[row].push({ x, source: s.source });
  }

  // The column of a net that passes other rows: clear of every box on the way.
  const inBox = (x: number, first: number, last: number) => {
    for (let g = first; g <= last; g++) for (const id of placed.rows[g]) if (x > node(id).x - COLUMN_CLEAR && x < node(id).x + NODE_W + COLUMN_CLEAR) return true;
    return false;
  };
  for (const net of netList) {
    net.column = drop.get(net.source)!;
    if (net.to - net.from < 2) continue;
    if (inBox(net.column, net.from + 1, net.to - 1) || clashes(net.column, net.source, net.from + 1, net.to - 1) >= 1000) {
      const start = net.column;
      const places = outward(6, placed.width).map((p) => round(start + p)).filter((x) => x >= MARGIN / 2 && x <= placed.width - MARGIN / 2 && !inBox(x, net.from + 1, net.to - 1));
      if (places.length) net.column = clearest(places, (x) => clashes(x, net.source, net.from, net.to - 1));
      if (net.column !== start) net.turn = { from: Math.min(start, net.column), to: Math.max(start, net.column), level: 0 };
    }
    for (let g = net.from; g < net.to; g++) columns[g].push({ x: net.column, source: net.source });
  }

  // Buses, by space.
  const buses = Array.from({ length: depth }, () => [] as { from: number; to: number; level: number; source: string }[]);
  for (const net of netList) {
    const xs = [net.column, ...net.children.map((c) => arrival(net.source, c))];
    Object.assign(net.bus, { from: Math.min(...xs), to: Math.max(...xs) });
    buses[Math.max(0, net.to - 1)].push(Object.assign(net.bus, { source: net.source }));
    if (net.turn) buses[net.from].push(Object.assign(net.turn, { source: net.source }));
  }
  const busCount = buses.map((space) => {
    space.sort((a, b) => a.from - b.from || a.to - b.to || compare(a.source, b.source));
    return assignLevels(space, BUS_CLEAR);
  });

  // Rows: each as far below the one above as the lines between them need.
  const busReach = (g: number) => Math.max(BUS_START, BUS_END + (busCount[g] - 1) * BUS_STEP);
  const rowY: number[] = [MARGIN];
  for (let g = 0; g + 1 < depth; g++) {
    const needed = (laneCount[g] ? LANE_TOP + laneCount[g] * LANE_STEP : 0) + busReach(g);
    rowY.push(rowY[g] + NODE_H + Math.max(ROW_GAP, needed));
  }
  // The last row has no space under it to widen, but its lanes still need to fit in the drawing.
  const foot = Math.max(MARGIN, laneCount[depth - 1] ? LANE_TOP + laneCount[depth - 1] * LANE_STEP + MARGIN / 2 : 0);
  const busY = (g: number, level: number) => rowY[g + 1] - busReach(g) + level * BUS_STEP;

  const nodes = new Map([...placed.nodes].map(([id, n]) => [id, { ...n, y: rowY[n.gen] }]));
  const junctions = new Map(
    [...placed.junctions].map(([id, j]) => {
      const row = Math.max(node(j.a).gen, node(j.b).gen);
      const y = rowY[row] + (j.adjacent ? NODE_H / 2 : NODE_H + LANE_TOP + (laneOf.get(id) ?? 0) * LANE_STEP);
      return [id, { ...j, x: drop.get(id) ?? j.x, y }];
    }),
  );

  const paths = descents.map((d) => {
    const source = sourceOf(d);
    const net = nets.get(`${source} ${node(d.child).gen}`)!;
    const sx = drop.get(source)!;
    const sy = junctions.get(source)?.y ?? rowY[net.from] + NODE_H;
    const cx = arrival(source, d.child);
    const cy = rowY[net.to];
    const turn = net.turn ? `V${busY(net.from, net.turn.level)}H${net.column}` : '';
    return net.column === cx ? `M${sx} ${sy}${turn}V${cy}` : `M${sx} ${sy}${turn}V${busY(net.to - 1, net.bus.level)}H${cx}V${cy}`;
  });

  // Curves. The gap between two spouses is theirs: a line down through it would read as their child's.
  const walls = placed.rows.map((row, g) => {
    const spans = row.map((id) => ({ from: node(id).x, to: node(id).x + NODE_W }));
    for (const j of placed.junctions.values()) if (j.adjacent && node(j.a).gen === g) spans.push({ from: Math.min(node(j.a).x, node(j.b).x), to: Math.max(node(j.a).x, node(j.b).x) + NODE_W });
    return spans;
  });
  /** The verticals that pass each row: of the square lines, then of each curve as it is routed. */
  const passes = Array.from({ length: depth }, () => [] as number[]);
  for (const net of netList) for (let g = net.from + 1; g < net.to; g++) passes[g].push(net.column);
  const freeColumn = (g: number, want: number): number => {
    const places = outward(2, placed.width)
      .map((p) => round(want + p))
      .filter((x) => x >= MARGIN / 2 && x <= placed.width - MARGIN / 2 && !walls[g].some((w) => x > w.from - COLUMN_CLEAR && x < w.to + COLUMN_CLEAR));
    return places.find((x) => passes[g].every((other) => Math.abs(other - x) >= COLUMN_CLEAR)) ?? places[0] ?? want;
  };
  const routed = curved.map((c) => {
    const source = sourceOf(c);
    const from = Math.max(...c.parents.map((p) => node(p).gen));
    const to = node(c.child).gen;
    const start: Point = { x: drop.get(source) ?? round(sourceX(source)), y: junctions.get(source)?.y ?? rowY[from] + NODE_H };
    const columnsPassed: number[] = [];
    let x = start.x;
    for (let g = from + 1; g < to; g++) {
      x = freeColumn(g, x + (centre(c.child) - x) / (to - g + 1));
      passes[g].push(x);
      columnsPassed.push(x);
    }
    return { c, from, to, start, columnsPassed, last: x };
  });
  // Ends: the curves that would meet a child at one point stand side by side there, in the order they come in.
  const ends = new Map<(typeof routed)[number], number>();
  const meeting = new Map<string, (typeof routed)[number][]>();
  for (const r of routed) {
    const end = r.c.sided ? (r.last < centre(r.c.child) ? -r.c.end : r.c.end) : r.c.end;
    ends.set(r, end);
    const key = `${r.c.child} ${end}`;
    meeting.set(key, [...(meeting.get(key) ?? []), r]);
  }
  for (const group of meeting.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.last - b.last || compare(sourceOf(a.c), sourceOf(b.c)));
    const span = (group.length - 1) * END_STEP;
    const first = Math.max(-END_REACH, Math.min(END_REACH - span, ends.get(group[0])! - span / 2));
    group.forEach((r, i) => ends.set(r, first + i * END_STEP));
  }
  const curves = routed.map((r): RoutedCurve => {
    const { c, from, to, start } = r;
    const end: Point = { x: round(centre(c.child) + ends.get(r)!), y: rowY[to] };
    let d = `M${start.x} ${start.y}`;
    let at = start;
    const bends: Point[][] = [];
    const bend = (next: Point) => {
      const reach = Math.max(30, (next.y - at.y) / 2);
      const [p1, p2] = [{ x: at.x, y: round(at.y + reach) }, { x: next.x, y: round(next.y - reach) }];
      d += `C${p1.x} ${p1.y} ${p2.x} ${p2.y} ${next.x} ${next.y}`;
      bends.push(spotsAlong(at, p1, p2, next));
      at = next;
    };
    const straight = (y: number) => {
      d += `V${y}`;
      at = { x: at.x, y };
    };
    // Out from between two spouses before it turns, so it does not cut across their boxes.
    if (to > from && start.y < rowY[from] + NODE_H) straight(rowY[from] + NODE_H);
    r.columnsPassed.forEach((x, i) => {
      bend({ x, y: rowY[from + 1 + i] });
      straight(rowY[from + 1 + i] + NODE_H);
    });
    bend(end);
    // Nearest the child first: there the line is this child's alone.
    return { d, spots: bends.reverse().flat() };
  });
  return { layout: { ...placed, nodes, junctions, height: rowY[depth - 1] + NODE_H + foot }, paths, curves };
}
