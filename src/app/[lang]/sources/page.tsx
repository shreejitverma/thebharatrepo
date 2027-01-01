import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import BibliographyList from '@/components/BibliographyList';
import IndexSearch from '@/components/IndexSearch';
import { sourceGroupName } from '@/components/SourceListing';
import { SOURCE_FRAGMENT_SCRIPT } from '@/lib/content/fragment-links';
import { citedByCount } from '@/lib/content/references';
import type { Source } from '@/lib/content/schema';
import { getCitationIndex, getGraph } from '@/lib/content/site';
import { sourceGroups, sourceListHref } from '@/lib/content/source-listing';
import { fmt, plural } from '@/i18n/format';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/sources');
  return {
    title: t.sources.index.metaTitle,
    description: t.sources.index.description,
    alternates: alt,
    ...socialMetadata({ locale, title: t.sources.index.metaTitle, description: t.sources.index.description, image: sitePageOg(locale, 'sources'), canonical: alt.canonical as string }),
  };
}

/** Works shown under each type, the most cited first. */
const WORKS_PER_TYPE = 4;

/**
 * The way into the bibliography: a search box, its A to Z, and the most cited works of each type. The full lists are
 * /sources/by-letter/<letter> and /sources/by-type/<type> (src/lib/content/source-listing.ts).
 */
export default async function SourcesPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, href } = i18n;
  const x = t.sources.index;
  const sources = getGraph(locale).sources;
  const cited = getCitationIndex(locale);
  const mostCited = (works: readonly Source[]) => [...works].sort((a, b) => citedByCount(cited.get(b.id)) - citedByCount(cited.get(a.id))).slice(0, WORKS_PER_TYPE);
  const types = sourceGroups(sources.values(), 'by-type');
  return (
    <div className="main-content">
      <script dangerouslySetInnerHTML={{ __html: SOURCE_FRAGMENT_SCRIPT }} />
      <p className="eyebrow">{x.eyebrow}</p>
      <h1>{x.heading}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {plural(locale, sources.size, x.count)} {x.records}
      </p>
      <IndexSearch index="sources" i18n={i18n} />
      <nav className="archive-ways" aria-labelledby="source-letters">
        <p id="source-letters" className="archive-ways__label">{x.letters}</p>
        <ul className="tag-list">
          {sourceGroups(sources.values(), 'by-letter').flatMap(({ group, sources: works, pages }) => {
            const letter = sourceGroupName(i18n, 'by-letter', group);
            // Every page of a letter is linked here, not only its first, so each work is two links from this page.
            return pages.map((_, i) => (
              <li key={`${group}-${i}`}>
                <Link href={href(sourceListHref('by-letter', group, i + 1))} prefetch={false}>
                  {i === 0 ? fmt(x.groupCount, { group: letter, count: works.length }) : fmt(x.letterPage, { letter, page: i + 1 })}
                </Link>
              </li>
            ));
          })}
        </ul>
      </nav>
      <nav className="archive-ways" aria-labelledby="source-types">
        <p id="source-types" className="archive-ways__label">{x.byType}</p>
        <div className="tag-list">
          {types.map(({ group, sources: works }) => (
            <a key={group} href={`#${group}`}>{fmt(x.groupCount, { group: sourceGroupName(i18n, 'by-type', group), count: works.length })}</a>
          ))}
        </div>
      </nav>
      <p className="muted prose-wrap">
        {x.verified} {x.mostCited}
      </p>
      {types.map(({ group, sources: works }) => {
        const type = sourceGroupName(i18n, 'by-type', group);
        return (
          <section key={group} id={group} className="index-group" aria-labelledby={`h-${group}`}>
            <h2 id={`h-${group}`}>{fmt(x.groupCount, { group: type, count: works.length })}</h2>
            <BibliographyList sources={mostCited(works)} i18n={i18n} />
            <p className="index-group__all">
              <Link href={href(sourceListHref('by-type', group))} prefetch={false}>{fmt(x.typeAll, { type, count: works.length })}</Link>
            </p>
          </section>
        );
      })}
    </div>
  );
}
