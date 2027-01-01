/**
 * The marks of a tree's lines: the quotation mark of a line a character tells and the badge that numbers the tellings of
 * a variant. A line that is both has the two side by side as one mark. Every mark is as wide as what it holds, and the
 * layout, the routing and the placement all ask here how wide that is, so none of them assumes a size.
 *
 * A mark sits on its own line, off every box, and off every other mark, junction and collapse button. The line offers
 * places (routing.ts), the best first, and a mark takes the first that is clear. Where a line has none left, the
 * placement names the space between rows that must be deeper, and the tree is routed again with more room there. That
 * ends: in a space deep enough every line that crosses it has a height to itself. The line of a marriage is made with
 * room for its mark, across the gap between the two or in a lane of its own.
 */

import { NODE_H, NODE_W, type Layout } from './layout';
import type { Point, RoutedLine } from './routing';

/** Half the width and height of a quotation mark (SpokenMark.tsx), its stroke included, and half the height of a badge. */
const QUOTE_R = 6.5;
const BADGE_R = 8.75;
/** Between the quotation mark and the badge of one line, and around a mark. */
const PAIR_GAP = 1;
const CLEAR = 1;
/** Half the width and height of a junction's dot, and of the button that collapses a branch, with where it stands on its box. */
const DOT_R = 5.5;
export const TOGGLE = { dx: NODE_W - 12, dy: NODE_H, r: 10 };

/** The width of a badge that shows `label`, "2,3". */
export const badgeWidth = (label: string) => Math.max(16, label.length * 6 + 6);

/** What a line's mark holds. */
export interface Mark {
  quote: boolean;
  /** The numbers of a badge. */
  ns?: readonly number[];
}

const badgeOf = (m: Mark) => (m.ns ? badgeWidth(m.ns.join(',')) : 0);
/** The width of a mark, 0 for none. */
export const markWidth = (m: Mark) => (m.quote ? 2 * QUOTE_R : 0) + (m.quote && m.ns ? PAIR_GAP : 0) + badgeOf(m);

export interface MarkedLine {
  mark: Mark;
  line: Pick<RoutedLine, 'spots' | 'space'>;
}

export interface PlacedMark {
  quote?: Point;
  badge?: Point;
}

/** A rectangle by its middle and half its sides. */
interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}
const meet = (a: Area, b: Area, clear: number) => Math.abs(a.x - b.x) < a.w + b.w + clear && Math.abs(a.y - b.y) < a.h + b.h + clear;

/**
 * A mark around a place on its line: in the middle of it; a quotation mark with a badge may also stand on the line
 * itself, with the badge at either side.
 */
function around(m: Mark, { x, y }: Point): (PlacedMark & { area: Area })[] {
  const width = markWidth(m);
  const badge = badgeOf(m) / 2;
  const h = m.ns ? BADGE_R : QUOTE_R;
  const at = (middle: number, badgeLeft = false) => ({
    ...(m.quote ? { quote: { x: badgeLeft ? middle + width / 2 - QUOTE_R : middle - width / 2 + QUOTE_R, y } } : {}),
    ...(m.ns ? { badge: { x: badgeLeft ? middle - width / 2 + badge : middle + width / 2 - badge, y } } : {}),
    area: { x: middle, y, w: width / 2, h },
  });
  return m.quote && m.ns ? [at(x), at(x + width / 2 - QUOTE_R), at(x - width / 2 + QUOTE_R, true)] : [at(x)];
}

/**
 * Places every mark, in the order given but the lines with the fewest places first. `crowded` has the spaces that
 * must be deeper before all of them fit; while it has any, the marks that found no place stand where they meet the least.
 */
export function placeMarks(lines: readonly MarkedLine[], layout: Layout, fixed: { junctions: Iterable<Point>; collapsible: Iterable<string> }): { marks: PlacedMark[]; crowded: Set<number> } {
  // By height, so a mark is compared only with what stands at its own.
  const BAND = 40;
  const taken = new Map<number, Area[]>();
  const bands = (a: Area) => {
    const out: number[] = [];
    for (let b = Math.floor((a.y - a.h - CLEAR) / BAND); b <= Math.floor((a.y + a.h + CLEAR) / BAND); b++) out.push(b);
    return out;
  };
  const take = (a: Area) => bands(a).forEach((b) => taken.set(b, [...(taken.get(b) ?? []), a]));
  for (const { x, y } of fixed.junctions) take({ x, y, w: DOT_R, h: DOT_R });
  for (const id of fixed.collapsible) {
    const n = layout.nodes.get(id)!;
    take({ x: n.x + TOGGLE.dx, y: n.y + TOGGLE.dy, w: TOGGLE.r, h: TOGGLE.r });
  }
  const boxes = new Map<number, Area[]>();
  for (const n of layout.nodes.values()) {
    const box = { x: n.x + NODE_W / 2, y: n.y + NODE_H / 2, w: NODE_W / 2, h: NODE_H / 2 };
    for (const b of bands(box)) boxes.set(b, [...(boxes.get(b) ?? []), box]);
  }
  const onBox = (a: Area) => bands(a).some((b) => boxes.get(b)?.some((o) => meet(a, o, 0)));
  const onMark = (a: Area) => bands(a).some((b) => taken.get(b)?.some((o) => meet(a, o, CLEAR)));

  const marks: PlacedMark[] = lines.map(() => ({}));
  const crowded = new Set<number>();
  const order = lines.map((_, i) => i).sort((a, b) => lines[a].line.spots.length - lines[b].line.spots.length || a - b);
  for (const i of order) {
    const { mark, line } = lines[i];
    const places = line.spots.flatMap((p) => around(mark, p));
    let found = places.find((p) => !onBox(p.area) && !onMark(p.area));
    if (!found) {
      if (line.space !== undefined) crowded.add(line.space);
      found = places.find((p) => !onBox(p.area)) ?? places[0];
    }
    const { area, ...at } = found;
    take(area);
    marks[i] = at;
  }
  return { marks, crowded };
}
