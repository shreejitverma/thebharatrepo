/**
 * The static files the Kaalchakra loads in the browser, and their encoding (written by scripts/build-content.ts).
 *
 *   core     /data/kaalchakra.json              every entry, with only what the views draw from: id, kind, name, the
 *                                               range, grade and method of each dating, place, extents and routes.
 *                                               Loaded before the first paint.
 *   entry    /data/kaalchakra/<id>.json         one entry's text: summaries, the native and romanised names, and the
 *                                               label and note of each dating. Loaded when the panel opens the entry.
 *   search   /data/kaalchakra-search.json       per entry, the text the filter matches beyond the name (romanised
 *                                               and native names, region, summary). Loaded when the filter is used.
 *
 * The text is about two thirds of the bytes and only the panel and the filter read it, so the first paint carries only
 * the core. Fields the browser can derive are left out of the core and restored by decodeCore: the lens of each dating
 * (from its method) and of each extent and route (from its grade), the anchors, and the href.
 * Every file carries the version of the build that wrote it; a text file whose version differs from the core's comes
 * from another build and is not used.
 *
 * Only the text files depend on the language: a translation adds its own entry and search files, and the core is
 * shared. A language whose names differ would add a small file of names by id, loaded with the core.
 *
 * Client-safe: no zod, no Node modules.
 */

import { isTraditional } from './labels';
import { lensAnchors } from './lens';
import { entityHref } from './hrefs';
import type { KcCoreDating, KcCoreItem, KcEntryText, KcExtent, KcItem, KcRoute } from './kaalchakra';

/** A dating as stored: its lens follows from the method, and `circa` is present only when true. */
export type WireDating = Omit<KcCoreDating, 'lens' | 'circa'> & { circa?: true };
/** An extent or route as stored: its lens follows from the grade (D is reserved for traditional reckoning). */
export type WireExtent = Omit<KcExtent, 'lens' | 'note'>;
export type WireRoute = Omit<KcRoute, 'lens' | 'note'>;

export interface WireCoreItem {
  id: string;
  kind: KcCoreItem['kind'];
  name: string;
  datings: WireDating[];
  place?: KcCoreItem['place'];
  extents?: WireExtent[];
  routes?: WireRoute[];
}

export interface KcCoreFile {
  version: string;
  items: WireCoreItem[];
}

export interface KcEntryFile extends KcEntryText {
  version: string;
}

export interface KcSearchFile {
  version: string;
  /** Entry id -> the text the filter matches besides the name. */
  text: Record<string, string>;
}

/** Drops undefined members, so an absent field is absent from the object and not merely undefined. */
function defined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function encodeDating(d: KcCoreDating): WireDating {
  return defined({ method: d.method, grade: d.grade, earliest: d.earliest, latest: d.latest, best: d.best, precision: d.precision, circa: d.circa ? (true as const) : undefined });
}

export function encodeCore(items: readonly KcItem[], version: string): KcCoreFile {
  return {
    version,
    items: items.map((i) =>
      defined({
        id: i.id,
        kind: i.kind,
        name: i.name,
        datings: i.datings.map(encodeDating),
        place: i.place,
        extents: i.extents?.map((x) => defined({ label: x.label, from: x.from, to: x.to, polygon: x.polygon, grade: x.grade })),
        routes: i.routes?.map((r) => defined({ label: r.label, kind: r.kind, from: r.from, to: r.to, path: r.path, grade: r.grade })),
      }),
    ),
  };
}

export function encodeEntryText(i: KcItem, version: string): KcEntryFile {
  return defined({
    version,
    iast: i.iast,
    native: i.native,
    nativeLang: i.nativeLang,
    iastLang: i.iastLang,
    summary: i.summary,
    teen: i.teen,
    kids: i.kids,
    datings: i.datings.map((d) => defined({ label: d.label, note: d.note })),
  });
}

/** What the filter matches besides the name, in the order it always has: romanised name, native name, region, summary. */
export function searchTextOf(i: Pick<KcItem, 'iast' | 'native' | 'region' | 'summary'>): string {
  return `${i.iast ?? ''} ${i.native ?? ''} ${i.region ?? ''} ${i.summary}`;
}

export function encodeSearch(items: readonly KcItem[], version: string): KcSearchFile {
  return { version, text: Object.fromEntries(items.map((i) => [i.id, searchTextOf(i)])) };
}

const lensOfGrade = (grade: KcExtent['grade']) => grade === 'D' ? ('tradition' as const) : ('scholarship' as const);

/** The core file as the views read it, with the derived fields restored. */
export function decodeCore(file: KcCoreFile): KcCoreItem[] {
  return file.items.map((w) => {
    const datings: KcCoreDating[] = w.datings.map((d) => ({ ...d, lens: isTraditional(d.method) ? 'tradition' : 'scholarship', circa: d.circa === true }));
    return {
      id: w.id,
      kind: w.kind,
      name: w.name,
      ...(w.place ? { place: w.place } : {}),
      ...(w.extents ? { extents: w.extents.map((x) => ({ ...x, lens: lensOfGrade(x.grade) })) } : {}),
      ...(w.routes ? { routes: w.routes.map((r) => ({ ...r, lens: lensOfGrade(r.grade) })) } : {}),
      href: entityHref(w.id),
      datings,
      anchor: lensAnchors(datings),
    };
  });
}

/** True when a parsed file has the shape of a core file; anything else is reported as a load error, not drawn. */
export function isCoreFile(x: unknown): x is KcCoreFile {
  return typeof x === 'object' && x !== null && typeof (x as KcCoreFile).version === 'string' && Array.isArray((x as KcCoreFile).items);
}
