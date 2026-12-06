/**
 * Screen-space polyline helpers for routes on the Kaalchakra Map view: clipping a projected route to the canvas,
 * and finding where along it to set its name. Everything here is pure: no DOM, no state.
 */

export interface Point {
  x: number;
  y: number;
}

/** An axis-aligned rectangle in screen space. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The part of the segment a-b inside the rectangle, as parameters 0 <= t0 < t1 <= 1 along it, or null when no
 * part of it is inside (Liang-Barsky). A segment that runs along an edge is inside; one that only touches the
 * rectangle at a single point is not, so clipping never leaves a piece without length.
 */
function clipSegment(a: Point, b: Point, r: Rect): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  // For each edge, p is the rate at which the segment leaves the inside and q is how far inside a starts.
  for (const [p, q] of [
    [-dx, a.x - r.x0],
    [dx, r.x1 - a.x],
    [-dy, a.y - r.y0],
    [dy, r.y1 - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return t0 < t1 ? [t0, t1] : null;
}

const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * The pieces of a polyline that lie inside the rectangle, each an open polyline of at least two points, in order.
 * A route that leaves the view and comes back is two pieces; one that never enters it is none. Consecutive
 * segments that stay inside are joined into one piece, so a route wholly in view comes back as itself.
 */
export function clipPolyline(points: readonly Point[], r: Rect): Point[][] {
  const pieces: Point[][] = [];
  let current: Point[] | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const hit = clipSegment(a, b, r);
    if (!hit) {
      current = null;
      continue;
    }
    const [t0, t1] = hit;
    const start = t0 === 0 ? a : lerp(a, b, t0);
    const end = t1 === 1 ? b : lerp(a, b, t1);
    // A segment that enters from outside starts a new piece; one that starts inside continues the current one.
    if (!current || t0 > 0) {
      current = [start];
      pieces.push(current);
    }
    current.push(end);
    if (t1 < 1) current = null;
  }
  return pieces;
}

/** Length of a polyline in screen units. */
export function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

/** The point halfway along a polyline, measured along its length; null for a polyline without length. */
export function midpointOf(points: readonly Point[]): Point | null {
  const total = polylineLength(points);
  if (!(total > 0)) return null;
  let remaining = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    if (remaining <= len) return lerp(a, b, remaining / len);
    remaining -= len;
  }
  // Rounding can leave a sliver past the last segment; the end is then the midpoint's nearest point.
  return points[points.length - 1];
}
