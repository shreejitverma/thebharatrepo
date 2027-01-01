import type { PageI18n } from '@/i18n/server';

export interface TellingOption {
  id: string;
  label: string;
  /** Language of the label when it is not the page's: a label without a translation is English. */
  lang?: string;
}

/**
 * Chooses the telling a section shows, with no script: a group of radio buttons whose checked state CSS reads with
 * :has(), hiding every item of the section whose `data-t` (a space-separated list of telling ids) does not name the
 * checked telling. "All tellings" hides nothing. `initial` is checked when the page loads; `primary`, the corpus's default
 * telling, is announced as the default.
 *
 * Wrap the filter and the items in one element with class `telling-scope`; the rules apply inside it only. Telling
 * ids are slugs, so they are safe inside the generated selectors.
 */
export default function TellingFilter({ name, options, primary, initial, i18n }: { name: string; options: readonly TellingOption[]; primary: string | undefined; initial: string; i18n: PageI18n }) {
  const t = i18n.t.epic.telling;
  if (options.length < 2) return null;
  const rules = options.map((o) => `.telling-scope:has(> .telling-filter input[value="${o.id}"]:checked) [data-t]:not([data-t~="${o.id}"]){display:none}`).join('\n');
  return (
    <>
      <style>{rules}</style>
      <fieldset className="telling-filter">
        <legend>{t.legend}</legend>
        <div className="telling-filter__options">
          {options.map((o) => (
            <label key={o.id}>
              <input type="radio" name={name} value={o.id} defaultChecked={o.id === initial} />
              <span>
                <span lang={o.lang}>{o.label}</span>
                {o.id === primary ? <span className="visually-hidden"> ({t.default})</span> : null}
              </span>
            </label>
          ))}
          <label>
            <input type="radio" name={name} value="all" defaultChecked={initial === 'all'} />
            <span>{t.all}</span>
          </label>
        </div>
      </fieldset>
    </>
  );
}
