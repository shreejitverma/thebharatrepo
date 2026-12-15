import type { Kind } from '@/lib/content/labels';
import type { Lens } from '@/lib/content/lens';
import { anchorIn, hash, kindColor, visibleDatings, yearToUnit, type PlacedItem } from './shared';
import { R_INNER, R_OUTER, VB, angleOf, polarXY } from './wheelGeometry';

/*
 * The wheel's marks as plain shape descriptions, free of React: WheelSvg draws them as elements, and
 * scripts/build-content.ts writes them as a standalone SVG document (wheelMarksDocument) that a static wheel draws with
 * <use>, so a page that only shows the wheel does not carry a thousand shapes in its HTML and again in its RSC payload.
 * Every emitted coordinate is rounded to two decimals so server and client output match exactly.
 */

export function f(n: number): string {
  return n.toFixed(2);
}

export function polar(r: number, a: number): [string, string] {
  const { x, y } = polarXY(r, a);
  return [f(x), f(y)];
}

export function arcPath(r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(r, a0);
  const [x1, y1] = polar(r, a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0} ${y0}A${f(r)} ${f(r)} 0 ${large} 1 ${x1} ${y1}`;
}

/** SVG presentation attributes under their React names; an undefined value is not written. */
export interface ShapeAttrs {
  cx?: string;
  cy?: string;
  r?: number;
  d?: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  strokeLinecap?: 'round';
  strokeDasharray?: string;
  opacity?: number;
}

export interface MarkShape {
  tag: 'circle' | 'path';
  key: string | number;
  attrs: ShapeAttrs;
}

export interface WheelMark {
  id: string;
  shapes: MarkShape[];
}

/** The lens the static wheel (home page) shows. */
export const STATIC_WHEEL_LENS: Lens = 'both';

/**
 * The shapes of one entry's mark at radius r. `hit` adds the generous invisible touch target at the primary anchor,
 * which only an interactive wheel needs.
 */
function markShapes(item: PlacedItem, r: number, ringW: number, lens: Lens, hit: boolean): MarkShape[] {
  const ds = visibleDatings(item, lens);
  const color = kindColor(item.kind);
  const shapes: MarkShape[] = [];
  const anchors: number[] = [];
  ds.forEach((d, k) => {
    const a0 = angleOf(yearToUnit(d.earliest));
    const a1 = angleOf(yearToUnit(d.latest));
    const trad = d.lens === 'tradition';
    anchors.push(angleOf(yearToUnit(d.best ?? (d.earliest + d.latest) / 2)));
    if ((a1 - a0) * r < 7) {
      const [x, y] = polar(r, (a0 + a1) / 2);
      shapes.push({
        tag: 'circle',
        key: k,
        attrs: {
          cx: x,
          cy: y,
          r: trad ? 4.6 : 5.2,
          fill: trad ? 'var(--wheel-trad-fill)' : color,
          stroke: trad ? 'var(--lens-tradition)' : 'var(--wheel-mark-edge)',
          strokeWidth: trad ? 2.4 : 1.2,
        },
      });
    } else {
      // Very long spans (living traditions, long-occupied sites) recede so point events stay legible.
      const long = a1 - a0 > 0.6;
      shapes.push({
        tag: 'path',
        key: k,
        attrs: {
          d: arcPath(r, a0, a1),
          fill: 'none',
          stroke: trad ? 'var(--lens-tradition)' : color,
          strokeWidth: trad ? 4 : long ? 4 : 7,
          strokeLinecap: 'round',
          strokeDasharray: trad ? '2 5' : undefined,
          opacity: trad ? 0.95 : long ? 0.5 : 0.85,
        },
      });
    }
  });
  if (lens === 'both' && item.anchor.scholarship !== null && item.anchor.tradition !== null && anchors.length > 1) {
    const lo = Math.min(...anchors);
    const hi = Math.max(...anchors);
    if ((hi - lo) * r > 10) {
      shapes.unshift({
        tag: 'path',
        key: 'bridge',
        attrs: { d: arcPath(r - ringW * 0.42, lo, hi), fill: 'none', stroke: 'var(--lens-tradition)', strokeWidth: 1, strokeDasharray: '1 4', opacity: 0.7 },
      });
    }
  }
  const anchor = hit ? anchorIn(item, lens) : null;
  if (anchor !== null) {
    const [hx, hy] = polar(r, angleOf(yearToUnit(anchor)));
    shapes.push({ tag: 'circle', key: 'hit', attrs: { cx: hx, cy: hy, r: 11, fill: 'transparent' } });
  }
  return shapes;
}

/** Every entry's mark, in the order given: each kind has its own ring, and an entry sits in one of three lanes of it. */
export function wheelMarks(items: readonly PlacedItem[], kinds: readonly Kind[], lens: Lens, { hit = true }: { hit?: boolean } = {}): WheelMark[] {
  const ringW = (R_OUTER - R_INNER) / Math.max(kinds.length, 1);
  const ringIndex = new Map(kinds.map((k, i) => [k, i]));
  return items.flatMap((item) => {
    const ri = ringIndex.get(item.kind);
    if (ri === undefined || visibleDatings(item, lens).length === 0) return [];
    const lane = (hash(item.id) % 3) - 1;
    const r = R_INNER + (ri + 0.5) * ringW + lane * ringW * 0.27;
    return [{ id: item.id, shapes: markShapes(item, r, ringW, lens, hit) }];
  });
}

/** Id of the group in wheelMarksDocument that a <use> draws. */
export const WHEEL_MARKS_ID = 'marks';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function shapeMarkup({ tag, attrs }: MarkShape): string {
  const parts = Object.entries(attrs)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${escapeAttr(String(v))}"`);
  return `<${tag} ${parts.join(' ')}/>`;
}

/**
 * A standalone SVG document of a static wheel's marks, in the wheel's own coordinates, for `<use href="...#marks">` in
 * the rotor. Its colours are CSS variables, which the shapes inherit from the <use> element, so they follow the page's
 * theme. It draws no touch targets: a static wheel has nothing to select.
 */
export function wheelMarksDocument(items: readonly PlacedItem[], kinds: readonly Kind[], lens: Lens): string {
  // One shape per line, in paint order; the per-entry groups of the interactive wheel only carry its handlers.
  const body = wheelMarks(items, kinds, lens, { hit: false })
    .flatMap((m) => m.shapes.map(shapeMarkup))
    .join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VB} ${VB}"><g id="${WHEEL_MARKS_ID}">\n${body}\n</g></svg>\n`;
}
