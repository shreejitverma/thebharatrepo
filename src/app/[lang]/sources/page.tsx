import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import SourceCitation from '@/components/SourceCitation';
import { sourceHref } from '@/lib/content/kaalchakra';
import { citedByCount } from '@/lib/content/references';
import { getCitationIndex, getGraph } from '@/lib/content/site';
import { plural } from '@/i18n/format';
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

export default async function SourcesPage({ params }: { params: Params }) {
  const i18n = await pageI18n(params);
  const { locale, t, href } = i18n;
  const x = t.sources.index;
  const sources = [...getGraph(locale).sources.values()].sort((a, b) => (a.authors[0] ?? a.editors[0] ?? a.title).localeCompare(b.authors[0] ?? b.editors[0] ?? b.title));
  const cited = getCitationIndex(locale);
  return (
    <div className="main-content">
      <p className="eyebrow">{x.eyebrow}</p>
      <h1>{x.heading}</h1>
      <p className="lede" style={{ marginTop: 0 }}>
        {plural(locale, sources.length, x.count)} {x.verified} {x.records}
      </p>
      <ul className="biblio">
        {sources.map((s) => {
          const n = citedByCount(cited.get(s.id));
          return (
            <li key={s.id} id={s.id}>
              <SourceCitation source={s} i18n={i18n} />
              <div className="muted">
                {t.common.sourceType[s.type]},{' '}
                <Link href={href(sourceHref(s.id))} prefetch={false} aria-label={plural(locale, n, x.recordLabel, { title: s.title })}>
                  {plural(locale, n, x.recordLink)}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
