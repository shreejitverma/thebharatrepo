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

/** A square line of descent: from one parent, or from the junction of a married couple, to a child. */
export interface Descent {
  parents: readonly string[];
  child: string;
}

export interface Routes {
  layout: Layout;
  /** The SVG path of each descent, in the order given. */
  paths: string[];
  /** Where the lines of a single parent start, for each that has a square descent. */
  dropX: ReadonlyMap<string, number>;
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

export function routeTree(placed: Layout, descents: readonly Descent[]): Routes {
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
  for (const d of descents) {
    const source = sourceOf(d);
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
  const arrival = (source: string, child: string) => round(centre(child) + (ARRIVALS[sourcesOf.get(child)!.indexOf(source)] ?? 0));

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
  return { layout: { ...placed, nodes, junctions, height: rowY[depth - 1] + NODE_H + foot }, paths, dropX: drop };
}
