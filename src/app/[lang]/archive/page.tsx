import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import EntityNames from '@/components/EntityNames';
import { listedTypes } from '@/components/TypeListing';
import { getGraph, getIndex } from '@/lib/content/site';
import { KINDS } from '@/lib/content/labels';
import { typeListingHref } from '@/lib/content/listing';
import { datingSummary, primaryAnchor, primaryDating } from '@/lib/content/lens';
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

export default async function ArchivePage({ params }: { params: Params }) {
  const { locale, t, tf, href } = await pageI18n(params);
  const a = t.archive;
  const g = getGraph(locale);
  const items = getIndex(locale);
  return (
    <div className="main-content">
      <p className="eyebrow">{a.eyebrow}</p>
      <h1>{a.title}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {fmt(a.lede, { count: items.length })}
      </p>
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
          {KINDS.filter((k) => items.some((i) => i.kind === k)).map((k) => (
            <a key={k} href={`#${k}`}>
              {fmt(a.kindCount, { kind: t.labels.kind[k], count: items.filter((i) => i.kind === k).length })}
            </a>
          ))}
        </div>
      </nav>
      {KINDS.map((k) => {
        const list = items.filter((i) => i.kind === k).sort((x, y) => (primaryAnchor(x, 'both') ?? 0) - (primaryAnchor(y, 'both') ?? 0));
        if (!list.length) return null;
        return (
          <section key={k} id={k} aria-labelledby={`h-${k}`}>
            <h2 id={`h-${k}`}>{t.labels.kind[k]}</h2>
            <div className="category-grid">
              {list.map((i) => {
                const d = primaryDating(i.datings);
                // An entry without a translation shows its English name and summary, tagged as English.
                const lang = langAttr(g, i.id);
                return (
                  <Link key={i.id} href={i.href} prefetch={false} className="card">
                    <h3 lang={lang}>{i.name}</h3>
                    <EntityNames native={i.native} iast={i.iast} nativeLang={i.nativeLang} iastLang={i.iastLang} className="card__names" />
                    {/* Adult summary only: teen and kids versions on all cards would double this page's weight. Entity pages switch level. */}
                    <p lang={lang}>{i.summary.length > 140 ? `${i.summary.slice(0, 137).replace(/\s+\S*$/, '')}...` : i.summary}</p>
                    <p className="card__meta">{datingSummary(d, d.method, tf)}</p>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
