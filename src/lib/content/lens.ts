import enLabels from '../../i18n/messages/en/labels.json';
import type { KcCoreItem } from './kaalchakra';
import { GRADES, isTraditional, type DatingMethod, type Grade } from './labels';
import { EN_TIME_FORMAT, formatRange, rangeAnchor, type TimeFormat, type YearRange } from '../time';

export const LENSES = ['both', 'scholarship', 'tradition'] as const;
export type Lens = (typeof LENSES)[number];

export const LENS_LABELS: Record<Lens, string> = enLabels.lens;

/** Primary anchor in a lens: scholarship wins in "both" when it exists. Client-safe (no zod). */
export function primaryAnchor(item: Pick<KcCoreItem, 'anchor'>, lens: Lens): number | null {
  if (lens === 'scholarship') return item.anchor.scholarship;
  if (lens === 'tradition') return item.anchor.tradition;
  return item.anchor.scholarship ?? item.anchor.tradition;
}

/** The dating that places an entry in one lens: the archive's rankDatings order (best grade first, ties in the author's order). */
export function placingDating<D extends { grade: Grade; lens: Exclude<Lens, 'both'> }>(datings: readonly D[]): D | undefined {
  return rankDatings(datings, (d) => d.lens === 'tradition')[0];
}

/** Placement anchor per lens (astronomical year), null where the entry has no dating in that lens. */
export function lensAnchors(datings: readonly (YearRange & { grade: Grade; lens: Exclude<Lens, 'both'> })[]): KcCoreItem['anchor'] {
  const anchorIn = (lens: Exclude<Lens, 'both'>) => {
    const best = placingDating(datings.filter((d) => d.lens === lens));
    return best ? rangeAnchor(best) : null;
  };
  return { scholarship: anchorIn('scholarship'), tradition: anchorIn('tradition') };
}

/**
 * The archive's single ordering rule for datings: scholarship before tradition, then the best evidence grade
 * (A before E), ties kept in the author's order. The first dating in this order stands for the item everywhere.
 */
export function rankDatings<D extends { grade: Grade }>(datings: readonly D[], traditional: (d: D) => boolean): D[] {
  return [...datings].sort((a, b) => Number(traditional(a)) - Number(traditional(b)) || GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade));
}

/** The dating that stands for an entity or article, by the rankDatings rule. */
export function primaryDating<D extends { method: DatingMethod; grade: Grade }>(datings: readonly D[]): D {
  return rankDatings(datings, (d) => isTraditional(d.method))[0];
}

/** Marks a one-line date label as a traditional reckoning so it never reads as dated history. */
export function withTraditionMark(label: string, traditional: boolean, tf: TimeFormat = EN_TIME_FORMAT): string {
  return traditional ? tf.terms.traditionMark.replace('{date}', label) : label;
}

/** One-line date label for a dating, marked when it is a traditional reckoning. */
export function datingSummary(range: YearRange, method: DatingMethod, tf: TimeFormat = EN_TIME_FORMAT): string {
  return withTraditionMark(formatRange(range, tf), isTraditional(method), tf);
}

/** Summary label for an entity or article: its primary dating, marked when it is a traditional reckoning. */
export function summarizeDatings(datings: readonly { method: DatingMethod; grade: Grade; range: YearRange }[], tf: TimeFormat = EN_TIME_FORMAT): string {
  const d = primaryDating(datings);
  return datingSummary(d.range, d.method, tf);
}
