import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { coreTitle, fitTitle, metaDescription } from '@/lib/seo/text';
import { entityKindOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { preconnect } from 'react-dom';
import Picture from '@/components/Picture';
import EntityNames from '@/components/EntityNames';
import GradeBadge from '@/components/GradeBadge';
import DatingList from '@/components/DatingList';
import LeveledText from '@/components/LeveledText';
import ReadingLevelSwitcher from '@/components/ReadingLevel';
import KaalchakraStrip from '@/components/KaalchakraStrip';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import { sharedNames } from '@/lib/search/normalise';
import RelationGraph from '@/components/RelationGraph';
import FamilyPanel from '@/components/epics/FamilyPanel';
import SourceCitation from '@/components/SourceCitation';
import JsonLd from '@/components/JsonLd';
import { getGraph, getIndex, issueUrl, translatedLocales } from '@/lib/content/site';
import { breadcrumbJsonLd, entityJsonLd } from '@/lib/agents/jsonld';
import { markdownAlternate } from '@/lib/agents/pages';
import { entityHref, primaryAnchor, toKcItem } from '@/lib/content/kaalchakra';
import { kaalchakraFocusHref, kaalchakraHref } from '@/lib/content/hrefs';
import { debateHref, debatesForEntity } from '@/lib/content/debates';
import { learnHref, pathsForEntity } from '@/lib/content/learning';
import { rankDatings, summarizeDatings } from '@/lib/content/lens';
import { relationGroups } from '@/lib/content/relations';
import { familyIsEmpty, kinshipOf } from '@/lib/content/kinship';
import { primaryTellingOf } from '@/lib/epics/corpus';
import { relatedRecords } from '@/lib/content/related-records';
import { typeListingHref } from '@/lib/content/listing';
import { isTraditional, citationId, reviewStatusText, type ReadingLevel } from '@/lib/content/schema';
import { commonsKey, servedPicture } from '@/lib/content/media';
import { langAttr } from '@/lib/content/translations';
import { verifiedImage } from '@/lib/content/verification';
import { formatYear } from '@/lib/time';
import { yearToUnit } from '@/lib/time/scale';
import { basemapExtentText, onBasemap } from '@/components/kaalchakra/mapState';
import TranslationNotice from '@/components/TranslationNotice';
import { fmt, plural } from '@/i18n/format';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@/i18n/locales';
import { rich } from '@/i18n/rich';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; type: string; slug: string }>;

/** How wide .entity-head shows its picture (src/app/globals.css): a column of 320 px, or that much of a narrow screen. */
const ENTITY_PICTURE_SIZES = '(max-width: 352px) calc(100vw - 32px), 320px';

export const dynamicParams = false;

/** One page per entity; the [lang] layout multiplies these by every language. */
export function generateStaticParams() {
  return [...getGraph().entities.keys()].map((id) => {
    const [type, slug] = id.split('.');
    return { type, slug };
  });
}

function find(locale: Locale, type: string, slug: string) {
  return getGraph(locale).entities.get(`${type}.${slug}`);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { type, slug } = await params;
  const { locale, t, tf } = await metadataI18n(params);
  const e = find(locale, type, slug);
  if (!e) return {};
  // An entry shown in the English fallback is not a translation: its canonical URL is the English page.
  const translated = translatedLocales(e.id);
  const alt = alternates(locale, entityHref(e.id), translated);
  // Names repeat across the archive (a person and a work about them), so the title adds what the record is and when.
  const dating = summarizeDatings(e.datings, tf);
  const name = e.names.en;
  const title = fitTitle([fmt(t.entity.metaTitle, { name, type: t.entity.type[e.type], dating }), fmt(t.entity.metaTitleDated, { name, dating }), name], t.common.site.name);
  const description = metaDescription(e.summary);
  return {
    title,
    description,
    alternates: { ...alt, ...markdownAlternate(locale, entityHref(e.id)) },
    ...socialMetadata({ locale, title: coreTitle(title), description, image: entityKindOg(locale, e.kind), canonical: alt.canonical as string }),
  };
}

function coordinate(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(2)}\u00b0${value < 0 ? negative : positive}`;
}

export default async function EntityPage({ params }: { params: Params }) {
  const { type, slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const x = t.entity;
  const e = find(locale, type, slug);
  if (!e) notFound();
  const g = getGraph(locale);
  // Text of this entity that is still English on a page in another language is tagged as English.
  const lang = langAttr(g, e.id);
  // Shared names are not translated.
  const english = locale === DEFAULT_LOCALE ? undefined : LOCALES[DEFAULT_LOCALE].htmlLang;
  const translationReview = g.translationReview(e.id);
  const img = e.image ? verifiedImage(e.image.commons) : null;
  const own = e.image && img ? servedPicture(commonsKey(e.image.commons)) : null;
  if (img) preconnect(new URL(own?.src ?? img.thumb).origin);
  const ordered = rankDatings(e.datings, (d) => isTraditional(d.method));
  const primary = ordered[0];
  const anchor = primary.range.best ?? (primary.range.earliest + primary.range.latest) / 2;
  const u = yearToUnit(anchor);
  const index = new Map(getIndex(locale).map((i) => [i.id, i]));
  // Entities inside a relation group run in time order, so successions read left to right.
  const when = (id: string) => {
    const item = index.get(id);
    return item ? (primaryAnchor(item, 'both') ?? 0) : 0;
  };
  const groups = relationGroups(g.entities, g.inbound, e.id, (a, b) => when(a) - when(b) || a.localeCompare(b), { out: t.labels.relation, in: t.labels.relationInbound });
  const relationNode = (id: string) => {
    const other = g.entities.get(id);
    if (!other) return undefined;
    return { name: other.names.en, href: href(entityHref(id)), kind: other.kind, when: summarizeDatings(other.datings, tf), lang: langAttr(g, id) };
  };
  // Every source cited anywhere on this page, once each, in order of first use.
  const cited = new Map<string, NonNullable<ReturnType<typeof g.sources.get>>>();
  for (const block of [...ordered, ...e.claims, ...(e.extents ?? []), ...(e.routes ?? [])]) {
    for (const ref of block.sources) {
      const source = g.sources.get(citationId(ref));
      if (source) cited.set(source.id, source);
    }
  }
  const articles = g.articlesByEntity.get(e.id) ?? [];
  const item = toKcItem(e);
  const family = kinshipOf(g).get(e.id);
  const firstTelling = primaryTellingOf(g, e);
  const levels: ReadingLevel[] = ['adult', ...(e.summaries?.teen ? (['teen'] as const) : []), ...(e.summaries?.kids ? (['kids'] as const) : [])];
  // Ids, relations, sources and datings are the same in every language, so the English graph decides, and every language lists the same records.
  const source = getGraph();
  const related = relatedRecords(source.entities, source.inbound, e.id).map((r) => relationNode(r.id)).filter((n) => n !== undefined);
  const debates = debatesForEntity(g, e.id);
  const paths = pathsForEntity(g, e.id);
  const src = (ref: Parameters<typeof citationId>[0]) => {
    const s = g.sources.get(citationId(ref));
    return s ? <SourceCitation source={s} locator={typeof ref === 'string' ? undefined : ref.locator} record i18n={i18n} /> : citationId(ref);
  };
  return (
    <div className="main-content" data-pagefind-body>
      <SearchIndexMeta
        title={e.names.en}
        names={[e.names.iast, ...(e.names.alternates ?? [])]}
        shared={sharedNames(e.names.en, e.names.shared)}
        kind={e.kind}
        when={summarizeDatings(e.datings, tf)}
        qualifier={e.names.qualifier}
        filters={{
          kind: [e.kind],
          grade: [...e.datings.map((d) => d.grade), ...e.claims.map((c) => c.grade)],
          lens: e.datings.map((d) => (isTraditional(d.method) ? 'tradition' : 'scholarship')),
        }}
      />
      <JsonLd data={entityJsonLd(g, e)} />
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: t.common.nav.archive, path: '/archive' }, { name: t.archive.types[e.type], path: typeListingHref(e.type) }, { name: e.names.en, path: entityHref(e.id) }])} />
      <nav className="breadcrumbs" aria-label={x.breadcrumb} data-pagefind-ignore>
        <Link href={href('/archive')} prefetch={false}>{t.common.nav.archive}</Link> / <Link href={href(typeListingHref(e.type))} prefetch={false}>{t.archive.types[e.type]}</Link>
      </nav>
      <TranslationNotice state={g.state(e.id)} path={entityHref(e.id)} i18n={i18n} />
      <div className="entity-head">
        <div>
          <h1 lang={lang}>{e.names.en}</h1>
          <EntityNames native={item.native} iast={item.iast} nativeLang={item.nativeLang} iastLang={item.iastLang} />
          {e.names.qualifier ? (
            <p className="entity-qualifier" lang={lang}>
              {e.names.qualifier}
            </p>
          ) : null}
          {e.names.shared?.length ? (
            <p className="entity-shared">{rich(x.sharedNames, { names: <span lang={english}>{e.names.shared.join(', ')}</span> })}</p>
          ) : null}
          {levels.length > 1 ? <ReadingLevelSwitcher available={levels} terms={{ t: t.shared.readingLevel, labels: t.labels.readingLevel, audience: t.labels.readingLevelAudience }} /> : null}
          <LeveledText className="lede entity-lede" adult={e.summary} teen={e.summaries?.teen} kids={e.summaries?.kids} tagged audience={t.labels.readingLevelAudience} lang={lang} />
          {e.region ? <p className="muted">{fmt(x.region, { region: e.region })}</p> : null}
          {e.location ? (
            <p className="muted">
              {fmt(x.place, { name: e.location.name, lat: coordinate(e.location.lat, x.compass.N, x.compass.S), lon: coordinate(e.location.lon, x.compass.E, x.compass.W) })}{' '}
              {onBasemap(e.location) ? (
                <Link href={href(kaalchakraHref({ id: e.id, view: 'map' }))} prefetch={false}>{x.showOnMap}</Link>
              ) : (
                <span data-testid="place-beyond-map">{fmt(x.beyondMap, { extent: basemapExtentText(t.map.basemap) })}</span>
              )}
            </p>
          ) : null}
        </div>
        {img && e.image ? (
          <figure data-pagefind-ignore>
            {own ? (
              <Picture picture={own} alt={e.image.alt} lang={lang} sizes={ENTITY_PICTURE_SIZES} />
            ) : (
              /* Anonymous CORS keeps Wikimedia from reading or setting third-party cookies. Lazy, because React turns an eager image
                 into a preload hint in this page's RSC payload, which would download it ahead of the text. */
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={img.thumb} alt={e.image.alt} lang={lang} width={img.width} height={img.height} loading="lazy" decoding="async" crossOrigin="anonymous" />
            )}
            <figcaption>
              <a href={img.pageUrl} rel="noopener noreferrer" target="_blank">Wikimedia Commons</a>, {img.license}
              {img.artist ? `, ${img.artist}` : ''}
              {own ? `. ${x.pictureChanged}` : ''}
            </figcaption>
          </figure>
        ) : null}
      </div>

      <div data-pagefind-ignore>
        <KaalchakraStrip items={getIndex(locale)} dating={primary} selfId={e.id} focusHref={kaalchakraFocusHref(u, e.id)} i18n={i18n} lang={(id) => langAttr(g, id)} />
      </div>

      <h2 data-pagefind-ignore>{x.when}</h2>
      <DatingList datings={ordered} sources={g.sources} i18n={i18n} lang={lang} />

      {e.debate ? (
        <section aria-labelledby="debate" style={{ maxWidth: 860 }}>
          <h2 id="debate">{x.debate}</h2>
          <p style={{ fontFamily: 'var(--font-read)', lineHeight: 1.65 }} lang={lang}>{e.debate}</p>
        </section>
      ) : null}

      {e.claims.length ? (
        <>
          <h2>{x.claims}</h2>
          <ul className="claims">
            {e.claims.map((c, i) => (
              <li key={i}>
                <p lang={lang}>{c.text}</p>
                <GradeBadge grade={c.grade} t={t.labels} />
                <ul className="dating__sources" data-pagefind-ignore>
                  {c.sources.map((s, j) => (
                    <li key={j}>{src(s)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {e.extents?.length ? (
        <section aria-labelledby="extent">
          <h2 id="extent">{x.extent}</h2>
          <ul className="claims">
            {e.extents.map((ext, i) => (
              <li key={i}>
                <p>
                  {ext.label ? <span lang={lang}>{ext.label}</span> : x.approximateExtent}
                  {ext.from !== undefined && ext.to !== undefined ? ` (${fmt(tf.terms.range, { from: formatYear(ext.from, 'year', false, 0, tf), to: formatYear(ext.to, 'year', false, 0, tf) })})` : ''}
                  {ext.note ? <span lang={lang}>. {ext.note}</span> : ''}
                </p>
                <GradeBadge grade={ext.grade} t={t.labels} />
                <ul className="dating__sources">
                  {ext.sources.map((s, j) => (
                    <li key={j}>{src(s)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {e.routes?.length ? (
        <section aria-labelledby="routes">
          <h2 id="routes">{x.routes}</h2>
          <ul className="claims">
            {e.routes.map((r, i) => (
              <li key={i}>
                <p>
                  {rich(x.route, { label: <span lang={lang}>{r.label}</span>, kind: t.labels.routeKind[r.kind] })}
                  {r.from !== undefined && r.to !== undefined ? ` (${fmt(tf.terms.range, { from: formatYear(r.from, 'year', false, 0, tf), to: formatYear(r.to, 'year', false, 0, tf) })})` : ''}
                  {r.note ? <span lang={lang}>. {r.note}</span> : ''}
                </p>
                <GradeBadge grade={r.grade} t={t.labels} />
                <ul className="dating__sources">
                  {r.sources.map((s, j) => (
                    <li key={j}>{src(s)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {family && firstTelling && !familyIsEmpty(family) ? <FamilyPanel g={g} e={e} family={family} primary={firstTelling} i18n={i18n} /> : null}

      <RelationGraph name={e.names.en} groups={groups} node={relationNode} i18n={i18n} lang={lang} />

      {related.length ? (
        <section aria-labelledby="related" data-pagefind-ignore>
          <h2 id="related">{x.related}</h2>
          <p className="muted" style={{ marginTop: 0, maxWidth: 860 }}>{x.relatedNote}</p>
          <ul className="relations">
            {related.map((r) => (
              <li key={r.href}>
                {/* An untranslated name is tagged as English on the link; its date, written in the page's language, is not. */}
                <Link href={r.href} prefetch={false} lang={r.lang}>
                  {r.name} <span lang={r.lang ? LOCALES[locale].htmlLang : undefined}>{r.when}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {debates.length ? (
        <div data-pagefind-ignore>
          <h2>{x.debates}</h2>
          <ul className="relations">
            {debates.map((d) => (
              <li key={d.id}>
                {/* Debates are not translated yet: the title is English in every language. */}
                <Link href={href(debateHref(d))}>
                  <span lang={locale === DEFAULT_LOCALE ? undefined : 'en'}>{d.title}</span> <span>{plural(locale, d.positions.length, d.published ? x.positions : x.positionsDraft)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {paths.length ? (
        <>
          <h2>{x.learningPaths}</h2>
          <ul className="relations">
            {paths.map((lp) => (
              <li key={lp.id}>
                <Link href={href(learnHref(lp))}>
                  <span lang={langAttr(g, lp.id)}>{lp.title}</span> <span>{fmt(x.level, { level: t.labels.readingLevel[lp.level] })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {articles.length ? (
        <>
          <h2>{x.articles}</h2>
          <ul className="relations">
            {articles.map((a) => (
              <li key={a.slug}>
                <Link href={href(`/${a.category}/${a.slug}`)} lang={langAttr(g, `${a.category}/${a.slug}`)}>{a.title}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <section aria-labelledby="sources" data-pagefind-ignore>
        <h2 id="sources">{x.sources}</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          {plural(locale, cited.size, x.sourcesNote)}
        </p>
        <ul className="biblio entity-sources">
          {[...cited.values()].map((source) => (
            <li key={source.id}>
              <SourceCitation source={source} record i18n={i18n} />
              <div className="muted">{t.common.sourceType[source.type]}</div>
            </li>
          ))}
        </ul>
      </section>

      <p className="review-note" style={{ marginTop: 32, maxWidth: 860 }} data-pagefind-ignore>
        {fmt(t.common.reviewNote.status, { status: reviewStatusText(e.review, t.labels.review) })}
        {translationReview ? <> {fmt(t.common.reviewNote.translationStatus, { status: reviewStatusText(translationReview, t.labels.review) })}</> : null}
        {e.wikidata ? (
          <>
            {' '}{t.common.reviewNote.wikidata} <a href={`https://www.wikidata.org/wiki/${e.wikidata}`}>{e.wikidata}</a>.
          </>
        ) : null}{' '}
        <a href={issueUrl(`Correction: ${e.names.en} (${e.id})`, `Entity: ${e.id}\n\nWhat is wrong:\n\nEvidence (with source):\n`)}>{t.common.reviewNote.reportError}</a>
      </p>
    </div>
  );
}
