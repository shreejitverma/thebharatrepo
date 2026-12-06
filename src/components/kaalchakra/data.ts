import { useSyncExternalStore } from 'react';
import type { KcCoreItem, KcEntryText } from '@/lib/content/kaalchakra';
import { decodeCore, isCoreFile, type KcEntryFile, type KcSearchFile } from '@/lib/content/kaalchakra-files';
import { KC_ITEMS_URL, KC_SEARCH_URL, kcEntryTextUrl } from '@/lib/content/public-data';

export type ItemsResult = { ok: true; items: KcCoreItem[]; version: string } | { ok: false; error: string };
export type EntryTextResult = { ok: true; text: KcEntryText; version: string } | { ok: false; error: string };
export type SearchTextResult = { ok: true; text: Readonly<Record<string, string>>; version: string } | { ok: false; error: string };

/**
 * A request whose outcome is recorded on its promise once settled, so a component can read a loaded file
 * synchronously (the hooks below) as well as wait for it with React's `use`. Requests never reject: a failure settles as a
 * result with ok: false, and stays cached, so a render that waits on it with `use` cannot start a request loop.
 * Retrying is an explicit, separate call (`retry`), made from an event handler.
 */
type Tracked<T> = Promise<T> & { settled?: T };

/** Components reading the entry and search text re-render when a request settles or is replaced. */
const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notify() {
  for (const l of listeners) l();
}

function request<T>(url: string, parse: (file: unknown) => T): Tracked<T | { ok: false; error: string }> {
  if (typeof window === 'undefined') throw new Error('Kaalchakra data loads in the browser only; the page must render its server fallback during prerendering');
  const p: Tracked<T | { ok: false; error: string }> = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<unknown>;
    })
    .then(parse)
    .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
  void p.then((v) => {
    p.settled = v;
    notify();
  });
  return p;
}

let items: Tracked<ItemsResult> | null = null;

/**
 * The core: one shared request per page load, so React `use` sees the same promise on every render and on client-side
 * navigation back to the Kaalchakra. On failure the error state offers a reload.
 */
export function loadItems(): Promise<ItemsResult> {
  items ??= request(KC_ITEMS_URL, (file): ItemsResult => {
    if (!isCoreFile(file)) throw new Error('unexpected file format');
    return { ok: true, items: decodeCore(file), version: file.version };
  });
  return items;
}

const entries = new Map<string, Tracked<EntryTextResult>>();

function parseEntry(file: unknown): EntryTextResult {
  const { version, ...text } = file as KcEntryFile;
  if (typeof version !== 'string' || typeof text.summary !== 'string' || !Array.isArray(text.datings)) throw new Error('unexpected file format');
  return { ok: true, text, version };
}

/**
 * One entry's text, requested once per entry and page load. Safe to call during render: it only starts a request.
 * `retry` replaces a failed request with a new one; it leaves a pending or successful one alone.
 */
export function loadEntryText(id: string, { retry = false } = {}): Promise<EntryTextResult> {
  let p = entries.get(id);
  if (!p || (retry && p.settled?.ok === false)) {
    const replacing = p !== undefined;
    p = request(kcEntryTextUrl(id), parseEntry);
    entries.set(id, p);
    // Only a retry changes what the hooks read (a failure becomes pending again); a first request may start during render.
    if (replacing) notify();
  }
  return p;
}

/** The entry's text, or its failure, once its request has settled; undefined until then. Does not start a request. */
export function useEntryTextResult(id: string | undefined): EntryTextResult | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (id ? entries.get(id)?.settled : undefined),
    () => undefined,
  );
}

let search: Tracked<SearchTextResult> | null = null;

/** The filter's text for every entry, requested once per page load; `retry` as for loadEntryText. */
export function loadSearchText({ retry = false } = {}): Promise<SearchTextResult> {
  if (!search || (retry && search.settled?.ok === false)) {
    const replacing = search !== null;
    search = request(KC_SEARCH_URL, (file): SearchTextResult => {
      const f = file as KcSearchFile;
      if (typeof f?.version !== 'string' || typeof f.text !== 'object' || f.text === null) throw new Error('unexpected file format');
      return { ok: true, text: f.text, version: f.version };
    });
    if (replacing) notify();
  }
  return search;
}

/** The search text, or its failure, once its request has settled; undefined until then. Does not start a request. */
export function useSearchTextResult(): SearchTextResult | undefined {
  return useSyncExternalStore(
    subscribe,
    () => search?.settled,
    () => undefined,
  );
}
