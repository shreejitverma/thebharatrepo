import { plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { Family } from '@/lib/content/kinship';
import type { Entity } from '@/lib/content/schema';
import type { LocalizedGraph } from '@/lib/content/translations';
import { personRef, tellingLabeller } from '@/lib/epics/view';
import { nameLines } from '@/lib/epics/text';

const BOX_H = 40;
const ROW = 76;

/**
 * Two drawings of the same family: three boxes a row for wider screens, two for phones. Each is drawn at most at its
 * own size (never scaled up, and on the screens it is shown on never scaled down), so names stay at their 12.5 px.
 */
interface Shape {
  name: 'wide' | 'narrow';
  /** At most this many boxes in a row; the rest are counted. */
  max: number;
  boxW: number;
  gap: number;
  pad: number;
  /** Characters a name line holds in a box. */
  chars: number;
}

const SHAPES: readonly Shape[] = [
  { name: 'wide', max: 3, boxW: 124, gap: 12, pad: 8, chars: 17 },
  { name: 'narrow', max: 2, boxW: 136, gap: 10, pad: 4, chars: 18 },
];

const widthOf = (s: Shape) => s.max * s.boxW + (s.max - 1) * s.gap + 2 * s.pad;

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

function row(shape: Shape, ids: readonly { id: string; dashed?: boolean }[], y: number, make: (id: string) => Omit<Box, 'x' | 'y'>, moreLabel: (n: number) => string): Box[] {
  const shown = ids.slice(0, ids.length > shape.max ? shape.max - 1 : shape.max);
  const extra = ids.length - shown.length;
  const all: Omit<Box, 'x' | 'y'>[] = [...shown.map((x) => ({ ...make(x.id), dashed: x.dashed })), ...(extra > 0 ? [{ id: 'more', name: moreLabel(extra), kind: 'more' as const }] : [])];
  const width = all.length * shape.boxW + (all.length - 1) * shape.gap;
  const start = (widthOf(shape) - width) / 2;
  return all.map((b, i) => ({ ...b, x: start + i * (shape.boxW + shape.gap), y }));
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
  const label = tellingLabeller(g)(telling);
  const caption = rich(t.mini, { telling: <span lang={label.lang}>{label.label}</span> });

  const draw = (shape: Shape) => {
    const W = widthOf(shape);
    const BOX_W = shape.boxW;
    const top = shape.pad;
    const midY = (parents.length ? ROW : 0) + shape.pad;
    const bottom = midY + ROW;
    const up = parents.length ? row(shape, parents, top, make, more) : [];
    // The focus in the middle, spouses split around it.
    // Spouses beyond the row's room are counted in a last box; every one is in the list beside the drawing.
    const room = shape.max - 1;
    const slots = spouses.length > room ? room - 1 : spouses.length;
    const left = spouses.slice(0, Math.floor(slots / 2));
    const right = spouses.slice(left.length, slots);
    const hidden = spouses.length - slots;
    const MORE = 'more-spouses';
    const middleIds = [...left, { id: focus.id }, ...right, ...(hidden > 0 ? [{ id: MORE }] : [])];
    const mid = row(shape, middleIds, midY, (id) => (id === focus.id ? { id, name: focus.names.en, kind: 'focus' } : id === MORE ? { id, name: more(hidden), kind: 'more' } : make(id)), more);
    const down = children.length ? row(shape, children, bottom, make, more) : [];
    const height = (children.length ? bottom : midY) + BOX_H + shape.pad;
    const focusBox = mid.find((b) => b.id === focus.id)!;
    const cx = (b: Box) => b.x + BOX_W / 2;
    const lines: { d: string; dashed?: boolean }[] = [];
    const busUp = midY - (ROW - BOX_H) / 2;
    for (const p of up) lines.push({ d: `M${cx(p)} ${p.y + BOX_H}V${busUp}H${cx(focusBox)}V${midY}`, dashed: p.dashed });
    for (const b of mid) if (b !== focusBox) lines.push({ d: b.x < focusBox.x ? `M${b.x + BOX_W} ${midY + BOX_H / 2}H${focusBox.x}` : `M${focusBox.x + BOX_W} ${midY + BOX_H / 2}H${b.x}` });
    const busDown = bottom - (ROW - BOX_H) / 2;
    for (const c of down) lines.push({ d: `M${cx(focusBox)} ${midY + BOX_H}V${busDown}H${cx(c)}V${c.y}`, dashed: c.dashed });
    return (
      <svg key={shape.name} className={`family-mini__svg family-mini__svg--${shape.name}`} viewBox={`0 0 ${W} ${height}`} width={W} height={height} style={{ maxWidth: W }} aria-hidden="true" focusable="false">
        <g className="family-mini__lines">
          {lines.map((l, i) => (
            <path key={i} d={l.d} className={l.dashed ? 'is-other' : undefined} />
          ))}
        </g>
        {[...up, ...mid, ...down].map((b) => {
          const [first, second] = nameLines(b.name, shape.chars);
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
    );
  };
  return (
    <figure className="family-mini">
      {SHAPES.map(draw)}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
