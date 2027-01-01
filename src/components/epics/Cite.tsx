import SourceCitation from '@/components/SourceCitation';
import { fmt } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { BondCitation } from '@/lib/content/kinship';
import type { Source } from '@/lib/content/schema';

/** Where a bond is stated: one telling and its citations, as the bond gives them. */
export interface Statement {
  telling: string;
  sources: readonly BondCitation[];
  note?: string;
  /** Language of the note when it is not the page's (an untranslated note). */
  noteLang?: string;
  /** The character who says so, as text ("as Lomasha tells it"), for a bond the narrator does not state. */
  said?: string;
}

export interface TellingLabel {
  label: string;
  /** Language of the label when it is not the page's: a label without a translation is English. */
  lang?: string;
}

/**
 * The place a bond is stated, behind a small disclosure: its summary is the locator ("1.4.1"), and opening it (a tap,
 * a click or Enter) shows "As told in <telling>" with the full citation, its locator and the source's record.
 * Hovering the summary shows "As told in <telling> <locator>" as a tooltip. No script: a <details> element.
 *
 * `derived` stands in for the statements of a link the build derives (siblings, co-spouses, in-laws), which has none.
 */
export default function Cite({
  statements,
  derived,
  tellingLabel,
  sources,
  i18n,
  id,
}: {
  statements: readonly Statement[];
  derived?: string;
  tellingLabel: (id: string) => TellingLabel;
  sources: ReadonlyMap<string, Source>;
  i18n: PageI18n;
  id?: string;
}) {
  const t = i18n.t;
  const citations = statements.flatMap((s) => s.sources.map((c) => ({ s, c })));
  if (!citations.length) {
    if (!derived) return null;
    return (
      <details className="cite cite--derived" id={id}>
        <summary title={derived}>
          <span className="cite__loc">{t.epic.telling.derivedBadge}</span>
          <span className="visually-hidden">{t.epic.telling.derivedHint}</span>
        </summary>
        <div className="cite__pop">
          <p>{derived}</p>
        </div>
      </details>
    );
  }
  const title = citations.map(({ s, c }) => fmt(t.labels.asToldIn, { telling: tellingLabel(s.telling).label, locator: c.locator })).join('\n');
  return (
    <details className="cite" id={id}>
      <summary title={title}>
        <span className="cite__loc">{citations[0].c.locator}</span>
        {citations.length > 1 ? <span className="cite__more">+{citations.length - 1}</span> : null}
        <span className="visually-hidden">, {t.epic.telling.stated}</span>
      </summary>
      <div className="cite__pop">
        <ul>
          {citations.map(({ s, c }, i) => {
            const telling = tellingLabel(s.telling);
            const source = sources.get(c.id);
            return (
              <li key={i}>
                <span className="cite__told">
                  {rich(t.epic.telling.asToldIn, { telling: <span lang={telling.lang}>{telling.label}</span> })}
                  {s.said ? `, ${s.said}` : null}
                </span>
                <span className="cite__source">{source ? <SourceCitation source={source} locator={c.locator} record i18n={i18n} /> : `${c.id}, ${c.locator}`}</span>
                {s.note && (i === 0 || citations[i - 1].s !== s) ? (
                  <span className="cite__note" lang={s.noteLang}>
                    {s.note}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
