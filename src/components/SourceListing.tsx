import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import BibliographyList from '@/components/BibliographyList';
import JsonLd from '@/components/JsonLd';
import Pager, { joinRange } from '@/components/Pager';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { filingPrefix, listPaths, parseListPath } from '@/lib/content/listing';
import type { Source } from '@/lib/content/schema';
import { getGraph } from '@/lib/content/site';
import { OTHER_LETTER, sourceFilingName, sourceGroups, sourceListHref, type SourceList } from '@/lib/content/source-listing';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import { fmt, plural } from '@/i18n/format';
import { alternates, metadataI18n, pageI18n, type PageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; path: string[] }>;

/** A group's short name, for the links between groups: "B", "Other", "Books". */
export function sourceGroupName({ t }: PageI18n, list: SourceList, group: string): string {
  const x = t.sources.index;
  return list === 'by-type' ? x.types[group as Source['type']] : group === OTHER_LETTER ? x.otherLetter : group.toUpperCase();
}

/** A group's heading: "Sources under B", "Books, A to Z". */
function groupTitle({ t }: PageI18n, list: SourceList, group: string): string {
  const x = t.sources.index;
  if (list === 'by-type') return fmt(x.list.typeTitle, { type: x.types[group as Source['type']] });
  return group === OTHER_LETTER ? x.list.otherTitle : fmt(x.list.letterTitle, { letter: group.toUpperCase() });
}

/**
 * The pages of one way the bibliography is listed (src/lib/content/source-listing.ts), as what a route file exports:
 * src/app/[lang]/sources/by-letter and by-type are this code with another list.
 */
export function sourceListRoute(list: SourceList) {
  const resolve = (path: readonly string[]) => {
    const at = parseListPath(path);
    const groups = sourceGroups(getGraph().sources.values(), list);
    const found = at && groups.find((g) => g.group === at.group);
    return found && at.page <= found.pages.length ? { groups, ...found, page: at.page } : null;
  };

  function generateStaticParams() {
    return sourceGroups(getGraph().sources.values(), list).flatMap((g) => listPaths(g.group, g.pages.length)).map((path) => ({ path }));
  }

  async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const i18n = await metadataI18n(params);
    const { locale, t } = i18n;
    const at = resolve((await params).path);
    if (!at) return {};
    const { group, sources, page } = at;
    const x = t.sources.index.list;
    const pages = at.pages.length;
    const name = groupTitle(i18n, list, group);
    const title = page === 1 ? fmt(x.metaTitle, { title: name }) : fmt(x.metaTitlePage, { title: name, page, pages });
    const description = plural(locale, sources.length, x.metaDescription, { title: name }) + (pages > 1 ? ` ${fmt(t.archive.listing.pageOf, { page, pages })}` : '');
    const alt = alternates(locale, sourceListHref(list, group, page));
    return { title, description, alternates: alt, ...socialMetadata({ locale, title, description, image: sitePageOg(locale, 'sources'), canonical: alt.canonical as string }) };
  }

  async function Page({ params }: { params: Params }) {
    const i18n = await pageI18n(params);
    const { locale, t, href } = i18n;
    const at = resolve((await params).path);
    if (!at) notFound();
    const { groups, group, sources, pages, page } = at;
    const x = t.sources.index;
    const title = groupTitle(i18n, list, group);
    const pageOf = fmt(t.archive.listing.pageOf, { page, pages: pages.length });
    const pager = (
      <Pager
        page={page}
        pageHref={(n) => sourceListHref(list, group, n)}
        ranges={pages.map((works) => {
          const [first, last] = [works[0], works[works.length - 1]].map(sourceFilingName);
          // Within one letter the first two letters often repeat, so a letter's pages are told apart by the first word.
          const short = list === 'by-letter' ? (name: string) => name.split(/[\s,.]/)[0] : filingPrefix;
          return { range: joinRange(short(first), short(last)), first, last };
        })}
        i18n={i18n}
      />
    );
    return (
      <div className="main-content">
        <JsonLd
          data={breadcrumbJsonLd(locale, [
            { name: x.heading, path: '/sources' },
            { name: title, path: sourceListHref(list, group) },
            ...(page > 1 ? [{ name: pageOf.replace(/[.।]$/, ''), path: sourceListHref(list, group, page) }] : []),
          ])}
        />
        <nav className="breadcrumbs" aria-label={t.entity.breadcrumb}>
          <Link href={href('/sources')} prefetch={false}>{x.heading}</Link>
          {page > 1 ? (
            <>
              {' / '}
              <Link href={href(sourceListHref(list, group))} prefetch={false}>{title}</Link>
            </>
          ) : null}
        </nav>
        <p className="eyebrow">{x.eyebrow}</p>
        <h1>{title}</h1>
        <p className="lede" style={{ marginTop: 0 }}>
          {plural(locale, sources.length, x.list.lede)}
          {pages.length > 1 ? ` ${pageOf}` : ''}
        </p>
        <nav className="tag-list" aria-label={list === 'by-type' ? x.list.allTypes : x.list.allLetters} style={{ margin: '16px 0 8px' }}>
          {groups.map((other) => {
            const text = fmt(x.groupCount, { group: sourceGroupName(i18n, list, other.group), count: other.sources.length });
            return other.group === group ? (
              <span key={other.group} className="tag-list__current" aria-current="page">{text}</span>
            ) : (
              <Link key={other.group} href={href(sourceListHref(list, other.group))} prefetch={false}>{text}</Link>
            );
          })}
        </nav>
        {pager}
        <BibliographyList sources={pages[page - 1]} i18n={i18n} />
        {pager}
      </div>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}
