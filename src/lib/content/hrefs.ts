/** Page paths of archive records, printable pages and Kaalchakra links. A plain module with no dependencies, so the browser can import it. */

/** Page of an entity: event.slug -> /archive/event/slug. */
export function entityHref(id: string): string {
  const [type, slug] = id.split('.');
  return `/archive/${type}/${slug}`;
}

/** Page of a source and everything that cites it: src.<slug> -> /sources/<slug>. */
export function sourceHref(id: string): string {
  return `/sources/${id.replace(/^src\./, '')}`;
}

/** A printable page, /learn/<slug>/print in any language: `noindex, follow`, with no canonical URL. */
export function isPrintPath(href: string): boolean {
  return /^(?:\/[a-z-]+)?\/learn\/[^/]+\/print$/.test(href.split(/[?#]/)[0]);
}

/** The rel of a link to `href`: nofollow for a printable page, so crawlers spend nothing on pages kept out of the index. */
export function linkRel(href: string): 'nofollow' | undefined {
  return isPrintPath(href) ? 'nofollow' : undefined;
}

/**
 * The one serializer of Kaalchakra URLs: the server's deep links (archive, article, debate and learning pages, Search)
 * and the Kaalchakra's own history writes (src/components/kaalchakra/urlState.ts) all go through kaalchakraQuery, so a
 * state has exactly one URL. A crawler that renders a deep link therefore sees the page keep its address, rather than a
 * client-side rewrite it records as a redirect.
 *
 * Canonical parameter order: `id`, `view`, `win` first, the order the server's deep links have always used (so links
 * already indexed keep their URL), then `lens`, `cal`, `kinds`, `q`, `level`, `t`, `zoom`, `region`. Values are in
 * URLSearchParams encoding, except that commas (in `win`, `kinds` and a free `region`) stay literal, as the server's
 * links have always written them. Parsing (URLSearchParams) accepts any order and either encoding.
 */
export const KAALCHAKRA_PARAMS = ['id', 'view', 'win', 'lens', 'cal', 'kinds', 'q', 'level', 't', 'zoom', 'region'] as const;

export type KaalchakraParam = (typeof KAALCHAKRA_PARAMS)[number];

/** Parameter values as written to the URL; an absent or empty value is left out. */
export type KaalchakraQuery = Partial<Record<KaalchakraParam, string>>;

/** A River window on the unit axis (src/lib/time/scale.ts UnitWindow). */
export interface KaalchakraWindow {
  start: number;
  end: number;
}

/** Decimal places of `win`: about 1/20 of a pixel on a 4,000-pixel River, so a written window redraws the same view. */
export const WIN_DECIMALS = 5;

/** A unit-axis position rounded to WIN_DECIMALS, so every window that reaches a URL or a parsed state is the written one. */
export function roundWindowEdge(u: number): number {
  // + 0 turns -0 into 0, which toFixed would otherwise write as "-0.00000".
  return Number(u.toFixed(WIN_DECIMALS)) + 0;
}

/** `win` value: "start,end", each edge with exactly WIN_DECIMALS decimals. */
export function formatWindow(win: KaalchakraWindow): string {
  return `${roundWindowEdge(win.start).toFixed(WIN_DECIMALS)},${roundWindowEdge(win.end).toFixed(WIN_DECIMALS)}`;
}

/** Half the width of the River window a page's deep link opens on, around the page's place on the axis. */
export const FOCUS_HALF_WIDTH = 0.02;

/** The River window a page's deep link opens on: FOCUS_HALF_WIDTH either side of `u`, inside the axis. */
export function focusWindow(u: number): KaalchakraWindow {
  return { start: Math.max(0, u - FOCUS_HALF_WIDTH), end: Math.min(1, u + FOCUS_HALF_WIDTH) };
}

/** Query string in canonical order and encoding, without the leading "?"; "" when every value is absent. */
export function kaalchakraQuery(q: KaalchakraQuery): string {
  const p = new URLSearchParams();
  for (const key of KAALCHAKRA_PARAMS) {
    const v = q[key];
    if (v) p.set(key, v);
  }
  return p.toString().replace(/%2C/gi, ',');
}

/** A locale-free Kaalchakra link, such as /kaalchakra?id=person.ashoka&view=river&win=0.81000,0.85000. */
export function kaalchakraHref(q: KaalchakraQuery = {}): string {
  const query = kaalchakraQuery(q);
  return query ? `/kaalchakra?${query}` : '/kaalchakra';
}

/** The link a page's Kaalchakra strip opens: the River around the page's place `u` on the axis, with `id` selected if given. */
export function kaalchakraFocusHref(u: number, id?: string): string {
  return kaalchakraHref({ id, view: 'river', win: formatWindow(focusWindow(u)) });
}
