import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { learningOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import EntityNames from '@/components/EntityNames';
import GradeBadge from '@/components/GradeBadge';
import SourceCitation from '@/components/SourceCitation';
import TranslationNotice from '@/components/TranslationNotice';
import { PrintButton } from '@/components/learn/Progress';
import { SITE_URL, getGraph } from '@/lib/content/site';
import { learnHref, resolveSteps, summaryAtLevel } from '@/lib/content/learning';
import { datingSummary, primaryDating, summarizeDatings } from '@/lib/content/lens';
import { toKcItem } from '@/lib/content/kaalchakra';
import { citationId, reviewStatusText, type CitationRef } from '@/lib/content/schema';
import { articleRef, langAttr } from '@/lib/content/translations';
import { fmt } from '@/i18n/format';
import { type Locale } from '@/i18n/locales';
import { metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; slug: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return getGraph().learningPaths.map((p) => ({ slug: p.slug }));
}

function find(locale: Locale, slug: string) {
  return getGraph(locale).learningPaths.find((p) => p.slug === slug);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const { locale, t } = await metadataI18n(params);
  const p = find(locale, slug);
  if (!p) return {};
  // A printable pack is kept out of the index (noindex, follow), so it names no canonical URL and no hreflang
  // alternates: those would point search engines at pages they must not index (scripts/seo-verify.ts and
  // scripts/seo-audit.ts fail the build on either). Links to it are nofollow (linkRel).
  return {
    title: fmt(t.learn.print.metaTitle, { title: p.title }),
    description: p.summary,
    robots: { index: false, follow: true },
    ...socialMetadata({ locale, title: fmt(t.learn.print.metaTitle, { title: p.title }), description: p.summary, image: learningOg(getGraph, locale, p) }),
  };
}

const LETTERS = 'ABCDE';

export default async function PrintPackPage({ params }: { params: Params }) {
  const { slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const x = t.learn.print;
  const path = t.learn.path;
  const p = find(locale, slug);
  if (!p) notFound();
  const g = getGraph(locale);
  // Text of this path that is still English on a page in another language is tagged as English.
  const lang = langAttr(g, p.id);
  const translationReview = g.translationReview(p.id);
  const steps = resolveSteps(g, p);

  // Every source the pack cites, in first-use order, for the reference list. Locators belong to each
  // citation, so the list itself carries none.
  const cited = new Set<string>();
  const note = (ref: CitationRef) => cited.add(citationId(ref));
  for (const s of steps) if (s.kind === 'entity' && s.entity.claims[0]) note(s.entity.claims[0].sources[0]);
  for (const q of p.quiz) q.sources.forEach(note);
  const cite = (ref: CitationRef) => {
    const src = g.sources.get(citationId(ref));
    return src ? <SourceCitation source={src} locator={typeof ref === 'string' ? undefined : ref.locator} i18n={i18n} /> : citationId(ref);
  };

  return (
    <div className="main-content print-pack">
      <div className="print-toolbar no-print">
        <PrintButton t={t.learn.progress} />
        <Link href={href(learnHref(p))}>{x.back}</Link>
        <span className="muted" style={{ fontSize: '0.9rem' }}>
          {x.answerKeyNote}
        </span>
      </div>
      <TranslationNotice state={g.state(p.id)} path={`${learnHref(p)}/print`} i18n={i18n} />

      <p className="eyebrow">{x.eyebrow}</p>
      <h1 lang={lang}>{p.title}</h1>
      <p className="path-meta">
        <span className="level-badge">{fmt(path.level, { level: t.labels.readingLevel[p.level] })}</span>
        <span lang={lang}>{p.audience}</span>
      </p>
      <p className="lede" style={{ marginTop: 0 }} lang={lang}>
        {p.summary}
      </p>
      <h2>{x.goals}</h2>
      <ul className="goals" lang={lang}>
        {p.goals.map((goal, i) => (
          <li key={i}>{goal}</li>
        ))}
      </ul>

      <h2>{path.steps}</h2>
      {steps.map((s, i) => {
        if (s.kind === 'article') {
          const articleLang = langAttr(g, articleRef(s.article));
          return (
            <section key={i} className="print-card">
              <h3>
                {i + 1}. <span lang={s.step.title ? lang : articleLang}>{s.title}</span>
              </h3>
              <p className="muted">
                {path.articleLabel} <span lang={articleLang}>{s.article.title}</span>
                {t.learn.index.sentenceBreak}
                {summarizeDatings(s.article.datings, tf)}
              </p>
              <p lang={lang}>
                <strong>{s.step.note}</strong>
              </p>
              <p lang={articleLang}>{s.article.summary}</p>
              <p className="muted">
                {SITE_URL}
                {href(s.href)}
              </p>
            </section>
          );
        }
        const e = s.entity;
        const entityLang = langAttr(g, e.id);
        const item = toKcItem(e);
        const d = primaryDating(e.datings);
        const claim = e.claims[0];
        return (
          <section key={i} className="print-card">
            <h3>
              {i + 1}. <span lang={s.step.title ? lang : entityLang}>{s.title}</span>
            </h3>
            {s.title !== e.names.en ? <p className="muted" lang={entityLang}>{e.names.en}</p> : null}
            <EntityNames native={item.native} iast={item.iast} nativeLang={item.nativeLang} iastLang={item.iastLang} />
            <p>
              {datingSummary(d.range, d.method, tf)} <GradeBadge grade={d.grade} t={t.labels} />
            </p>
            <p lang={lang}>
              <strong>{s.step.note}</strong>
            </p>
            <p lang={entityLang}>{summaryAtLevel(e, p.level)}</p>
            {claim ? (
              <p>
                <strong>{path.howDoWeKnow}</strong> <span lang={entityLang}>{claim.text}</span> <GradeBadge grade={claim.grade} showLabel={false} t={t.labels} />
              </p>
            ) : null}
          </section>
        );
      })}

      {p.quiz.length ? (
        <>
          <h2>{path.quiz}</h2>
          <p>{x.quizInstructions}</p>
          <ol className="print-quiz" lang={lang}>
            {p.quiz.map((q) => (
              <li key={q.id}>
                <p style={{ margin: '0 0 4px', fontWeight: 600 }}>{q.question}</p>
                <ol>
                  {q.choices.map((c, j) => (
                    <li key={j}>{c.text}</li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>

          <section className="print-break" aria-labelledby="answer-key">
            <h2 id="answer-key">{x.answerKey}</h2>
            <ol className="answer-key">
              {p.quiz.map((q) => {
                const j = q.choices.findIndex((c) => c.correct);
                return (
                  <li key={q.id}>
                    <p>
                      <strong>
                        {LETTERS[j]}. <span lang={lang}>{q.choices[j].text}</span>
                      </strong>
                    </p>
                    <p lang={lang}>{q.choices[j].explanation}</p>
                    <p className="muted">
                      {path.sourceLabel}{' '}
                      {q.sources.map((ref, k) => (
                        <span key={k}>
                          {k ? '; ' : ''}
                          {cite(ref)}
                        </span>
                      ))}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      ) : null}

      <section aria-labelledby="pack-sources">
        <h2 id="pack-sources">{x.sources}</h2>
        <ol className="references">
          {[...cited].map((id) => {
            const src = g.sources.get(id);
            return <li key={id}>{src ? <SourceCitation source={src} i18n={i18n} /> : id}</li>;
          })}
        </ol>
      </section>

      <p className="review-note" style={{ marginTop: 24 }}>
        {fmt(x.footer, { audience: t.labels.readingLevelAudience[p.level], url: `${SITE_URL}${href(learnHref(p))}` })}{' '}
        {fmt(t.common.reviewNote.status, { status: reviewStatusText(p.review, t.labels.review) })}
        {translationReview ? <> {fmt(t.common.reviewNote.translationStatus, { status: reviewStatusText(translationReview, t.labels.review) })}</> : null}
      </p>
    </div>
  );
}
