import SourceCitation from '@/components/SourceCitation';
import { backlinkLabel } from '@/lib/content/references';
import type { RenderedReference } from '@/lib/content/render';
import { fmt } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';

/** Numbered references generated from an article's citations, with locators and back-links to each use. */
export default function ArticleReferences({ references, i18n }: { references: RenderedReference[]; i18n: PageI18n }) {
  const t = i18n.t.components.references;
  return (
    <section className="references" aria-labelledby="refs" data-pagefind-ignore>
      <h2 id="refs">{t.title}</h2>
      <p className="muted references__note">{t.note}</p>
      <ol>
        {references.map((r) => (
          <li key={r.n} id={`ref-${r.n}`}>
            {r.uses.length ? (
              <span className="references__backs">
                <span aria-hidden="true">↑</span>
                {r.uses.map((k, i) => (
                  <a key={k} className="references__back" href={`#cite-${k}`} aria-label={fmt(t.back, { use: backlinkLabel(i), n: r.n })}>
                    {backlinkLabel(i)}
                  </a>
                ))}
              </span>
            ) : null}
            <SourceCitation source={r.source} record i18n={i18n} />
            {r.locators.length || r.dating ? (
              <span className="references__notes">
                {r.locators.length ? <span className="references__locators">{fmt(t.citedAt, { locators: r.locators.join('; ') })}</span> : null}
                {r.locators.length && r.dating ? ' ' : null}
                {r.dating ? <span className="muted">{r.uses.length ? t.alsoDating : t.dating}</span> : null}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
