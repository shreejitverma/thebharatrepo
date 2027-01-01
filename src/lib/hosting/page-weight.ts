/**
 * The weight budget of a page: what its HTML costs a reader on a cheap phone to download, unpack and lay out. Checked
 * over every page of the static export by scripts/check-page-weight.ts, in the build that is deployed; Lighthouse
 * (lighthouserc.js) measures the speed of a few pages, this the size of all of them.
 *
 * Compressed size is zstd at level 3, which is what Cloudflare's edge sends Chrome: recompressing live pages gave the
 * same size to within a few bytes (measured 2027-01-01). KB is 1,000 bytes.
 */

import zlib from 'node:zlib';

export interface PageWeight {
  /** Bytes of HTML as sent, zstd level 3. */
  compressed: number;
  /** Bytes of HTML unpacked. */
  bytes: number;
  /** Elements in the HTML as served, before any script runs. */
  elements: number;
}

export const PAGE_BUDGET: PageWeight = { compressed: 100_000, bytes: 1_500_000, elements: 6_000 };

/**
 * Pages over the budget when it was set, each held to its own ceiling, by its path without the language. A ceiling may
 * only fall, and its line goes once the page is within the budget, which the check then says. Nothing may be added.
 */
export const PAGE_CEILINGS: Readonly<Record<string, PageWeight>> = {
  '/mahabharata/tree': { compressed: 165_000, bytes: 3_200_000, elements: 16_700 },
  '/mahabharata/lineages/compare/yadava': { ...PAGE_BUDGET, elements: 7_300 },
  '/ramayana/tree': { compressed: 116_000, bytes: 1_970_000, elements: 10_900 },
};

/** The elements an HTML document holds: its start tags, without the text of scripts and styles or comments. */
export function countElements(html: string): number {
  return html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?<\/\2>/gi, '$1').replace(/<!--[\s\S]*?-->/g, '').match(/<[a-z]/gi)?.length ?? 0;
}

export function weighPage(html: Buffer): PageWeight {
  return {
    compressed: zlib.zstdCompressSync(html, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 3 } }).length,
    bytes: html.length,
    elements: countElements(html.toString('utf8')),
  };
}

const UNITS: Record<keyof PageWeight, (n: number) => string> = {
  compressed: (n) => `${(n / 1000).toFixed(1)} KB compressed`,
  bytes: (n) => `${(n / 1000).toFixed(0)} KB unpacked`,
  elements: (n) => `${n} elements`,
};

export function weightText(w: PageWeight): string {
  return (Object.keys(UNITS) as (keyof PageWeight)[]).map((k) => UNITS[k](w[k])).join(', ');
}

/** What is over `limit`, in words, or null when nothing is. */
export function overWeight(w: PageWeight, limit: PageWeight): string | null {
  const over = (Object.keys(UNITS) as (keyof PageWeight)[]).filter((k) => w[k] > limit[k]).map((k) => `${UNITS[k](w[k])} (limit ${UNITS[k](limit[k])})`);
  return over.length ? over.join(', ') : null;
}
