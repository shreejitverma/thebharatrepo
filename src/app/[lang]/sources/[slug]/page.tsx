import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { coreTitle, fitTitle, templateDescription } from '@/lib/seo/text';
import { DESCRIPTION_RANGE, length } from '@/lib/seo/audit';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import GradeBadge from '@/components/GradeBadge';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import SourceCitation from '@/components/SourceCitation';
import JsonLd from '@/components/JsonLd';
import { breadcrumbJsonLd, sourcePageJsonLd } from '@/lib/agents/jsonld';
import { markdownAlternate } from '@/lib/agents/pages';
import { getCitationIndex, getGraph } from '@/lib/content/site';
import { entityHref, formatSource, sourceHref } from '@/lib/content/kaalchakra';
import { citedByCount, emptyCitedBy, type CitedBy, type EntityContext } from '@/lib/content/references';
import { debateHref } from '@/lib/content/debates';
import { learnHref } from '@/lib/content/learning';
import { articleRef, langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { tellingLabeller } from '@/lib/epics/view';
import { sourceIdentifiers } from '@/lib/content/verification';
import { summarizeDatings } from '@/lib/content/lens';
import { sourceIndexable } from '@/lib/seo/indexing';
import { formatRange, formatYear } from '@/lib/time';
import { fmt, plural } from '@/i18n/format';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import { rich } from '@/i18n/rich';
import { metadataI18n, pageI18n, type PageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; slug: string }>;

export const dynamicParams = false;

/** One page per source; the [lang] layout multiplies these by every language. */
export function generateStaticParams() {
  return [...getGraph().sources.keys()].map((id) => ({ slug: id.replace(/^src\./, '') }));
}

function find(locale: Locale, slug: string) {
  return getGraph(locale).sources.get(`src.${slug}`);
}

/**
 * A source's bibliographic fields are never translated, so its page in another language repeats the English data under
 * translated labels: only the English page may be indexed, and only when enough of the archive cites the work
 * (src/lib/seo/indexing.ts). Every other source page is `noindex, follow`. No source page names another language's
 * page in hreflang, since at most one of them is indexable; each is its own canonical URL.
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const { locale, t, href } = await metadataI18n(params);
  const s = find(locale, slug);
  if (!s) return {};
  // The full sentence when it fits; else the short one with the whole citation, when that reaches 120 characters; else the
  // full sentence with the citation cut. Either way the words in the page's language are kept whole.
  const citation = formatSource(s);
  const [min, max] = DESCRIPTION_RANGE;
  const full = templateDescription(t.sources.record.description, 'citation', citation, Infinity);
  const short = templateDescription(t.sources.record.descriptionShort, 'citation', citation);
  const description = length(full) <= max ? full : length(short) >= min ? short : templateDescription(t.sources.record.description, 'citation', citation);
  const canonical = href(sourceHref(s.id));
  const indexable = sourceIndexable(locale, getCitationIndex(locale).get(s.id));
  // Works share titles with records and with each other (two books called "Vinaya Texts"); the kind of work and its
  // year tell them apart, in the page's language, so the English and Hindi pages do not repeat one title either.
  const type = t.common.sourceType[s.type];
  const title = fitTitle(
    s.year !== undefined
      ? [fmt(t.sources.record.metaTitle, { title: s.title, type, detail: String(s.year) })]
      : [
          // An undated work (a web page) is told apart by its publisher, in full or its first part.
          ...[...new Set(s.publisher ? [s.publisher, s.publisher.split(',')[0]] : [])].map((detail) => fmt(t.sources.record.metaTitle, { title: s.title, type, detail })),
          fmt(t.sources.record.metaTitleUndated, { title: s.title, type }),
        ],
    t.common.site.name,
  );
  return {
    title,
    description,
    alternates: { canonical, ...markdownAlternate(locale, sourceHref(s.id)) },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    ...socialMetadata({ locale, title: coreTitle(title), description, image: sitePageOg(locale, 'sources'), canonical }),
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Cited by 2 articles, 3 archive records and 1 correction.", naming only the kinds that cite it; articles, records and corrections always. */
function summary(c: CitedBy, { locale, t }: PageI18n): string {
  const x = t.sources.record;
  const parts = [
    plural(locale, c.articles.length, x.counts.articles),
    plural(locale, c.entities.length, x.counts.entities),
    plural(locale, c.corrections.length, x.counts.corrections),
    ...(c.quizzes.length ? [plural(locale, c.quizzes.length, x.counts.quizzes)] : []),
    ...(c.debates.length ? [plural(locale, c.debates.length, x.counts.debates)] : []),
  ];
  return fmt(x.summary, { list: parts.slice(0, -1).join(x.listSeparator), last: parts[parts.length - 1] });
}

/** How an article cites the source: in its text, for its dating or both, with the locators it gives. */
function articleDetail(inText: number, dating: boolean, locators: string[], { locale, t }: PageI18n): string {
  const x = t.sources.record.articleUse;
  const at = locators.length ? { locators: locators.join('; ') } : null;
  if (inText) {
    const forms = dating ? (at ? x.inTextAndDatingAt : x.inTextAndDating) : at ? x.inTextAt : x.inText;
    return plural(locale, inText, forms, at ?? {});
  }
  return at ? fmt(x.datingAt, at) : x.dating;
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

export default async function SourcePage({ params }: { params: Params }) {
  const { slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const x = t.sources.record;
  const s = find(locale, slug);
  if (!s) notFound();
  const g = getGraph(locale);
  // Debates and corrections are not translated: their text is English on a page in any other language.
  const english = locale === DEFAULT_LOCALE ? undefined : 'en';
  const cited = getCitationIndex(locale).get(s.id) ?? emptyCitedBy();
  const total = citedByCount(cited);
  const ids = sourceIdentifiers(s);
  // The records block is what an indexable page adds to the bibliographic fields; a noindex page stays as it was.
  const records = sourceIndexable(locale, cited) ? cited.entities : [];
  const type = capitalize(t.common.sourceType[s.type]);
  const identifiers = ids.map((i) => `${i.kind} ${i.value}`).join(x.records.identifierSeparator);
  const linked = ids.filter((i) => i.href).map((i) => i.kind);
  const unlinkedNote = linked.length
    ? linked.length === 1
      ? fmt(x.unlinkedOne, { kind: linked[0] })
      : fmt(x.unlinkedMany, { kinds: linked.slice(0, -1).join(x.listSeparator), last: linked[linked.length - 1] })
    : x.unlinkedNone;
  const people: [string, string[]][] = [
    [x.authors, s.authors],
    [x.editors, s.editors],
  ];
  const facts: [string, string | number | undefined][] = [
    [x.year, s.year],
    [x.publisher, s.publisher],
    [x.journal, s.journal],
    [x.volume, s.volume],
    [x.pages, s.pages],
    [x.corpus, s.corpus],
  ];
  const citedAt = (locators: string[]) => (locators.length ? <span className="muted">, {fmt(x.citedAt, { locator: locators.join('; ') })}</span> : null);

  return (
    <div className="main-content" data-pagefind-body>
      <JsonLd data={sourcePageJsonLd(locale, s)} />
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: x.bibliography, path: '/sources' }, { name: s.title, path: sourceHref(s.id) }])} />
      <SearchIndexMeta title={s.title} titleIsAlias kind="source" when={s.year ? String(s.year) : undefined} filters={{ kind: ['source'] }} />
      <nav className="breadcrumbs" aria-label={x.breadcrumb} data-pagefind-ignore>
        <Link href={href('/sources')} prefetch={false}>{x.bibliography}</Link>
      </nav>
      <div className="prose-wrap">
        <p className="eyebrow">{type}</p>
        <h1>{s.title}</h1>
        <p className="source-citation" data-pagefind-ignore>
          <SourceCitation source={s} identifier={false} i18n={i18n} />
        </p>
        <dl className="source-facts">
          {people
            .filter(([, v]) => v.length)
            .map(([k, v]) => (
              <div key={k}>
                <dt data-pagefind-ignore>{k}</dt>
                <dd>{v.join('; ')} </dd>
              </div>
            ))}
          {facts
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([k, v]) => (
              <div key={k}>
                <dt data-pagefind-ignore>{k}</dt>
                <dd>{v} </dd>
              </div>
            ))}
          <div data-pagefind-ignore>
            <dt>{plural(locale, ids.length, x.identifiers)}</dt>
            <dd>
              <ul className="source-ids">
                {ids.map((i) => (
                  <li key={i.kind}>
                    <span className="source-ids__kind">{i.kind}</span>{' '}
                    {i.href ? (
                      <a href={i.href} rel="noopener noreferrer" target="_blank">
                        {i.value}
                      </a>
                    ) : (
                      <>
                        <span className="source-ids__value">{i.value}</span> <span className="muted">({unlinkedNote})</span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
          {s.note ? (
            <div>
              <dt data-pagefind-ignore>{x.note}</dt>
              <dd lang={langAttr(g, s.id)}>{s.note} </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {records.length ? (
        <section className="source-records" aria-labelledby="source-records" data-pagefind-ignore>
          <h2 id="source-records">{x.records.heading}</h2>
          <p className="muted">{identifiers ? fmt(x.records.profile, { type, identifiers }) : fmt(x.records.profileBare, { type })}</p>
          <ul className="source-records__list">
            {records.map(({ entity: e }) => (
              <li key={e.id}>
                <Link href={href(entityHref(e.id))} lang={langAttr(g, e.id)}>{e.names.en}</Link>{' '}
                <span className="muted">
                  {t.labels.kind[e.kind]}, {summarizeDatings(e.datings, tf)}
                </span>
                <p className="source-records__summary" lang={langAttr(g, e.id)}>{e.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="cited-by" aria-labelledby="cited-by" data-pagefind-ignore>
        <h2 id="cited-by">{x.citedIn}</h2>
        {total === 0 ? (
          <p className="empty">{x.none}</p>
        ) : (
          <p className="muted cited-by__summary">{summary(cited, i18n)}</p>
        )}

        {cited.articles.length ? (
          <>
            <h3 id="cited-by-articles">{fmt(x.headings.articles, { count: cited.articles.length })}</h3>
            <ul className="cited-by__list">
              {cited.articles.map(({ article: a, inText, dating, locators }) => (
                <li key={articleRef(a)}>
                  <Link href={href(`/${a.category}/${a.slug}`)} lang={langAttr(g, articleRef(a))}>{a.title}</Link> <span className="muted">{t.labels.category[a.category]}</span>
                  <div className="cited-by__detail">{articleDetail(inText, dating, locators, i18n)}</div>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {cited.entities.length ? (
          <>
            <h3 id="cited-by-entities">{fmt(x.headings.entities, { count: cited.entities.length })}</h3>
            <ul className="cited-by__list">
              {cited.entities.map(({ entity: e, contexts }) => (
                <li key={e.id}>
                  <Link href={href(entityHref(e.id))} lang={langAttr(g, e.id)}>{e.names.en}</Link> <span className="muted">{t.labels.kind[e.kind]}</span>
                  <ul className="cited-by__contexts">
                    {contexts.map((ctx) => (
                      <li key={`${ctx.kind}-${ctx.index}`}>
                        <Context ctx={ctx} lang={langAttr(g, e.id)} g={g} i18n={i18n} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {cited.quizzes.length ? (
          <>
            <h3 id="cited-by-quizzes">{fmt(x.headings.quizzes, { count: cited.quizzes.length })}</h3>
            <ul className="cited-by__list">
              {cited.quizzes.map(({ path, questions }) => (
                <li key={path.id}>
                  <Link href={href(`${learnHref(path)}#quiz`)} lang={langAttr(g, path.id)}>{path.title}</Link> <span className="muted">{fmt(x.level, { level: t.labels.readingLevel[path.level] })}</span>
                  <ul className="cited-by__contexts">
                    {questions.map((q) => (
                      <li key={q.id}>
                        <span className="cited-by__what">{x.question}</span> <span lang={langAttr(g, path.id)}>{q.question}</span>
                        {q.locator ? <span className="muted">, {fmt(x.citedAt, { locator: q.locator })}</span> : null}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {cited.debates.length ? (
          <>
            <h3 id="cited-by-debates">{fmt(x.headings.debates, { count: cited.debates.length })}</h3>
            <ul className="cited-by__list">
              {cited.debates.map(({ debate: d, contexts }) => (
                <li key={d.id}>
                  <Link href={href(debateHref(d))} lang={english}>{d.title}</Link>
                  <ul className="cited-by__contexts">
                    {contexts.map((ctx) => (
                      <li key={ctx.position ?? 'common'}>
                        <span className="cited-by__what">{ctx.position ? x.position : x.commonGround}</span>{' '}
                        {/* The common ground's label is interface text; a position's label is the debate's own English text. */}
                        <Link href={href(`${debateHref(d)}#${ctx.position ?? 'common'}`)} prefetch={false} lang={ctx.position ? english : undefined}>
                          {ctx.position ? ctx.label : x.commonGroundLabel}
                        </Link>
                        {citedAt(ctx.locators)}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {cited.corrections.length ? (
          <>
            <h3 id="cited-by-corrections">{fmt(x.headings.corrections, { count: cited.corrections.length })}</h3>
            <ul className="cited-by__list">
              {cited.corrections.map(({ correction: c, anchor, locator }) => (
                <li key={anchor}>
                  <Link href={href(`/corrections#${anchor}`)} prefetch={false} lang={english}>
                    {c.date}, {c.target}
                  </Link>
                  <div className="cited-by__detail">
                    <span lang={english}>{c.after}</span>
                    {locator ? <span className="muted"> {fmt(x.correctionCitedAt, { locator })}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </div>
  );
}
