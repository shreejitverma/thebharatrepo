/**
 * The corrections log by day: /corrections lists the days, and each day has its own address,
 * /corrections/<YYYY-MM-DD>, then /corrections/<YYYY-MM-DD>/page/<n>, in every language.
 *
 * A day, not a running page number, because the log only grows at its new end: a day's address never comes to hold
 * another day's corrections. Within a day corrections are in the order of their anchors, which begin with the record
 * they correct, so the corrections of one record stand together, and so the page that holds an anchor can be worked
 * out from the first anchor of each page (correctionStarts), without a list of every anchor. That is how a link from
 * before the log had pages, /corrections#correction-..., still reaches its correction (fragment-links.ts).
 */

import { entityHref, sourceHref } from './hrefs';
import { listPageHref, paginate, shorten } from './listing';
import type { Correction, Entity, Source } from './schema';

/** 32-bit FNV-1a, hex. Stable across builds and platforms. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Stable fragment ids for the corrections log, one per correction in the given order.
 * Derived from the correction's content, so adding a correction never moves another one's anchor.
 */
export function correctionAnchors(corrections: readonly Correction[]): string[] {
  const used = new Map<string, number>();
  return corrections.map((c) => {
    const target = c.target.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const base = `correction-${c.date}-${target}-${fnv1a(`${c.before}\n${c.after}`).slice(0, 6)}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

/** Corrections per page. One is about 5 KB of HTML with its sources, so a page is near 250 KB unpacked. */
export const CORRECTIONS_PAGE_SIZE = 50;

export function correctionsHref(date: string, page = 1): string {
  return listPageHref(`/corrections/${date}`, page);
}

export interface LoggedCorrection {
  correction: Correction;
  /** Its fragment id (correctionAnchors). */
  anchor: string;
}

export interface CorrectionDay {
  /** YYYY-MM-DD. */
  date: string;
  count: number;
  pages: LoggedCorrection[][];
}

/** The log by day, newest first. */
export function correctionDays(corrections: readonly Correction[], size = CORRECTIONS_PAGE_SIZE): CorrectionDay[] {
  const anchors = correctionAnchors(corrections);
  const days = new Map<string, LoggedCorrection[]>();
  corrections.forEach((correction, i) => {
    const day = days.get(correction.date);
    if (day) day.push({ correction, anchor: anchors[i] });
    else days.set(correction.date, [{ correction, anchor: anchors[i] }]);
  });
  return [...days]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => {
      // Code unit order, as the browser compares strings with < when it looks an anchor up.
      list.sort((a, b) => (a.anchor < b.anchor ? -1 : a.anchor > b.anchor ? 1 : 0));
      return { date, count: list.length, pages: paginate(list, size) };
    });
}

/** Per day, the first anchor of each page after the first: what finds an anchor's page. A day of one page has an empty list. */
export function correctionStarts(days: readonly CorrectionDay[]): Record<string, string[]> {
  return Object.fromEntries(days.map((d) => [d.date, d.pages.slice(1).map((page) => page[0].anchor)]));
}

/** Each correction's anchor to the address it is shown at, fragment included. */
export function correctionHrefs(corrections: readonly Correction[]): Map<string, string> {
  return new Map(correctionDays(corrections).flatMap((d) => d.pages.flatMap((page, i) => page.map(({ anchor }): [string, string] => [anchor, `${correctionsHref(d.date, i + 1)}#${anchor}`]))));
}

/** A part of a correction's target: text as written, or a record, source or article it names, with its page. */
export interface TargetPart {
  text: string;
  /** The page's address, without a language prefix. */
  href?: string;
  /** The record's key (an id, or category/slug), when `text` is its title: what langAttr takes. */
  key?: string;
}

interface TargetGraph {
  entities: ReadonlyMap<string, Pick<Entity, 'names'>>;
  sources: ReadonlyMap<string, Pick<Source, 'title'>>;
  articles: readonly { category: string; slug: string; title: string }[];
  aliases: ReadonlyMap<string, string>;
  sourceAliases: ReadonlyMap<string, string>;
}

/**
 * A correction's target for display. It is written for editors: an id, an address, or several of them in a phrase
 * ("text.rigveda and text.shukla-yajurveda"). Each one that is a page of the site becomes its title, linked; a merged
 * or renamed record is the one it became; everything else stays as it is written.
 */
export function correctionTarget(g: TargetGraph, target: string): TargetPart[] {
  const named = (token: string): TargetPart | null => {
    const path = /^\/(?:archive\/([a-z]+)|(sources))\/([a-z0-9-]+)$/.exec(token);
    const id = path ? `${path[1] ?? 'src'}.${path[3]}` : token;
    const entityId = g.aliases.get(id) ?? id;
    const entity = g.entities.get(entityId);
    if (entity) return { text: entity.names.en, href: entityHref(entityId), key: entityId };
    const sourceId = g.sourceAliases.get(id) ?? id;
    const source = g.sources.get(sourceId);
    if (source) return { text: source.title, href: sourceHref(sourceId), key: sourceId };
    const article = g.articles.find((a) => `/${a.category}/${a.slug}` === token);
    return article ? { text: article.title, href: token, key: `${article.category}/${article.slug}` } : null;
  };
  const parts: TargetPart[] = [];
  let from = 0;
  for (const m of target.matchAll(/(?:\/[a-z0-9-]+)+|\b[a-z]+\.[a-z0-9-]+/g)) {
    const part = named(m[0]);
    if (!part) continue;
    if (m.index > from) parts.push({ text: target.slice(from, m.index) });
    parts.push(part);
    from = m.index + m[0].length;
  }
  if (from < target.length) parts.push({ text: target.slice(from) });
  return parts;
}

/** A target's parts cut where `shorten` cuts the text they make together, so that each part keeps its own language. */
export function shortenTarget(parts: readonly TargetPart[], length: number): TargetPart[] {
  const text = parts.map((p) => p.text).join('');
  const short = shorten(text, length);
  if (short === text) return [...parts];
  const end = short.length - '...'.length;
  let next = 0;
  return parts.flatMap((part) => {
    const from = next;
    next += part.text.length;
    if (from >= end) return [];
    return [next < end ? part : { ...part, text: `${part.text.slice(0, end - from)}...` }];
  });
}
