import { Fragment } from 'react';
import Link from 'next/link';
import GradeBadge from '@/components/GradeBadge';
import StaticMarkup from '@/components/StaticMarkup';
import { fmt, plural } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import { entityHref } from '@/lib/content/hrefs';
import { KINDS } from '@/lib/content/labels';
import { summarizeDatings } from '@/lib/content/lens';
import { summarizeContexts, type EntityCitation, type EntityContext } from '@/lib/content/references';
import { langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { tellingLabeller } from '@/lib/epics/view';
import { formatRange, formatYear } from '@/lib/time';

/** Up to this many citing records, each is shown with its dating, summary and every citing statement in full. */
export const DETAILED_RECORDS = 10;
/** A type with more citing records than this is closed at first. */
export const OPEN_GROUP = 25;

/**
 * The archive records that cite a source, once each. A source a few records cite shows what each says where it cites
 * it. One that many cite (an epic's critical edition, hundreds) would be a page of the archive's own text, so there
 * each record has one line: how many of its claims, bonds and so on cite the source, each bond by its kind and the other
 * person, and every place they cite; the record itself, one link away, holds the statements. Grouped by type, a long group closed: a <details>, no script.
 */
export default function CitingRecords({ records, withSummary, g, i18n }: { records: readonly EntityCitation[]; withSummary: boolean; g: LocalizedGraph; i18n: PageI18n }) {
  const { t, tf, href, locale } = i18n;
  const x = t.sources.record;
  const name = ({ entity: e }: EntityCitation) => (
    <Link href={href(entityHref(e.id))} prefetch={false} lang={langAttr(g, e.id)}>
      {e.names.en}
    </Link>
  );
  const heading = <h3 id="cited-by-entities">{fmt(x.headings.entities, { count: records.length })}</h3>;
  if (records.length <= DETAILED_RECORDS) {
    return (
      <>
        {heading}
        <ul className="cited-by__list">
          {records.map((r) => (
            <li key={r.entity.id}>
              {name(r)}{' '}
              <span className="muted">
                {t.labels.kind[r.entity.kind]}, {summarizeDatings(r.entity.datings, tf)}
              </span>
              {withSummary ? (
                <p className="cited-by__record-summary" lang={langAttr(g, r.entity.id)}>
                  {r.entity.summary}
                </p>
              ) : null}
              <ul className="cited-by__contexts">
                {r.contexts.map((ctx) => (
                  <li key={`${ctx.kind}-${ctx.index}`}>
                    <Context ctx={ctx} lang={langAttr(g, r.entity.id)} g={g} i18n={i18n} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </>
    );
  }
  const groups = KINDS.map((kind) => ({ kind, records: records.filter((r) => r.entity.kind === kind) })).filter((group) => group.records.length);
  return (
    <>
      {heading}
      <p className="muted">{x.compact}</p>
      {groups.map((group) => {
        const long = group.records.length > OPEN_GROUP;
        const items = group.records.map((r) => (
          <li key={r.entity.id}>
            {name(r)}{' '}
            {summarizeContexts(r.contexts).map((use, i) => {
              const uses = (
                <>
                  {plural(locale, use.count, x.uses[use.kind])}
                  {use.kind === 'bond' ? <BondList contexts={r.contexts} g={g} i18n={i18n} /> : null}
                </>
              );
              return (
                <Fragment key={use.kind}>
                  {i ? x.usesSeparator : null}
                  {use.locators.length ? rich(x.usesAt, { uses, locators: use.locators.join('; ') }) : uses}
                </Fragment>
              );
            })}
          </li>
        ));
        return (
          <details key={group.kind} className="cited-by__group" open={!long}>
            <summary>
              {t.labels.kind[group.kind]} ({group.records.length})
            </summary>
            {/* Hundreds of records are finished HTML (StaticMarkup): as elements they would cost more in the page's payload than in its HTML. */}
            {long ? (
              <StaticMarkup as="ul" className="cited-by__compact">
                {items}
              </StaticMarkup>
            ) : (
              <ul className="cited-by__compact">{items}</ul>
            )}
          </details>
        );
      })}
    </>
  );
}

/** The bonds among a record's citing statements, each once: its kind, the other person, and its status when it is not simply stated. */
function BondList({ contexts, g, i18n }: { contexts: readonly EntityContext[]; g: LocalizedGraph; i18n: PageI18n }) {
  const { labels, sources } = i18n.t;
  const bonds = new Map(contexts.flatMap((c) => (c.kind === 'bond' ? [[`${c.bond.bond} ${c.bond.target} ${c.bond.status ?? 'stated'}`, c.bond] as const] : [])));
  return (
    <>
      {' ('}
      {[...bonds].map(([key, b], i) => {
        const lang = langAttr(g, b.target);
        const name = g.entities.get(b.target)?.names.en ?? b.target;
        return (
          <Fragment key={key}>
            {i ? '; ' : null}
            {rich(sources.record.bondOf, { bond: labels.bond[b.bond], name: lang ? <span lang={lang}>{name}</span> : name })}
            {b.status && b.status !== 'stated' ? `${sources.record.listSeparator}${labels.bondStatus[b.status]}` : null}
          </Fragment>
        );
      })}
      )
    </>
  );
}

/** "as told in <telling>" beside a bond or a birth. The registry's telling labels are English. */
function ToldIn({ telling, g, i18n }: { telling: string; g: LocalizedGraph; i18n: PageI18n }) {
  const label = tellingLabeller(g)(telling);
  return <span className="muted">{rich(i18n.t.sources.record.toldIn, { telling: <span lang={label.lang}>{label.label}</span> })}</span>;
}

function Context({ ctx, lang, g, i18n }: { ctx: EntityContext; /** `lang` of the entity's text on this page. */ lang: string | undefined; g: LocalizedGraph; i18n: PageI18n }) {
  const { t, tf } = i18n;
  const x = t.sources.record;
  const locator = ctx.locators.length ? <span className="muted">, {fmt(x.citedAt, { locator: ctx.locators.join('; ') })}</span> : null;
  if (ctx.kind === 'dating') {
    const d = ctx.dating;
    return (
      <>
        <span className="cited-by__what">{x.dating}</span> {formatRange(d.range, tf)}, {t.labels.method[d.method]}
        {d.label ? <> (<span lang={lang}>{d.label}</span>)</> : ''} <GradeBadge grade={d.grade} showLabel={false} t={t.labels} />
        {locator}
      </>
    );
  }
  if (ctx.kind === 'bond') {
    // The record's own side of the bond, with what the telling says of it; a bond has no grade.
    const b = ctx.bond;
    const name = (id: string) => g.entities.get(id)?.names.en ?? id;
    const details = [
      ...(b.role ? [t.labels.bondRole[b.role]] : []),
      ...(b.parentage ? [t.labels.parentage[b.parentage]] : []),
      ...(b.relation ? [t.labels.kinRelation[b.relation]] : []),
      ...(b.status && b.status !== 'stated' ? [t.labels.bondStatus[b.status]] : []),
      ...(b.speaker ? [fmt(t.epic.family.saidBy, { name: name(b.speaker) })] : []),
    ];
    return (
      <>
        <span className="cited-by__what">{x.bond}</span>{' '}
        {rich(x.bondOf, {
          bond: t.labels.bond[b.bond],
          name: (
            <Link href={i18n.href(entityHref(b.target))} prefetch={false} lang={langAttr(g, b.target)}>
              {name(b.target)}
            </Link>
          ),
        })}
        {details.length ? ` (${details.join(x.listSeparator)})` : ''} <ToldIn telling={b.telling} g={g} i18n={i18n} />
        {locator}
      </>
    );
  }
  if (ctx.kind === 'origin') {
    return (
      <>
        <span className="cited-by__what">{x.origin}</span> {t.labels.originMode[ctx.origin.mode]} <ToldIn telling={ctx.origin.telling} g={g} i18n={i18n} />
        {locator}
      </>
    );
  }
  if (ctx.kind === 'formation') {
    return (
      <>
        <span className="cited-by__what">{x.formation}</span> <span lang={i18n.locale === DEFAULT_LOCALE ? undefined : 'en'}>{ctx.formation.name}</span>
        {locator}
      </>
    );
  }
  if (ctx.kind === 'extent' || ctx.kind === 'route') {
    const o = ctx.kind === 'extent' ? ctx.extent : ctx.route;
    const name =
      ctx.kind === 'route' ? (
        rich(t.entity.route, { label: <span lang={lang}>{ctx.route.label}</span>, kind: t.labels.routeKind[ctx.route.kind] })
      ) : ctx.extent.label ? (
        <span lang={lang}>{ctx.extent.label}</span>
      ) : (
        t.entity.approximateExtent
      );
    return (
      <>
        <span className="cited-by__what">{ctx.kind === 'extent' ? x.extent : x.route}</span> {name}
        {o.from !== undefined && o.to !== undefined ? ` (${fmt(tf.terms.range, { from: formatYear(o.from, 'year', false, 0, tf), to: formatYear(o.to, 'year', false, 0, tf) })})` : ''} <GradeBadge grade={o.grade} showLabel={false} t={t.labels} />
        {locator}
      </>
    );
  }
  return (
    <>
      <span className="cited-by__what">{x.claim}</span> <span lang={lang}>{ctx.claim.text}</span> <GradeBadge grade={ctx.claim.grade} showLabel={false} t={t.labels} />
      {locator}
    </>
  );
}
