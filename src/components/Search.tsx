'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import GradeBadge from '@/components/GradeBadge';
import { fmt, plural } from '@/i18n/format';
import { useLocale } from '@/i18n/LocaleContext';
import { localePath } from '@/i18n/locales';
import type { Messages } from '@/i18n/messages';
import { kaalchakraHref } from '@/lib/content/hrefs';
import { GRADES, type Grade } from '@/lib/content/labels';
import {
  FACETS,
  FACET_OPTIONS,
  activeFilterCount,
  emptySelection,
  parseSearchParams,
  toPagefindFilters,
  toSearchParams,
  withoutFacet,
  type Facet,
  type SearchState,
} from '@/lib/search/facets';
import { EXACT_FILTER, exactHash, exactKey, lookupValues } from '@/lib/search/normalise';
import { rich } from '@/i18n/rich';
import {
  HOUSE_FILTER,
  excerptWithEllipses,
  facetCounts,
  isGenuineResult,
  loadPagefind,
  matchedWords,
  exactHits,
  pinExact,
  prepareQuery,
  similarSpellings,
  type FilterCounts,
  type PagefindHandle,
  type PagefindResult,
  type PagefindResultData,
  type PagefindSearchResponse,
} from '@/lib/search/pagefind';

const PAGE_SIZE = 20;
/**
 * Results rendered before the rest of the first page is fetched. Each result is one fragment request, and
 * over HTTP/1.1 (next start, Lighthouse CI) twenty of them queue on six connections; six fill a phone
 * screen and more than a desktop one, so the first paint waits for one round instead of four.
 */
const FIRST_BATCH = 6;
const TYPING_DEBOUNCE_MS = 180;

// Start loading the index as soon as this module runs in the browser, before hydration finishes, so the
// index entry and WebAssembly are on their way while React hydrates. The page also modulepreloads
// pagefind.js. Errors surface through the loadPagefind() call in the component, which retries.
if (typeof window !== 'undefined') loadPagefind().catch(() => undefined);

/** The search interface's strings in the page language. */
export type SearchTerms = Messages['search']['ui'];

/** The labels the filters and results show, in the page language: part of the `labels` namespace. */
export type SearchLabels = Pick<Messages['labels'], 'kind' | 'category' | 'grade' | 'gradeTitle' | 'lens'>;

/** A failure to show: the browser's own message when it gave one, else the fallback message named here. */
interface SearchError {
  fallback: keyof SearchTerms['errors'];
  message: string;
}

type Outcome =
  | { status: 'idle'; counts: FilterCounts }
  | { status: 'done'; for: string; q: string; nFilters: number; results: PagefindResult[]; items: PagefindResultData[]; complete: boolean; counts: FilterCounts; /** No result has the query as spelled: these are similar spellings. */ similar: boolean };

function serialise(s: SearchState): string {
  return toSearchParams(s).toString();
}

function isActive(s: SearchState): boolean {
  return s.q !== '' || activeFilterCount(s.filters) > 0;
}

/**
 * `t` and `labels` are the page language's strings, passed by the server page: a client component never imports the
 * message catalogue. Result URLs need no language prefix: Pagefind loads the index of the page's <html lang>, whose
 * records already carry the URLs of that language.
 */
export default function Search({ t, labels }: { t: SearchTerms; labels: SearchLabels }) {
  const locale = useLocale();
  const paramString = useSearchParams().toString();
  const [state, setState] = useState<SearchState>(() => parseSearchParams(new URLSearchParams(paramString)));
  const [draft, setDraft] = useState(state.q);
  const [syncedParams, setSyncedParams] = useState(paramString);
  const [handle, setHandle] = useState<PagefindHandle | null>(null);
  const [error, setError] = useState<SearchError | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  // External navigation (the header search box, Back and Forward) changes the URL: adopt it.
  if (paramString !== syncedParams) {
    setSyncedParams(paramString);
    const next = parseSearchParams(new URLSearchParams(paramString));
    if (serialise(next) !== serialise(state)) {
      setState(next);
      setDraft(next.q);
    }
  }

  // State -> URL, without adding history entries for every keystroke or checkbox.
  useEffect(() => {
    const qs = serialise(state);
    if (qs !== new URLSearchParams(window.location.search).toString()) {
      window.history.replaceState(window.history.state, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }
  }, [state]);

  // Typing commits the query after a short pause; submitting commits at once.
  useEffect(() => {
    const timer = setTimeout(() => setState((s) => (s.q === draft.trim() ? s : { ...s, q: draft.trim() })), TYPING_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    loadPagefind()
      .then(setHandle)
      .catch((e: Error) => setError({ fallback: 'load', message: e.message }));
  }, []);

  useEffect(() => {
    if (!handle) return;
    const { pagefind, filtersReady } = handle;
    let cancelled = false;
    const key = serialise(state);
    (async () => {
      setError(null);
      if (!isActive(state)) {
        await filtersReady;
        const counts = facetCounts(await pagefind.filters());
        if (!cancelled) setOutcome({ status: 'idle', counts });
        return;
      }
      const term = state.q ? await prepareQuery(pagefind, state.q) : null;
      // The exact-name lookup value: the hash of the query's normalised form, as SearchIndexMeta writes it.
      const named = exactKey(state.q);
      const values = named ? lookupValues(exactHash(named)) : null;
      // The filter index is in memory, so a lookup fetches no index chunk.
      const lookUp = (value: string | { any: string[] }) => pagefind.search(null, { filters: { ...toPagefindFilters(state.filters), [EXACT_FILTER]: value } });
      const nFilters = activeFilterCount(state.filters);
      // Fetch the filter index and this query's index chunks in parallel; every search below then runs
      // in memory, and all of them (and their result fragments) are issued together.
      await Promise.all([filtersReady, term ? pagefind.preload(term) : null]);
      const selected = FACETS.filter((f) => state.filters[f].length);
      // The ranked results within the filters, then the counts of each facet that has a selection: such a facet is
      // counted as if its own selection were cleared, so its other options show how many results they would add
      // instead of a misleading 0.
      const searchFiltered = () =>
        Promise.all([
          pagefind.search(term, {
            filters: toPagefindFilters(state.filters),
            // With no query there is no relevance to rank by, so browse alphabetically.
            sort: state.q ? undefined : { title: 'asc' },
          }),
          ...selected.map((f) => pagefind.search(term, { filters: toPagefindFilters(withoutFacet(state.filters, f)) })),
        ]);
      const countsOf = ([res, ...others]: PagefindSearchResponse[]) => ({ ...facetCounts(res.filters), ...Object.fromEntries(selected.map((f, i) => [f, others[i].filters[f] ?? {}])) });
      const [probe, filtered, lookup, titled, aliased, sharing] = await Promise.all([
        // Pagefind's fallback for an unknown term is decided per term, so probe it once without filters:
        // if the top hit is only a short-prefix fallback, the honest answer is 0 results, with no counts.
        term ? pagefind.search(term) : null,
        searchFiltered(),
        // Everything that bears exactly the query as a name, within the selected filters, and then which of it is titled
        // with the name, has it alone, or shares it with others; what is left is only named it by a lineage.
        values ? lookUp({ any: values }) : null,
        values ? lookUp(values[0]) : null,
        values ? lookUp(values[1]) : null,
        values ? lookUp(values[2]) : null,
      ]);
      const pinnedHits = lookup?.results ?? [];
      const groups = [titled?.results ?? [], aliased?.results ?? [], sharing?.results ?? [], pinnedHits];
      // Exact hits go first, so their fragments load with the first batch and the first paint is in final order.
      const ranked = pinExact(filtered[0].results, groups);
      const firstData = ranked.slice(0, FIRST_BATCH).map((r) => r.data());
      // Without filters the probe's top hit is usually among the first batch: reuse its fragment.
      const probeTop = probe?.results[0];
      const probeAt = probeTop ? ranked.slice(0, FIRST_BATCH).findIndex((r) => r.id === probeTop.id) : -1;
      const topData = !probeTop ? null : probeAt >= 0 ? firstData[probeAt] : probeTop.data();
      const [top, first] = await Promise.all([topData, Promise.all(firstData)]);
      const genuine = !term || !top || (await isGenuineResult(pagefind, term, matchedWords(top)));
      if (cancelled) return;
      let results = ranked;
      let items = first;
      let counts: FilterCounts;
      if (!genuine) {
        // The term itself matched nothing. A record named by it is still an honest answer; the fallback is not.
        results = exactHits(ranked, groups);
        items = first.slice(0, Math.min(pinnedHits.length, FIRST_BATCH));
        counts = lookup && pinnedHits.length ? facetCounts(lookup.filters) : {};
      } else {
        counts = countsOf(filtered);
      }
      let similar = false;
      if (term && !pinnedHits.length && !(probe?.results.length && genuine)) {
        // Nothing is spelled as the query is. A record it names that the filters exclude still counts as a match.
        const elsewhere = values && nFilters ? await pagefind.search(null, { filters: { [EXACT_FILTER]: { any: values } } }) : null;
        // Checked before each step that changes or relies on how Pagefind matches: a newer search has set its own.
        if (cancelled) return;
        similar = !elsewhere?.results.length && (await similarSpellings(pagefind, state.q)) !== null;
        if (cancelled) return;
        if (similar) {
          const loose = await searchFiltered();
          results = loose[0].results;
          items = await Promise.all(results.slice(0, FIRST_BATCH).map((r) => r.data()));
          counts = countsOf(loose);
          if (cancelled) return;
        }
      }
      const complete = results.length <= FIRST_BATCH;
      setOutcome({ status: 'done', for: key, q: state.q, nFilters, results, items, complete, counts, similar });
      if (complete) return;
      // The rest of the first page renders below the first batch, so nothing visible moves.
      const rest = await Promise.all(results.slice(FIRST_BATCH, PAGE_SIZE).map((r) => r.data()));
      if (!cancelled) setOutcome((o) => (o && o.status === 'done' && o.for === key ? { ...o, items: [...o.items, ...rest], complete: true } : o));
    })().catch((e: Error) => {
      if (!cancelled) setError({ fallback: 'search', message: e.message });
    });
    return () => {
      cancelled = true;
    };
  }, [handle, state]);

  // After "Show more", focus moves to the first new result. It is applied once React has committed the new
  // rows: an animation frame can run before that commit (it does in Firefox and Safari), finding nothing to focus.
  const focusResult = useRef<number | null>(null);
  const shownCount = outcome?.status === 'done' ? outcome.items.length : 0;
  useEffect(() => {
    const index = focusResult.current;
    if (index === null) return;
    const link = listRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-result]')[index];
    if (!link) return;
    focusResult.current = null;
    link.focus();
  }, [shownCount]);

  const loadMore = useCallback(async () => {
    if (!outcome || outcome.status !== 'done') return;
    setLoadingMore(true);
    const from = outcome.items.length;
    try {
      const more = await Promise.all(outcome.results.slice(from, from + PAGE_SIZE).map((r) => r.data()));
      setOutcome((o) => (o && o.status === 'done' && o.for === outcome.for ? { ...o, items: [...o.items, ...more] } : o));
      setError(null);
      focusResult.current = from;
    } catch (e) {
      setError({ fallback: 'more', message: (e as Error).message });
    } finally {
      setLoadingMore(false);
    }
  }, [outcome]);

  // "/" focuses the search box from anywhere on the page, as on most search pages.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resultLinks = () => [...(listRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-result]') ?? [])];

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      const first = resultLinks()[0];
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === 'Escape' && draft) {
      e.preventDefault();
      setDraft('');
      setState((s) => ({ ...s, q: '' }));
    }
  };

  const onListKeyDown = (e: KeyboardEvent<HTMLOListElement>) => {
    const links = resultLinks();
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    let next: HTMLElement | undefined;
    if (e.key === 'ArrowDown') next = links[i + 1];
    else if (e.key === 'ArrowUp') next = i === 0 ? (inputRef.current ?? undefined) : links[i - 1];
    else if (e.key === 'Home') next = links[0];
    else if (e.key === 'End') next = links[links.length - 1];
    else if (e.key === 'Escape') next = inputRef.current ?? undefined;
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  const toggle = (facet: Facet, value: string, on: boolean) =>
    setState((s) => ({ ...s, filters: { ...s.filters, [facet]: on ? [...s.filters[facet], value] : s.filters[facet].filter((v) => v !== value) } }));

  const clearFilters = () => setState((s) => ({ ...s, filters: emptySelection() }));

  // On narrow screens the open filter panel pushes the results below the fold; this closes it and moves
  // focus (and so the scroll position) to the result count.
  const showResults = () => {
    setFiltersOpen(false);
    requestAnimationFrame(() => statusRef.current?.focus());
  };

  const nFilters = activeFilterCount(state.filters);
  const counts = outcome?.counts ?? {};
  // While a new search runs, keep showing the previous results rather than flashing an empty list.
  const current = isActive(state) && outcome?.status === 'done' ? outcome : null;
  const total = current?.results.length ?? 0;
  const indexed = Object.values(outcome?.status === 'idle' ? (outcome.counts.kind ?? {}) : {}).reduce((a, b) => a + b, 0);

  let status: string;
  if (error) status = fmt(t.status.unavailable, { error: error.message || t.errors[error.fallback] });
  else if (!handle) status = t.status.loadingIndex;
  else if (!isActive(state)) status = indexed ? plural(locale, indexed, t.status.indexed) : t.status.idle;
  else if (!current) status = t.status.searching;
  else if (current.similar && total) status = `${fmt(t.status.similar, { q: current.q })} ${plural(locale, total, current.nFilters ? t.status.resultsFiltered : t.status.resultsSimilar)}`;
  else if (!current.q) status = plural(locale, total, t.status.resultsFiltered);
  else if (current.nFilters) status = plural(locale, total, t.status.resultsForFiltered, { q: current.q, filters: plural(locale, current.nFilters, t.status.filterCount) });
  else status = plural(locale, total, t.status.resultsFor, { q: current.q });

  // Option labels in the page language, by facet; grades render as badges (GradeOption).
  const kindLabels: Record<string, string> = { ...labels.kind, ...t.kind };
  const optionLabels: Record<Exclude<Facet, 'grade'>, Record<string, string>> = { kind: kindLabels, category: labels.category, lens: labels.lens };
  const link = (path: string, text: string) => (
    <Link href={localePath(locale, path)} prefetch={false}>
      {text}
    </Link>
  );

  return (
    <div className="search">
      <form
        role="search"
        aria-label={t.form.label}
        action={localePath(locale, '/search')}
        method="get"
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          setState((s) => ({ ...s, q: draft.trim() }));
        }}
      >
        <label htmlFor="search-q" className="search-form__label">
          {t.form.inputLabel}
        </label>
        <div className="search-form__row">
          <input
            ref={inputRef}
            id="search-q"
            name="q"
            type="search"
            className="search-form__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onInputKeyDown}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-describedby="search-hint"
            placeholder={t.form.placeholder}
          />
          <button type="submit" className="btn btn--primary">
            {t.form.submit}
          </button>
        </div>
        <p id="search-hint" className="search-hint">
          {rich(t.form.hint, { slash: <kbd>/</kbd>, down: <kbd>&darr;</kbd>, up: <kbd>&uarr;</kbd> })}
        </p>
      </form>

      <div className="search-layout">
        <div className="search-filters-wrap">
          <button type="button" className="btn search-filters-toggle" aria-expanded={filtersOpen} aria-controls="search-filters" onClick={() => setFiltersOpen((o) => !o)}>
            {nFilters ? fmt(t.filters.toggleActive, { count: nFilters }) : t.filters.toggle}
          </button>
          <div id="search-filters" className={`search-filters${filtersOpen ? ' is-open' : ''}`}>
            {FACETS.map((facet) => {
              const options = FACET_OPTIONS[facet].filter((o) => state.filters[facet].includes(o.value) || (counts[facet]?.[o.value] ?? 0) > 0);
              if (!options.length) return null;
              return (
                <fieldset key={facet} className="search-facet">
                  <legend>{t.facet[facet]}</legend>
                  {options.map((o) => {
                    const id = `f-${facet}-${o.value}`;
                    const n = counts[facet]?.[o.value] ?? 0;
                    return (
                      <div key={o.value} className="search-facet__option">
                        <input
                          id={id}
                          type="checkbox"
                          name={facet}
                          value={o.value}
                          checked={state.filters[facet].includes(o.value)}
                          onChange={(e) => toggle(facet, o.value, e.target.checked)}
                        />
                        <label htmlFor={id}>
                          {facet === 'grade' ? <GradeOption grade={o.value as Grade} t={t} labels={labels} /> : (optionLabels[facet][o.value] ?? o.label)}
                          <span className="search-facet__count"> ({n})</span>
                        </label>
                      </div>
                    );
                  })}
                </fieldset>
              );
            })}
            <div className="search-filters__actions">
              {nFilters ? (
                <button type="button" className="btn search-filters__clear" onClick={clearFilters}>
                  {t.filters.clear}
                </button>
              ) : null}
              <button type="button" className="btn btn--primary search-filters__done" onClick={showResults}>
                {!isActive(state) ? t.filters.close : current && current.for === serialise(state) ? plural(locale, total, t.filters.show) : t.filters.showResults}
              </button>
            </div>
          </div>
        </div>

        <div className="search-main">
          <p ref={statusRef} tabIndex={-1} className={current && total === 0 ? 'search-status search-status--empty' : 'search-status'} role="status" aria-live="polite">
            {status}
          </p>
          {error ? (
            <p className="muted">
              {rich(t.unavailableHelp, { archive: link('/archive', t.archiveLink), bibliography: link('/sources', t.bibliographyLink), kaalchakra: link(kaalchakraHref({ view: 'list' }), t.kaalchakraListLink) })}
            </p>
          ) : null}
          {current && total === 0 ? (
            <p className="muted search-empty-help">
              {nFilters
                ? rich(t.emptyHelpFiltered, {
                    clear: (
                      <button type="button" className="link-button" onClick={clearFilters}>
                        {t.clearLink}
                      </button>
                    ),
                  })
                : t.emptyHelp}{' '}
              {rich(t.browseAlso, { archive: link('/archive', t.archiveLink), kaalchakra: link(kaalchakraHref({ view: 'list' }), t.kaalchakraLink) })}
            </p>
          ) : null}
          {current && total > 0 ? (
            <>
              <ol className="search-results" ref={listRef} onKeyDown={onListKeyDown} aria-label={t.results} aria-busy={!current.complete}>
                {current.items.map((d) => (
                  <ResultItem key={d.url} data={d} t={t} kindLabels={kindLabels} labels={labels} />
                ))}
              </ol>
              {current.complete && current.items.length < total ? (
                <button type="button" className="btn search-more" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? t.loadingMore : fmt(t.showMore, { n: Math.min(PAGE_SIZE, total - current.items.length), remaining: total - current.items.length })}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function GradeOption({ grade, t, labels }: { grade: Grade; t: SearchTerms; labels: SearchLabels }) {
  return (
    <span className={`grade grade--${grade}`}>
      <span className="grade__letter" aria-hidden="true">
        {grade}
      </span>
      <span className="grade__label">
        <span className="visually-hidden">{fmt(t.gradeOption, { grade })}</span>
        {labels.grade[grade]}
      </span>
    </span>
  );
}

function ResultItem({ data, t, kindLabels, labels }: { data: PagefindResultData; t: SearchTerms; kindLabels: Record<string, string>; labels: SearchLabels }) {
  const kind = data.meta.kind ?? '';
  // A name only a lineage gives has no page to excerpt: its result says which house's lineage names it.
  const house = data.filters[HOUSE_FILTER]?.[0];
  const grades = (data.meta.grades ?? '').split(' ').filter((g): g is Grade => (GRADES as readonly string[]).includes(g));
  return (
    <li className="search-result">
      <p className="search-result__kind">{kindLabels[kind] ?? kind}</p>
      <h2 className="search-result__title">
        {/* Not prefetched: twenty result links would each download their page's payload on every search. */}
        <Link href={data.url} prefetch={false} data-result>
          {data.meta.title ?? data.url}
        </Link>
      </h2>
      {data.meta.qualifier ? <p className="search-result__qualifier">{data.meta.qualifier}</p> : null}
      <p className="search-result__excerpt">
        {house ? fmt(t.lineageName, { house }) : excerptWithEllipses(data.excerpt, data.content).map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
      </p>
      {data.meta.when || grades.length ? (
        <p className="search-result__meta">
          {data.meta.when ? <span>{data.meta.when}</span> : null}
          {[...new Set(grades)].sort().map((g) => (
            <GradeBadge key={g} grade={g} showLabel={false} t={labels} />
          ))}
        </p>
      ) : null}
    </li>
  );
}
