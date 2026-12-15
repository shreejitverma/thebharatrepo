import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import { ProgressSummary } from '@/components/learn/Progress';
import { getGraph } from '@/lib/content/site';
import { learnHref, pathPlacement } from '@/lib/content/learning';
import { placementLabel } from '@/lib/content/debates';
import { langAttr } from '@/lib/content/translations';
import { fmt, plural } from '@/i18n/format';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/learn');
  return {
    title: t.learn.index.metaTitle,
    description: t.learn.index.metaDescription,
    alternates: alt,
    ...socialMetadata({ locale, title: t.learn.index.metaTitle, description: t.learn.index.metaDescription, image: sitePageOg(locale, 'learn'), canonical: alt.canonical as string }),
  };
}

export default async function LearnPage({ params }: { params: Params }) {
  const { locale, t, tf, href } = await pageI18n(params);
  const x = t.learn.index;
  const g = getGraph(locale);
  const paths = g.learningPaths;
  return (
    <div className="main-content">
      <p className="eyebrow">{x.eyebrow}</p>
      <h1>{x.title}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {x.lede}
      </p>
      <p className="section-note">{x.privacy}</p>
      {paths.length === 0 ? (
        <p className="empty">{x.empty}</p>
      ) : (
        <section aria-labelledby="paths">
          {/* Keeps the heading outline h1, h2, h3 for the cards' titles. */}
          <h2 id="paths" className="visually-hidden">
            {x.allPaths}
          </h2>
          <div className="category-grid" style={{ marginTop: 16 }}>
            {paths.map((p) => {
              const r = pathPlacement(g, p);
              const steps = p.steps.map((s) => (s.entity ?? s.article)!);
              // A path without a translation shows its English title and summary, tagged as English.
              const lang = langAttr(g, p.id);
              return (
                <Link key={p.id} href={href(learnHref(p))} className="card">
                  <p style={{ marginBottom: 8 }}>
                    <span className="level-badge">{t.labels.readingLevel[p.level]}</span>
                  </p>
                  <h3 lang={lang}>{p.title}</h3>
                  <p lang={lang}>{p.summary.length > 160 ? `${p.summary.slice(0, 157).replace(/\s+\S*$/, '')}...` : p.summary}</p>
                  <p className="card__meta">
                    {fmt(x.cardAudience, { audience: t.labels.readingLevelAudience[p.level] })} <ProgressSummary pathId={p.id} steps={steps} t={t.learn.progress} />
                    {p.quiz.length ? `, ${plural(locale, p.quiz.length, t.learn.path.quizLength)}` : ''}
                    {r ? (
                      <>
                        {x.sentenceBreak}
                        <span className="nowrap">{placementLabel(r, tf)}</span>
                      </>
                    ) : null}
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
