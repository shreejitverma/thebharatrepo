import { describe, expect, it, vi } from 'vitest';
import { buildKaalchakraIndex, type KcCoreItem, type KcItem } from './kaalchakra';
import { applyNames, datingsStamp, decodeCore, encodeCore, encodeEntryText, encodeNames, encodeSearch, isCoreFile, isNamesFile, packEntries, searchTextOf } from './kaalchakra-files';
import { KC_ENTRY_PACKS, kcEntryPackUrl } from './public-data';
import { localizeGraph } from './translations';
import { LOCALES, LOCALE_CODES, DEFAULT_LOCALE, localePath } from '../../i18n/locales';

// Parses the whole corpus (about 2,100 entities and growing), which takes seconds on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

/** What the views read of an item: KcCoreItem's fields, as the full index has them. */
function coreOf(i: KcItem): KcCoreItem {
  return JSON.parse(
    JSON.stringify({
      id: i.id,
      kind: i.kind,
      name: i.name,
      place: i.place,
      extents: i.extents?.map((x) => ({ ...x, note: undefined })),
      routes: i.routes?.map((r) => ({ ...r, note: undefined })),
      href: i.href,
      datings: i.datings.map((d) => ({ ...d, label: undefined, note: undefined })),
      anchor: i.anchor,
      cluster: i.cluster,
      members: i.members,
    }),
  );
}

describe('the Kaalchakra files', async () => {
  const { loadContentUncached } = await import('./load');
  const graph = loadContentUncached();
  const items = buildKaalchakraIndex(graph);

  it('rejects notes after a precision-only or circa-only change', () => {
    const item = items.find((i) => i.datings.length)!;
    const dating = { ...item.datings[0], precision: 'year' as const, circa: false };
    const original = encodeEntryText({ ...item, datings: [dating] }).stamp;
    for (const change of [{ precision: 'century' as const }, { circa: true }]) {
      const core = decodeCore(encodeCore([{ ...item, datings: [{ ...dating, ...change }] }], 'new'));
      expect(datingsStamp(core[0].datings)).not.toBe(original);
    }
  });

  it('decode the core to exactly what the full index gives the views, for every entry', () => {
    const file = JSON.parse(JSON.stringify(encodeCore(items, 'v1')));
    expect(isCoreFile(file)).toBe(true);
    expect(file.version).toBe('v1');
    expect(JSON.parse(JSON.stringify(decodeCore(file)))).toEqual(items.map(coreOf));
  });

  it('keep the text out of the core', () => {
    const core = JSON.stringify(encodeCore(items, 'v1'));
    const withSummary = items.find((i) => i.summary.length > 80)!;
    expect(core).not.toContain(withSummary.summary);
    for (const key of ['"summary"', '"teen"', '"kids"', '"note"', '"iast"', '"native"', '"region"', '"href"', '"anchor"', '"lens"']) expect(core, key).not.toContain(key);
  });

  it('pack the texts so that each is where the page looks, and an edit changes one pack', () => {
    const packs = packEntries(items);
    expect(packs.size).toBe(KC_ENTRY_PACKS);
    expect([...packs.values()].reduce((n, p) => n + Object.keys(p).length, 0)).toBe(items.length);
    for (const i of items) expect(packs.get(kcEntryPackUrl(i.id).split('/').pop()!.replace('.json', ''))?.[i.id].summary, i.id).toBe(i.summary);
    // Spread evenly: the fullest pack is not many times the average one.
    expect(Math.max(...[...packs.values()].map((p) => Object.keys(p).length))).toBeLessThan((4 * items.length) / KC_ENTRY_PACKS);
    const edited = packEntries(items.map((i, k) => (k === 7 ? { ...i, summary: 'Edited.' } : i)));
    expect([...packs].filter(([name, pack]) => JSON.stringify(pack) !== JSON.stringify(edited.get(name)))).toHaveLength(1);
  });

  it('give each entry its text, with dating labels and notes in the order of its datings', () => {
    const decoded = new Map(decodeCore(encodeCore(items, 'v1')).map((i) => [i.id, i]));
    for (const i of items) {
      const { stamp, ...text } = JSON.parse(JSON.stringify(encodeEntryText(i)));
      // What the page works out from the core it has is what the build wrote.
      expect(stamp).toBe(datingsStamp(decoded.get(i.id)!.datings));
      expect(text.summary).toBe(i.summary);
      expect(text.teen).toBe(i.teen);
      expect(text.kids).toBe(i.kids);
      expect(text.native).toBe(i.native);
      expect(text.iast).toBe(i.iast);
      expect(text.datings).toHaveLength(i.datings.length);
      text.datings.forEach((d: { label?: string; note?: string }, k: number) => {
        expect(d.label).toBe(i.datings[k].label);
        expect(d.note).toBe(i.datings[k].note);
      });
    }
  });

  it('let the filter match what it always matched: the name, the other names, the region and the summary', () => {
    const search = encodeSearch(items, 'v1');
    expect(Object.keys(search.text)).toHaveLength(items.length);
    for (const i of items.slice(0, 200)) {
      expect(`${i.name} ${search.text[i.id]}`).toBe(`${i.name} ${i.iast ?? ''} ${i.native ?? ''} ${i.region ?? ''} ${i.summary}`);
    }
    expect(searchTextOf({ summary: 'A stone pillar.', region: 'Bihar' })).toBe('  Bihar A stone pillar.');
  });

  it('reject a file in the old format (a bare array of items)', () => {
    expect(isCoreFile(items.slice(0, 2))).toBe(false);
    expect(isCoreFile(null)).toBe(false);
  });

  describe.each(LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE))('in %s, over the shared core', (locale) => {
    // Every entry has a translation, so one goes without here, for what an untranslated one is shown as.
    const all = graph.translations.get(locale)!;
    const bare = [...all.entities.keys()].find((id) => graph.entities.get(id)!.location)!;
    const without = { ...all, entities: new Map([...all.entities].filter(([id]) => id !== bare)) };
    const lg = localizeGraph({ ...graph, translations: new Map([[locale, without]]) }, locale);
    const localized = buildKaalchakraIndex(lg, (path) => localePath(locale, path));
    const translated = localized.filter((i) => lg.state(i.id) !== 'fallback');
    const lang = LOCALES[locale].htmlLang;
    const names = JSON.parse(JSON.stringify(encodeNames(items, translated, 'v1', lang)));
    const core = decodeCore(JSON.parse(JSON.stringify(encodeCore(items, 'v1'))));
    const shown = applyNames(core, names, (path) => localePath(locale, path));

    it('has translated entries to check', () => {
      expect(translated.length).toBeGreaterThan(0);
      expect(translated.some((i) => i.extents?.length && i.routes?.length)).toBe(true);
    });

    it('the names file names exactly the translated entries, and only what differs from the core', () => {
      expect(isNamesFile(names)).toBe(true);
      expect(names.lang).toBe(lang);
      expect(Object.keys(names.names).sort()).toEqual(translated.map((i) => i.id).sort());
      const english = new Map(items.map((i) => [i.id, i]));
      for (const t of translated) {
        const n = names.names[t.id];
        expect(n.name).toBe(t.name);
        if (n.place !== undefined) expect(n.place).not.toBe(english.get(t.id)!.place?.name);
      }
    });

    it('the core with the names laid over it is what the full index of that language gives the views, for every entry', () => {
      const byId = new Map(localized.map((i) => [i.id, i]));
      const ids = new Set(translated.map((i) => i.id));
      expect(shown).toHaveLength(localized.length);
      for (const s of shown) {
        const { lang: tagged, ...rest } = s;
        expect(JSON.parse(JSON.stringify(rest)), s.id).toEqual(coreOf(byId.get(s.id)!));
        // A translated entry says which language its name is in; an untranslated one keeps the core's English and no tag.
        expect(tagged, s.id).toBe(ids.has(s.id) ? lang : undefined);
      }
    });

    it('an untranslated entry keeps the English name and gets a link in that language', () => {
      const english = core.find((i) => i.id === bare)!;
      expect(translated.some((i) => i.id === bare)).toBe(false);
      const there = shown.find((i) => i.id === english.id)!;
      expect(there.name).toBe(english.name);
      expect(there.href).toBe(localePath(locale, english.href));
    });

    it('a names list of another length, from another build, is not laid over the wrong shapes', () => {
      const withRoutes = translated.find((i) => i.routes?.length)!;
      const broken = { ...names, names: { ...names.names, [withRoutes.id]: { ...names.names[withRoutes.id], routes: ['only one', 'two', 'three', 'four', 'five'], extents: [] } } };
      const there = applyNames(core, broken, (path) => path).find((i) => i.id === withRoutes.id)!;
      const original = core.find((i) => i.id === withRoutes.id)!;
      expect(there.routes).toEqual(original.routes);
      expect(there.extents).toEqual(original.extents);
    });

    it('the filter finds a translated entry by its translated text and by its English name', () => {
      const english = new Map(items.map((i) => [i.id, i.name]));
      const search = encodeSearch(localized, 'v1', new Map(translated.map((i) => [i.id, english.get(i.id)!])));
      expect(Object.keys(search.text)).toHaveLength(items.length);
      for (const t of translated) {
        expect(search.text[t.id]).toContain(t.summary);
        if (english.get(t.id) !== t.name) expect(search.text[t.id].startsWith(`${english.get(t.id)} `)).toBe(true);
      }
      const untranslated = localized.find((i) => i.id === bare)!;
      expect(search.text[untranslated.id]).toBe(searchTextOf(untranslated));
    });

    it('rejects a file that is not a names file', () => {
      expect(isNamesFile({ version: 'v1', items: [] })).toBe(false);
      expect(isNamesFile({ version: 'v1', lang, names: { a: {} } })).toBe(false);
      expect(isNamesFile(null)).toBe(false);
    });
  });
});
