import Link from 'next/link';
import GradeBadge, { LensTag } from '@/components/GradeBadge';
import { GRADES, isTraditional } from '@/lib/content/labels';
import { fmt, plural } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';
import { formatRange } from '@/lib/time';
import type { GradeSummary } from '@/lib/content/references';

/**
 * Evidence-grade summary at the top of an article: the dating that stands for it (scholarship first, see
 * rankDatings), a link to every dating with its sources, then the grades of the records it covers.
 */
export default function EvidenceSummary({ summary, references, datingsHref, i18n }: { summary: GradeSummary; references: number; datingsHref: string; i18n: PageI18n }) {
  const { locale, t: all, tf, href } = i18n;
  const t = all.components.evidence;
  const present = GRADES.filter((g) => summary.counts[g] > 0);
  const [primary] = summary.datings;
  const n = summary.datings.length;
  return (
    <aside className="evidence-summary" aria-labelledby="evidence-summary-title" data-pagefind-ignore>
      <h2 id="evidence-summary-title" className="evidence-summary__title">
        {t.title}
      </h2>
      <div className="evidence-summary__datings">
        <span className="evidence-summary__range">{formatRange(primary.range, tf)}</span>
        <span className="evidence-summary__how">
          <span>
            <span className="muted">{t.datedBy}</span> {all.labels.method[primary.method]}
          </span>
          <GradeBadge grade={primary.grade} t={all.labels} />
          <LensTag lens={isTraditional(primary.method) ? 'tradition' : 'scholarship'} t={all.labels} />
        </span>
      </div>
      {summary.total > 0 ? (
        <>
          <p className="evidence-summary__lead">
            {plural(locale, summary.total, t.lead, { records: plural(locale, summary.records, t.records) })}
          </p>
          <div className="grade-bar" aria-hidden="true">
            {present.map((g) => (
              <span key={g} className={`grade-bar__seg grade-bar__seg--${g}`} style={{ flexGrow: summary.counts[g] }} />
            ))}
          </div>
          <ul className="grade-counts">
            {present.map((g) => (
              <li key={g}>
                <strong className="grade-counts__n">{summary.counts[g]}</strong>
                <GradeBadge grade={g} showLabel={false} t={all.labels} />
                <span className="grade-counts__label">{all.labels.grade[g]}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="evidence-summary__lead muted">{t.none}</p>
      )}
      <p className="evidence-summary__links">
        <a href={datingsHref}>{n === 1 ? t.datingsLinkOne : n === 2 ? t.datingsLinkTwo : fmt(t.datingsLinkMany, { count: n })}</a>
        <a href="#refs">
          {plural(locale, references, t.references)}
        </a>
        <Link href={href('/methodology#grades')} prefetch={false}>{t.howGradesWork}</Link>
      </p>
    </aside>
  );
}
