import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import EntityNames from '@/components/EntityNames';
import IndexSearch from '@/components/IndexSearch';
import { listedTypes } from '@/components/TypeListing';
import { getGraph, getIndex } from '@/lib/content/site';
import { KINDS } from '@/lib/content/labels';
import { inTimeOrder, kindListingHref, representatives, shorten, typeListingHref } from '@/lib/content/listing';
import { datingSummary, primaryDating } from '@/lib/content/lens';
import { langAttr } from '@/lib/content/translations';
import { fmt } from '@/i18n/format';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/archive');
  return {
    title: t.archive.metaTitle,
    description: t.archive.metaDescription,
    alternates: alt,
    ...socialMetadata({ locale, title: t.archive.metaTitle, description: t.archive.metaDescription, image: sitePageOg(locale, 'archive'), canonical: alt.canonical as string }),
  };
}

/** Entries shown under each kind: one row of cards on a wide screen. */
const ENTRIES_PER_KIND = 4;

/**
 * The way into the archive: a search box, every list of it, and a few entries of each kind. The full lists are
 * /archive/<type> (A to Z) and /archive/by-kind/<kind> (in time order). Each kind's section keeps the kind as its id:
 * /archive#<kind> is how the site linked a kind before the lists had addresses.
 */
export default async function ArchivePage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const a = t.archive;
  const g = getGraph(locale);
  const items = getIndex(locale);
  const kinds = KINDS.map((kind) => ({ kind, entries: inTimeOrder(items, kind) })).filter((k) => k.entries.length);
  /** How much of the archive an entry touches: its relations both ways and the articles about it. */
  const connections = ({ id }: { id: string }) => (g.entities.get(id)?.relations.length ?? 0) + (g.inbound.get(id)?.length ?? 0) + (g.articlesByEntity.get(id)?.length ?? 0);
  return (
    <div className="main-content">
      <p className="eyebrow">{a.eyebrow}</p>
      <h1>{a.title}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {fmt(a.lede, { count: items.length })}
      </p>
      <IndexSearch index="archive" i18n={i18n} />
      {/* Two ways in, each named on the page: every type's A to Z listing, and the kinds this page is grouped by. */}
      <nav className="archive-ways" aria-labelledby="archive-types">
        <p id="archive-types" className="archive-ways__label">{a.byType}</p>
        <ul className="tag-list">
          {listedTypes().map((type) => (
            <li key={type}>
              <Link href={href(typeListingHref(type))} prefetch={false}>
                {fmt(a.kindCount, { kind: a.types[type], count: items.filter((i) => i.type === type).length })}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <nav className="archive-ways" aria-labelledby="archive-kinds">
        <p id="archive-kinds" className="archive-ways__label">{a.kinds}</p>
        <div className="tag-list">
          {kinds.map(({ kind, entries }) => (
            <a key={kind} href={`#${kind}`}>
              {fmt(a.kindCount, { kind: t.labels.kind[kind], count: entries.length })}
            </a>
          ))}
        </div>
      </nav>
      {kinds.map(({ kind, entries }) => (
        <section key={kind} id={kind} className="index-group" aria-labelledby={`h-${kind}`}>
          <h2 id={`h-${kind}`}>{fmt(a.kindCount, { kind: t.labels.kind[kind], count: entries.length })}</h2>
          <div className="category-grid">
            {representatives(entries, connections, ENTRIES_PER_KIND).map((i) => {
              const d = primaryDating(i.datings);
              // An entry without a translation shows its English name and summary, tagged as English.
              const lang = langAttr(g, i.id);
              return (
                <Link key={i.id} href={i.href} prefetch={false} className="card">
                  <h3 lang={lang}>{i.name}</h3>
                  <EntityNames native={i.native} iast={i.iast} nativeLang={i.nativeLang} iastLang={i.iastLang} className="card__names" />
                  {/* Adult summary only: teen and kids versions on all cards would double this page's weight. Entity pages switch level. */}
                  <p lang={lang}>{shorten(i.summary, 140)}</p>
                  <p className="card__meta">{datingSummary(d, d.method, tf)}</p>
                </Link>
              );
            })}
          </div>
          <p className="index-group__all">
            <Link href={href(kindListingHref(kind))} prefetch={false}>{fmt(a.kindAll, { kind: t.labels.kind[kind], count: entries.length })}</Link>
          </p>
        </section>
      ))}
    </div>
  );
}
