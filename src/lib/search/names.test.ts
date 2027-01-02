import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexUpdatedError, pinCurrent, type PagefindSearchResponse } from './pagefind';
import { emptySelection } from './facets';
import { NAME_PACKS, hitsIn, loadNamePack, namePackOf, packNames, startOf, type NamedRecord } from './names';
import { exactHash, exactKey, exactValues, nameOnlyValues } from './normalise';

const record = (id: string, filters: Record<string, string[]> = { kind: ['person'] }): NamedRecord => ({ id, url: `/archive/${id}`, meta: { title: id }, filters, start: startOf(`${id} ${'word '.repeat(40)}`) });
const packs = packNames([
  { record: record('mahavira'), values: exactValues('Mahavira', ['Mahāvīra', 'Vardhamana']) },
  { record: record('mahavira-mathematician', { kind: ['person'], grade: ['B'] }), values: exactValues('Mahavira (mathematician)', ['Mahāvīra'], { shared: ['Mahavira'] }) },
  { record: record('book', { kind: ['source'] }), values: exactValues('Mahavira', [], { titleIsAlias: true }) },
  { record: record('listed', { kind: ['lineage-name'], house: ['Kuru'] }), values: nameOnlyValues(['Mahavira']) },
]);
const ask = (query: string, filters = emptySelection()) => hitsIn(packs.get(namePackOf(exactHash(exactKey(query))))!, query, filters);
const ids = (groups: { id: string }[][]) => groups.map((g) => g.map((r) => r.id));

describe('the name index', () => {
  it('says who bears a name, best first: titled with it, named it alone, sharing it, only named it by a lineage', () => {
    expect(ids(ask('mahavira').groups)).toEqual([['mahavira'], ['mahavira-mathematician', 'book'], [], ['listed']]);
    expect(ids(ask('The VARDHAMANA.').groups)).toEqual([[], ['mahavira'], [], []]);
    expect(ask('nobody').groups.flat()).toEqual([]);
    expect(ask(' . ')).toEqual({ groups: [], counts: {} });
  });

  it('rejects an unknown fragment hash but preserves unranked alternate names from the same index', async () => {
    const [hit] = ask('vardhamana').groups.flat();
    const old = { ...hit, id: 'old' };
    const pagefind = { search: async (): Promise<PagefindSearchResponse> => ({ results: [old], filters: {}, totalFilters: {}, unfilteredResultCount: 1 }) };
    await expect(pinCurrent(pagefind, [old], [[hit]])).rejects.toBeInstanceOf(IndexUpdatedError);
    await expect(pinCurrent(pagefind, [], [[old]])).resolves.toEqual([old]);
  });

  it('keeps to the selected filters, and counts what it found by facet', () => {
    expect(ask('mahavira').counts).toEqual({ kind: { person: 2, source: 1, 'lineage-name': 1 }, grade: { B: 1 } });
    expect(ids(ask('mahavira', { ...emptySelection(), kind: ['source'] }).groups)).toEqual([[], ['book'], [], []]);
    expect(ask('mahavira', { ...emptySelection(), kind: ['person'], grade: ['A'] }).groups.flat()).toEqual([]);
  });

  it('gives a result that reads like Pagefind\'s: an excerpt of the first words, escaped, with more text to follow', async () => {
    const [result] = hitsIn(packNames([{ record: { ...record('x'), start: startOf(`<b> & ${'word '.repeat(40)}`) }, values: exactValues('X') }]).get(namePackOf(exactHash('x')))!, 'x', emptySelection()).groups[0];
    const data = await result.data();
    expect(data.excerpt.startsWith('&lt;b&gt; &amp; word')).toBe(true);
    expect(data.excerpt.split(' ')).toHaveLength(28);
    expect(data.content.split(' ')).toHaveLength(34);
  });

  it('files every mark of a name in one pack, and always has every pack', () => {
    expect(packs.size).toBe(NAME_PACKS);
    const hash = exactHash('mahavira');
    expect(new Set([hash, `~${hash}`, `=${hash}`, `+${hash}`].map(namePackOf)).size).toBe(1);
  });
});

describe('reading the name index', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks once for the one pack of a query, and again after a failure', async () => {
    const asked: string[] = [];
    let ok = false;
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return ok ? Response.json({ values: {}, records: [] }) : new Response(null, { status: 500 }); });
    expect(loadNamePack('/pagefind/', ' - ')).toBeNull();
    await expect(loadNamePack('/hi/pagefind/', 'Ashoka')).rejects.toThrow(/answered 500/);
    ok = true;
    await loadNamePack('/hi/pagefind/', 'Ashoka');
    await loadNamePack('/hi/pagefind/', 'ashoka.');
    const url = `/hi/pagefind/names/${namePackOf(exactHash('ashoka'))}.json`;
    expect(asked).toEqual([url, url, url]);
  });

  it('retries a transient failure once before returning the exact matches', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json({ values: {}, records: [] }));
    vi.stubGlobal('fetch', fetch);
    await expect(loadNamePack('/pagefind/', 'Mahavira')).resolves.toEqual({ values: {}, records: [] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
