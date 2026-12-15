import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import SourceCitation from '@/components/SourceCitation';
import { entityHref, sourceHref } from '@/lib/content/kaalchakra';
import { citationId } from '@/lib/content/schema';
import { correctionAnchors } from '@/lib/content/references';
import { getGraph } from '@/lib/content/site';
import { fmt, plural } from '@/i18n/format';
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

export default async function CorrectionsPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, href } = i18n;
  const x = t.pages.corrections;
  const g = getGraph(locale);
  const list = g.corrections;
  const anchors = correctionAnchors(list);
  // Corrections are not translated: their text is English on a page in any other language.
  const english = locale === DEFAULT_LOCALE ? undefined : 'en';
  // Link a target only when it is a page that exists.
  const pages = new Set([...g.articles.map((a) => `/${a.category}/${a.slug}`), ...[...g.entities.keys()].map(entityHref), ...[...g.sources.keys()].map(sourceHref)]);
  return (
    <div className="main-content">
      <div className="prose-wrap">
        <p className="eyebrow">{x.eyebrow}</p>
        <h1>{x.heading}</h1>
        <p className="lede" style={{ marginTop: 0 }}>
          {x.lede} {plural(locale, list.length, x.count)}
        </p>
        {list.length === 0 ? <p className="empty">{x.none}</p> : null}
        {list.map((c, i) => (
          <section key={anchors[i]} id={anchors[i]} className="correction" aria-label={fmt(x.sectionLabel, { date: c.date, target: c.target })}>
            <p className="muted" style={{ margin: 0 }}>
              {c.date} / {pages.has(c.target) ? <Link href={href(c.target)} prefetch={false}>{c.target}</Link> : c.target}
            </p>
            <p style={{ margin: '6px 0' }}>
              <strong>{x.before}</strong> <span lang={english}>{c.before}</span>
            </p>
            <p style={{ margin: '6px 0' }}>
              <strong>{x.after}</strong> <span lang={english}>{c.after}</span>
            </p>
            <p style={{ margin: '6px 0' }} className="muted">
              {x.why} <span lang={english}>{c.reason}</span>
            </p>
            {c.sources.length > 0 ? (
              <>
                <p style={{ margin: '6px 0 0' }}>
                  <strong>{x.sources}</strong>
                </p>
                <ul className="correction-sources">
                  {c.sources.map((ref, j) => {
                    const s = g.sources.get(citationId(ref));
                    return <li key={j}>{s ? <SourceCitation source={s} locator={typeof ref === 'string' ? undefined : ref.locator} record i18n={i18n} /> : citationId(ref)}</li>;
                  })}
                </ul>
              </>
            ) : (
              <p style={{ margin: '6px 0 0' }} className="muted">
                {x.noSources}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
