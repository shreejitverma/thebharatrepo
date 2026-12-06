import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { metaDescription } from '@/lib/seo/text';
import { debateOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import EntityNames from '@/components/EntityNames';
import GradeBadge, { LensTag } from '@/components/GradeBadge';
import KaalchakraStrip from '@/components/KaalchakraStrip';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import SourceCitation from '@/components/SourceCitation';
import TranslationNotice from '@/components/TranslationNotice';
import JsonLd from '@/components/JsonLd';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { getGraph, getIndex, issueUrl } from '@/lib/content/site';
import { debateHref, debatePlacement, placementLabel, visibleDebates } from '@/lib/content/debates';
import { markdownAlternate } from '@/lib/agents/pages';
import { primaryDating } from '@/components/kaalchakra/shared';
import { toKcItem } from '@/lib/content/kaalchakra';
import { withTraditionMark } from '@/lib/content/lens';
import { citationId, reviewStatusText, type CitationRef } from '@/lib/content/schema';
import { articleRef, langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { formatRange, formatYear } from '@/lib/time';
import { yearToUnit } from '@/lib/time/scale';
import { fmt } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n, type PageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; slug: string }>;

export const dynamicParams = false;

/** Pagefind weight of a debate's positions, evidence and related records, against 1 for body text (see the page body). */
const DISCUSSION_WEIGHT = '0.5';

/** Unpublished debates are not built unless DEBATES_PREVIEW=1 (see lib/content/debates.ts). The [lang] layout multiplies these by every language. */
export function generateStaticParams() {
  return visibleDebates(getGraph().debates).map((d) => ({ slug: d.slug }));
}

function find(slug: string) {
  return visibleDebates(getGraph().debates).find((d) => d.slug === slug);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const { locale } = await metadataI18n(params);
  const d = find(slug);
  if (!d) return {};
  return {
    title: d.title,
    description: metaDescription(d.summary),
    ...socialMetadata({ locale, title: d.title, description: metaDescription(d.summary), image: debateOg(locale, d), canonical: alternates(locale, debateHref(d), [DEFAULT_LOCALE]).canonical as string }),
    // Debates are not translated yet: a page in another language shows the English text, so it is not a translation
    // and its canonical URL is the English page. A draft has no Markdown rendition: only published debates are written out.
    alternates: { ...alternates(locale, debateHref(d), [DEFAULT_LOCALE]), ...(d.published ? markdownAlternate(locale, debateHref(d)) : {}) },
    robots: d.published ? undefined : { index: false, follow: false },
  };
}

function Sources({ refs, g, i18n }: { refs: CitationRef[]; g: LocalizedGraph; i18n: PageI18n }) {
  return (
    <ul className="dating__sources">
      {refs.map((ref, i) => {
        const s = g.sources.get(citationId(ref));
        return <li key={i}>{s ? <SourceCitation source={s} locator={typeof ref === 'string' ? undefined : ref.locator} i18n={i18n} /> : citationId(ref)}</li>;
      })}
    </ul>
  );
}

export default async function DebatePage({ params }: { params: Params }) {
  const { slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const m = t.debates.page;
  const d = find(slug);
  if (!d) notFound();
  const g = getGraph(locale);
  // Debates are not translated yet (each needs the owner's approval): their text is English in every language.
  const contentLang = locale === DEFAULT_LOCALE ? undefined : 'en';
  const place = debatePlacement(g, d);
  const ranged = d.positions.filter((p) => p.range);
  const lo = Math.min(...ranged.map((p) => p.range!.earliest));
  const hi = Math.max(...ranged.map((p) => p.range!.latest));
  const pad = Math.max(10, (hi - lo) * 0.06);
  const x = (year: number) => ((year - (lo - pad)) / (hi - lo + 2 * pad)) * 100;
  // Each axis end is labelled in the units of the range it ends, so a "8.5 ka to 7 ka" bar is not read against BCE years.
  const axisLabel = (year: number) => {
    const r = ranged.map((p) => p.range!).find((r) => r.earliest === year || r.latest === year);
    return formatYear(year, r && (r.precision === 'ka' || r.precision === 'Ma') ? r.precision : 'year', false, 0, tf);
  };
  const related = d.relatedEntities.map((id) => toKcItem(g.entities.get(id)!, href));
  const articles = d.relatedArticles.map((ref) => g.articles.find((a) => articleRef(a) === ref)!);
  const u = place ? yearToUnit(place.range.best ?? (place.range.earliest + place.range.latest) / 2) : 0;

  // Search weight: a debate names its subjects in nearly every line of its positions and evidence, which would outrank the
  // subjects' own records for a name query ("buddha" would find this page before Gautama Buddha). The title, question and
  // summary keep full weight; the discussion below is down-weighted, and repeated or borrowed text is left out of the index.
  const discussion = { 'data-pagefind-weight': DISCUSSION_WEIGHT };
  return (
    // Only a published debate is marked for the search index; the indexer also lists published debates only.
    <div className="main-content" data-pagefind-body={d.published ? true : undefined}>
      {d.published ? <SearchIndexMeta title={d.title} names={d.alternates} kind="debate" when={place ? placementLabel(place, tf) : undefined} filters={{ kind: ['debate'] }} /> : null}
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: t.common.nav.debates, path: '/debates' }, { name: d.title, path: debateHref(d) }])} />
      <nav className="breadcrumbs" aria-label={m.breadcrumb} data-pagefind-ignore>
        <Link href={href('/debates')}>{t.common.nav.debates}</Link>
      </nav>
      {d.published ? null : (
        <p className="unpublished-banner" role="note">
          <strong>{m.draftTitle}</strong> {m.draftText}
        </p>
      )}
      <TranslationNotice state={contentLang ? 'fallback' : 'source'} path={debateHref(d)} i18n={i18n} />
      <p className="eyebrow">{m.eyebrow}</p>
      <h1 lang={contentLang}>{d.title}</h1>
      <p className="debate-question" lang={contentLang}>
        {d.question}
      </p>
      <p className="lede" style={{ marginTop: 0 }} lang={contentLang}>
        {d.summary}
      </p>

      {ranged.length ? (
        // Repeats the position headings below.
        <section className="position-chart" aria-labelledby="glance" data-pagefind-ignore>
          <h2 id="glance" style={{ fontSize: '1.05rem', margin: '0 0 10px' }}>
            {m.glance}
          </h2>
          <p className="muted" style={{ margin: '0 0 12px', fontSize: '0.85rem' }}>
            {m.glanceNote}
          </p>
          <ol>
            {ranged.map((p) => (
              <li key={p.id} className="position-chart__row">
                <div className="position-chart__label">
                  <a href={`#${p.id}`} lang={contentLang}>
                    {p.label}
                  </a>
                  <GradeBadge grade={p.grade} showLabel={false} t={t.labels} />
                  <LensTag lens={p.lens} t={t.labels} />
                  <span className="muted">{formatRange(p.range!, tf)}</span>
                </div>
                <div className="position-chart__track" aria-hidden="true">
                  <span
                    className={`position-chart__bar${p.lens === 'tradition' ? ' position-chart__bar--tradition' : ''}`}
                    style={{ left: `${x(p.range!.earliest).toFixed(2)}%`, width: `${Math.max(1, x(p.range!.latest) - x(p.range!.earliest)).toFixed(2)}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
          <div className="position-chart__axis" aria-hidden="true">
            <span style={{ left: `${x(lo).toFixed(2)}%` }}>{axisLabel(lo)}</span>
            <span style={{ left: `${x(hi).toFixed(2)}%` }}>{axisLabel(hi)}</span>
          </div>
        </section>
      ) : null}

      {place ? (
        // Names neighbouring entries in time, not this debate's subject.
        <div data-pagefind-ignore>
          <KaalchakraStrip
            items={getIndex(locale)}
            dating={place}
            selfId={null}
            focusHref={`/kaalchakra?id=${encodeURIComponent(d.relatedEntities[0])}&view=river&win=${Math.max(0, u - 0.02).toFixed(5)},${Math.min(1, u + 0.02).toFixed(5)}`}
            i18n={i18n}
            lang={(id) => langAttr(g, id)}
          />
        </div>
      ) : null}

      {d.commonGround.length ? (
        <section aria-labelledby="common" {...discussion}>
          <h2 id="common">{m.commonGround}</h2>
          <ul className="evidence-list">
            {d.commonGround.map((ev, i) => (
              <li key={i}>
                <p lang={contentLang}>{ev.text}</p>
                <GradeBadge grade={ev.grade} t={t.labels} />
                <Sources refs={ev.sources} g={g} i18n={i18n} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <h2>{m.positions}</h2>
      <p className="section-note">{m.positionsNote}</p>
      {d.positions.map((p) => (
        <section key={p.id} id={p.id} className={`position position--${p.lens}`} aria-labelledby={`h-${p.id}`} {...discussion}>
          <h2 id={`h-${p.id}`} lang={contentLang}>
            {p.label}
          </h2>
          <div className="position__meta">
            <GradeBadge grade={p.grade} t={t.labels} />
            <LensTag lens={p.lens} t={t.labels} />
            {p.range ? <span className="muted">{formatRange(p.range, tf)}</span> : null}
          </div>
          <p className="position__statement" lang={contentLang}>
            {p.statement}
          </p>
          <h3>{m.proponents}</h3>
          <ul className="proponents">
            {p.proponents.map((pr) => {
              const work = pr.work ? g.sources.get(citationId(pr.work)) : undefined;
              return (
                <li key={pr.name}>
                  <strong lang={contentLang}>{pr.name}</strong>
                  {pr.role ? <span lang={contentLang}>{`, ${pr.role}`}</span> : ''}
                  {work && pr.work ? (
                    <>
                      {'. '}
                      <SourceCitation source={work} locator={typeof pr.work === 'string' ? undefined : pr.work.locator} i18n={i18n} />
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <h3>{m.evidence}</h3>
          <ul className="evidence-list">
            {p.evidence.map((ev, i) => (
              <li key={i}>
                <p lang={contentLang}>{ev.text}</p>
                <GradeBadge grade={ev.grade} t={t.labels} />
                <Sources refs={ev.sources} g={g} i18n={i18n} />
              </li>
            ))}
          </ul>
          {p.objections.length ? (
            <>
              <h3>{m.objections}</h3>
              <ul className="objections">
                {p.objections.map((o, i) => (
                  <li key={i} lang={contentLang}>
                    {o}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ))}

      <section aria-labelledby="change" {...discussion}>
        <h2 id="change">{m.change}</h2>
        <ul className="objections" style={{ maxWidth: 860 }}>
          {d.whatWouldChangeThis.map((w, i) => (
            <li key={i} lang={contentLang}>
              {w}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="related" {...discussion}>
        <h2 id="related">{m.inArchive}</h2>
        <div className="category-grid">
          {related.map((i) => {
            const dating = primaryDating(i, 'both');
            return (
              <Link key={i.id} href={i.href} className="card">
                <h3 lang={langAttr(g, i.id)}>{i.name}</h3>
                <EntityNames native={i.native} iast={i.iast} nativeLang={i.nativeLang} iastLang={i.iastLang} className="card__names" />
                {/* As formatDating(dating, 'ce') in the Kaalchakra, in the page language. */}
                {dating ? <p className="card__meta">{withTraditionMark(formatRange(dating, tf), dating.lens === 'tradition', tf)}</p> : null}
              </Link>
            );
          })}
        </div>
        {articles.length ? (
          <ul className="relations" style={{ marginTop: 12 }}>
            {articles.map((a) => (
              <li key={a.slug}>
                <Link href={href(`/${a.category}/${a.slug}`)}>
                  <span lang={langAttr(g, articleRef(a))}>{a.title}</span> <span>{m.article}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <p className="review-note" style={{ marginTop: 32, maxWidth: 860 }}>
        {fmt(t.common.reviewNote.status, { status: reviewStatusText(d.review, t.labels.review) })}{' '}
        {d.approval ? fmt(m.approved, { by: d.approval.by, date: d.approval.date }) : m.notApproved}{' '}
        <a href={issueUrl(`Correction: ${d.title} (${d.id})`, `Debate: ${d.id}\n\nWhat is wrong or missing:\n\nEvidence (with source):\n`)}>{t.common.reviewNote.reportError}</a>
      </p>
    </div>
  );
}
