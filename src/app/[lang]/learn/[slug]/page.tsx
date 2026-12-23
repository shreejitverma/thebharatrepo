import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { coreTitle, fitTitle, metaDescription } from '@/lib/seo/text';
import { learningOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import EntityNames from '@/components/EntityNames';
import GradeBadge, { LensTag } from '@/components/GradeBadge';
import KaalchakraStrip from '@/components/KaalchakraStrip';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import SourceCitation from '@/components/SourceCitation';
import TranslationNotice from '@/components/TranslationNotice';
import JsonLd from '@/components/JsonLd';
import { breadcrumbJsonLd, learningJsonLd } from '@/lib/agents/jsonld';
import { markdownAlternate } from '@/lib/agents/pages';
import Quiz, { type QuizQuestionView } from '@/components/learn/Quiz';
import { PathProgress, StepCard } from '@/components/learn/Progress';
import { getGraph, getIndex, issueUrl, translatedLocales } from '@/lib/content/site';
import { placementLabel } from '@/lib/content/debates';
import { citationViews, learnHref, pathPlacement, resolveSteps, summaryAtLevel, type ResolvedStep } from '@/lib/content/learning';
import { primaryDating } from '@/lib/content/lens';
import { toKcItem } from '@/lib/content/kaalchakra';
import { kaalchakraFocusHref, linkRel } from '@/lib/content/hrefs';
import { citationId, isTraditional, reviewStatusText } from '@/lib/content/schema';
import { articleRef, langAttr, type LocalizedGraph } from '@/lib/content/translations';
import { formatRange } from '@/lib/time';
import { yearToUnit } from '@/lib/time/scale';
import { fmt, plural } from '@/i18n/format';
import { type Locale } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n, type PageI18n } from '@/i18n/server';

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
  // A path shown in the English fallback is not a translation: its canonical URL is the English page.
  const translated = translatedLocales(p.id);
  const alt = alternates(locale, learnHref(p), translated);
  // One path is written for several reading levels under one title, so the title names the level.
  const title = fitTitle([fmt(t.learn.path.metaTitle, { title: p.title, level: t.labels.readingLevel[p.level] })], t.common.site.name);
  const description = metaDescription(p.summary);
  return {
    title,
    description,
    alternates: { ...alt, ...markdownAlternate(locale, learnHref(p)) },
    ...socialMetadata({ locale, title: coreTitle(title), description, image: learningOg(getGraph, locale, p), canonical: alt.canonical as string }),
  };
}

/**
 * One step's body. The step's note is the path's text (`pathLang`); an entity's or article's name, summary and
 * claim are that record's own text, tagged with its language.
 */
function StepBody({ s, level, g, i18n, pathLang }: { s: ResolvedStep; level: 'adult' | 'teen' | 'kids'; g: LocalizedGraph; i18n: PageI18n; pathLang?: string }) {
  const { t, tf, href } = i18n;
  const x = t.learn.path;
  if (s.kind === 'article') {
    const d = primaryDating(s.article.datings);
    const lang = langAttr(g, articleRef(s.article));
    return (
      <>
        <h3 lang={s.step.title ? pathLang : lang}>{s.title}</h3>
        <p className="step__when">
          <span>
            {x.articleLabel} <span lang={lang}>{s.article.title}</span>
          </span>
          <span>{formatRange(d.range, tf)}</span>
          <GradeBadge grade={d.grade} t={t.labels} />
          <LensTag lens={isTraditional(d.method) ? 'tradition' : 'scholarship'} t={t.labels} />
        </p>
        <p className="step__note" lang={pathLang}>{s.step.note}</p>
        <p className="step__summary" lang={lang}>{s.article.summary}</p>
        <p style={{ margin: '0 0 8px' }}>
          <Link href={href(s.href)}>{x.readArticle}</Link>
        </p>
      </>
    );
  }
  const e = s.entity;
  const lang = langAttr(g, e.id);
  const item = toKcItem(e);
  const d = primaryDating(e.datings);
  const claim = e.claims[0];
  const src = claim ? g.sources.get(citationId(claim.sources[0])) : undefined;
  const ref = claim?.sources[0];
  return (
    <>
      <h3 lang={s.step.title ? pathLang : lang}>{s.title}</h3>
      {s.title !== e.names.en ? <p className="muted" style={{ margin: '0 0 4px' }} lang={lang}>{e.names.en}</p> : null}
      <EntityNames native={item.native} iast={item.iast} nativeLang={item.nativeLang} iastLang={item.iastLang} />
      <p className="step__when">
        <span>{formatRange(d.range, tf)}</span>
        <GradeBadge grade={d.grade} t={t.labels} />
        <LensTag lens={isTraditional(d.method) ? 'tradition' : 'scholarship'} t={t.labels} />
      </p>
      <p className="step__note" lang={pathLang}>{s.step.note}</p>
      <p className="step__summary" lang={lang}>{summaryAtLevel(e, level)}</p>
      {claim ? (
        <div className="step__evidence">
          <p>
            <strong>{x.howDoWeKnow}</strong> <span lang={lang}>{claim.text}</span>
          </p>
          <GradeBadge grade={claim.grade} t={t.labels} />
          {src && ref ? (
            <p className="step__source">
              {x.sourceLabel} <SourceCitation source={src} locator={typeof ref === 'string' ? undefined : ref.locator} i18n={i18n} />
            </p>
          ) : null}
        </div>
      ) : null}
      <p style={{ margin: '0 0 8px' }}>
        <Link href={href(s.href)} prefetch={false}>{x.openEntry}</Link>
      </p>
    </>
  );
}

export default async function LearningPathPage({ params }: { params: Params }) {
  const { slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const x = t.learn.path;
  const p = find(locale, slug);
  if (!p) notFound();
  const g = getGraph(locale);
  // Text of this path that is still English on a page in another language is tagged as English.
  const lang = langAttr(g, p.id);
  const translationReview = g.translationReview(p.id);
  const steps = resolveSteps(g, p);
  const keys = p.steps.map((s) => (s.entity ?? s.article)!);
  const place = pathPlacement(g, p);
  const u = place ? yearToUnit(place.range.best ?? (place.range.earliest + place.range.latest) / 2) : 0;
  const quiz: QuizQuestionView[] = p.quiz.map((q) => ({
    id: q.id,
    question: q.question,
    choices: q.choices.map((c) => ({ text: c.text, correct: c.correct, explanation: c.explanation })),
    sources: citationViews(g.sources, q.sources),
  }));

  return (
    <div className="main-content" data-pagefind-body>
      <JsonLd data={learningJsonLd(g, p)} />
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: t.common.nav.learn, path: '/learn' }, { name: p.title, path: learnHref(p) }])} />
      <SearchIndexMeta title={p.title} kind="learning-path" when={place ? placementLabel(place, tf) : undefined} filters={{ kind: ['learning-path'] }} />
      <nav className="breadcrumbs" aria-label={x.breadcrumb} data-pagefind-ignore>
        <Link href={href('/learn')}>{t.common.nav.learn}</Link>
      </nav>
      <TranslationNotice state={g.state(p.id)} path={learnHref(p)} i18n={i18n} />
      <p className="eyebrow">{x.eyebrow}</p>
      <h1 lang={lang}>{p.title}</h1>
      <div className="path-meta">
        <span className="level-badge">{fmt(x.level, { level: t.labels.readingLevel[p.level] })}</span>
        <span lang={lang}>{p.audience}</span>
        <span>
          {plural(locale, p.steps.length, t.learn.progress.stepCount)}
          {p.quiz.length ? `, ${plural(locale, p.quiz.length, x.quizLength)}` : ''}
        </span>
      </div>
      <p className="lede" style={{ marginTop: 0 }} lang={lang}>
        {p.summary}
      </p>
      <div className="learn-actions">
        <Link className="btn" href={href(`${learnHref(p)}/print`)} rel={linkRel(`${learnHref(p)}/print`)}>
          {x.printable}
        </Link>
        {p.quiz.length ? (
          <a className="btn" href="#quiz">
            {x.goToQuiz}
          </a>
        ) : null}
      </div>

      <h2>{x.goals}</h2>
      <ul className="goals" lang={lang}>
        {p.goals.map((goal, i) => (
          <li key={i}>{goal}</li>
        ))}
      </ul>

      {place ? (
        <KaalchakraStrip
          items={getIndex(locale)}
          dating={place}
          selfId={null}
          focusHref={kaalchakraFocusHref(u)}
          i18n={i18n}
          lang={(id) => langAttr(g, id)}
        />
      ) : null}

      <h2>{x.steps}</h2>
      <p className="section-note">{fmt(x.stepsNote, { audience: t.labels.readingLevelAudience[p.level].toLowerCase() })}</p>
      <PathProgress pathId={p.id} steps={keys} t={t.learn.progress} />
      <ol className="steps">
        {steps.map((s, i) => (
          <StepCard
            key={keys[i]}
            pathId={p.id}
            step={keys[i]}
            title={s.title}
            titleLang={s.step.title ? lang : langAttr(g, s.kind === 'entity' ? s.entity.id : articleRef(s.article))}
            t={t.learn.progress}
          >
            <StepBody s={s} level={p.level} g={g} i18n={i18n} pathLang={lang} />
          </StepCard>
        ))}
      </ol>

      {quiz.length ? (
        <section aria-labelledby="quiz">
          <h2 id="quiz">{x.quiz}</h2>
          <p className="section-note">{x.quizNote}</p>
          <Quiz questions={quiz} t={t.learn.quiz} lang={lang} />
        </section>
      ) : null}

      <p className="review-note" style={{ marginTop: 32, maxWidth: 860 }}>
        {fmt(t.common.reviewNote.status, { status: reviewStatusText(p.review, t.labels.review) })}
        {translationReview ? <> {fmt(t.common.reviewNote.translationStatus, { status: reviewStatusText(translationReview, t.labels.review) })}</> : null}{' '}
        <a href={issueUrl(`Correction: ${p.title} (${p.id})`, `Learning path: ${p.id}\n\nWhat is wrong:\n\nEvidence (with source):\n`)}>{t.common.reviewNote.reportError}</a>
      </p>
    </div>
  );
}
