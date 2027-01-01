import type { PageI18n } from '@/i18n/server';

/**
 * The search box at the top of an index page (/archive, /sources, /corrections). A plain GET form to the search page of
 * the language, with no script of its own, so it adds no JavaScript to the page and works before hydration. The
 * bibliography's asks for sources only (the `kind` filter of src/lib/search/facets.ts), which the reader can widen there.
 */
export default function IndexSearch({ index, i18n: { t, href } }: { index: 'archive' | 'sources' | 'corrections'; i18n: PageI18n }) {
  const x = t.components.indexSearch;
  const own = x[index];
  return (
    <form action={href('/search')} method="get" role="search" aria-label={own.label} className="search-form">
      <label htmlFor="index-search" className="search-form__label">
        {own.label}
      </label>
      <div className="search-form__row">
        <input id="index-search" name="q" type="search" enterKeyHint="search" placeholder={own.placeholder} className="search-form__input" aria-describedby={'hint' in own ? 'index-search-hint' : undefined} />
        {index === 'sources' ? <input type="hidden" name="kind" value="source" /> : null}
        <button type="submit" className="btn btn--primary">
          {x.submit}
        </button>
      </div>
      {'hint' in own ? (
        <p id="index-search-hint" className="search-form__note">
          {own.hint}
        </p>
      ) : null}
    </form>
  );
}
