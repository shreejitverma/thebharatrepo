import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import GradeBadge from '@/components/GradeBadge';
import { getGraph } from '@/lib/content/site';
import { debateHref, debatePlacement, debatesPreview, placementLabel, publishedDebates, visibleDebates } from '@/lib/content/debates';
import { plural } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/debates');
  // An empty index is not worth a search result; it is indexed once the owner approves the first debate.
  // Drafts listed by a preview build do not count: a preview of drafts alone stays noindex.
  const indexable = publishedDebates(getGraph().debates).length > 0;
  return {
    title: t.debates.metaTitle,
    description: t.debates.metaDescription,
    // The index is interface text in every language; the debates it lists are English (see the debate page).
    // While it is noindex it names no hreflang alternate: each would point at a noindex page.
    alternates: indexable ? alt : { canonical: alt.canonical },
    ...socialMetadata({ locale, title: t.debates.metaTitle, description: t.debates.metaDescription, image: sitePageOg(locale, 'debates'), canonical: alt.canonical as string }),
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

export default async function DebatesPage({ params }: { params: Params }) {
  const { locale, t, tf, href } = await pageI18n(params);
  const x = t.debates;
  const g = getGraph(locale);
  const debates = visibleDebates(g.debates);
  const preview = debatesPreview();
  // Debates are not translated yet (each needs the owner's approval): their text is English in every language.
  const contentLang = locale === DEFAULT_LOCALE ? undefined : 'en';
  return (
    <div className="main-content">
      <p className="eyebrow">{x.eyebrow}</p>
      <h1>{x.title}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {x.lede}
      </p>
      <p className="section-note">
        {x.approvalNote} <Link href={href('/methodology')} prefetch={false}>{x.howGraded}</Link>
      </p>
      {preview ? (
        <p className="unpublished-banner" role="note">
          <strong>{x.previewTitle}</strong> {x.previewText}
        </p>
      ) : null}
      {debates.length === 0 ? (
        <p className="empty">{x.empty}</p>
      ) : (
        <section aria-labelledby="debate-list">
          {/* Keeps the heading outline h1, h2, h3 for the cards' titles. */}
          <h2 id="debate-list" className="visually-hidden">
            {x.allDebates}
          </h2>
          <div className="category-grid" style={{ marginTop: 16 }}>
            {debates.map((d) => {
              const r = debatePlacement(g, d);
              const forms = r ? (d.published ? x.card.positionsPlaced : x.card.positionsPlacedDraft) : d.published ? x.card.positions : x.card.positionsDraft;
              return (
                <Link key={d.id} href={href(debateHref(d))} className="card">
                  <h3 lang={contentLang}>{d.title}</h3>
                  <p lang={contentLang}>{d.question}</p>
                  <p className="card__meta">{plural(locale, d.positions.length, forms, r ? { placement: placementLabel(r, tf) } : {})}</p>
                  <p className="card__meta" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {d.positions.map((p) => (
                      <GradeBadge key={p.id} grade={p.grade} showLabel={false} t={t.labels} />
                    ))}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
