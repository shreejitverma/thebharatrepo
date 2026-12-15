import Link from 'next/link';
import { fmt } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { AncestorRef, AncestryPath, AncestryStep, Family, KinLink } from '@/lib/content/kinship';
import { ancestryPaths, nodeRef } from '@/lib/content/kinship';
import type { MotherRefLike } from '@/lib/content/lineages';
import type { LocalizedGraph } from '@/lib/content/translations';
import { lineagePageHref, personRef, tellingLabeller, type PersonRef } from '@/lib/epics/view';
import Cite from './Cite';
import PersonLink from './PersonLink';

/** The ladders of one person, one set per group of tellings that give the same paths. */
export interface LadderSet {
  tellings: string[];
  paths: AncestryPath[];
}

/**
 * The ways up from a person to the root of their line, for each telling in `tellings` (ancestryPaths in kinship.ts).
 * Tellings whose paths are the same (a member of a recitation reaches it the same way in each) share one set. A set
 * whose every path is the person alone is left out.
 */
export function ladderSets(kinship: ReadonlyMap<string, Family>, lineages: Parameters<typeof ancestryPaths>[1], id: string, tellings: readonly string[]): LadderSet[] {
  const sets: (LadderSet & { key: string })[] = [];
  for (const telling of tellings) {
    const paths = ancestryPaths(kinship, lineages, id, telling);
    if (!paths.some((p) => p.steps.length > 1)) continue;
    const key = JSON.stringify(paths);
    const same = sets.find((s) => s.key === key);
    if (same) same.tellings.push(telling);
    else sets.push({ key, tellings: [telling], paths });
  }
  return sets.map(({ tellings: ts, paths }) => ({ tellings: ts, paths }));
}

/**
 * The line of descent of a person as ladders: one vertical path per recitation, from the person at the top to the
 * root of the line, side by side when there are several (a row that scrolls on a narrow screen). Each rung says how
 * it is reached from the one above: the parent link of the telling (the father in law first, with the begetter and
 * the other parents beside him) or the recitation's own link, with where it is stated. Server-rendered, no script.
 * Each set carries the tellings it holds for in `data-t`, so a telling filter around it shows the chosen telling's.
 */
export default function AncestryLadder({ g, sets, i18n, id = 'ancestry' }: { g: LocalizedGraph; sets: readonly LadderSet[]; i18n: PageI18n; id?: string }) {
  if (!sets.length) return null;
  const x = i18n.t.epic.ancestry;
  return (
    <section className="ladder" id={id} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="ladder__title">
        {x.title}
      </h3>
      <p className="ladder__intro">{x.intro}</p>
      {sets.map((set, i) => (
        <div key={i} className="ladder__set" data-t={set.tellings.join(' ')}>
          <div className="ladder__paths" role={set.paths.length > 1 ? 'region' : undefined} aria-label={set.paths.length > 1 ? x.title : undefined} tabIndex={set.paths.length > 1 ? 0 : undefined}>
            {set.paths.map((path, j) => (
              <Path key={j} g={g} path={path} i18n={i18n} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function Path({ g, path, i18n }: { g: LocalizedGraph; path: AncestryPath; i18n: PageI18n }) {
  const x = i18n.t.epic.ancestry;
  const tellingLabel = tellingLabeller(g);
  const lineage = path.lineage ? g.lineages.find((l) => l.id === path.lineage) : undefined;
  const lineageHref = lineage ? lineagePageHref(g, lineage.id, i18n.href) : undefined;
  const heading = lineage
    ? rich(x.recitation, { telling: <span lang={tellingLabel(lineage.telling).lang}>{tellingLabel(lineage.telling).label}</span>, locator: lineage.source.locator })
    : x.bondsOnly;
  return (
    <section className="ladder__path" aria-label={lineage ? fmt(x.recitation, { telling: tellingLabel(lineage.telling).label, locator: lineage.source.locator }) : x.bondsOnly}>
      <h4 className="ladder__head">{lineageHref ? <Link href={lineageHref} prefetch={false}>{heading}</Link> : heading}</h4>
      <ol className="ladder__steps">
        {path.steps.map((step, k) => (
          <Rung key={k} g={g} step={step} first={k === 0} root={path.complete && k === path.steps.length - 1} i18n={i18n} />
        ))}
      </ol>
      {path.complete ? null : <p className="ladder__end muted">{x.incomplete}</p>}
    </section>
  );
}

function refPerson(g: LocalizedGraph, ref: AncestorRef, href: (path: string) => string): PersonRef {
  return 'entity' in ref ? personRef(g, ref.entity, href) : { ...personRef(g, nodeRef(ref.lineage, ref.node), href), name: ref.name.en };
}

/** A mother or begetter a recitation names beside a member: an entity, another member of the same recitation, or a name alone. */
function namedRef(g: LocalizedGraph, ref: MotherRefLike, lineageId: string, href: (path: string) => string): PersonRef {
  if ('entity' in ref) return personRef(g, ref.entity, href);
  if ('node' in ref) return personRef(g, nodeRef(lineageId, ref.node), href);
  return { id: '', name: 'name' in ref ? ref.name.en : '' };
}

function Rung({ g, step, first, root, i18n }: { g: LocalizedGraph; step: AncestryStep; first: boolean; root: boolean; i18n: PageI18n }) {
  const { t, href } = i18n;
  const x = t.epic.ancestry;
  const tellingLabel = tellingLabeller(g);
  const p = refPerson(g, step.ref, href);
  const via = step.via;
  const beside: { key: string; label: React.ReactNode }[] = [];
  if (via?.kind === 'lineage') {
    if (via.begetter) {
      const b = namedRef(g, via.begetter, via.lineage, href);
      beside.push({ key: 'begetter', label: rich(x.begetter, { name: <PersonLink person={b} /> }) });
    }
    if (via.mother) {
      const m = namedRef(g, via.mother, via.lineage, href);
      beside.push({ key: 'mother', label: rich(x.mother, { name: <PersonLink person={m} /> }) });
    }
  }
  step.alongside.forEach((l: KinLink, i) =>
    beside.push({
      key: `a${i}`,
      label: (
        <>
          <PersonLink person={personRef(g, l.id, href)} /> <span className="kin__term">{fmt(t.epic.family.parentTerm, { role: t.labels.kin[l.term], parentage: t.labels.parentage[l.parentage ?? 'birth'] })}</span>{' '}
          <Cite statements={l.sources?.length ? [{ telling: l.telling, sources: l.sources }] : []} tellingLabel={tellingLabel} sources={g.sources} i18n={i18n} />
        </>
      ),
    }),
  );
  return (
    <li className={first ? 'ladder__step is-self' : root ? 'ladder__step is-root' : 'ladder__step'}>
      {via ? (
        // A <div>, not a <p>: the citation is a <details> with a <div> and a <ul> in it, which HTML does not allow in a <p>.
        // The browser's parser closes the <p> before the <details>, so the page it builds is not the tree React hydrates.
        <div className="ladder__via">
          {via.kind === 'bond' ? (
            <>
              <span className="kin__term">{fmt(x.via, { link: t.labels.lineageLink.child })}</span>{' '}
              <span className="muted">({fmt(t.epic.family.parentTerm, { role: t.labels.kin[via.role], parentage: t.labels.parentage[via.parentage] })})</span>{' '}
              <Cite statements={[{ telling: via.telling, sources: via.sources }]} tellingLabel={tellingLabel} sources={g.sources} i18n={i18n} />
            </>
          ) : (
            <>
              <span className="kin__term">{fmt(x.via, { link: t.labels.lineageLink[via.link] })}</span>
              {via.locator ? <span className="muted"> {via.locator}</span> : null}
            </>
          )}
        </div>
      ) : null}
      <span className="ladder__rung">
        <PersonLink person={p} className="ladder__name" />
        {root ? <span className="ladder__tag">{x.root}</span> : null}
      </span>
      {beside.length ? (
        <ul className="ladder__beside">
          {beside.map((b) => (
            <li key={b.key}>{b.label}</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
