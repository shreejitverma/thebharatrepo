import { plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { Family } from '@/lib/content/kinship';
import type { Entity } from '@/lib/content/schema';
import type { LocalizedGraph } from '@/lib/content/translations';
import { personRef, tellingLabeller } from '@/lib/epics/view';
import { nameLines } from '@/lib/epics/text';

const BOX_W = 124;
const GAP = 12;
const BOX_H = 40;
const ROW = 76;
const PAD = 8;
/** At most this many boxes in a row; the rest are counted. */
const MAX = 3;
/** Wide enough for a full row, so the drawing is never scaled down further than a phone needs. */
const W = MAX * BOX_W + (MAX - 1) * GAP + 2 * PAD;

interface Box {
  id: string;
  name: string;
  href?: string;
  lang?: string;
  x: number;
  y: number;
  kind: 'focus' | 'kin' | 'more';
  dashed?: boolean;
}

function row(ids: readonly { id: string; dashed?: boolean }[], y: number, make: (id: string) => Omit<Box, 'x' | 'y'>, moreLabel: (n: number) => string): Box[] {
  const shown = ids.slice(0, ids.length > MAX ? MAX - 1 : MAX);
  const extra = ids.length - shown.length;
  const all: Omit<Box, 'x' | 'y'>[] = [...shown.map((x) => ({ ...make(x.id), dashed: x.dashed })), ...(extra > 0 ? [{ id: 'more', name: moreLabel(extra), kind: 'more' as const }] : [])];
  const gap = GAP;
  const width = all.length * BOX_W + (all.length - 1) * gap;
  const start = (W - width) / 2;
  return all.map((b, i) => ({ ...b, x: start + i * (BOX_W + gap), y }));
}

/**
 * Three generations around a person in one telling: parents above, the person and their spouses, children below.
 * Server-rendered SVG, decorative: the lists beside it carry the same links for keyboards and screen readers.
 */
export default function FamilyMini({ g, focus, family, telling, i18n }: { g: LocalizedGraph; focus: Entity; family: Family; telling: string; i18n: PageI18n }) {
  const t = i18n.t.epic.family;
  const parents = [...new Map(family.parents.map((l) => [l.id, { id: l.id, dashed: l.parentage !== 'birth' }])).values()];
  const spouses = [...new Map(family.spouses.map((l) => [l.id, { id: l.id }])).values()];
  const children = [...new Map(family.children.map((l) => [l.id, { id: l.id, dashed: l.parentage !== 'birth' }])).values()];
  if (!parents.length && !spouses.length && !children.length) return null;
  const make = (id: string): Omit<Box, 'x' | 'y'> => {
    const p = personRef(g, id, i18n.href);
    return { id, name: p.name, href: p.href, lang: p.lang, kind: 'kin' };
  };
  const more = (n: number) => plural(i18n.locale, n, t.more);
  const top = parents.length ? PAD : undefined;
  const midY = (parents.length ? ROW : 0) + PAD;
  const bottom = midY + ROW;
  const up = parents.length ? row(parents, top!, make, more) : [];
  // The focus in the middle, spouses split around it.
  const left = spouses.slice(0, Math.floor(Math.min(spouses.length, MAX - 1) / 2));
  const right = spouses.slice(left.length, MAX - 1);
  const middleIds = [...left, { id: focus.id }, ...right];
  const mid = row(middleIds, midY, (id) => (id === focus.id ? { id, name: focus.names.en, kind: 'focus' } : make(id)), more);
  const down = children.length ? row(children, bottom, make, more) : [];
  const height = (children.length ? bottom : midY) + BOX_H + PAD;
  const focusBox = mid.find((b) => b.id === focus.id)!;
  const cx = (b: Box) => b.x + BOX_W / 2;
  const lines: { d: string; dashed?: boolean }[] = [];
  const busUp = midY - (ROW - BOX_H) / 2;
  for (const p of up) lines.push({ d: `M${cx(p)} ${p.y + BOX_H}V${busUp}H${cx(focusBox)}V${midY}`, dashed: p.dashed });
  for (const s of mid) if (s !== focusBox) lines.push({ d: s.x < focusBox.x ? `M${s.x + BOX_W} ${midY + BOX_H / 2}H${focusBox.x}` : `M${focusBox.x + BOX_W} ${midY + BOX_H / 2}H${s.x}` });
  const busDown = bottom - (ROW - BOX_H) / 2;
  for (const c of down) lines.push({ d: `M${cx(focusBox)} ${midY + BOX_H}V${busDown}H${cx(c)}V${c.y}`, dashed: c.dashed });
  const label = tellingLabeller(g)(telling);
  const caption = rich(t.mini, { telling: <span lang={label.lang}>{label.label}</span> });
  return (
    <figure className="family-mini">
      <svg viewBox={`0 0 ${W} ${height}`} width={W} height={height} aria-hidden="true" focusable="false">
        <g className="family-mini__lines">
          {lines.map((l, i) => (
            <path key={i} d={l.d} className={l.dashed ? 'is-other' : undefined} />
          ))}
        </g>
        {[...up, ...mid, ...down].map((b) => {
          const [first, second] = nameLines(b.name, 17);
          const box = (
            <>
              <rect x={b.x} y={b.y} width={BOX_W} height={BOX_H} rx={6} />
              <text x={b.x + BOX_W / 2} y={b.y + (second ? 16 : 24)} textAnchor="middle" lang={b.lang}>
                <tspan x={b.x + BOX_W / 2}>{first}</tspan>
                {second ? (
                  <tspan x={b.x + BOX_W / 2} dy={15}>
                    {second}
                  </tspan>
                ) : null}
              </text>
            </>
          );
          return (
            <g key={`${b.id}-${b.y}`} className={`family-mini__box family-mini__box--${b.kind}`}>
              <title>{b.name}</title>
              {b.href ? (
                <a href={b.href} tabIndex={-1}>
                  {box}
                </a>
              ) : (
                box
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
