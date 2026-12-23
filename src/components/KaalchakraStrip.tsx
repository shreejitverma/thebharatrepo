import Link from 'next/link';
import type { KcItem } from '@/lib/content/kaalchakra';
import { neighbours } from '@/lib/content/kaalchakra';
import { withTraditionMark } from '@/lib/content/lens';
import { isTraditional, type DatingMethod } from '@/lib/content/labels';
import { formatRange, type YearRange } from '@/lib/time';
import { SEGMENTS, SEGMENT_STARTS, yearToUnit } from '@/lib/time/scale';
import type { PageI18n } from '@/i18n/server';

const W = 1000;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Every entry as one tick, drawn as a single path with at most one tick per pixel. */
function ticksPath(items: KcItem[]): string {
  const byPixel = new Map<number, string>();
  for (const it of items) {
    const a = it.anchor.scholarship ?? it.anchor.tradition;
    if (a === null) continue;
    const x = clamp(yearToUnit(a) * W, 0.6, W - 0.6);
    if (!byPixel.has(Math.round(x))) byPixel.set(Math.round(x), x.toFixed(1));
  }
  return [...byPixel.entries()]
    .sort((p, q) => p[0] - q[0])
    .map(([, x]) => `M${x} 18v10`)
    .join('');
}

/**
 * Mini Kaalchakra: locates an entity or article (by its primary dating) or a debate or learning path (by a
 * lens-tagged span) on the full axis, with its neighbours in time.
 * Server component, no client JavaScript.
 */
const GROUPS = ['before', 'during', 'after'] as const;

/** The message for an empty group, by lens. */
const NONE = {
  scholarship: { before: 'noneBefore', during: 'noneDuring', after: 'noneAfter' },
  tradition: { before: 'noneBeforeTradition', during: 'noneDuringTradition', after: 'noneAfterTradition' },
} as const;

/**
 * `dating` is the page's primary dating (lens.ts primaryDating), or a lens-tagged span for a debate or learning path.
 * Neighbours are drawn from the same lens as that dating, so a page placed by traditional reckoning is compared only
 * with other traditional datings.
 */
export default function KaalchakraStrip({
  items,
  dating,
  selfId,
  focusHref,
  i18n,
  lang,
}: {
  items: KcItem[];
  dating: { range: YearRange; method: DatingMethod } | { range: YearRange; lens: 'scholarship' | 'tradition' };
  selfId: string | null;
  /** Locale-free Kaalchakra URL that opens at this place. */
  focusHref: string;
  i18n: PageI18n;
  /** Language of a neighbour's name, by entity id, when the page is not in English. */
  lang?: (id: string) => string | undefined;
}) {
  const t = i18n.t.components.strip;
  const { range } = dating;
  const traditional = 'method' in dating ? isTraditional(dating.method) : dating.lens === 'tradition';
  const lens = traditional ? 'tradition' : 'scholarship';
  const u0 = yearToUnit(range.earliest);
  const u1 = yearToUnit(range.latest);
  const markW = Math.min(Math.max((u1 - u0) * W, 4), W);
  const markX = clamp(u0 * W, 0, W - markW);
  const nb = neighbours(items, range, selfId, lens, 3);
  return (
    <section className="kc-strip" aria-label={t.label}>
      <div className="kc-strip__head">
        <strong>{t.label}</strong>
        <span className="muted">{withTraditionMark(formatRange(range, i18n.tf), traditional, i18n.tf)}</span>
        <Link href={i18n.href(focusHref)} prefetch={false}>
          {t.open}
        </Link>
      </div>
      <svg viewBox={`0 0 ${W} 46`} preserveAspectRatio="none" aria-hidden="true">
        {SEGMENTS.map((s, i) => {
          const x = SEGMENT_STARTS[i] * W;
          return <rect key={s.id} x={x} y={14} width={s.share * W} height={18} fill={`var(--era-${i + 1})`} stroke="var(--line)" strokeWidth={0.5} />;
        })}
        <path d={ticksPath(items)} stroke="var(--ink-faint)" strokeWidth={1.2} opacity={0.45} fill="none" />
        <rect x={markX.toFixed(1)} y={8} width={markW.toFixed(1)} height={30} rx={2} fill="var(--accent)" opacity={0.85} />
      </svg>
      <div className="kc-strip__nb">
        {GROUPS.map((g) => (
          <div key={g} data-neighbours={g}>
            <span className="muted">{t[g]}</span>
            {nb[g].length ? (
              <ul>
                {nb[g].map((b) => (
                  <li key={b.id}>
                    <Link href={b.href} prefetch={false} lang={lang?.(b.id)}>{b.name}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="kc-strip__none">{t[NONE[lens][g]]}</p>
            )}
          </div>
        ))}
      </div>
      {lens === 'tradition' ? <p className="kc-strip__lens">{t.traditionNote}</p> : null}
    </section>
  );
}
