/**
 * The static files the Kaalchakra loads in the browser, and their encoding (written by scripts/build-content.ts).
 *
 *   core     /data/kaalchakra.json              every entry, with only what the views draw from: id, kind, name, the
 *                                               range, grade and method of each dating, place, extents and routes.
 *                                               Loaded before the first paint.
 *   entry    /data/kaalchakra/<pack>.json       the text of the entries filed in one of 512 packs by a hash of their id
 *                                               (kcEntryPackUrl): summaries, the native and romanised names, and the
 *                                               label and note of each dating. Loaded when the panel opens an entry.
 *   search   /data/kaalchakra-search.json       per entry, the text the filter matches beyond the name (romanised
 *                                               and native names, region, summary). Loaded when the filter is used.
 *
 * The text is about two thirds of the bytes and only the panel and the filter read it, so the first paint carries only
 * the core. Fields the browser can derive are left out of the core and restored by decodeCore: the lens of each dating
 * (from its method) and of each extent and route (from its grade), the anchors, and the href.
 * The core, the names and the search text carry the version of the content they were built from; one whose version differs from the core's comes
 * from another build and is not used. An entry's text carries a stamp of that entry's datings instead (datingsStamp), which is all that has to line
 * up, so that editing one record changes its pack and not every pack.
 *
 * Only text depends on the language, so every language shares the core, and a translation adds three kinds of file
 * under /<code>/data/ (URLs in public-data.ts):
 *
 *   names    /<code>/data/kaalchakra-names.json   for each translated entry, the text the core carries in English: its
 *                                                 name and, where they differ, its place name and the labels of its
 *                                                 extents and routes. Loaded with the core and laid over it (applyNames).
 *   entry    /<code>/data/kaalchakra/<pack>.json  the text of the translated entries of a pack, in the same format as the English
 *                                                 one. Only translated entries have one: an entry absent from the
 *                                                 names file reads the English pack, and its text is English.
 *   search   /<code>/data/kaalchakra-search.json  the filter's text for every entry in that language: the translated text
 *                                                 and the English name of a translated entry, English text for the rest.
 *
 * Client-safe: no zod, no Node modules.
 */

import { isTraditional } from './labels';
import { lensAnchors } from './lens';
import { entityHref } from './hrefs';
import { fnv1a, packOf } from '../hash';
import { KC_ENTRY_PACKS } from './public-data';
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
  /** On a member of a wheel cluster: the id of the cluster's item. */
  cluster?: string;
  /** On a cluster's item: the ids of its members, and `hub`, the site path it links to (an entry's link follows from its id). */
  members?: string[];
  hub?: string;
}

export interface KcCoreFile {
  version: string;
  items: WireCoreItem[];
}

export interface KcEntryFile extends KcEntryText {
  /** datingsStamp of the entry the text was written for. */
  stamp: string;
}

/** Entry id -> its text, for every entry filed in the pack. */
export type KcEntryPack = Record<string, KcEntryFile>;

export interface KcSearchFile {
  version: string;
  /** Entry id -> the text the filter matches besides the name. */
  text: Record<string, string>;
}

/** What the core carries in English for one entry, in another language. Absent members are as in the core. */
export interface WireNames {
  name: string;
  /** The name of the entry's place. */
  place?: string;
  /** One label per extent of the core, in its order; null where the extent has none. */
  extents?: (string | null)[];
  /** One label per route of the core, in its order. */
  routes?: string[];
}

export interface KcNamesFile {
  version: string;
  /** BCP 47 tag of the language the names are in. */
  lang: string;
  /** Entry id -> its names, for the translated entries only. Every other entry is shown in English. */
  names: Record<string, WireNames>;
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
        cluster: i.cluster,
        members: i.members,
        hub: i.members ? i.href : undefined,
      }),
    ),
  };
}

/**
 * What an entry's text has to agree on with the core: its datings, to whose order the labels and notes refer. The page works it out
 * from the core it has and the build from the record.
 */
export function datingsStamp(datings: readonly Pick<KcCoreDating, 'method' | 'grade' | 'earliest' | 'latest' | 'best'>[]): string {
  return fnv1a(datings.map((d) => [d.method, d.grade, d.earliest, d.latest, d.best ?? ''].join()).join(';')).toString(36);
}

/** The packs of a language's entry texts, by file name without its extension; an empty pack is written too, so that every pack exists. */
export function packEntries(items: readonly KcItem[]): Map<string, KcEntryPack> {
  const packs = new Map<string, KcEntryPack>(Array.from({ length: KC_ENTRY_PACKS }, (_, i) => [i.toString(16).padStart(3, '0'), {}]));
  for (const item of items) (packs.get(packOf(item.id, KC_ENTRY_PACKS)) as KcEntryPack)[item.id] = encodeEntryText(item);
  return packs;
}

export function encodeEntryText(i: KcItem): KcEntryFile {
  return defined({
    stamp: datingsStamp(i.datings),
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

/**
 * `alsoNamed` gives further names an entry is found by, by id: a translation lists the English name of each translated
 * entry there, so the filter still finds an entry by the name the core has for it.
 */
export function encodeSearch(items: readonly KcItem[], version: string, alsoNamed?: ReadonlyMap<string, string>): KcSearchFile {
  return {
    version,
    text: Object.fromEntries(
      items.map((i) => {
        const other = alsoNamed?.get(i.id);
        return [i.id, other && other !== i.name ? `${other} ${searchTextOf(i)}` : searchTextOf(i)];
      }),
    ),
  };
}

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, k) => x === b[k]);

/**
 * The names file of a translation. `translated` holds the translated entries as that language reads them, and
 * `english` the same entries (at least) as the core has them; only what differs from the core is written.
 */
export function encodeNames(english: readonly KcItem[], translated: readonly KcItem[], version: string, lang: string): KcNamesFile {
  const source = new Map(english.map((i) => [i.id, i]));
  const names: Record<string, WireNames> = {};
  for (const t of translated) {
    const e = source.get(t.id);
    if (!e) throw new Error(`encodeNames: ${t.id} is not in the English index`);
    const extents = t.extents?.map((x) => x.label ?? null);
    const routes = t.routes?.map((r) => r.label);
    names[t.id] = defined({
      name: t.name,
      place: t.place && t.place.name !== e.place?.name ? t.place.name : undefined,
      extents: extents && !same(extents, e.extents?.map((x) => x.label ?? null) ?? []) ? extents : undefined,
      routes: routes && !same(routes, e.routes?.map((r) => r.label) ?? []) ? routes : undefined,
    });
  }
  return { version, lang, names };
}

/**
 * The core as a translation shows it: the names file laid over it, and every link through `href`, which gives the URL
 * of a site path in that language. An entry the file names carries `lang`, the language of its name and labels; the
 * others keep the core's English text and no `lang`.
 */
export function applyNames(items: readonly KcCoreItem[], file: KcNamesFile, href: (path: string) => string): KcCoreItem[] {
  return items.map((item) => {
    const linked = { ...item, href: href(item.href) };
    if (!Object.hasOwn(file.names, item.id)) return linked;
    const n = file.names[item.id];
    return {
      ...linked,
      name: n.name,
      lang: file.lang,
      ...(item.place && n.place ? { place: { ...item.place, name: n.place } } : {}),
      // A list of another length belongs to another build's core; the version check keeps such a file out, and this keeps a label off the wrong shape.
      ...(item.extents && n.extents?.length === item.extents.length ? { extents: item.extents.map((x, k) => (n.extents![k] === null ? x : { ...x, label: n.extents![k]! })) } : {}),
      ...(item.routes && n.routes?.length === item.routes.length ? { routes: item.routes.map((r, k) => ({ ...r, label: n.routes![k] })) } : {}),
    };
  });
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
      href: w.hub ?? entityHref(w.id),
      datings,
      anchor: lensAnchors(datings),
      ...(w.cluster ? { cluster: w.cluster } : {}),
      ...(w.members ? { members: w.members } : {}),
    };
  });
}

/** True when a parsed file has the shape of a core file; anything else is reported as a load error, not drawn. */
export function isCoreFile(x: unknown): x is KcCoreFile {
  return typeof x === 'object' && x !== null && typeof (x as KcCoreFile).version === 'string' && Array.isArray((x as KcCoreFile).items);
}

/** True when a parsed file has the shape of a names file. */
export function isNamesFile(x: unknown): x is KcNamesFile {
  if (typeof x !== 'object' || x === null) return false;
  const f = x as KcNamesFile;
  return typeof f.version === 'string' && typeof f.lang === 'string' && typeof f.names === 'object' && f.names !== null && Object.values(f.names).every((n) => typeof n?.name === 'string');
}
