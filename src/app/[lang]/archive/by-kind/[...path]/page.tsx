import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import Pager, { joinRange } from '@/components/Pager';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { KINDS, type Kind } from '@/lib/content/labels';
import { datingSummary, primaryDating } from '@/lib/content/lens';
import { LISTING_PAGE_SIZE, TRADITION_ERA, byEra, inTimeOrder, isKind, kindListingHref, listPaths, paginate, parseListPath } from '@/lib/content/listing';
import { getGraph, getIndex } from '@/lib/content/site';
import { langAttr } from '@/lib/content/translations';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import { fmt, plural } from '@/i18n/format';
import type { Locale } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

/** Every record of one kind in time order (src/lib/content/listing.ts); the [lang] layout multiplies these by every language. */
type Params = Promise<{ lang: string; path: string[] }>;

export const dynamicParams = false;

const listing = (locale: Locale, kind: Kind) => paginate(inTimeOrder(getIndex(locale), kind), LISTING_PAGE_SIZE);

export function generateStaticParams() {
  return KINDS.flatMap((kind) => listPaths(kind, listing('en', kind).length)).map((path) => ({ path }));
}

function resolve(path: readonly string[]): { kind: Kind; page: number } | null {
  const at = parseListPath(path);
  return at && isKind(at.group) && at.page <= listing('en', at.group).length ? { kind: at.group, page: at.page } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const at = resolve((await params).path);
  if (!at) return {};
  const { kind: id, page } = at;
  const x = t.archive.byKind;
  const kind = t.labels.kind[id];
  const pages = listing(locale, id);
  const title = page === 1 ? fmt(x.metaTitle, { kind }) : fmt(x.metaTitlePage, { kind, page, pages: pages.length });
  const description = plural(locale, pages.flat().length, x.metaDescription, { kind }) + (pages.length > 1 ? ` ${fmt(t.archive.listing.pageOf, { page, pages: pages.length })}` : '');
  const alt = alternates(locale, kindListingHref(id, page));
  return { title, description, alternates: alt, ...socialMetadata({ locale, title, description, image: sitePageOg(locale, 'archive'), canonical: alt.canonical as string }) };
}

export default async function KindListingPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const at = resolve((await params).path);
  if (!at) notFound();
  const { kind, page } = at;
  const a = t.archive;
  const g = getGraph(locale);
  const pages = listing(locale, kind);
  const label = t.labels.kind[kind];
  const pageOf = fmt(a.listing.pageOf, { page, pages: pages.length });
  const when = (e: ReturnType<typeof getIndex>[number]) => {
    const d = primaryDating(e.datings);
    return datingSummary(d, d.method, tf);
  };
  const eras = byEra(pages.flat()).map((group) => ({ ...group, startsOn: pages.findIndex((entries) => entries.includes(group.entries[0])) + 1 }));
  const eraName = (era: string) => (era === TRADITION_ERA ? a.byKind.tradition : t.pages.methodology.eras[era as keyof typeof t.pages.methodology.eras]);
  const pager = (
    <Pager
      page={page}
      pageHref={(n) => kindListingHref(kind, n)}
      ranges={pages.map((entries, i) => {
        // By position: neighbouring pages often begin and end at one traditional date. The dates are in the link's title.
        const from = pages.slice(0, i).flat().length;
        return { range: joinRange(String(from + 1), String(from + entries.length)), first: when(entries[0]), last: when(entries[entries.length - 1]) };
      })}
      i18n={i18n}
    />
  );
  return (
    <div className="main-content">
      <JsonLd
        data={breadcrumbJsonLd(locale, [
          { name: t.common.nav.archive, path: '/archive' },
          { name: label, path: kindListingHref(kind) },
          ...(page > 1 ? [{ name: pageOf.replace(/[.।]$/, ''), path: kindListingHref(kind, page) }] : []),
        ])}
      />
      <nav className="breadcrumbs" aria-label={t.entity.breadcrumb}>
        <Link href={href('/archive')} prefetch={false}>{t.common.nav.archive}</Link>
        {page > 1 ? (
          <>
            {' / '}
            <Link href={href(kindListingHref(kind))} prefetch={false}>{label}</Link>
          </>
        ) : null}
      </nav>
      <p className="eyebrow">{a.eyebrow}</p>
      <h1>{fmt(a.byKind.title, { kind: label })}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {plural(locale, pages.flat().length, a.byKind.lede)}
        {eras.length > 1 && eras[0].era === TRADITION_ERA ? ` ${a.byKind.traditionFirst}` : ''}
        {pages.length > 1 ? ` ${pageOf}` : ''}
      </p>
      {eras.length > 1 ? (
        <nav className="tag-list" aria-label={a.byKind.eras} style={{ margin: '16px 0 8px' }}>
          {eras.map(({ era, entries, startsOn }) => (
            <Link key={era} href={href(`${kindListingHref(kind, startsOn)}#era-${era}`)} prefetch={false}>{fmt(a.kindCount, { kind: eraName(era), count: entries.length })}</Link>
          ))}
        </nav>
      ) : null}
      {pager}
      {byEra(pages[page - 1]).map(({ era, entries }) => (
        <section key={era} className="az-group" aria-labelledby={`era-${era}`}>
          <h2 id={`era-${era}`} className="az-group__letter">{eraName(era)}</h2>
          <ul className="az-list">
            {entries.map((e) => (
              <li key={e.id}>
                <Link href={e.href} prefetch={false} lang={langAttr(g, e.id)}>{e.name}</Link>
                <span className="az-list__when">{when(e)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {pager}
    </div>
  );
}
