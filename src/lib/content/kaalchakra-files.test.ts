import { describe, expect, it, vi } from 'vitest';
import { buildKaalchakraIndex, type KcCoreItem, type KcItem } from './kaalchakra';
import { decodeCore, encodeCore, encodeEntryText, encodeSearch, isCoreFile, searchTextOf } from './kaalchakra-files';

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
    }),
  );
}

describe('the Kaalchakra files', async () => {
  const { loadContentUncached } = await import('./load');
  const items = buildKaalchakraIndex(loadContentUncached());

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

  it('give each entry its text, with dating labels and notes in the order of its datings', () => {
    for (const i of items) {
      const { version, ...text } = JSON.parse(JSON.stringify(encodeEntryText(i, 'v1')));
      expect(version).toBe('v1');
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
});
