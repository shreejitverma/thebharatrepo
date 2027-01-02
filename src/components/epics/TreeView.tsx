import { Fragment } from 'react';
import { preload } from 'react-dom';
import { fmt } from '@/i18n/format';
import { IAST_FONT } from '@/i18n/locales';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import { langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { EDGE_STYLES, openingTelling, SECONDARY_STYLES, type EdgeStyle, type TreeBond, type TreeEdge, type TreeModel } from '@/lib/epics/tree';
import { personRef, saidBy, tellingLabeller, type PersonRef } from '@/lib/epics/view';
import SourceCitation from '@/components/SourceCitation';
import StaticMarkup from '@/components/StaticMarkup';
import { contestOf, parentHolds, tellsText, type Hold } from './edgeText';
import Qualifier from './Qualifier';
import SpokenMark from './SpokenMark';
import TellingFilter from './TellingFilter';
import { HOUSE_COLOURS } from './TreeDrawing';
import TreeIsland from './TreeIsland';

/**
 * A family tree: the frame of its drawing, its key, the complete nested list that is its accessible form and its
 * reduced-motion view, and the sources the list cites. The list alone holds every person and every bond, so the page is
 * whole without script and for a search engine.
 *
 * The drawing is a file of its own (`drawing`, TreeDrawing.tsx), laid out when the site is built, that a small client
 * island reads into the frame and makes pannable, zoomable and collapsible; without script the frame shows the file.
 * The list is finished HTML (StaticMarkup), and its thousands of elements are as few as they can be: a citation is a
 * line of text, and each source is cited in full once, below the list, from where the island brings it to an open citation.
 * The telling filter is CSS only (TellingFilter): every node, line and list line carries the tellings it is in.
 */
export default function TreeView({ model, g, i18n, houseName, id, drawing }: { model: TreeModel; g: LocalizedGraph; i18n: PageI18n; /** A house's name in the page's language, else in English. */ houseName: (house: string) => string; id: string; /** The address of the drawing's file. */ drawing: string }) {
  const { t } = i18n;
  const x = t.epic.tree;
  const telling = tellingLabeller(g);
  const citeId = (e: TreeEdge) => `${id}-${e.id}`;
  const primary = model.primary ?? model.tellings[0];
  const options = model.tellings.map((tid) => ({ id: tid, ...telling(tid) }));
  const nodeById = new Map(model.nodes.map((n) => [n.id, n]));
  // The key lists a style where a line shows it: a spoken line is drawn as spoken, whatever its parentage.
  const styles = new Set(model.edges.filter((e) => !e.spoken).map((e) => (e.kind === 'marriage' ? 'marriage' : e.style)));
  const hasSpoken = model.edges.some((e) => e.spoken);
  const hasVariant = model.edges.some((e) => e.variant);
  // The tellings the badges of variant lines number, in the order of their numbers.
  const badged = [...new Set(model.edges.flatMap((e) => e.badge?.ns ?? []))].sort((a, b) => a - b);
  const joins = model.edges.some((e) => e.joinsHouses && !e.spoken);
  // The sources of every line, in the order the list first cites them by number.
  const cited = [...new Set(model.edges.flatMap((e) => e.bonds.flatMap((b) => b.sources.map((c) => c.id))))].sort();
  const sourceNumber = new Map(cited.map((source, i) => [source, i + 1]));
  // The titles of the sources have transliterated names. Found only there, at the end of the page, their font would come
  // after the page is laid out, and the browser would lay out the whole list a second time.
  preload(`/fonts/v1/${IAST_FONT}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });

  return (
    <div className="tree telling-scope" id={id}>
      {/* Asked for with the page, after everything the page needs, so the frame is filled as soon as the island runs. */}
      <link rel="preload" as="fetch" href={drawing} crossOrigin="anonymous" fetchPriority="low" media="(prefers-reduced-motion: no-preference)" />
      <TellingFilter name={`${id}-telling`} options={options} primary={model.primary} initial={openingTelling(model) ?? 'all'} i18n={i18n} />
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
        labels={{ zoomIn: x.zoomIn, zoomOut: x.zoomOut, fit: x.fit, close: x.close, canvas: x.canvas, keys: x.keys, focusTitle: x.focusTitle, focusLoading: x.focusLoading, focusNone: x.focusNone, focusPage: x.focusPage, focusClose: x.focusClose, collapse: x.collapse, expand: x.expand, loading: x.drawingLoading, failed: x.drawingFailed, retry: x.drawingRetry }}
        drawing={drawing}
        sourceId={`${id}-source-`}
      >
        <noscript>
          <iframe className="tree__still" src={drawing} title={x.canvas} />
        </noscript>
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
        <TreeList model={model} nodeById={nodeById} g={g} i18n={i18n} citeId={citeId} telling={telling} primary={primary} sourceNumber={sourceNumber} />
      </section>

      {cited.length ? (
        <section className="tree__sources" aria-labelledby={`${id}-sources`}>
          <h2 id={`${id}-sources`}>{x.sourcesTitle}</h2>
          <ol>
            {cited.map((source, i) => {
              const record = g.sources.get(source);
              return (
                <li key={source} id={`${id}-source-${i + 1}`}>
                  {record ? <SourceCitation source={record} record i18n={i18n} /> : source}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
    </div>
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

/** A person of the list, linked to their page, with what tells them from a namesake inside the link (PersonLink, `qualified`), in as few elements as that takes. */
function ListedName({ person }: { person: PersonRef }) {
  const name = (
    <>
      {person.name}
      {person.qualifier ? <span className="qualifier-comma">, </span> : null}
      <Qualifier text={person.qualifier} />
    </>
  );
  return person.href ? (
    <a href={person.href} lang={person.lang} className="tree-list__name">
      {name}
    </a>
  ) : (
    <span lang={person.lang} className="tree-list__name">
      {name}
    </span>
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
  sourceNumber,
}: {
  model: TreeModel;
  nodeById: ReadonlyMap<string, TreeModel['nodes'][number]>;
  g: LocalizedGraph;
  i18n: PageI18n;
  citeId: (e: TreeEdge) => string;
  telling: ReturnType<typeof tellingLabeller>;
  primary: string | undefined;
  /** The number of each source in the list of sources below. */
  sourceNumber: ReadonlyMap<string, number>;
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
  const noteOf = ({ note, authored }: TreeBond): React.ReactNode => {
    const own = note && (authored ? (g.entities.get(authored.on)?.bonds?.[authored.index]?.note ?? note) : note);
    const lang = authored ? langAttr(g, authored.on) : undefined;
    return own ? <>{'\n'}{lang ? <span lang={lang}>{own}</span> : own}</> : null;
  };
  /**
   * Where a line is stated, behind a disclosure that needs no script: a line of text for each place, with the number of
   * its source, then the bond's note. The island adds the numbered sources in full when it is opened (data-sources).
   */
  const cite = (e: TreeEdge, withId: boolean) => {
    const places = e.bonds.flatMap((b) => b.sources.map((c) => ({ b, c })));
    if (!places.length) return null;
    const toldIn = ({ b, c }: (typeof places)[number]) => fmt(i18n.t.labels.asToldIn, { telling: telling(b.telling).label, locator: c.locator });
    const [{ c: first }] = places;
    return (
      <details className="cite" id={withId ? `cite-${citeId(e)}` : undefined} data-sources={[...new Set(places.map(({ c }) => sourceNumber.get(c.id)))].join(' ')}>
        <summary title={places.map(toldIn).join('\n')} aria-label={`${first.locator}${places.length > 1 ? ` +${places.length - 1}` : ''}, ${i18n.t.epic.telling.stated}`}>
          {first.locator}
          {places.length > 1 ? ` +${places.length - 1}` : null}
        </summary>
        {places.map(({ b, c }, i) => {
          const label = telling(b.telling);
          const said = b.speaker ? `, ${saidBy([b.speaker], person, i18n)}` : '';
          return (
            <Fragment key={i}>
              {i ? '\n' : null}
              {rich(i18n.t.labels.asToldIn, { telling: label.lang ? <span lang={label.lang}>{label.label}</span> : label.label, locator: c.locator })}
              {`${said} [${sourceNumber.get(c.id)}]`}
              {places[i + 1]?.b === b ? null : noteOf(b)}
            </Fragment>
          );
        })}
      </details>
    );
  };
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
  const tellingNames = (ids: string[]) => joined(ids.map((tid) => (telling(tid).lang ? <span key={tid} lang={telling(tid).lang}>{telling(tid).label}</span> : telling(tid).label)), ', ');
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
          <ListedName person={p} />
          {asChild.length || asSpouse.length ? (
            <ul className="tree-list__links">
              {asChild.map((e) => (
                <li key={e.id} data-t={e.tellings.join(' ')}>
                  <span className="kin__term">{x.parents}:</span>{' '}
                  {e.parents!.map((pid, i) => (
                    <Fragment key={pid}>
                      {i ? ', ' : null}
                      {person(pid).name}
                      {holdNote(parentHolds(e, pid, i18n), tellsText(e, person, i18n, pid))}
                    </Fragment>
                  ))}{' '}
                  {spokenNote(e)} {variantNote(e)} {cite(e, true)}
                </li>
              ))}
              {asSpouse.map((e) => {
                const other = e.spouses!.find((s) => s !== id)!;
                const contested = contestNote(contestOf(e.bonds));
                return (
                  <li key={e.id} data-t={e.tellings.join(' ')}>
                    <span className="kin__term">{x.spouses}:</span>{' '}
                    {person(other).name}
                    {contested ? <span className="kin__term"> ({contested})</span> : null}{' '}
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
