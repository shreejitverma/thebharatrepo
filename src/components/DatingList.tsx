import GradeBadge, { LensTag } from '@/components/GradeBadge';
import SourceCitation from '@/components/SourceCitation';
import { citationId, isTraditional, type Dating, type Source } from '@/lib/content/schema';
import { formatRange } from '@/lib/time';
import type { PageI18n } from '@/i18n/server';

/**
 * Every dating in the order given, each with its grade, lens, method and sources (linked to their records).
 * `lang` tags the labels and notes when they are in another language than the page (an untranslated record).
 */
export default function DatingList({ datings, sources, i18n, lang }: { datings: readonly Dating[]; sources: Map<string, Source>; i18n: PageI18n; lang?: string }) {
  const { t, tf } = i18n;
  return (
    <div className="datings">
      {datings.map((d, i) => {
        const lens = isTraditional(d.method) ? 'tradition' : 'scholarship';
        return (
          <div key={i} className={`dating dating--${lens}`}>
            <div className="dating__top">
              <span className="dating__range">{formatRange(d.range, tf)}</span>
              <GradeBadge grade={d.grade} t={t.labels} />
              <LensTag lens={lens} t={t.labels} />
            </div>
            <div className="dating__method" style={{ marginTop: 6 }}>
              {t.labels.method[d.method]}
              {d.label ? (
                <>
                  : <span lang={lang}>{d.label}</span>
                </>
              ) : null}
            </div>
            {d.note ? <p lang={lang}>{d.note}</p> : null}
            <ul className="dating__sources" data-pagefind-ignore>
              {d.sources.map((ref, j) => {
                const s = sources.get(citationId(ref));
                return <li key={j}>{s ? <SourceCitation source={s} locator={typeof ref === 'string' ? undefined : ref.locator} record i18n={i18n} /> : citationId(ref)}</li>;
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
