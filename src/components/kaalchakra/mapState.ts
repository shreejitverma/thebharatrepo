/**
 * Pure state helpers for the Map view: the time scrubber (`t` and `zoom` in the URL) and the map
 * viewport (`region` in the URL). No DOM and no React, so all of it is unit tested.
 */

import type { KcExtent, KcCoreItem, KcPlace, KcRoute } from '@/lib/content/kaalchakra';
import type { Lens } from '@/lib/content/lens';
import { fmt } from '@/i18n/format';
import { PRESENT_YEAR } from '@/lib/time';
import { AXIS_START, SEGMENTS, SEGMENT_STARTS, segmentOf, unitToYear, yearToUnit } from '@/lib/time/scale';
import { boundsOf, clampView, containsPoint, fitBounds, maxSpanWithin, mercatorY, panView, viewBounds, zoomView, type Bounds, type MapView, type Size } from '@/lib/geo/projection';

/* ---------- Time ---------- */

/** How wide a "moment" is: the scrubber shows entries dated inside a window of this size around `t`. */
export const TIME_ZOOMS = ['era', 'millennium', 'century', 'decade'] as const;
export type TimeZoom = (typeof TIME_ZOOMS)[number];

export const DEFAULT_TIME_ZOOM: TimeZoom = 'century';

export const TIME_ZOOM_LABELS: Record<TimeZoom, string> = {
  era: 'Whole era',
  millennium: '1,000 years',
  century: '100 years',
  decade: '10 years',
};

/** Full width of the window in years; an era has no fixed width. */
const ZOOM_YEARS: Record<Exclude<TimeZoom, 'era'>, number> = { millennium: 1000, century: 100, decade: 10 };

/** The smallest move of the scrubber, as a share of the whole axis, so deep time stays reachable. */
const MIN_UNIT_STEP = 0.004;

export interface TimeWindow {
  from: number;
  to: number;
}

/** The scrubber never leaves the axis and never runs past the present. */
export function clampTime(t: number): number {
  return Math.round(Math.min(PRESENT_YEAR, Math.max(AXIS_START, t)));
}

/** The window of years shown for a moment: the whole scale segment for "era", else t plus or minus half the width. */
export function timeWindow(t: number, zoom: TimeZoom): TimeWindow {
  if (zoom === 'era') {
    const seg = segmentOf(t);
    return { from: seg.from, to: Math.min(seg.to, PRESENT_YEAR) };
  }
  const half = ZOOM_YEARS[zoom] / 2;
  return { from: t - half, to: t + half };
}

/**
 * The next moment in direction `dir`. Steps are one window wide, except where a window is too small
 * to see on the piecewise axis (deep time), where the step is a fixed share of the axis instead.
 * "era" jumps to the middle of the neighbouring segment.
 */
export function stepTime(t: number, dir: -1 | 1, zoom: TimeZoom): number {
  if (zoom === 'era') {
    const i = SEGMENTS.indexOf(segmentOf(t));
    const j = Math.min(SEGMENTS.length - 1, Math.max(0, i + dir));
    if (j === i) return clampTime(t);
    return clampTime(unitToYear(SEGMENT_STARTS[j] + SEGMENTS[j].share / 2));
  }
  const u = yearToUnit(t);
  const byYears = t + dir * ZOOM_YEARS[zoom];
  const moved = Math.abs(yearToUnit(byYears) - u);
  return clampTime(moved >= MIN_UNIT_STEP ? byYears : unitToYear(Math.min(1, Math.max(0, u + dir * MIN_UNIT_STEP))));
}

interface Dated {
  datings: readonly { lens: 'scholarship' | 'tradition'; earliest: number; latest: number }[];
}

/** True when any dating of the item that is visible in the lens overlaps the window. */
export function datedWithin(item: Dated, lens: Lens, win: TimeWindow): boolean {
  return item.datings.some((d) => (lens === 'both' || d.lens === lens) && d.earliest <= win.to && d.latest >= win.from);
}

/** Entries shown for a moment: everything when `t` is null (all time), else those dated inside the window. */
export function entriesAt<T extends Dated>(items: readonly T[], lens: Lens, t: number | null, zoom: TimeZoom): T[] {
  if (t === null) return [...items];
  const win = timeWindow(t, zoom);
  return items.filter((i) => datedWithin(i, lens, win));
}

/** An extent or a route: it applies for the entity's datings, or for its own years, in one lens. */
interface Overlay {
  from?: number;
  to?: number;
  lens: Exclude<Lens, 'both'>;
}

/**
 * Overlays to draw for a moment. One with its own years is tested against the window; one without is drawn
 * whenever the item itself is shown. Overlays follow the lens like datings do.
 */
function overlaysAt<T extends Overlay>(list: readonly T[] | undefined, lens: Lens, t: number | null, zoom: TimeZoom): T[] {
  const win = t === null ? null : timeWindow(t, zoom);
  return (list ?? []).filter((x) => {
    if (lens !== 'both' && x.lens !== lens) return false;
    if (!win || x.from === undefined || x.to === undefined) return true;
    return x.from <= win.to && x.to >= win.from;
  });
}

/** Extents of an item to draw for a moment (see overlaysAt). */
export function extentsAt(item: Pick<KcCoreItem, 'extents'>, lens: Lens, t: number | null, zoom: TimeZoom): KcExtent[] {
  return overlaysAt(item.extents, lens, t, zoom);
}

/** Routes of an item to draw for a moment (see overlaysAt). */
export function routesAt(item: Pick<KcCoreItem, 'routes'>, lens: Lens, t: number | null, zoom: TimeZoom): KcRoute[] {
  return overlaysAt(item.routes, lens, t, zoom);
}

/* ---------- Space ---------- */

/** The basemap extent (`bounds` in src/data/basemap/south-asia.json); no view ever shows anything outside it. */
export const MAP_LIMITS: Bounds = { west: 0, east: 140, south: -20, north: 62 };
/** Closest and widest zoom, in degrees of longitude across the canvas. A tall canvas is held narrower; see maxSpanFor. */
export const MIN_SPAN = 1.5;
export const MAX_SPAN = 120;

/** The widest view on a canvas of this size that still shows only the basemap. */
export function maxSpanFor(size: Size): number {
  return Math.min(MAX_SPAN, maxSpanWithin(MAP_LIMITS, size));
}

/** A view kept within the zoom limits and inside the basemap on a canvas of this size. */
export function clampToMap(view: MapView, size: Size): MapView {
  return clampView(view, size, MAP_LIMITS, MIN_SPAN, MAX_SPAN);
}

export const REGIONS = [
  { id: 'subcontinent', label: 'Subcontinent', bounds: { west: 60, east: 98, south: 5, north: 38 } },
  { id: 'wide', label: 'South Asia and neighbours', bounds: { west: 26, east: 110, south: 1, north: 46 } },
  { id: 'northwest', label: 'Northwest and the Indus', bounds: { west: 60, east: 78, south: 23, north: 37.5 } },
  { id: 'ganga', label: 'Gangetic plain', bounds: { west: 73, east: 90, south: 21, north: 32 } },
  { id: 'west', label: 'Western India', bounds: { west: 66, east: 78, south: 14, north: 26 } },
  { id: 'deccan', label: 'Deccan', bounds: { west: 72, east: 86, south: 12, north: 22 } },
  { id: 'south', label: 'South and Sri Lanka', bounds: { west: 73, east: 82.5, south: 5.5, north: 15 } },
  { id: 'east', label: 'East and northeast', bounds: { west: 82, east: 98, south: 16, north: 29 } },
] as const satisfies readonly { id: string; label: string; bounds: Bounds }[];

export type RegionId = (typeof REGIONS)[number]['id'];

export const DEFAULT_REGION: RegionId = 'subcontinent';

/** The viewport in state and in the URL: a named region, or a free view after panning or zooming. */
export type MapRegion = { preset: RegionId } | MapView;

export function isPreset(r: MapRegion): r is { preset: RegionId } {
  return 'preset' in r;
}

export function regionBounds(id: RegionId): Bounds {
  return REGIONS.find((r) => r.id === id)!.bounds;
}

/** `region=ganga` for a named region, `region=78.50,22.00,40.0` (lon, lat, span) for a free view. */
export function serialiseRegion(r: MapRegion): string {
  return isPreset(r) ? r.preset : `${r.lon.toFixed(2)},${r.lat.toFixed(2)},${r.span.toFixed(1)}`;
}

export function parseRegion(raw: string | null): MapRegion | null {
  if (!raw) return null;
  if (REGIONS.some((r) => r.id === raw)) return { preset: raw as RegionId };
  const parts = raw.split(',').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [lon, lat, span] = parts;
  if (span <= 0) return null;
  // The view is fitted to the canvas when it is resolved; here only values no canvas could show are pulled in.
  return {
    lon: Math.min(MAP_LIMITS.east, Math.max(MAP_LIMITS.west, lon)),
    lat: Math.min(MAP_LIMITS.north, Math.max(MAP_LIMITS.south, lat)),
    span: Math.min(MAX_SPAN, Math.max(MIN_SPAN, span)),
  };
}

/** Pixels kept clear around a named region so markers on its edge are not cut off. */
const REGION_PADDING = 12;

/** The concrete view for a region on a canvas of the given size. */
export function resolveRegion(r: MapRegion, size: Size): MapView {
  return clampToMap(isPreset(r) ? fitBounds(regionBounds(r.preset), size, REGION_PADDING) : r, size);
}

export function zoomRegion(r: MapRegion, size: Size, factor: number, focus?: { x: number; y: number }): MapView {
  return clampToMap(zoomView(resolveRegion(r, size), size, factor, focus), size);
}

export function panRegion(r: MapRegion, size: Size, dx: number, dy: number): MapView {
  return clampToMap(panView(resolveRegion(r, size), size, dx, dy), size);
}

/**
 * How far, in degrees, a place must lie inside the basemap's edges to be drawn. The basemap is cut at MAP_LIMITS, so a
 * place on or just inside the cut would sit on the canvas edge with its marker half clipped and no land past it.
 */
const PLACE_INSET = 0.5;

/**
 * True when the place can be drawn on the map. A place beyond the basemap (in western Europe or the Americas, say) is
 * never drawn, not even at the edge, where a marker would claim a place the map does not show; its entry stays in the list.
 */
export function onBasemap(place: KcPlace): boolean {
  return (
    place.lon >= MAP_LIMITS.west + PLACE_INSET &&
    place.lon <= MAP_LIMITS.east - PLACE_INSET &&
    place.lat >= MAP_LIMITS.south + PLACE_INSET &&
    place.lat <= MAP_LIMITS.north - PLACE_INSET
  );
}

/** The words basemapExtentText is written in: the `basemap` group of the `map` messages, in the reader's language. */
export interface BasemapTerms {
  /** The sentence part, with {west}, {east}, {south} and {north}. */
  extent: string;
  equator: string;
  compass: { N: string; S: string; E: string; W: string };
}

/** "0° to 140°E and 20°S to 62°N": the basemap's extent in words, for the readers told that a place lies beyond it. */
export function basemapExtentText(terms: BasemapTerms): string {
  const lon = (v: number) => (v === 0 ? '0°' : `${Math.abs(v)}°${v < 0 ? terms.compass.W : terms.compass.E}`);
  const lat = (v: number) => (v === 0 ? terms.equator : `${Math.abs(v)}°${v < 0 ? terms.compass.S : terms.compass.N}`);
  return fmt(terms.extent, { west: lon(MAP_LIMITS.west), east: lon(MAP_LIMITS.east), south: lat(MAP_LIMITS.south), north: lat(MAP_LIMITS.north) });
}

/** The least share of the canvas kept between a framed place and the basemap's edge. */
const EDGE_SHARE = 1 / 16;

/**
 * The widest span at which a view centred on the place, once clamped to the basemap, still keeps it at least EDGE_SHARE
 * of the canvas from the edge. Clamping moves a view centred near the edge until the canvas edge meets the basemap's,
 * so the place ends up as many degrees from the canvas edge as it lies from the basemap's.
 */
export function comfortableSpan(place: KcPlace): number {
  const dx = Math.min(place.lon - MAP_LIMITS.west, MAP_LIMITS.east - place.lon);
  const y = mercatorY(place.lat);
  const dy = Math.min(y - mercatorY(MAP_LIMITS.south), mercatorY(MAP_LIMITS.north) - y);
  return Math.min(MAX_SPAN, Math.max(MIN_SPAN, Math.min(dx, dy) / EDGE_SHARE));
}

/** Margin, in pixels, inside which a place counts as comfortably visible. */
const REVEAL_MARGIN = 24;

/**
 * The region unchanged when it already shows the place, else the same zoom centred on the place, closer only where the
 * place lies near the basemap's edge. A place beyond the basemap leaves the region alone: no view can show it.
 */
export function revealPlace(r: MapRegion, size: Size, place: KcPlace): MapRegion {
  if (!onBasemap(place)) return r;
  const view = resolveRegion(r, size);
  const inner = { width: Math.max(1, size.width - 2 * REVEAL_MARGIN), height: Math.max(1, size.height - 2 * REVEAL_MARGIN) };
  // The same centre and scale on a canvas shrunk by the margin: its bounds are the comfortable area.
  const comfortable = viewBounds({ ...view, span: (view.span * inner.width) / size.width }, inner);
  if (containsPoint(comfortable, place.lon, place.lat)) return r;
  return clampToMap({ lon: place.lon, lat: place.lat, span: Math.min(view.span, comfortableSpan(place)) }, size);
}

/** Degrees of longitude across the wide region: the zoom of a deep link to a place outside it. */
const WIDE_SPAN = regionBounds('wide').east - regionBounds('wide').west;

/**
 * A canvas wider for its height than any the Map view draws (about 1.7:1 at most, on a one-column page 1000 pixels
 * wide), with an EDGE_SHARE margin: a route framed on it at a given span fits any narrower canvas at that span too.
 */
const FRAME_CANVAS: Size = { width: 1160, height: 580 };

const holds = (outer: Bounds, b: Bounds) => b.west >= outer.west && b.east <= outer.east && b.south >= outer.south && b.north <= outer.north;

/**
 * The region a deep link to an entry opens on, framing its place and every stop of its routes that the basemap holds:
 * the default when it holds them all, else the wide one, else (the far west or east of the basemap, such as western
 * Europe or Japan) a view of them alone. A lone place is centred at the wide region's zoom, closer where it lies near
 * the basemap's edge, so its marker is clear of the edge on any canvas; a route is fitted to that canvas.
 * Nothing beyond the basemap can be shown, so an entry with nothing on it opens on the default region.
 */
export function regionFor(place: KcPlace | undefined, routes: readonly Pick<KcRoute, 'path'>[] = []): MapRegion {
  const points = [...(place ? [place] : []), ...routes.flatMap((r) => r.path.map(([lon, lat]) => ({ name: '', lon, lat })))].filter(onBasemap);
  const b = boundsOf(points);
  if (!b || holds(regionBounds(DEFAULT_REGION), b)) return { preset: DEFAULT_REGION };
  if (holds(regionBounds('wide'), b)) return { preset: 'wide' };
  if (b.west === b.east && b.south === b.north) return { lon: b.west, lat: b.south, span: Math.min(WIDE_SPAN, comfortableSpan(points[0])) };
  return fitBounds(b, FRAME_CANVAS, FRAME_CANVAS.width * EDGE_SHARE);
}
