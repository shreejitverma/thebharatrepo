import { useSyncExternalStore } from 'react';
import type { KcCoreItem, KcEntryText } from '@/lib/content/kaalchakra';
import { applyNames, decodeCore, isCoreFile, isNamesFile, type KcEntryPack, type KcNamesFile, type KcSearchFile } from '@/lib/content/kaalchakra-files';
import { KC_ITEMS_URL, kcEntryPackUrl, kcNamesUrl, kcSearchUrl } from '@/lib/content/public-data';
import { DEFAULT_LOCALE, localePath, type Locale } from '@/i18n/locales';

type Failure = { ok: false; error: string };
export type ItemsResult = { ok: true; items: KcCoreItem[]; version: string } | Failure;
/** `lang`: BCP 47 tag of the language the text is in when it is a translation; absent for the English text, which an untranslated entry shows in every language. */
export type EntryTextResult = { ok: true; text: KcEntryText; /** What the text was written for (datingsStamp). */ stamp: string; lang?: string } | Failure;
export type SearchTextResult = { ok: true; text: Readonly<Record<string, string>>; version: string } | Failure;
type NamesResult = { ok: true; file: KcNamesFile } | Failure;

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

function assertBrowser(): void {
  if (typeof window === 'undefined') throw new Error('Kaalchakra data loads in the browser only; the page must render its server fallback during prerendering');
}

function fetchJson(url: string): Promise<unknown> {
  return fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<unknown>;
  });
}

function track<T>(work: Promise<T>): Tracked<T | Failure> {
  const p: Tracked<T | Failure> = work.catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
  void p.then((v) => {
    p.settled = v;
    notify();
  });
  return p;
}

let core: Tracked<ItemsResult> | null = null;

/** The core, which every language shares: one request per page load. */
function loadCore(): Tracked<ItemsResult> {
  core ??= track(
    fetchJson(KC_ITEMS_URL).then((file): ItemsResult => {
      if (!isCoreFile(file)) throw new Error('unexpected file format');
      return { ok: true, items: decodeCore(file), version: file.version };
    }),
  );
  return core;
}

const names = new Map<Locale, Tracked<NamesResult>>();

/** The names a translation gives its translated entries; null for English, whose names are in the core. */
function loadNames(locale: Locale): Tracked<NamesResult> | null {
  const url = kcNamesUrl(locale);
  if (!url) return null;
  let p = names.get(locale);
  if (!p) {
    p = track(
      fetchJson(url).then((file): NamesResult => {
        if (!isNamesFile(file)) throw new Error('unexpected file format');
        return { ok: true, file };
      }),
    );
    names.set(locale, p);
  }
  return p;
}

const items = new Map<Locale, Tracked<ItemsResult>>();

/**
 * Every entry as the views draw it in one language: the shared core and, for a translation, its names laid over it and
 * its links pointed at that language's pages. One shared request per language and page load, so React `use` sees the
 * same promise on every render and on client-side navigation back to the Kaalchakra. On failure the error state offers
 * a reload. A names file that fails to load is a failure too: the views are never drawn half in one language by accident.
 */
export function loadItems(locale: Locale): Promise<ItemsResult> {
  assertBrowser();
  let p = items.get(locale);
  if (p) return p;
  const shared = loadCore();
  const translation = loadNames(locale);
  p = translation
    ? track(
        Promise.all([shared, translation]).then(([c, n]): ItemsResult => {
          if (!c.ok) return c;
          if (!n.ok) return { ok: false, error: `names: ${n.error}` };
          // Written by another build (the site was deployed between the two requests), so the lists may not line up.
          if (n.file.version !== c.version) return { ok: false, error: 'the archive was updated while this page loaded' };
          return { ok: true, items: applyNames(c.items, n.file, (path) => localePath(locale, path)), version: c.version };
        }),
      )
    : shared;
  items.set(locale, p);
  return p;
}

const entries = new Map<string, Tracked<EntryTextResult>>();
const entryKey = (id: string, locale: Locale) => `${locale}/${id}`;

const packs = new Map<string, Promise<unknown>>();

/** A pack, requested once per page load: the entries next to an opened one are often in packs already here. A failed request is not kept. */
function loadPack(url: string): Promise<unknown> {
  let p = packs.get(url);
  if (!p) {
    p = fetchJson(url);
    packs.set(url, p);

  }
  return p;
}

async function readEntry(url: string, id: string, lang?: string): Promise<EntryTextResult> {
  const pending = loadPack(url);
  try {
    return validatedEntry(await pending, id, lang);
  } catch (error) {
    if (packs.get(url) === pending) packs.delete(url);
    throw error;
  }
}

function validatedEntry(pack: unknown, id: string, lang?: string): EntryTextResult {
  const entry = typeof pack === 'object' && pack !== null && Object.hasOwn(pack, id) ? (pack as KcEntryPack)[id] : undefined;
  if (!entry) throw new Error('no text for this entry');
  const { stamp, ...text } = entry;
  if (typeof stamp !== 'string' || typeof text.summary !== 'string' || !Array.isArray(text.datings)) throw new Error('unexpected file format');
  return lang ? { ok: true, text, stamp, lang } : { ok: true, text, stamp };
}

/**
 * A translation has the text of only the entries it names, so the request waits for the names file (a small file
 * that arrives with the core) and then reads the translated text or, for an untranslated entry, the English text.
 */
function requestEntry(id: string, locale: Locale): Tracked<EntryTextResult> {
  const translation = loadNames(locale);
  if (!translation) return track(readEntry(kcEntryPackUrl(id), id));
  return track(
    translation.then((n) => {
      if (!n.ok) throw new Error(`names: ${n.error}`);
      const translated = Object.hasOwn(n.file.names, id);
      return readEntry(kcEntryPackUrl(id, translated ? locale : DEFAULT_LOCALE), id, translated ? n.file.lang : undefined);
    }),
  );
}

/**
 * One entry's text, requested once per entry, language and page load. Safe to call during render: it only starts a request.
 * `retry` replaces a failed request with a new one; it leaves a pending or successful one alone.
 */
export function loadEntryText(id: string, locale: Locale, { retry = false } = {}): Promise<EntryTextResult> {
  assertBrowser();
  const key = entryKey(id, locale);
  let p = entries.get(key);
  if (!p || (retry && p.settled?.ok === false)) {
    const replacing = p !== undefined;
    p = requestEntry(id, locale);
    entries.set(key, p);
    // Only a retry changes what the hooks read (a failure becomes pending again); a first request may start during render.
    if (replacing) notify();
  }
  return p;
}

/** The entry's text, or its failure, once its request has settled; undefined until then. Does not start a request. */
export function useEntryTextResult(id: string | undefined, locale: Locale): EntryTextResult | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (id ? entries.get(entryKey(id, locale))?.settled : undefined),
    () => undefined,
  );
}

const search = new Map<Locale, Tracked<SearchTextResult>>();

/** The filter's text for every entry in one language, requested once per page load; `retry` as for loadEntryText. */
export function loadSearchText(locale: Locale, { retry = false } = {}): Promise<SearchTextResult> {
  assertBrowser();
  let p = search.get(locale);
  if (!p || (retry && p.settled?.ok === false)) {
    const replacing = p !== undefined;
    p = track(
      fetchJson(kcSearchUrl(locale)).then((file): SearchTextResult => {
        const f = file as KcSearchFile;
        if (typeof f?.version !== 'string' || typeof f.text !== 'object' || f.text === null) throw new Error('unexpected file format');
        return { ok: true, text: f.text, version: f.version };
      }),
    );
    search.set(locale, p);
    if (replacing) notify();
  }
  return p;
}

/** The search text, or its failure, once its request has settled; undefined until then. Does not start a request. */
export function useSearchTextResult(locale: Locale): SearchTextResult | undefined {
  return useSyncExternalStore(
    subscribe,
    () => search.get(locale)?.settled,
    () => undefined,
  );
}
