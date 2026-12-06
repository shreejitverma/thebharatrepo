/**
 * URLs of the static files scripts/build-content.ts writes into public/ (run by `npm run build` and predev).
 * A plain module, so server components can import the values: a constant exported from a 'use client' file would arrive as a client reference.
 * The files and their encoding are described in kaalchakra-files.ts.
 */

/** The Kaalchakra core: every entry with what the views draw from, fetched by the client instead of being inlined in the page. */
export const KC_ITEMS_URL = '/data/kaalchakra.json';

/** Directory of the per-entry text files, one per entry, read when the panel opens an entry. */
export const KC_ENTRY_DIR = '/data/kaalchakra';

/** The text the Kaalchakra filter matches besides names, read when the filter is used. */
export const KC_SEARCH_URL = '/data/kaalchakra-search.json';

/** One entry's text file. Entity ids are lower-case letters, digits, dashes and one dot, all safe in a path. */
export function kcEntryTextUrl(id: string): string {
  return `${KC_ENTRY_DIR}/${id}.json`;
}
