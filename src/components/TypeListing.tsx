import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import Pager, { joinRange } from '@/components/Pager';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { ENTITY_TYPES, type EntityType } from '@/lib/content/labels';
import { datingSummary, primaryDating } from '@/lib/content/lens';
import { byLetter, filingPrefix, isEntityType, typeListing, typeListingHref } from '@/lib/content/listing';
import { getGraph, getIndex } from '@/lib/content/site';
import { langAttr } from '@/lib/content/translations';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import { fmt, plural } from '@/i18n/format';
import { LOCALES, type Locale } from '@/i18n/locales';
import { alternates, i18n, type PageI18n } from '@/i18n/server';

/** One type's listing in a language: its pages, A to Z by the names that language shows. */
function listing(locale: Locale, type: EntityType) {
  return typeListing(getIndex(locale), type, LOCALES[locale].htmlLang);
}

/** The record types that have records, in the archive's type order. */
export function listedTypes(): EntityType[] {
  return ENTITY_TYPES.filter((type) => getIndex().some((i) => i.type === type));
}

/** Pages a type's listing has. The same in every language: each lists every record, translated or not. */
export function listingPageCount(type: EntityType): number {
  return listing('en', type).length;
}

/** The type and page a listing route was asked for, or null when there is no such page. */
export function resolveListing(type: string, n?: string): { type: EntityType; page: number } | null {
  if (!isEntityType(type)) return null;
  const page = n === undefined ? 1 : /^[1-9]\d*$/.test(n) ? Number(n) : NaN;
  // Page 1 lives at the type's own address only, never at /page/1 as well.
  if (!Number.isInteger(page) || (n !== undefined && page < 2) || page > listingPageCount(type)) return null;
  return { type, page };
}

export function listingMetadata(locale: Locale, type: EntityType, page: number): Metadata {
  const { t } = i18n(locale);
  const x = t.archive.listing;
  const label = t.archive.types[type];
  const pages = listingPageCount(type);
  const count = getIndex().filter((i) => i.type === type).length;
  const title = page === 1 ? fmt(x.metaTitle, { type: label }) : fmt(x.metaTitlePage, { type: label, page, pages });
  const description = plural(locale, count, x.metaDescription, { type: label }) + (pages > 1 ? ` ${fmt(x.pageOf, { page, pages })}` : '');
  const alt = alternates(locale, typeListingHref(type, page));
  return {
    title,
    description,
    alternates: alt,
    ...socialMetadata({ locale, title, description, image: sitePageOg(locale, 'archive'), canonical: alt.canonical as string }),
  };
}

/**
 * One page of a record type's A to Z listing (src/lib/content/listing.ts): plain links to the records, grouped under
 * their filing letters, with the other types and every page of this type linked above and below.
 */
export default function TypeListing({ type, page, i18n: i }: { type: EntityType; page: number; i18n: PageI18n }) {
  const { locale, t, tf, href } = i;
  const a = t.archive;
  const x = a.listing;
  const pages = listing(locale, type);
  const current = pages[page - 1];
  if (!current) notFound();
  const g = getGraph(locale);
  const index = getIndex(locale);
  const count = pages.reduce((n, p) => n + p.entries.length, 0);
  const label = a.types[type];
  const pager = (
    <Pager
      page={page}
      pageHref={(n) => typeListingHref(type, n)}
      ranges={pages.map(({ entries }) => {
        const [first, last] = [entries[0].name, entries[entries.length - 1].name];
        return { range: joinRange(filingPrefix(first), filingPrefix(last)), first, last };
      })}
      i18n={i}
    />
  );
  const crumbs = [
    { name: t.common.nav.archive, path: '/archive' },
    { name: label, path: typeListingHref(type) },
    ...(page > 1 ? [{ name: fmt(x.pageOf, { page, pages: pages.length }).replace(/[.।]$/, ''), path: typeListingHref(type, page) }] : []),
  ];
  return (
    <div className="main-content">
      <JsonLd data={breadcrumbJsonLd(locale, crumbs)} />
      <nav className="breadcrumbs" aria-label={t.entity.breadcrumb}>
        <Link href={href('/archive')} prefetch={false}>{t.common.nav.archive}</Link>
        {page > 1 ? (
          <>
            {' / '}
            <Link href={href(typeListingHref(type))} prefetch={false}>{label}</Link>
          </>
        ) : null}
      </nav>
      <p className="eyebrow">{a.eyebrow}</p>
      <h1>{fmt(x.title, { type: label })}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {plural(locale, count, x.lede)}
        {pages.length > 1 ? ` ${fmt(x.pageOf, { page, pages: pages.length })}` : ''}
      </p>
      <nav className="tag-list" aria-label={x.allTypes} style={{ margin: '16px 0 8px' }}>
        {listedTypes().map((other) => {
          const text = fmt(a.kindCount, { kind: a.types[other], count: index.filter((e) => e.type === other).length });
          return other === type ? (
            <span key={other} className="tag-list__current" aria-current="page">{text}</span>
          ) : (
            <Link key={other} href={href(typeListingHref(other))} prefetch={false}>{text}</Link>
          );
        })}
      </nav>
      {pager}
      {byLetter(current.entries).map((group, n) => (
        <section key={`${group.letter}-${n}`} className="az-group" aria-labelledby={`az-${n}`}>
          <h2 id={`az-${n}`} className="az-group__letter">{group.letter}</h2>
          <ul className="az-list">
            {group.entries.map((e) => {
              const d = primaryDating(e.datings);
              return (
                <li key={e.id}>
                  <Link href={e.href} prefetch={false} lang={langAttr(g, e.id)}>{e.name}</Link>
                  <span className="az-list__when">{datingSummary(d, d.method, tf)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {pager}
    </div>
  );
}
