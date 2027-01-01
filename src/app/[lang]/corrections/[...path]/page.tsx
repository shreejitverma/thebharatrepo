import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import CorrectionEntry from '@/components/CorrectionEntry';
import JsonLd from '@/components/JsonLd';
import Pager, { joinRange } from '@/components/Pager';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { CORRECTIONS_PAGE_SIZE, correctionDays, correctionStarts, correctionsHref, type CorrectionDay } from '@/lib/content/corrections';
import { correctionFragmentScript } from '@/lib/content/fragment-links';
import { listPaths, parseListPath } from '@/lib/content/listing';
import { getGraph } from '@/lib/content/site';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import { fmt, longDate, plural } from '@/i18n/format';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

/** One day of the corrections log, in full (src/lib/content/corrections.ts); the [lang] layout multiplies these by every language. */
type Params = Promise<{ lang: string; path: string[] }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return correctionDays(getGraph().corrections).flatMap((d) => listPaths(d.date, d.pages.length)).map((path) => ({ path }));
}

function resolve(path: readonly string[]): { day: CorrectionDay; page: number } | null {
  const at = parseListPath(path);
  const day = at && correctionDays(getGraph().corrections).find((d) => d.date === at.group);
  return day && at.page <= day.pages.length ? { day, page: at.page } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const at = resolve((await params).path);
  if (!at) return {};
  const { day, page } = at;
  const x = t.pages.corrections.day;
  const pages = day.pages.length;
  const date = longDate(locale, day.date);
  const title = page === 1 ? fmt(x.metaTitle, { date }) : fmt(x.metaTitlePage, { date, page, pages });
  const description = plural(locale, day.count, x.metaDescription, { date }) + (pages > 1 ? ` ${fmt(t.archive.listing.pageOf, { page, pages })}` : '');
  const alt = alternates(locale, correctionsHref(day.date, page));
  return { title, description, alternates: alt, ...socialMetadata({ locale, title, description, image: sitePageOg(locale, 'corrections'), canonical: alt.canonical as string }) };
}

export default async function CorrectionDayPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, href } = i18n;
  const at = resolve((await params).path);
  if (!at) notFound();
  const { day, page } = at;
  const x = t.pages.corrections;
  const pageOf = fmt(t.archive.listing.pageOf, { page, pages: day.pages.length });
  const title = fmt(x.day.metaTitle, { date: longDate(locale, day.date) });
  const pager = (
    <Pager
      page={page}
      pageHref={(n) => correctionsHref(day.date, n)}
      ranges={day.pages.map((entries, i) => {
        const [first, last] = [i * CORRECTIONS_PAGE_SIZE + 1, i * CORRECTIONS_PAGE_SIZE + entries.length];
        return { range: joinRange(String(first), String(last)), first, last };
      })}
      i18n={i18n}
    />
  );
  return (
    <div className="main-content">
      {/* A day that gained corrections may have moved one to its next page. */}
      <script dangerouslySetInnerHTML={{ __html: correctionFragmentScript(href('/corrections'), correctionStarts([day])) }} />
      <JsonLd
        data={breadcrumbJsonLd(locale, [
          { name: x.heading, path: '/corrections' },
          { name: title, path: correctionsHref(day.date) },
          ...(page > 1 ? [{ name: pageOf.replace(/[.।]$/, ''), path: correctionsHref(day.date, page) }] : []),
        ])}
      />
      <div className="prose-wrap">
        <nav className="breadcrumbs" aria-label={t.entity.breadcrumb}>
          <Link href={href('/corrections')} prefetch={false}>{x.heading}</Link>
          {page > 1 ? (
            <>
              {' / '}
              <Link href={href(correctionsHref(day.date))} prefetch={false}>{title}</Link>
            </>
          ) : null}
        </nav>
        <p className="eyebrow">{x.eyebrow}</p>
        <h1>{title}</h1>
        <p className="lede" style={{ marginTop: 0 }}>
          {plural(locale, day.count, x.day.lede)}
          {day.pages.length > 1 ? ` ${pageOf}` : ''}
        </p>
        {pager}
        {day.pages[page - 1].map((entry) => (
          <CorrectionEntry key={entry.anchor} entry={entry} i18n={i18n} />
        ))}
        {pager}
      </div>
    </div>
  );
}
