import { fmt } from '@/i18n/format';
import { LOCALES } from '@/i18n/locales';
import type { PageI18n } from '@/i18n/server';
import type { LocalizedGraph } from '@/lib/content/translations';
import { NODE_H, NODE_W } from '@/lib/epics/layout';
import { badgeWidth, TOGGLE } from '@/lib/epics/marks';
import { boxBaselines, boxText } from '@/lib/epics/text';
import type { TreeEdge, TreeModel } from '@/lib/epics/tree';
import { fullName, personRef, tellingLabeller } from '@/lib/epics/view';
import { edgeTitle } from './edgeText';
import { SpokenMarkShape } from './SpokenMark';

/** Houses beyond the palette's length share its colours, in order. */
export const HOUSE_COLOURS = 6;

/** Characters a line of a box holds, and its height: of the name at 13 px and of the qualifier at 11 px (epics.css). */
const NAME_CHARS = 19;
const NAME_LINE = 16;
const QUALIFIER_CHARS = 23;
const QUALIFIER_LINE = 13;

/**
 * The drawing of a family tree, a file of its own (drawingRoute in routes.tsx) that the tree page's island reads into
 * its frame: in the page it would be most of the page's weight, and says nothing its list does not. Every node and line
 * carries the tellings it is in, which the page's telling filter reads, and a line the id its list line has.
 *
 * `style` is what the file needs to be looked at on its own (drawing-style.ts), as a reader without script sees it.
 */
export default function TreeDrawing({ model, g, i18n, id, style }: { model: TreeModel; g: LocalizedGraph; i18n: PageI18n; id: string; style: string }) {
  const x = i18n.t.epic.tree;
  const telling = tellingLabeller(g);
  const person = (pid: string) => personRef(g, pid, i18n.href);
  const citeId = (e: TreeEdge) => `${id}-${e.id}`;
  const hasSpoken = model.edges.some((e) => e.spoken);
  const hasMarks = model.edges.some((e) => e.quote || e.badge);
  const markId = `${id}-spoken`;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="tree__svg" viewBox={`0 0 ${model.width} ${model.height}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={x.canvas} lang={LOCALES[i18n.locale].htmlLang}>
      <style>{style}</style>
      {hasSpoken ? (
        <defs>
          <g id={markId} className="spoken-mark">
            <SpokenMarkShape />
          </g>
        </defs>
      ) : null}
      <g className="tree__edges">
        {model.edges.map((e) => {
          const cls = ['tree__edge', `tree__edge--${e.spoken ? 'spoken' : e.kind === 'marriage' ? 'marriage' : e.style}`, e.variant ? 'is-variant' : '', e.joinsHouses && !e.spoken ? 'is-joining' : ''].filter(Boolean).join(' ');
          return (
            <g key={e.id} className={cls} data-t={e.tellings.join(' ')} data-h={e.hiddenBy.join(' ') || undefined} data-e={citeId(e)}>
              {e.style === 'adoptive' && e.kind === 'descent' && !e.spoken ? <path className="tree__edge-under" d={e.d} /> : null}
              <path className="tree__edge-line" d={e.d} />
              <path className="tree__edge-hit" d={e.d}>
                <title>{edgeTitle(e, person, i18n, telling)}</title>
              </path>
            </g>
          );
        })}
      </g>
      {/* The marks, above every line, so no line runs through one. A tap goes through to the line (pointer-events in epics.css). */}
      {hasMarks ? (
        <g className="tree__marks" aria-hidden="true">
          {model.edges.map((e) => (e.quote ? <use key={e.id} href={`#${markId}`} x={e.quote.x} y={e.quote.y} data-t={e.tellings.join(' ')} data-h={e.hiddenBy.join(' ') || undefined} /> : null))}
          {model.edges.map((e) => (e.badge ? <Badge key={e.id} {...e.badge} data-t={e.tellings.join(' ')} data-h={e.hiddenBy.join(' ') || undefined} /> : null))}
        </g>
      ) : null}
      <g className="tree__junctions">
        {model.junctions.filter((j) => !j.variant).map((j) => (
          <circle key={j.id} className="tree__junction" cx={j.x} cy={j.y} r={4.5} data-t={j.tellings.join(' ')} data-h={j.hiddenBy.join(' ') || undefined} />
        ))}
      </g>
      <g className="tree__nodes">
        {model.nodes.map((n) => {
          const p = person(n.id);
          const text = boxText(p, NAME_CHARS, QUALIFIER_CHARS);
          const at = boxBaselines(text, NODE_H, NAME_LINE, QUALIFIER_LINE);
          const cx = n.x + NODE_W / 2;
          return (
            <g key={n.id} className="tree__node" data-id={n.id} data-name={p.name} data-t={n.tellings.join(' ') || undefined} data-h={n.hiddenBy.join(' ') || undefined} data-hc={n.house === undefined ? undefined : n.house % HOUSE_COLOURS}>
              <NodeBox href={p.href}>
                <title>{fullName(p)}</title>
                <rect x={n.x} y={n.y} width={NODE_W} height={NODE_H} rx={7} />
                <text textAnchor="middle" lang={p.lang}>
                  {text.name.map((line, i) => (
                    <tspan key={i} x={cx} y={n.y + at.name[i]}>
                      {line}
                    </tspan>
                  ))}
                  {text.qualifier.map((line, i) => (
                    <tspan key={`q${i}`} className="tree__qualifier" x={cx} y={n.y + at.qualifier[i]}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </NodeBox>
              {n.collapsible ? (
                <g className="tree__toggle" role="button" tabIndex={0} aria-expanded="true" data-toggle={n.id} aria-label={fmt(x.collapse, { name: p.name })}>
                  <circle cx={n.x + TOGGLE.dx} cy={n.y + TOGGLE.dy} r={TOGGLE.r} />
                  <path className="tree__toggle-minus" d={`M${n.x + TOGGLE.dx - 5} ${n.y + TOGGLE.dy}h10`} />
                  <path className="tree__toggle-plus" d={`M${n.x + TOGGLE.dx} ${n.y + TOGGLE.dy - 5}v10`} />
                </g>
              ) : null}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** A variant line's badge: the numbers of its tellings, "2,3", on a pill that widens with them. */
function Badge({ x, y, ns, ...shown }: NonNullable<TreeEdge['badge']> & { 'data-t': string; 'data-h'?: string }) {
  const label = ns.join(',');
  const w = badgeWidth(label);
  return (
    <g className="tree__badge" {...shown}>
      <rect x={x - w / 2} y={y - 8} width={w} height={16} rx={8} />
      <text x={x} y={y + 3.5} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

/** A node's box: a link to the person's page, or for a name with no page the box alone. */
function NodeBox({ href, children }: { href: string | undefined; children: React.ReactNode }) {
  return href ? (
    <a href={href} tabIndex={-1} target="_top">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}
