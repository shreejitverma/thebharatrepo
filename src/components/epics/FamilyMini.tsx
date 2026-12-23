import { joinList, plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { AssertedLink, Family } from '@/lib/content/kinship';
import type { Entity } from '@/lib/content/schema';
import type { LocalizedGraph } from '@/lib/content/translations';
import { spokenKin, tellersOf } from '@/lib/epics/spoken';
import { personRef, saidBy, tellingLabeller } from '@/lib/epics/view';
import { nameLines } from '@/lib/epics/text';
import SpokenMark from './SpokenMark';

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
  /** Only characters make this person kin to the focus: who. */
  tellers?: string[];
}

/** One of the kin of a row, before it is placed. */
interface Kin {
  id: string;
  dashed?: boolean;
  tellers?: string[];
}

/** Who tells of the kin a last box counts, when only characters tell of all of them: then its line is a spoken one too. */
function tellersOfAll(kin: readonly Kin[]): string[] | undefined {
  return kin.length && kin.every((k) => k.tellers) ? [...new Set(kin.flatMap((k) => k.tellers!))] : undefined;
}

function row(shape: Shape, ids: readonly Kin[], y: number, make: (id: string) => Omit<Box, 'x' | 'y'>, moreLabel: (n: number) => string): Box[] {
  const shown = ids.slice(0, ids.length > shape.max ? shape.max - 1 : shape.max);
  const extra = ids.length - shown.length;
  const all: Omit<Box, 'x' | 'y'>[] = [...shown.map((x) => ({ ...make(x.id), dashed: x.dashed, tellers: x.tellers })), ...(extra > 0 ? [{ id: 'more', name: moreLabel(extra), kind: 'more' as const, tellers: tellersOfAll(ids.slice(shown.length)) }] : [])];
  const width = all.length * shape.boxW + (all.length - 1) * shape.gap;
  const start = (widthOf(shape) - width) / 2;
  return all.map((b, i) => ({ ...b, x: start + i * (shape.boxW + shape.gap), y }));
}

/**
 * Three generations around a person in one telling: parents above, the person and their spouses, children below. Kin
 * only a character gives them follow the narrator's in each row, on a line of their own class with a quotation mark,
 * and the caption names who tells it.
 * Server-rendered SVG, decorative: the lists beside it carry the same links for keyboards and screen readers.
 */
export default function FamilyMini({ g, focus, family, telling, i18n }: { g: LocalizedGraph; focus: Entity; family: Family; telling: string; i18n: PageI18n }) {
  const t = i18n.t.epic.family;
  const spoken = spokenKin(family);
  const person = (id: string) => personRef(g, id, i18n.href);
  const told = (links: readonly AssertedLink[]): Kin[] => [...new Set(links.map((l) => l.id))].map((id) => ({ id, tellers: tellersOf(links.filter((l) => l.id === id)) }));
  const parents: Kin[] = [...new Map(family.parents.map((l) => [l.id, { id: l.id, dashed: l.parentage !== 'birth' }])).values(), ...told(spoken.parents)];
  const spouses: Kin[] = [...new Map(family.spouses.map((l) => [l.id, { id: l.id }])).values(), ...told(spoken.spouses)];
  const children: Kin[] = [...new Map(family.children.map((l) => [l.id, { id: l.id, dashed: l.parentage !== 'birth' }])).values(), ...told(spoken.children)];
  if (!parents.length && !spouses.length && !children.length) return null;
  const make = (id: string): Omit<Box, 'x' | 'y'> => {
    const p = person(id);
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
    const middleIds = [...left, { id: focus.id }, ...right, ...(hidden > 0 ? [{ id: MORE, tellers: tellersOfAll(spouses.slice(slots)) }] : [])];
    const mid = row(shape, middleIds, midY, (id) => (id === focus.id ? { id, name: focus.names.en, kind: 'focus' } : id === MORE ? { id, name: more(hidden), kind: 'more' } : make(id)), more);
    const down = children.length ? row(shape, children, bottom, make, more) : [];
    const height = (children.length ? bottom : midY) + BOX_H + shape.pad;
    const focusBox = mid.find((b) => b.id === focus.id)!;
    const cx = (b: Box) => b.x + BOX_W / 2;
    const lines: { d: string; dashed?: boolean; mark?: { x: number; y: number; scale?: number } }[] = [];
    /** Between a row and the bus beside it, where a line is one person's alone. */
    const stub = (ROW - BOX_H) / 4;
    const busUp = midY - (ROW - BOX_H) / 2;
    for (const p of up) lines.push({ d: `M${cx(p)} ${p.y + BOX_H}V${busUp}H${cx(focusBox)}V${midY}`, dashed: p.dashed, mark: p.tellers ? { x: cx(p), y: p.y + BOX_H + stub } : undefined });
    for (const b of mid) if (b !== focusBox) lines.push({ d: b.x < focusBox.x ? `M${b.x + BOX_W} ${midY + BOX_H / 2}H${focusBox.x}` : `M${focusBox.x + BOX_W} ${midY + BOX_H / 2}H${b.x}`, mark: b.tellers ? { x: b.x < focusBox.x ? b.x + BOX_W + shape.gap / 2 : b.x - shape.gap / 2, y: midY + BOX_H / 2, scale: 0.75 } : undefined });
    const busDown = bottom - (ROW - BOX_H) / 2;
    for (const c of down) lines.push({ d: `M${cx(focusBox)} ${midY + BOX_H}V${busDown}H${cx(c)}V${c.y}`, dashed: c.dashed, mark: c.tellers ? { x: cx(c), y: c.y - stub } : undefined });
    // A spoken line runs beneath the narrator's where the two share a way.
    lines.sort((a, b) => Number(!a.mark) - Number(!b.mark));
    // Who tells the marked lines this drawing has room for: kin counted in a last box have no line to explain.
    const tellers = [...new Set([...up, ...mid, ...down].flatMap((b) => b.tellers ?? []))];
    const svg = (
      <svg key={shape.name} className={`family-mini__svg family-mini__svg--${shape.name}`} viewBox={`0 0 ${W} ${height}`} width={W} height={height} style={{ maxWidth: W }} aria-hidden="true" focusable="false">
        <g className="family-mini__lines">
          {lines.map((l, i) => (
            <path key={i} d={l.d} className={l.mark ? 'is-spoken' : l.dashed ? 'is-other' : undefined} />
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
              <title>{b.tellers ? `${b.name}, ${saidBy(b.tellers, person, i18n)}` : b.name}</title>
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
        {lines.map((l, i) => (l.mark ? <SpokenMark key={i} {...l.mark} /> : null))}
      </svg>
    );
    return { shape: shape.name, svg, said: tellers.length ? plural(i18n.locale, tellers.length, t.miniSpoken, { names: joinList(i18n.locale, tellers.map((id) => person(id).name)) }) : null };
  };
  const drawings = SHAPES.map(draw);
  const same = drawings.every((d) => d.said === drawings[0].said);
  return (
    <figure className="family-mini">
      {drawings.map((d) => d.svg)}
      <figcaption>
        {caption}
        {(same ? drawings.slice(0, 1) : drawings).map((d) =>
          d.said ? (
            <span key={d.shape} className={same ? 'family-mini__said' : `family-mini__said family-mini__said--${d.shape}`}>
              {d.said}
            </span>
          ) : null,
        )}
      </figcaption>
    </figure>
  );
}
