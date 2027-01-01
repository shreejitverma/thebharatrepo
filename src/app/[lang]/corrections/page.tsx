import { Fragment } from 'react';
import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import IndexSearch from '@/components/IndexSearch';
import { correctionDays, correctionStarts, correctionTarget, correctionsHref, shortenTarget } from '@/lib/content/corrections';
import { correctionFragmentScript } from '@/lib/content/fragment-links';
import { shorten } from '@/lib/content/listing';
import { getGraph } from '@/lib/content/site';
import { langAttr } from '@/lib/content/translations';
import { fmt, longDate, plural } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/corrections');
  return {
    title: t.pages.corrections.metaTitle,
    description: t.pages.corrections.description,
    alternates: alt,
    ...socialMetadata({ locale, title: t.pages.corrections.metaTitle, description: t.pages.corrections.description, image: sitePageOg(locale, 'corrections'), canonical: alt.canonical as string }),
  };
}

/** Days shown with a few of their corrections; earlier ones are links with their counts, so the page stays light as the log grows. */
const DAYS_IN_FULL = 12;
const ENTRIES_PER_DAY = 4;

/** The corrections log by day, each day leading to its own page (src/lib/content/corrections.ts). */
export default async function CorrectionsPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, href } = i18n;
  const x = t.pages.corrections;
  const g = getGraph(locale);
  const days = correctionDays(g.corrections);
  // Corrections are not translated: their text is English on a page in any other language.
  const english = locale === DEFAULT_LOCALE ? undefined : 'en';
  const dayLink = ({ date, count }: (typeof days)[number]) => (
    <li key={date}>
      <Link href={href(correctionsHref(date))} prefetch={false}>{fmt(x.dayCount, { date: longDate(locale, date), count })}</Link>
    </li>
  );
  return (
    <div className="main-content">
      <script dangerouslySetInnerHTML={{ __html: correctionFragmentScript(href('/corrections'), correctionStarts(days)) }} />
      <p className="eyebrow">{x.eyebrow}</p>
      <h1>{x.heading}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {x.lede} {plural(locale, g.corrections.length, x.count)}
      </p>
      <IndexSearch index="corrections" i18n={i18n} />
      {days.length === 0 ? <p className="empty">{x.none}</p> : null}
      {days.length > 1 ? (
        <nav className="archive-ways" aria-labelledby="correction-days">
          <p id="correction-days" className="archive-ways__label">{x.days}</p>
          <ul className="tag-list">{days.slice(0, DAYS_IN_FULL).map(dayLink)}</ul>
        </nav>
      ) : null}
      {days.slice(0, DAYS_IN_FULL).map((day) => (
        <section key={day.date} className="index-group" aria-labelledby={`day-${day.date}`}>
          <h2 id={`day-${day.date}`}>{fmt(x.dayCount, { date: longDate(locale, day.date), count: day.count })}</h2>
          <ul className="correction-list">
            {/* The first correction of each record: several of one record would fill the few places. */}
            {day.pages[0].filter((e, i, all) => e.correction.target !== all[i - 1]?.correction.target).slice(0, ENTRIES_PER_DAY).map(({ correction: c, anchor }) => (
              <li key={anchor}>
                <Link href={href(`${correctionsHref(day.date)}#${anchor}`)} prefetch={false}>
                  {shortenTarget(correctionTarget(g, c.target), 120).map((part, i) => {
                    const lang = part.key ? langAttr(g, part.key) : english;
                    return <Fragment key={i}>{lang ? <span lang={lang}>{part.text}</span> : part.text}</Fragment>;
                  })}
                </Link>
                <span lang={english}>{shorten(c.reason, 180)}</span>
              </li>
            ))}
          </ul>
          <p className="index-group__all">
            <Link href={href(correctionsHref(day.date))} prefetch={false}>{plural(locale, day.count, x.dayAll, { date: longDate(locale, day.date) })}</Link>
          </p>
        </section>
      ))}
      {days.length > DAYS_IN_FULL ? (
        <section className="index-rest" aria-labelledby="earlier-days">
          <h2 id="earlier-days">{x.earlier}</h2>
          <ul className="tag-list">{days.slice(DAYS_IN_FULL).map(dayLink)}</ul>
        </section>
      ) : null}
    </div>
  );
}
