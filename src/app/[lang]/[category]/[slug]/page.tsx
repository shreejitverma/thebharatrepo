import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { coreTitle, fitTitle, metaDescription } from '@/lib/seo/text';
import { articleOg } from '@/lib/seo/og';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import SocialShare from '@/components/SocialShare';
import DatingList from '@/components/DatingList';
import KaalchakraStrip from '@/components/KaalchakraStrip';
import ArticleReferences from '@/components/ArticleReferences';
import EvidenceSummary from '@/components/EvidenceSummary';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import JsonLd from '@/components/JsonLd';
import { articleJsonLd, breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { articleHref, markdownAlternate } from '@/lib/agents/pages';
import { getGraph, getIndex, issueUrl, translatedLocales } from '@/lib/content/site';
import { renderArticle } from '@/lib/content/render';
import { relatedArticles } from '@/lib/content/related';
import { articleGradeSummary, toCitationUse } from '@/lib/content/references';
import { entityHref } from '@/lib/content/kaalchakra';
import { kaalchakraFocusHref } from '@/lib/content/hrefs';
import { isTraditional, reviewStatusText } from '@/lib/content/labels';
import { rankDatings, summarizeDatings } from '@/lib/content/lens';
import { yearToUnit } from '@/lib/time/scale';
import { articleRef, langAttr } from '@/lib/content/translations';
import TranslationNotice from '@/components/TranslationNotice';
import { fmt } from '@/i18n/format';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; category: string; slug: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return getGraph().articles.map((a) => ({ category: a.category, slug: a.slug }));
}

function find(locale: Locale, category: string, slug: string) {
  return getGraph(locale).articles.find((a) => a.category === category && a.slug === slug);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { category, slug } = await params;
  const { locale, t, tf } = await metadataI18n(params);
  const a = find(locale, category, slug);
  if (!a) return {};
  // An article shown in the English fallback is not a translation: its canonical URL is the English page.
  const translated = translatedLocales(articleRef(a));
  const alt = alternates(locale, articleHref(a), translated);
  // An article often shares its subject's name with an archive record, so its title also says what it is and when.
  const dating = summarizeDatings(a.datings, tf);
  const title = fitTitle(
    [fmt(t.article.metaTitle, { title: a.title, category: t.labels.category[a.category], dating }), fmt(t.article.metaTitleDated, { title: a.title, dating }), a.title],
    t.common.site.name,
  );
  const description = metaDescription(a.summary);
  return {
    title,
    description,
    alternates: { ...alt, ...markdownAlternate(locale, articleHref(a)) },
    ...socialMetadata({
      locale,
      title: coreTitle(title),
      description,
      image: articleOg(getGraph, locale, a),
      canonical: alt.canonical as string,
      article: { publishedTime: a.date, modifiedTime: a.updated ?? a.date, section: t.labels.category[a.category], tags: a.tags },
    }),
  };
}

export default async function ArticlePage({ params }: { params: Params }) {
  const { category, slug } = await params;
  const i18n = await pageI18n(params);
  const { locale, t, tf, href } = i18n;
  const a = find(locale, category, slug);
  if (!a) notFound();
  const g = getGraph(locale);
  const ref = articleRef(a);
  const lang = langAttr(g, ref);
  const translationReview = g.translationReview(ref);
  const ordered = rankDatings(a.datings, (d) => isTraditional(d.method));
  const primary = ordered[0];
  const { html, references } = await renderArticle(
    a.body,
    g.sources,
    a.datings.flatMap((d) => d.sources.map(toCitationUse)),
    { href, terms: t.components.table },
  );
  const summary = articleGradeSummary(a, g.entities);
  const u = yearToUnit(primary.range.best ?? (primary.range.earliest + primary.range.latest) / 2);
  const focus = kaalchakraFocusHref(u);
  const linked = a.entities.map((id) => g.entities.get(id)).filter((e) => e !== undefined);
  const related = relatedArticles(g, a);

  return (
    <div className="main-content">
      <nav className="breadcrumbs" aria-label={t.article.breadcrumb}>
        <Link href={href(`/${a.category}`)} prefetch={false}>{t.labels.category[a.category]}</Link>
      </nav>
      <TranslationNotice state={g.state(ref)} path={`/${a.category}/${a.slug}`} i18n={i18n} />
      <JsonLd data={articleJsonLd(g, a, articleOg(getGraph, locale, a))} />
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: t.labels.category[a.category], path: `/${a.category}` }, { name: a.title, path: articleHref(a) }])} />
      <article className="article-layout" data-pagefind-body>
        <SearchIndexMeta
          title={a.title}
          kind="article"
          when={summarizeDatings(a.datings, tf)}
          filters={{
            kind: ['article'],
            category: [a.category],
            grade: a.datings.map((d) => d.grade),
            lens: a.datings.map((d) => (isTraditional(d.method) ? 'tradition' : 'scholarship')),
          }}
        />
        <header className="article-header">
          <h1 lang={lang}>{a.title}</h1>
          <p className="lede" style={{ margin: '0 0 16px' }} lang={lang}>{a.summary}</p>
          <EvidenceSummary summary={summary} references={references.length} datingsHref="#when" i18n={i18n} />
          <div data-pagefind-ignore>
            <KaalchakraStrip items={getIndex(locale)} dating={primary} selfId={null} focusHref={focus} i18n={i18n} lang={(id) => langAttr(g, id)} />
          </div>
          <section className="article-datings" aria-labelledby="when">
            <h2 id="when" data-pagefind-ignore>
              {t.article.when}
            </h2>
            {/* Dating labels and notes are frontmatter of the English article and are not translated. */}
            <DatingList datings={ordered} sources={g.sources} i18n={i18n} lang={locale === DEFAULT_LOCALE ? undefined : 'en'} />
          </section>
        </header>
        <div className="article-content" lang={lang} dangerouslySetInnerHTML={{ __html: html }} />
        {linked.length ? (
          <section className="prose-wrap" aria-labelledby="in-archive" data-pagefind-ignore>
            <h2 id="in-archive">{t.article.inArchive}</h2>
            <ul className="relations">
              {linked.map((e) => (
                <li key={e.id}>
                  <Link href={href(entityHref(e.id))} prefetch={false}>
                    <span lang={langAttr(g, e.id)}>{e.names.en}</span>
                    <span>{summarizeDatings(e.datings, tf)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {related.length ? (
          <section className="prose-wrap" aria-labelledby="related-reading" data-pagefind-ignore>
            <h2 id="related-reading">{t.article.relatedReading}</h2>
            <ul className="relations">
              {related.map((r) => (
                <li key={articleRef(r)}>
                  <Link href={href(articleHref(r))}>
                    <span lang={langAttr(g, articleRef(r))}>{r.title}</span>
                    <span>{t.labels.category[r.category]}, {summarizeDatings(r.datings, tf)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <ArticleReferences references={references} i18n={i18n} />
        <p className="review-note prose-wrap" data-pagefind-ignore>
          {fmt(t.common.reviewNote.status, { status: reviewStatusText(a.review, t.labels.review) })}
          {translationReview ? ` ${fmt(t.common.reviewNote.translationStatus, { status: reviewStatusText(translationReview, t.labels.review) })}` : ''}
          {a.updated ? ` ${fmt(t.common.reviewNote.lastUpdated, { date: a.updated })}` : ''}{' '}
          <a href={issueUrl(`Correction: ${a.title}`, `Page: ${href(`/${a.category}/${a.slug}`)}\n\nWhat is wrong:\n\nEvidence (with source):\n`)}>{t.common.reviewNote.reportError}</a>
        </p>
        <div data-pagefind-ignore>
          <SocialShare title={a.title} category={a.category} slug={a.slug} tags={a.tags} i18n={i18n} />
        </div>
      </article>
    </div>
  );
}
