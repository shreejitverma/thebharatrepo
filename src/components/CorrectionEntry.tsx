import { Fragment } from 'react';
import Link from 'next/link';
import SourceCitation from '@/components/SourceCitation';
import { correctionTarget, type LoggedCorrection } from '@/lib/content/corrections';
import { citationId } from '@/lib/content/schema';
import { getGraph } from '@/lib/content/site';
import { langAttr } from '@/lib/content/translations';
import { fmt, longDate } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import type { PageI18n } from '@/i18n/server';

/** One correction in full: what it changed, before and after, why, and the sources behind it. */
export default function CorrectionEntry({ entry: { correction: c, anchor }, i18n }: { entry: LoggedCorrection; i18n: PageI18n }) {
  const { locale, t, href } = i18n;
  const x = t.pages.corrections;
  const g = getGraph(locale);
  const target = correctionTarget(g, c.target);
  // Corrections are not translated: their text is English on a page in any other language.
  const english = locale === DEFAULT_LOCALE ? undefined : 'en';
  return (
    <section id={anchor} className="correction" aria-label={fmt(x.sectionLabel, { date: longDate(locale, c.date), target: target.map((p) => p.text).join('') })}>
      <h2 className="correction__target">
        {target.map((part, i) =>
          part.href ? (
            <Link key={i} href={href(part.href)} prefetch={false} lang={part.key ? langAttr(g, part.key) : undefined}>
              {part.text}
            </Link>
          ) : (
            <Fragment key={i}>{english ? <span lang={english}>{part.text}</span> : part.text}</Fragment>
          ),
        )}
      </h2>
      <p>
        <strong>{x.before}</strong> <span lang={english}>{c.before}</span>
      </p>
      <p>
        <strong>{x.after}</strong> <span lang={english}>{c.after}</span>
      </p>
      <p className="muted">
        {x.why} <span lang={english}>{c.reason}</span>
      </p>
      {c.sources.length > 0 ? (
        <>
          <p>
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
        <p className="muted">{x.noSources}</p>
      )}
    </section>
  );
}
