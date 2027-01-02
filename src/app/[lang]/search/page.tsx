import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import { Suspense } from 'react';
import { preloadModule } from 'react-dom';
import Search from '@/components/Search';
import { SITE_URL } from '@/lib/content/site-url';
import { CATEGORIES } from '@/lib/content/labels';
import { pagefindUrl } from '@/lib/search/pagefind';
import { alternates, metadataI18n, pageI18n, type PageI18n } from '@/i18n/server';
import { rich } from '@/i18n/rich';
import { plural } from '@/i18n/format';
import { getGraph } from '@/lib/content/site';
import { publishedDebates } from '@/lib/content/debates';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/search');
  return {
    title: t.search.metaTitle,
    description: t.search.metaDescription,
    alternates: alt,
    ...socialMetadata({ locale, title: t.search.metaTitle, description: t.search.metaDescription, image: sitePageOg(locale, 'search'), canonical: alt.canonical as string }),
  };
}

/**
 * Shown only when JavaScript is off (hidden by the data-js hook in the root layout): the index runs in the
 * browser, so offer browsing and an external site search instead.
 */
function NoScriptFallback({ i18n }: { i18n: PageI18n }) {
  const { t, href } = i18n;
  const x = t.search.noscript;
  return (
    <div className="search-noscript no-js-only">
      <p>{rich(x.intro, { needsJs: <strong>{x.needsJs}</strong> })}</p>
      <ul>
        <li>
          {rich(x.archive, {
            link: (
              <Link href={href('/archive')} prefetch={false}>
                {x.archiveLink}
              </Link>
            ),
          })}
        </li>
        <li>
          {rich(x.bibliography, {
            link: (
              <Link href={href('/sources')} prefetch={false}>
                {x.bibliographyLink}
              </Link>
            ),
          })}
        </li>
        <li>
          {rich(x.categories, {
            list: CATEGORIES.map((c, i) => (
              <span key={c}>
                {i ? ', ' : ''}
                <Link href={href(`/${c}`)} prefetch={false}>{t.labels.category[c]}</Link>
              </span>
            )),
          })}
        </li>
      </ul>
      <form action="https://duckduckgo.com/" method="get" className="search-form__row">
        <input type="hidden" name="sites" value={new URL(SITE_URL).hostname} />
        <label htmlFor="search-external" className="visually-hidden">
          {x.external}
        </label>
        <input id="search-external" name="q" type="search" className="search-form__input" placeholder={x.external} />
        <button type="submit" className="btn">
          {x.externalSubmit}
        </button>
      </form>
    </div>
  );
}

export default async function SearchPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { t, locale } = i18n;
  // Every page scripts/build-search.ts indexes, which is what the loaded search page reports as its record count.
  const g = getGraph(locale);
  const indexed = g.entities.size + g.articles.length + g.sources.size + g.learningPaths.length + publishedDebates(g.debates).length;
  // Fetch the Pagefind runtime while the page's own scripts load, instead of after hydration.
  preloadModule(pagefindUrl(locale), { as: 'script' });
  // Only the labels the filters and results show reach the browser, not the whole labels namespace.
  const { kind, category, grade, gradeTitle, lens } = t.labels;
  return (
    <div className="main-content">
      <p className="eyebrow">{t.search.eyebrow}</p>
      <h1>{t.search.title}</h1>
      <NoScriptFallback i18n={i18n} />
      {/*
        The fallback already says what the loaded page will say when nothing is searched for yet: how many records the
        index holds and what to do. The count is known at build time. Painting that sentence with the page, at the size
        it will have, keeps it from arriving seconds later as the largest text on a phone (in Hindi it is larger than
        the notice above it), which is what Largest Contentful Paint would then report.
      */}
      <Suspense
        fallback={
          <div className="search-loading js-only">
            <p className="muted">{t.search.loading}</p>
            <p className="search-status">{plural(locale, indexed, t.search.ui.status.indexed)}</p>
          </div>
        }
      >
        <Search t={t.search.ui} labels={{ kind, category, grade, gradeTitle, lens }} />
      </Suspense>
    </div>
  );
}
