/**
 * Search facets shared by the indexer (data-pagefind-filter attributes on content pages) and the
 * search page (URL state and Pagefind filter queries). Client-safe: no zod, no node APIs.
 *
 * URL contract for /search: ?q=<text>&kind=<k>&category=<c>&grade=<g>&lens=<l>, each facet repeatable.
 * Unknown facet values are dropped, so an old or hand-edited link still loads.
 */

import { CATEGORIES, GRADES, KINDS } from '@/lib/content/vocabulary';

export const FACETS = ['kind', 'category', 'grade', 'lens'] as const;
export type Facet = (typeof FACETS)[number];

/**
 * Every facet's values, in the order the filter panel lists them. Values only: their labels are the page language's
 * messages, which the search page passes to Search, so no label catalogue is bundled for the browser.
 *
 * Record kinds are every entity kind (the Kaalchakra rings), plus articles, sources, learning paths, debates and
 * the name-only members of lineages (lineage-names.ts).
 * Only published debates are indexed (lib/content/debates.ts), so the debate option never surfaces a draft.
 */
export const FACET_VALUES: Record<Facet, readonly string[]> = {
  kind: [...KINDS, 'article', 'source', 'learning-path', 'debate', 'lineage-name'],
  category: CATEGORIES,
  grade: GRADES,
  lens: ['scholarship', 'tradition'],
};

export type FacetSelection = Record<Facet, string[]>;

export interface SearchState {
  q: string;
  filters: FacetSelection;
}

export function emptySelection(): FacetSelection {
  return { kind: [], category: [], grade: [], lens: [] };
}

/** Selected values for one facet, deduplicated, unknown values dropped, in option order. */
function cleanFacet(facet: Facet, values: string[]): string[] {
  const wanted = new Set(values);
  return FACET_VALUES[facet].filter((v) => wanted.has(v));
}

export function parseSearchParams(params: URLSearchParams): SearchState {
  const filters = emptySelection();
  for (const f of FACETS) filters[f] = cleanFacet(f, params.getAll(f).flatMap((v) => v.split(',')));
  return { q: (params.get('q') ?? '').trim(), filters };
}

export function toSearchParams(state: SearchState): URLSearchParams {
  const p = new URLSearchParams();
  const q = state.q.trim();
  if (q) p.set('q', q);
  for (const f of FACETS) for (const v of cleanFacet(f, state.filters[f])) p.append(f, v);
  return p;
}

export function activeFilterCount(filters: FacetSelection): number {
  return FACETS.reduce((n, f) => n + filters[f].length, 0);
}

/**
 * Pagefind filter query: OR within a facet, AND across facets. Every facet is always present (an empty
 * `any` places no constraint) because Pagefind reports counts only for the facets named in the query.
 */
export function toPagefindFilters(filters: FacetSelection): Record<Facet, { any: string[] }> {
  return Object.fromEntries(FACETS.map((f) => [f, { any: [...filters[f]] }])) as Record<Facet, { any: string[] }>;
}

/** The selection without one facet, used to count that facet's options (so siblings stay selectable). */
export function withoutFacet(filters: FacetSelection, facet: Facet): FacetSelection {
  return { ...filters, [facet]: [] };
}
