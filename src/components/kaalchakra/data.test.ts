import { afterEach, expect, it, vi } from 'vitest';
import { kcNamesUrl } from '@/lib/content/public-data';
import { loadEntryText } from './data';

afterEach(() => vi.unstubAllGlobals());

it.each(['en', 'hi'] as const)('refetches an invalid %s pack on panel retry', async (locale) => {
  vi.stubGlobal('window', {});
  const id = 'person.ashoka';
  let packs = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === kcNamesUrl('hi')) return Response.json({ version: '1', lang: 'hi', names: { [id]: { name: 'अशोक' } } });
    if (++packs === 1) return Response.json(locale === 'en' ? {} : { [id]: { stamp: 2 } });
    return Response.json({ [id]: { stamp: '1', summary: 'ok', datings: [] } });
  });
  expect((await loadEntryText(id, locale)).ok).toBe(false);
  expect(await loadEntryText(id, locale, { retry: true })).toMatchObject({ ok: true, text: { summary: 'ok' } });
  expect(packs).toBe(2);
});
