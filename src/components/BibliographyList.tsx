import Link from 'next/link';
import SourceCitation from '@/components/SourceCitation';
import { sourceHref } from '@/lib/content/hrefs';
import { citedByCount } from '@/lib/content/references';
import type { Source } from '@/lib/content/schema';
import { getCitationIndex } from '@/lib/content/site';
import { plural } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';

/** Works of the bibliography, each with its type and a link to its own page, which lists everything that cites it. */
export default function BibliographyList({ sources, i18n }: { sources: readonly Source[]; i18n: PageI18n }) {
  const { locale, t, href } = i18n;
  const x = t.sources.index;
  const cited = getCitationIndex(locale);
  return (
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
  );
}
