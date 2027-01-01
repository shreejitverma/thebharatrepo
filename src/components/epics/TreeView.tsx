import { Fragment } from 'react';
import { fmt } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { Parentage } from '@/lib/content/labels';
import { langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { NODE_H, NODE_W } from '@/lib/epics/layout';
import { badgeWidth, TOGGLE } from '@/lib/epics/marks';
import { tellersOf } from '@/lib/epics/spoken';
import { boxBaselines, boxText } from '@/lib/epics/text';
import { EDGE_STYLES, SECONDARY_STYLES, type EdgeStyle, type TreeBond, type TreeEdge, type TreeModel } from '@/lib/epics/tree';
import { fullName, personRef, saidBy, tellingLabeller } from '@/lib/epics/view';
import StaticMarkup from '@/components/StaticMarkup';
import Cite from './Cite';
import SpokenMark, { SpokenMarkShape } from './SpokenMark';
import TellingFilter from './TellingFilter';
import TreeIsland from './TreeIsland';
import PersonLink from './PersonLink';

/** Houses beyond the palette's length share its colours, in order. */
export const HOUSE_COLOURS = 6;

/** Characters a line of a box holds, and its height: of the name at 13 px and of the qualifier at 11 px (epics.css). */
const NAME_CHARS = 19;
const NAME_LINE = 16;
const QUALIFIER_CHARS = 23;
const QUALIFIER_LINE = 13;

/**
 * A family tree: the drawing (static SVG, laid out at build time, made pannable, zoomable and collapsible by a small
 * client island), its key, and the complete nested list that is its accessible form and its reduced-motion view.
 * The drawing and the list are finished HTML (StaticMarkup): React would otherwise walk their thousands of elements before
 * the drawing can be moved.
 * The telling filter is CSS only (TellingFilter): every node, line and list line carries the tellings it is in.
 */
export default function TreeView({ model, g, i18n, houseName, id }: { model: TreeModel; g: LocalizedGraph; i18n: PageI18n; /** A house's name in the page's language, else in English. */ houseName: (house: string) => string; id: string }) {
  const { t } = i18n;
  const x = t.epic.tree;
  const telling = tellingLabeller(g);
  const person = (pid: string) => personRef(g, pid, i18n.href);
  const citeId = (e: TreeEdge) => `${id}-${e.id}`;
  const primary = model.primary ?? model.tellings[0];
  const options = model.tellings.map((tid) => ({ id: tid, ...telling(tid) }));
  const nodeById = new Map(model.nodes.map((n) => [n.id, n]));
  // The key lists a style where a line shows it: a spoken line is drawn as spoken, whatever its parentage.
  const styles = new Set(model.edges.filter((e) => !e.spoken).map((e) => (e.kind === 'marriage' ? 'marriage' : e.style)));
  const hasSpoken = model.edges.some((e) => e.spoken);
  const markId = `${id}-spoken`;
  const hasVariant = model.edges.some((e) => e.variant);
  // The tellings the badges of variant lines number, in the order of their numbers.
  const badged = [...new Set(model.edges.flatMap((e) => e.badge?.ns ?? []))].sort((a, b) => a - b);
  const joins = model.edges.some((e) => e.joinsHouses && !e.spoken);

  return (
    <div className="tree telling-scope" id={id}>
      <TellingFilter name={`${id}-telling`} options={options} primary={model.primary} initial={primary ?? 'all'} i18n={i18n} />
      <input type="checkbox" id={`${id}-draw`} className="tree__show-toggle visually-hidden" />
      <p className="tree__motion-note">
        {x.reducedMotion}{' '}
        <label htmlFor={`${id}-draw`} className="btn">
          {x.showDrawing}
        </label>
      </p>
      <TreeIsland
        width={model.width}
        height={model.height}
        labels={{ zoomIn: x.zoomIn, zoomOut: x.zoomOut, fit: x.fit, close: x.close, canvas: x.canvas, keys: x.keys, focusTitle: x.focusTitle, focusLoading: x.focusLoading, focusNone: x.focusNone, focusPage: x.focusPage, focusClose: x.focusClose }}
      >
        <StaticMarkup as="svg" className="tree__svg" viewBox={`0 0 ${model.width} ${model.height}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={x.canvas}>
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
                  {e.badge ? <Badge {...e.badge} /> : null}
                </g>
              );
            })}
          </g>
          {/* Above every line, so no line runs through a mark. A tap goes through to the line (pointer-events in epics.css). */}
          {hasSpoken ? (
            <g className="tree__marks" aria-hidden="true">
              {model.edges.map((e) => (e.quote ? <use key={e.id} href={`#${markId}`} x={e.quote.x} y={e.quote.y} data-t={e.tellings.join(' ')} data-h={e.hiddenBy.join(' ') || undefined} /> : null))}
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
                    <g className="tree__toggle" role="button" tabIndex={0} aria-expanded="true" data-toggle={n.id} aria-label={fmt(x.collapse, { name: p.name })} data-collapse-label={fmt(x.collapse, { name: p.name })} data-expand-label={fmt(x.expand, { name: p.name })}>
                      <circle cx={n.x + TOGGLE.dx} cy={n.y + TOGGLE.dy} r={TOGGLE.r} />
                      <path className="tree__toggle-minus" d={`M${n.x + TOGGLE.dx - 5} ${n.y + TOGGLE.dy}h10`} />
                      <path className="tree__toggle-plus" d={`M${n.x + TOGGLE.dx} ${n.y + TOGGLE.dy - 5}v10`} />
                    </g>
                  ) : null}
                </g>
              );
            })}
          </g>
        </StaticMarkup>
      </TreeIsland>

      <section className="tree__legend" aria-labelledby={`${id}-legend`}>
        <h2 id={`${id}-legend`} className="tree__legend-title">
          {x.legend.title}
        </h2>
        <ul>
          {EDGE_STYLES.filter((s) => styles.has(s))
            .map((s) => (
              <li key={s}>
                <Swatch kind={s} />
                {x.legend[s]}
              </li>
            ))}
          {styles.has('marriage') ? (
            <li>
              <Swatch kind="marriage" />
              {x.legend.marriage}
            </li>
          ) : null}
          {joins ? (
            <li>
              <Swatch kind="joins" />
              {x.legend.joins}
            </li>
          ) : null}
          {hasSpoken ? (
            <li>
              <Swatch kind="spoken" />
              {x.legend.spoken}
            </li>
          ) : null}
          {hasVariant ? (
            <li>
              <Swatch kind="variant" />
              {x.legend.variant}
            </li>
          ) : null}
        </ul>
        {badged.length ? (
          <ul className="tree__badges" aria-label={x.legend.badges}>
            {badged.map((n) => {
              const label = telling(model.tellings[n - 1]);
              return (
                <li key={n}>
                  <svg className="tree__swatch tree__badge" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
                    <circle cx="9" cy="9" r="8" />
                    <text x="9" y="12.5" textAnchor="middle">
                      {n}
                    </text>
                  </svg>
                  <span lang={label.lang}>{label.label}</span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {model.houses.length > 1 ? (
          <ul className="tree__houses">
            {model.houses.map((h, i) => (
              <li key={h} data-hc={i % HOUSE_COLOURS}>
                <span className="tree__house-dot" aria-hidden="true" />
                <span lang={langAttr(g, h)}>{houseName(h)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="tree__list" aria-labelledby={`${id}-list`}>
        <h2 id={`${id}-list`}>{x.listTitle}</h2>
        <p className="muted">{x.listIntro}</p>
        <TreeList model={model} nodeById={nodeById} g={g} i18n={i18n} citeId={citeId} telling={telling} primary={primary} />
      </section>
    </div>
  );
}

/**
 * Which tellings contest the bonds a line draws to one person: 'all' when every bond to them on the line is contested,
 * the ids of the contesting tellings when only some tellings of the line contest it, else null.
 */
function contestOf(bonds: TreeBond[]): 'all' | string[] | null {
  const contested = bonds.filter((b) => b.contested);
  if (!contested.length) return null;
  return contested.length === bonds.length ? 'all' : [...new Set(contested.map((b) => b.telling))];
}

/** A contest as text: "contested in the telling", or "contested in <telling>" for the tellings that contest it. */
function contestText(contest: 'all' | string[] | null, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string | null {
  if (!contest) return null;
  if (contest === 'all') return i18n.t.labels.bondStatus.contested;
  return fmt(i18n.t.epic.tree.contestedIn, { telling: contest.map((tid) => telling(tid).label).join(', ') });
}

/** The bonds a line draws to one parent, by the parentage they give. */
function bondsByParentage(e: TreeEdge, pid: string): Map<Parentage, TreeBond[]> {
  const out = new Map<Parentage, TreeBond[]>();
  for (const b of e.bonds) {
    if (b.to !== pid) continue;
    const parentage = b.parentage ?? 'birth';
    out.set(parentage, [...(out.get(parentage) ?? []), b]);
  }
  return out;
}

/** How a line holds for one parent on it in one parentage. */
interface Hold {
  /** "as begetter"; null when it is simply by birth. */
  term: string | null;
  contest: 'all' | string[] | null;
  /** Who gives this parentage, when the line's bonds give the parent more than one: the characters, or for the narrator's bonds the tellings. */
  speakers: string[];
  tellings: string[];
}

/** How a line holds for one parent on it: once, or once for each parentage its bonds give. */
function parentHolds(e: TreeEdge, pid: string, i18n: PageI18n): Hold[] {
  const groups = [...bondsByParentage(e, pid)];
  const several = groups.length > 1;
  return groups.map(([parentage, bonds]) => ({
    term: several || parentage !== 'birth' ? i18n.t.labels.parentage[parentage] : null,
    contest: contestOf(bonds),
    speakers: several ? tellersOf(bonds) : [],
    tellings: several && !e.spoken ? [...new Set(bonds.map((b) => b.telling))] : [],
  }));
}

/** A parent's name with how the bond holds, when it is not simply by birth and stated: "Fixture Hesh, as begetter". */
function parentName(e: TreeEdge, pid: string, person: (id: string) => { name: string }, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string {
  const holds = parentHolds(e, pid, i18n).map(({ term, contest, speakers, tellings }) =>
    [
      term,
      speakers.length ? saidBy(speakers, person, i18n) : null,
      tellings.length ? fmt(i18n.t.epic.tree.toldIn, { telling: tellings.map((tid) => telling(tid).label).join(', ') }) : null,
      contestText(contest, i18n, telling),
    ]
      .filter(Boolean)
      .join(', '),
  );
  return [person(pid).name, holds.join('; '), tellsText(e, person, i18n, pid)].filter(Boolean).join(', ');
}

/**
 * Who tells a spoken line, as text ("as Lomasha tells it"): for the whole line when its parents have the same tellers,
 * else for one parent at a time (`pid`). Null for a line the narrator states, and for a parent whose tellers give
 * different parentages: each parentage then names its own (parentHolds).
 */
function tellsText(e: TreeEdge, person: (id: string) => { name: string }, i18n: PageI18n, pid?: string): string | null {
  if (!e.spoken) return null;
  const split = (e.parents ?? []).filter((p) => bondsByParentage(e, p).size > 1);
  if (pid !== undefined && split.includes(pid)) return null;
  const perParent = (e.parents ?? []).map((p) => tellersOf(e.bonds.filter((b) => b.to === p)));
  const same = !split.length && perParent.every((ids) => ids.length === perParent[0].length && ids.every((x) => perParent[0].includes(x)));
  if (same !== (pid === undefined)) return null;
  return saidBy(tellersOf(pid === undefined ? e.bonds : e.bonds.filter((b) => b.to === pid)), person, i18n);
}

/** The accessible name of a line: who it joins, how, who tells it when only a character does and, for a line of another telling, in which telling. */
function edgeTitle(e: TreeEdge, person: (id: string) => { name: string }, i18n: PageI18n, telling: ReturnType<typeof tellingLabeller>): string {
  const x = i18n.t.epic.tree;
  const said = tellsText(e, person, i18n);
  const told = (said ? `; ${said}` : '') + (e.variant ? `; ${fmt(i18n.t.epic.telling.asToldIn, { telling: e.tellings.map((tid) => telling(tid).label).join(', ') })}` : '');
  if (e.kind === 'marriage') {
    const contest = contestText(contestOf(e.bonds), i18n, telling);
    return `${person(e.spouses![0]).name}, ${fmt(x.married, { name: person(e.spouses![1]).name })}${contest ? `, ${contest}` : ''}${told}`;
  }
  const parents = e.parents!.map((p) => parentName(e, p, person, i18n, telling));
  return `${person(e.child!).name}, ${fmt(x.childOf, { names: parents.join('; ') })}${told}`;
}

/** A variant line's badge: the numbers of its tellings, "2,3", on a pill that widens with them. */
function Badge({ x, y, ns }: NonNullable<TreeEdge['badge']>) {
  const label = ns.join(',');
  const w = badgeWidth(label);
  return (
    <g className="tree__badge" aria-hidden="true">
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
    <a href={href} tabIndex={-1}>
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

function Swatch({ kind }: { kind: EdgeStyle | 'marriage' | 'joins' | 'variant' | 'spoken' }) {
  const cls = kind === 'variant' ? 'tree__edge tree__edge--birth is-variant' : kind === 'joins' ? 'tree__edge tree__edge--marriage is-joining' : `tree__edge tree__edge--${kind}`;
  // The quotation mark is taller than a stroke.
  const height = kind === 'spoken' ? 16 : 12;
  return (
    <svg className="tree__swatch" width="36" height={height} viewBox={`0 ${(12 - height) / 2} 36 ${height}`} aria-hidden="true" focusable="false">
      <g className={cls}>
        {kind === 'adoptive' ? <path className="tree__edge-under" d="M2 6H34" /> : null}
        <path className="tree__edge-line" d="M2 6H34" />
        {kind === 'spoken' ? <SpokenMark x={18} y={6} /> : null}
      </g>
    </svg>
  );
}

/**
 * The tree as nested lists: each person under the parent the forest is built from (a household parent of the primary
 * telling, else any household parent, else any parent drawn), a spouse who married in right after the person they
 * married. A parent only a character gives comes after every parent a narrator states. Every person is listed once and
 * every line of the drawing is listed with where it is stated and, when a character tells it, by whom.
 */
function TreeList({
  model,
  nodeById,
  g,
  i18n,
  citeId,
  telling,
  primary,
}: {
  model: TreeModel;
  nodeById: ReadonlyMap<string, TreeModel['nodes'][number]>;
  g: LocalizedGraph;
  i18n: PageI18n;
  citeId: (e: TreeEdge) => string;
  telling: ReturnType<typeof tellingLabeller>;
  primary: string | undefined;
}) {
  const x = i18n.t.epic.tree;
  const person = (pid: string) => personRef(g, pid, i18n.href);
  const order = (a: string, b: string) => {
    const na = nodeById.get(a)!;
    const nb = nodeById.get(b)!;
    return na.gen - nb.gen || na.x - nb.x || (a < b ? -1 : 1);
  };
  const descents = model.edges.filter((e) => e.kind === 'descent');
  const marriages = model.edges.filter((e) => e.kind === 'marriage');
  const rank = (e: TreeEdge) => (e.spoken ? 4 : 0) + (SECONDARY_STYLES.has(e.style) ? 2 : 0) + (e.tellings.includes(primary ?? '') ? 0 : 1);
  const forestParent = new Map<string, string>();
  for (const n of [...model.nodes].sort((a, b) => order(a.id, b.id))) {
    const edges = descents.filter((e) => e.child === n.id).sort((a, b) => rank(a) - rank(b));
    // Under the father where the bond names one, so a house reads down its line; else the parent drawn first.
    const father = edges[0]?.bonds.find((b) => b.role === 'father')?.to;
    const from = father ?? edges[0]?.parents?.slice().sort(order)[0];
    if (from) forestParent.set(n.id, from);
  }
  // Guard against a loop across tellings: a person whose forest parent descends from them is a root.
  for (const id of [...forestParent.keys()]) {
    const seen = new Set([id]);
    let p = forestParent.get(id);
    while (p && !seen.has(p)) {
      seen.add(p);
      p = forestParent.get(p);
    }
    if (p) forestParent.delete(id);
  }
  // A spouse with no parent drawn is listed right after the person they married, when that person is listed under
  // a parent or has more children listed under them; the eldest of the house stays a root.
  const kidCount = new Map<string, number>();
  for (const p of forestParent.values()) kidCount.set(p, (kidCount.get(p) ?? 0) + 1);
  const weight = (id: string) => (forestParent.has(id) ? 1000 : 0) + (kidCount.get(id) ?? 0);
  const marriedIn = new Map<string, string>();
  for (const n of [...model.nodes].sort((a, b) => order(a.id, b.id))) {
    if (forestParent.has(n.id)) continue;
    const others = marriages.filter((e) => e.spouses!.includes(n.id)).map((e) => e.spouses!.find((s) => s !== n.id)!);
    const other = others.sort((a, b) => weight(b) - weight(a) || order(a, b))[0];
    if (other && !marriedIn.has(other) && (weight(other) > weight(n.id) || (weight(other) === weight(n.id) && order(other, n.id) < 0))) marriedIn.set(n.id, other);
  }
  const children = new Map<string, string[]>();
  for (const [c, p] of forestParent) children.set(p, [...(children.get(p) ?? []), c]);
  const after = new Map<string, string[]>();
  for (const [s, other] of marriedIn) after.set(other, [...(after.get(other) ?? []), s]);
  const roots = model.nodes.map((n) => n.id).filter((id) => !forestParent.has(id) && !marriedIn.has(id)).sort(order);

  /** The note of a bond as the page's language has it: the model is the same for every language, so its own note is English. */
  const noteOf = ({ note, authored }: TreeBond) => (note && authored ? { note: g.entities.get(authored.on)?.bonds?.[authored.index]?.note ?? note, noteLang: langAttr(g, authored.on) } : { note });
  const cite = (e: TreeEdge, withId: boolean) => (
    <Cite id={withId ? `cite-${citeId(e)}` : undefined} statements={e.bonds.map((b) => ({ telling: b.telling, sources: b.sources, ...noteOf(b), said: b.speaker ? saidBy([b.speaker], person, i18n) : undefined }))} tellingLabel={telling} sources={g.sources} i18n={i18n} />
  );
  const variantNote = (e: TreeEdge) =>
    e.variant ? (
      <span className="kin__telling">
        {rich(i18n.t.epic.telling.asToldIn, {
          telling: tellingNames(e.tellings),
        })}
      </span>
    ) : null;
  const spokenNote = (e: TreeEdge) => {
    const said = tellsText(e, person, i18n);
    return said ? <span className="kin__telling kin__telling--spoken">{said}</span> : null;
  };
  const joined = (parts: React.ReactNode[], separator: string) =>
    parts.map((part, i) => (
      <Fragment key={i}>
        {i ? separator : null}
        {part}
      </Fragment>
    ));
  const tellingNames = (ids: string[]) => joined(ids.map((tid) => <span key={tid} lang={telling(tid).lang}>{telling(tid).label}</span>), ', ');
  const contestNote = (contest: Hold['contest']) => (contest === 'all' ? i18n.t.labels.bondStatus.contested : contest ? rich(x.contestedIn, { telling: tellingNames(contest) }) : null);
  const holdNote = (holds: Hold[], said: string | null) => {
    const notes = holds
      .map(({ term, contest, speakers, tellings }) =>
        [term, speakers.length ? saidBy(speakers, person, i18n) : null, tellings.length ? rich(x.toldIn, { telling: tellingNames(tellings) }) : null, contestNote(contest)].filter(Boolean),
      )
      .filter((parts) => parts.length)
      .map((parts) => joined(parts, ', '));
    const parts = [...(notes.length ? [joined(notes, '; ')] : []), ...(said ? [said] : [])];
    return parts.length ? (
      <span className="kin__term">
        {' ('}
        {joined(parts, ', ')}
        {')'}
      </span>
    ) : null;
  };
  const items = (ids: readonly string[]): React.ReactNode[] =>
    ids.flatMap((id) => [id, ...(after.get(id) ?? []).sort(order)]).map((id) => {
      const p = person(id);
      const asChild = descents.filter((e) => e.child === id);
      const asSpouse = marriages.filter((e) => e.spouses!.includes(id));
      const kids = (children.get(id) ?? []).sort(order);
      return (
        <li key={id} data-id={id}>
          <PersonLink person={p} className="tree-list__name" qualified />
          {asChild.length || asSpouse.length ? (
            <ul className="tree-list__links">
              {asChild.map((e) => (
                <li key={e.id} data-t={e.tellings.join(' ')}>
                  <span className="kin__term">{x.parents}:</span>{' '}
                  {/* One item of the line's flex row, so a comma never wraps away from the name before it. */}
                  <span>
                    {e.parents!.map((pid, i) => (
                      <span key={pid}>
                        {i ? ', ' : null}
                        {person(pid).name}
                        {holdNote(parentHolds(e, pid, i18n), tellsText(e, person, i18n, pid))}
                      </span>
                    ))}
                  </span>{' '}
                  {spokenNote(e)} {variantNote(e)} {cite(e, true)}
                </li>
              ))}
              {asSpouse.map((e) => {
                const other = e.spouses!.find((s) => s !== id)!;
                const contested = contestNote(contestOf(e.bonds));
                return (
                  <li key={e.id} data-t={e.tellings.join(' ')}>
                    <span className="kin__term">{x.spouses}:</span>{' '}
                    <span>
                      {person(other).name}
                      {contested ? <span className="kin__term"> ({contested})</span> : null}
                    </span>{' '}
                    {spokenNote(e)} {variantNote(e)}{' '}
                    {cite(e, e.spouses![0] === id)}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {kids.length ? <ul className="tree-list__children">{items(kids)}</ul> : null}
        </li>
      );
    });
  return (
    <StaticMarkup as="ul" className="tree-list">
      {items(roots)}
    </StaticMarkup>
  );
}
