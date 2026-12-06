import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { categoryOg } from '@/lib/seo/og';
import { ATOM_TYPE, feedPath, feedTitle, hasCategoryFeed } from '@/lib/agents/feed';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import JsonLd from '@/components/JsonLd';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { CATEGORIES } from '@/lib/content/schema';
import { fmt } from '@/i18n/format';
import { getGraph } from '@/lib/content/site';
import { primaryDating, summarizeDatings } from '@/lib/content/lens';
import { articleRef, langAttr } from '@/lib/content/translations';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; category: string }>;

type Cat = (typeof CATEGORIES)[number];

export const dynamicParams = false;

export function generateStaticParams() {
  return CATEGORIES.map((category) => ({ category }));
}

function isCategory(category: string): category is Cat {
  return (CATEGORIES as readonly string[]).includes(category);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { category } = await params;
  const { locale, t } = await metadataI18n(params);
  if (!isCategory(category)) return {};
  const title = fmt(t.article.categoryMetaTitle, { category: t.labels.category[category] });
  const description = t.common.categoryDescription[category];
  const alt = alternates(locale, `/${category}`);
  // The category's own Atom feed, where it has articles in this language (the site-wide feed is linked from every page).
  const feed = hasCategoryFeed(getGraph(), locale, category) ? { types: { [ATOM_TYPE]: [{ url: feedPath(locale, category), title: feedTitle(locale, category) }] } } : {};
  return { title, description, alternates: { ...alt, ...feed }, ...socialMetadata({ locale, title, description, image: categoryOg(locale, category), canonical: alt.canonical as string }) };
}

export default async function CategoryPage({ params }: { params: Params }) {
  const { category } = await params;
  const { locale, t, tf, href } = await pageI18n(params);
  if (!isCategory(category)) notFound();
  const g = getGraph(locale);
  const articles = g.articles
    .filter((a) => a.category === category)
    .sort((a, b) => primaryDating(a.datings).range.earliest - primaryDating(b.datings).range.earliest);
  return (
    <div className="main-content">
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: t.labels.category[category], path: `/${category}` }])} />
      <p className="eyebrow">{t.article.eyebrow}</p>
      <h1>{t.labels.category[category]}</h1>
      <p className="lede" style={{ marginTop: 0 }}>{t.common.categoryDescription[category]}</p>
      {articles.length === 0 ? (
        <p className="empty">{t.article.empty}</p>
      ) : (
        <div className="category-grid" style={{ marginTop: 24 }}>
          {articles.map((a) => (
            <Link key={a.slug} href={href(`/${category}/${a.slug}`)} className="card">
              <h2 lang={langAttr(g, articleRef(a))}>{a.title}</h2>
              <p lang={langAttr(g, articleRef(a))}>{a.summary}</p>
              <p className="card__meta">{summarizeDatings(a.datings, tf)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
