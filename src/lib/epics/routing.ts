/**
 * Where the lines of a family tree run, once its boxes are placed (layout.ts): so that every child's line leads to one
 * couple, or one parent, and to nobody else.
 *
 * The space under a row holds, from the top: lanes for the marriages of spouses who do not stand side by side, one
 * lane to a marriage wherever two would overlap; then buses, the horizontal runs of descent, one level to a source
 * wherever two would overlap; then the arrivals over each child. Between them run verticals: the drop from a couple's
 * junction or a parent's box, and the arrivals. No two verticals of different sources share a column in the same space,
 * and none runs through a box: a drop is moved along its marriage line or its box until it is clear, and a line to a
 * lower row turns into a free column to pass the rows between. A row moves down when the space above it needs more
 * lines than fit, a lane is as deep as the mark it carries, and `room` deepens the arrivals of a space whose marks
 * (marks.ts) do not all fit.
 *
 * The lines that are not square (a deity's share, a variant, what a character says: tree.ts) are curves. A curve bends
 * only in the spaces between rows, where no box stands, and passes each row between its parent and its child by a free
 * column of its own, so it runs through nobody's box either, however far above the child the parent stands. The curves
 * to one child end side by side on its top edge, never on one point: a child of two fathers has two lines to follow.
 * The marriage of spouses who stand in different rows comes down to the lower one the same way, and ends in a lane.
 *
 * A parent who does not stand above the child (two characters each make the other the elder) has a square line as well,
 * whatever its style: down from the parent, up through a free column, and into the child from above.
 *
 * Pure and deterministic.
 */

import { junctionId, MARGIN, NODE_H, NODE_W, ROW_GAP, type Layout } from './layout';

/** From a row's boxes to its first marriage lane, and the depth a lane takes, without a mark and with one. */
const LANE_TOP = 10;
const LANE_STEP = 8;
const MARKED_LANE_TOP = 20;
const MARKED_LANE_STEP = 24;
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
/** How far above the child the mark of a square line stands, if nothing is in its way. */
const MARK_RISE = 8;
/** Between the places a mark may sit on a line. */
const SPOT_STEP = 4;
/** How far from the middle of a spouse's box a marriage line between two rows leaves it. */
const MIXED_START = 30;
/** How far a second line of one couple (what a character says, beside what a narrator does) stands from the first: across a gap, and along a box. */
const BESIDE_GAP = 19;
const BESIDE_BOX = 14;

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

/** The line of a marriage. */
export interface MarriageLine {
  a: string;
  b: string;
  /** Another line already joins the two: this one runs beside it. */
  beside?: boolean;
  /** The width of the mark it carries. */
  mark?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface RoutedLine {
  /** The SVG path. */
  d: string;
  /** Places on the line for its mark, the best first. */
  spots: Point[];
  /** The space whose depth gives the mark more places (space g is the one above row g). A marriage has none: its line is made with room for its mark. */
  space?: number;
}

export interface Routes {
  layout: Layout;
  /** The square descents, the curved ones and the marriages, each in the order given. */
  paths: RoutedLine[];
  curves: RoutedLine[];
  marriages: RoutedLine[];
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

/** The point at `t` along a cubic Bezier curve. */
export function bezierAt(t: number, p0: Point, p1: Point, p2: Point, p3: Point): Point {
  const u = 1 - t;
  const mix = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return { x: round(mix(p0.x, p1.x, p2.x, p3.x)), y: round(mix(p0.y, p1.y, p2.y, p3.y)) };
}

/** The places a mark may sit on a cubic Bezier curve, the middle first. */
function spotsAlong(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const length = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const steps = Math.max(12, Math.ceil(length / 2 / SPOT_STEP));
  return outward(1, steps - 1).map((k) => bezierAt(0.5 + k / (2 * steps), p0, p1, p2, p3));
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

/**
 * Places for the ends of several lines on a child's top edge, as near as they can be to where they would like to be, in
 * the order given (left to right), clear of the places already taken and of one another. Crowded ends stand closer.
 */
export function settle(wanted: readonly number[], taken: readonly number[], reach = END_REACH): number[] {
  for (let clear = COLUMN_CLEAR; clear > 0; clear -= 0.5) {
    const free: number[] = [];
    for (let x = -reach; x <= reach; x += 0.5) if (taken.every((t) => Math.abs(t - x) >= clear)) free.push(x);
    // The last place each may have and still leave room for those after it.
    const limit: number[] = [];
    for (let i = wanted.length - 1, before = Infinity; i >= 0; i--) {
      before = free.findLast((x) => x <= before - (i === wanted.length - 1 ? 0 : clear)) ?? NaN;
      limit[i] = before;
    }
    if (limit.some(Number.isNaN)) continue;
    let last = -Infinity;
    return wanted.map((want, i) => {
      const places = free.filter((x) => x >= last + clear && x <= limit[i]);
      return (last = places.reduce((best, x) => (Math.abs(x - want) < Math.abs(best - want) ? x : best)));
    });
  }
  // More lines than the edge has places: they share it evenly.
  return wanted.map((_, i) => round(-reach + (2 * reach * (i + 1)) / (wanted.length + 1)));
}

export function routeTree(
  placed: Layout,
  descents: readonly Descent[],
  curved: readonly CurvedDescent[] = [],
  /** The marriages to draw; every couple of the layout when left out. */
  marriages: readonly MarriageLine[] = [...placed.junctions.values()],
  /** More depth for the arrivals of a space, by row below it. */
  room: readonly number[] = [],
): Routes {
  const node = (id: string) => placed.nodes.get(id)!;
  const centre = (id: string) => node(id).x + NODE_W / 2;
  const depth = placed.rows.length;
  // Space g is above row g and under row g - 1: space 0 is the top margin, space `depth` the foot of the drawing.
  const spaces = <T>() => Array.from({ length: depth + 1 }, () => [] as T[]);
  const lowest = (ids: readonly string[]) => Math.max(...ids.map((p) => node(p).gen));
  /** The child does not stand below its parents. */
  const climbs = (d: Descent) => node(d.child).gen <= lowest(d.parents);
  const climbing = curved.filter(climbs);
  const squares: readonly Descent[] = [...descents, ...climbing];

  // Columns in use, by space; '' belongs to a marriage.
  const columns = spaces<{ x: number; source: string }>();
  /** What nothing passing a row may cross: its boxes, and the gap between two spouses, where a line would read as their child's. */
  const walls = placed.rows.map((row, g) => {
    const spans = row.map((id) => ({ from: node(id).x, to: node(id).x + NODE_W }));
    for (const j of placed.junctions.values()) if (j.adjacent && node(j.a).gen === g) spans.push({ from: Math.min(node(j.a).x, node(j.b).x), to: Math.max(node(j.a).x, node(j.b).x) + NODE_W });
    return spans;
  });
  /** The verticals that pass each row. */
  const passes = Array.from({ length: depth }, () => [] as number[]);
  const freeColumn = (g: number, want: number): number => {
    const places = outward(2, placed.width)
      .map((p) => round(want + p))
      .filter((x) => x >= MARGIN / 2 && x <= placed.width - MARGIN / 2 && !walls[g].some((w) => x > w.from - COLUMN_CLEAR && x < w.to + COLUMN_CLEAR));
    return places.find((x) => passes[g].every((other) => Math.abs(other - x) >= COLUMN_CLEAR)) ?? places[0] ?? want;
  };

  // Marriages: a straight line between two who stand side by side, a lane under the row of any others.
  interface Lane {
    id: string;
    from: number;
    to: number;
    level: number;
    marked: boolean;
    /** The ends of the line, left and right: where it meets the two, or passes the row from a spouse in a row above. */
    left: number;
    right: number;
    /** Spouses in different rows: the upper one, and the column by which the line passes each row down to the lower one's. */
    mixed?: { upper: string; start: number; columnsPassed: number[] };
  }
  const lanes = spaces<Lane>();
  const laneOf = new Map<MarriageLine, Lane>();
  const firstLane = new Map<string, Lane>();
  for (const m of [...marriages].sort((x, y) => Number(x.beside ?? false) - Number(y.beside ?? false) || compare(junctionId(x.a, x.b), junctionId(y.a, y.b)))) {
    const id = junctionId(m.a, m.b);
    const beside = m.beside ? BESIDE_BOX : 0;
    if (placed.junctions.get(id)!.adjacent) continue;
    const [upper, lower] = node(m.a).gen < node(m.b).gen ? [m.a, m.b] : [m.b, m.a];
    const row = node(lower).gen;
    let lane: Lane;
    if (node(upper).gen === row) {
      const [left, right] = [centre(m.a), centre(m.b)].sort((a, b) => a - b);
      lane = { id, from: left + beside, to: right - beside, left: left + beside, right: right - beside, level: 0, marked: !!m.mark };
    } else {
      const side = centre(upper) <= centre(lower) ? 1 : -1;
      const start = round(centre(upper) + side * (MIXED_START + beside));
      const beyond = centre(lower) - side * (NODE_W / 2 + COLUMN_ROOMY);
      const columnsPassed: number[] = [];
      let x = start;
      for (let g = node(upper).gen + 1; g <= row; g++) {
        x = freeColumn(g, x + (beyond - x) / (row - g + 1));
        passes[g].push(x);
        columns[g].push({ x, source: '' });
        columnsPassed.push(x);
      }
      columns[node(upper).gen + 1].push({ x: start, source: '' });
      const end = centre(lower) + Math.sign(x - centre(lower)) * beside;
      const [left, right] = [x, end].sort((a, b) => a - b);
      lane = { id, from: left, to: right, left, right, level: 0, marked: !!m.mark, mixed: { upper, start, columnsPassed } };
    }
    laneOf.set(m, lane);
    if (!firstLane.has(id)) firstLane.set(id, lane);
    lanes[row + 1].push(lane);
  }
  /** How far under the row each lane of a space runs, and how deep they all are. */
  const laneY = lanes.map((space) => {
    space.sort((a, b) => a.from - b.from || a.to - b.to || compare(a.id, b.id));
    const levels = Array.from({ length: assignLevels(space, BUS_CLEAR) }, () => false);
    for (const l of space) if (l.marked) levels[l.level] = true;
    let y = 0;
    const at = levels.map((marked, i) => (y += i === 0 ? (marked ? MARKED_LANE_TOP : LANE_TOP) : ((marked ? MARKED_LANE_STEP : LANE_STEP) + (levels[i - 1] ? MARKED_LANE_STEP : LANE_STEP)) / 2));
    return { at, depth: levels.length ? y + (levels.at(-1) ? MARKED_LANE_STEP / 2 : LANE_STEP) : 0 };
  });

  // Nets: a source and those of its children who stand in one row.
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
  for (const d of squares) {
    const source = sourceOf(d);
    if (d.marked) marked.add(`${source} ${d.child}`);
    const from = lowest(d.parents);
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
    const fromLeft = (a: string, b: string) => sourceX(a) - sourceX(b) || compare(a, b);
    /** Each at its place while there are places enough, else all of them evenly across the child's top edge. */
    const spread = (group: string[], places: readonly number[], taken: readonly number[]) => {
      const wide = group.length > places.length;
      const order = wide ? [...group].sort(fromLeft) : group;
      const at = wide ? settle(order.map((_, i) => (order.length > 1 ? -END_REACH + (2 * END_REACH * i) / (order.length - 1) : 0)), taken) : places;
      order.forEach((s, i) => arrivals.set(`${s} ${child}`, at[i]));
    };
    const withMark = sources.filter((s) => marked.has(`${s} ${child}`));
    // One mark has room beside plain lines; several are set apart, in the order their lines come in from the left.
    const plain = withMark.length > 1 ? sources.filter((s) => !withMark.includes(s)) : sources;
    spread(plain, ARRIVALS, []);
    if (plain === sources) continue;
    const places = [...(plain.length === 0 && withMark.length % 2 ? [0] : []), ...MARKED_ARRIVALS].slice(0, withMark.length).sort((a, b) => a - b);
    const taken = plain.map((s) => arrivals.get(`${s} ${child}`)!);
    spread(withMark.sort(fromLeft), places.some((p) => taken.some((t) => Math.abs(t - p) < COLUMN_CLEAR)) ? [] : places, taken);
  }
  const arrival = (source: string, child: string) => round(centre(child) + arrivals.get(`${source} ${child}`)!);

  for (const [child, sources] of sourcesOf) for (const s of sources) columns[node(child).gen].push({ x: arrival(s, child), source: s });
  lanes.forEach((space, g) => space.forEach((l) => columns[g].push({ x: l.left, source: '' }, { x: l.right, source: '' })));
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
    const lane = firstLane.get(source);
    const [left, right] = lane ? [lane.left, lane.right] : [centre(j.a), centre(j.b)].sort((a, b) => a - b);
    return { x: round((left + right) / 2), places: outward(8, Math.max(0, (right - left) / 2 - 8)), room: 2 };
  };
  const drop = new Map<string, number>();
  const starts = [...sourceRow.keys()].map((source) => ({ source, ...startOf(source) })).sort((a, b) => a.room - b.room || compare(a.source, b.source));
  for (const s of starts) {
    const space = sourceRow.get(s.source)! + 1;
    const x = clearest(s.places.map((p) => round(s.x + p)), (at) => clashes(at, s.source, space, space));
    drop.set(s.source, x);
    columns[space].push({ x, source: s.source });
  }

  // The column of a net that passes other rows: clear of every box on the way.
  const inBox = (x: number, first: number, last: number) => {
    for (let g = first; g <= last; g++) for (const id of placed.rows[g]) if (x > node(id).x - COLUMN_CLEAR && x < node(id).x + NODE_W + COLUMN_CLEAR) return true;
    return false;
  };
  for (const net of netList) {
    net.column = drop.get(net.source)!;
    const climb = net.to <= net.from;
    // The rows passed, and the spaces run through.
    const [first, last] = climb ? [net.to, net.from] : [net.from + 1, net.to - 1];
    if (last < first) continue;
    const [top, bottom] = climb ? [net.to, net.from + 1] : [net.from + 1, net.to];
    if (climb || inBox(net.column, first, last) || clashes(net.column, net.source, first + 1, bottom) >= 1000) {
      const start = net.column;
      const places = outward(6, placed.width).map((p) => round(start + p)).filter((x) => x >= MARGIN / 2 && x <= placed.width - MARGIN / 2 && !inBox(x, first, last));
      if (places.length) net.column = clearest(places, (x) => clashes(x, net.source, top, bottom));
      if (climb || net.column !== start) net.turn = { from: Math.min(start, net.column), to: Math.max(start, net.column), level: 0 };
    }
    for (let g = top; g <= bottom; g++) columns[g].push({ x: net.column, source: net.source });
    for (let g = first; g <= last; g++) passes[g].push(net.column);
  }

  // Buses, by space.
  const buses = spaces<{ from: number; to: number; level: number; source: string }>();
  for (const net of netList) {
    const xs = [net.column, ...net.children.map((c) => arrival(net.source, c))];
    Object.assign(net.bus, { from: Math.min(...xs), to: Math.max(...xs) });
    buses[net.to].push(Object.assign(net.bus, { source: net.source }));
    if (net.turn) buses[net.from + 1].push(Object.assign(net.turn, { source: net.source }));
  }
  const busCount = buses.map((space) => {
    space.sort((a, b) => a.from - b.from || a.to - b.to || compare(a.source, b.source));
    return assignLevels(space, BUS_CLEAR);
  });

  // Rows: each as far below the one above as the lines between them, and their marks, need.
  const busReach = (g: number) => Math.max(BUS_START, BUS_END + (busCount[g] - 1) * BUS_STEP) + (room[g] ?? 0);
  const edge = (g: number) => (laneY[g].depth || busCount[g] ? laneY[g].depth + (busCount[g] ? busReach(g) : 0) + MARGIN / 2 : 0);
  const rowY: number[] = [Math.max(MARGIN, edge(0))];
  for (let g = 1; g < depth; g++) rowY.push(rowY[g - 1] + NODE_H + Math.max(ROW_GAP, Math.max(laneY[g].depth, LANE_TOP) + busReach(g)));
  // The last row has no space under it to widen, but what runs there still needs to fit in the drawing.
  const foot = Math.max(MARGIN, edge(depth));
  const under = (g: number) => rowY[g] + NODE_H;
  const spaceEnd = (g: number) => (g < depth ? rowY[g] : under(depth - 1) + foot);
  const busY = (g: number, level: number) => spaceEnd(g) - busReach(g) + level * BUS_STEP;
  const laneLevel = (l: Lane, row: number) => under(row) + laneY[row + 1].at[l.level];

  const nodes = new Map([...placed.nodes].map(([id, n]) => [id, { ...n, y: rowY[n.gen] }]));
  const junctions = new Map(
    [...placed.junctions].map(([id, j]) => {
      const row = lowest([j.a, j.b]);
      const lane = firstLane.get(id);
      const y = j.adjacent ? rowY[row] + NODE_H / 2 : lane ? laneLevel(lane, row) : under(row) + LANE_TOP;
      return [id, { ...j, x: drop.get(id) ?? (lane ? round((lane.left + lane.right) / 2) : j.x), y }];
    }),
  );

  const square = (d: Descent): RoutedLine => {
    const source = sourceOf(d);
    const net = nets.get(`${source} ${node(d.child).gen}`)!;
    const sx = drop.get(source)!;
    const sy = junctions.get(source)?.y ?? under(net.from);
    const cx = arrival(source, d.child);
    const cy = rowY[net.to];
    const turn = net.turn ? `V${busY(net.from + 1, net.turn.level)}H${net.column}` : '';
    const bus = busY(net.to, net.bus.level);
    // Over the child, where the line is this child's alone, whatever it shares on the way.
    const spots: Point[] = [];
    for (let y = cy - MARK_RISE; spots.length === 0 || y > bus + MARK_RISE; y -= SPOT_STEP) spots.push({ x: cx, y });
    return { d: net.column === cx ? `M${sx} ${sy}${turn}V${cy}` : `M${sx} ${sy}${turn}V${bus}H${cx}V${cy}`, spots, space: net.to };
  };

  /** A line that bends through the spaces and runs straight past the rows, from `start` down by way of `columnsPassed`. */
  const bendy = (start: Point) => {
    let d = `M${start.x} ${start.y}`;
    let at = start;
    const bends: Point[][] = [];
    return {
      bend(next: Point) {
        const reach = Math.max(30, (next.y - at.y) / 2);
        const [p1, p2] = [{ x: at.x, y: round(at.y + reach) }, { x: next.x, y: round(next.y - reach) }];
        d += `C${p1.x} ${p1.y} ${p2.x} ${p2.y} ${next.x} ${next.y}`;
        bends.push(spotsAlong(at, p1, p2, next));
        at = next;
      },
      straight(y: number) {
        d += `V${y}`;
        at = { x: at.x, y };
      },
      across(x: number) {
        d += `H${x}`;
        at = { x, y: at.y };
      },
      path: () => d,
      bends,
    };
  };

  const routed = curved.filter((c) => !climbs(c)).map((c) => {
    const source = sourceOf(c);
    const from = lowest(c.parents);
    const to = node(c.child).gen;
    const start: Point = { x: drop.get(source) ?? junctions.get(source)?.x ?? centre(source), y: junctions.get(source)?.y ?? under(from) };
    const columnsPassed: number[] = [];
    let x = start.x;
    for (let g = from + 1; g < to; g++) {
      x = freeColumn(g, x + (centre(c.child) - x) / (to - g + 1));
      passes[g].push(x);
      columnsPassed.push(x);
    }
    return { c, from, to, start, columnsPassed, last: x };
  });
  // Ends: the curves that would meet a child at one point stand side by side there, in the order they come in, and none
  // meets a square line.
  const wanted = new Map<(typeof routed)[number], number>();
  const meeting = new Map<string, Map<number, (typeof routed)[number][]>>();
  for (const r of routed) {
    const end = r.c.sided ? (r.last < centre(r.c.child) ? -r.c.end : r.c.end) : r.c.end;
    const groups = meeting.get(r.c.child) ?? new Map<number, (typeof routed)[number][]>();
    meeting.set(r.c.child, groups.set(end, [...(groups.get(end) ?? []), r]));
  }
  const ends = new Map<(typeof routed)[number], number>();
  for (const [child, groups] of meeting) {
    const inOrder = [...groups].sort(([a], [b]) => a - b).flatMap(([end, group]) => {
      group.sort((a, b) => a.last - b.last || compare(sourceOf(a.c), sourceOf(b.c)));
      const span = (group.length - 1) * END_STEP;
      const first = Math.max(-END_REACH, Math.min(END_REACH - span, end - span / 2));
      group.forEach((r, i) => wanted.set(r, first + i * END_STEP));
      return group;
    });
    const taken = (sourcesOf.get(child) ?? []).map((s) => arrivals.get(`${s} ${child}`)!);
    settle(inOrder.map((r) => wanted.get(r)!), taken).forEach((x, i) => ends.set(inOrder[i], x));
  }
  const curves = new Map<CurvedDescent, RoutedLine>(climbing.map((c) => [c, square(c)]));
  for (const r of routed) {
    const { c, from, to, start } = r;
    const line = bendy(start);
    // Out from between two spouses before it turns, so it does not cut across their boxes.
    if (start.y < under(from)) line.straight(under(from));
    r.columnsPassed.forEach((x, i) => {
      line.bend({ x, y: rowY[from + 1 + i] });
      line.straight(under(from + 1 + i));
    });
    line.bend({ x: round(centre(c.child) + ends.get(r)!), y: rowY[to] });
    // Nearest the child first: there the line is this child's alone.
    curves.set(c, { d: line.path(), spots: line.bends.reverse().flat(), space: to });
  }

  const wed = marriages.map((m): RoutedLine => {
    const j = junctions.get(junctionId(m.a, m.b))!;
    const row = lowest([m.a, m.b]);
    const half = (m.mark ?? 0) / 2;
    /** The place on a run from `left` to `right` nearest to `x` that leaves the mark on the run. */
    const within = (x: number, left: number, right: number) => round(Math.max(Math.min(left + half, (left + right) / 2), Math.min(Math.max(right - half, (left + right) / 2), x)));
    if (j.adjacent) {
      const [left, right] = [node(m.a).x, node(m.b).x].sort((a, b) => a - b);
      const y = round(j.y - (m.beside ? BESIDE_GAP : 0));
      return { d: `M${left + NODE_W} ${y}H${right}`, spots: [{ x: within(m.beside ? (left + NODE_W + right) / 2 : j.x, left + NODE_W + 2, right - 2), y }] };
    }
    const lane = laneOf.get(m)!;
    const y = laneLevel(lane, row);
    const on = { x: within(m.beside ? (lane.left + lane.right) / 2 : j.x, lane.left, lane.right), y };
    if (!lane.mixed) return { d: `M${lane.left} ${under(row)}V${y}H${lane.right}V${under(row)}`, spots: [on] };
    const { upper, start, columnsPassed } = lane.mixed;
    const first = node(upper).gen;
    const line = bendy({ x: start, y: under(first) });
    columnsPassed.forEach((x, i) => {
      line.bend({ x, y: rowY[first + 1 + i] });
      line.straight(first + 1 + i === row ? y : under(first + 1 + i));
    });
    line.across(columnsPassed.at(-1) === lane.left ? lane.right : lane.left);
    line.straight(under(row));
    return { d: line.path(), spots: [on] };
  });

  return {
    layout: { ...placed, nodes, junctions, height: under(depth - 1) + foot },
    paths: descents.map(square),
    curves: curved.map((c) => curves.get(c)!),
    marriages: wed,
  };
}
