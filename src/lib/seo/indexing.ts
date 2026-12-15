/**
 * Which source pages a search engine may index (src/app/[lang]/sources/[slug]/page.tsx, src/lib/agents/pages.ts).
 *
 * A source page is bibliographic data around the list of what cites the work. Two rules keep the thin and the repeated
 * ones out of the index, with `noindex, follow` so their links still count:
 * - a page in a language other than English repeats the English bibliographic data under translated labels, so only
 *   the English page is ever indexable, and the two are not paired by hreflang;
 * - an English page is indexable only when at least MIN_SOURCE_CITATIONS articles, archive records and corrections
 *   cite the work, so the page has a list worth reading.
 *
 * Indexing only: every source page is still built and linked, and its Markdown rendition, the open data, the MCP and
 * A2A endpoints, search and llms.txt hold every source whatever this says.
 */

import { DEFAULT_LOCALE, type Locale } from '../../i18n/locales';
import type { CitedBy } from '../content/references';

/** The fewest citing articles, archive records and corrections for an English source page to be indexable. */
export const MIN_SOURCE_CITATIONS = 2;

type Citing = Pick<CitedBy, 'articles' | 'entities' | 'corrections'>;

/** How many articles, archive records and corrections cite a source. Quizzes and debates do not count. */
export function sourceCitationTotal(c: Citing | undefined): number {
  return c ? c.articles.length + c.entities.length + c.corrections.length : 0;
}

/** Whether the page of a source in one language may be indexed. */
export function sourceIndexable(locale: Locale, c: Citing | undefined): boolean {
  return locale === DEFAULT_LOCALE && sourceCitationTotal(c) >= MIN_SOURCE_CITATIONS;
}
