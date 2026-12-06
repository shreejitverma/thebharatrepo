import type { KcItem } from '@/lib/content/kaalchakra';
import { kcItemsUrl } from '@/lib/content/public-data';
import type { Locale } from '@/i18n/locales';

export type ItemsResult = { ok: true; items: KcItem[] } | { ok: false; error: string };

const pending = new Map<Locale, Promise<ItemsResult>>();

/**
 * One shared request per language and page load, so React `use` sees the same promise on every render and on client-side
 * navigation back to the Kaalchakra. A failure is cached too: retrying in render would loop, so the error
 * state offers a reload instead.
 */
export function loadItems(locale: Locale): Promise<ItemsResult> {
  if (typeof window === 'undefined') throw new Error('Kaalchakra items load in the browser only; the page must render its server fallback during prerendering');
  let request = pending.get(locale);
  if (request) return request;
  request = fetch(kcItemsUrl(locale))
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<KcItem[]>;
    })
    .then(
      (items): ItemsResult => ({ ok: true, items }),
      (e: unknown): ItemsResult => ({ ok: false, error: e instanceof Error ? e.message : String(e) }),
    );
  pending.set(locale, request);
  return request;
}
