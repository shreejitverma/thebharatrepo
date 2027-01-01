import { describe, expect, it } from 'vitest';
import { KIND_LISTING_SEGMENT, LISTING_PAGE_SEGMENT, LISTING_PAGE_SIZE, byEra, byLetter, filingLetter, filingName, filingPrefix, inTimeOrder, kindListingHref, listPaths, paginate, parseListPath, representatives, shorten, typeListing, typeListingHref } from './listing';
import { markdownPagesPattern } from '../hosting/cloudflare';
import { buildKaalchakraIndex } from './kaalchakra';
import { loadContentUncached } from './load';
import { ENTITY_TYPES, KINDS, type Kind } from './labels';

const entry = (id: string, name: string) => ({ id, type: id.split('.')[0] as 'event', name });

describe('record type listings', () => {
  it('puts the first page at the type address and later pages under /page/<n>', () => {
    expect(typeListingHref('event')).toBe('/archive/event');
    expect(typeListingHref('event', 1)).toBe('/archive/event');
    expect(typeListingHref('person', 3)).toBe('/archive/person/page/3');
    expect(() => typeListingHref('event', 0)).toThrow();
    expect(() => typeListingHref('event', 1.5)).toThrow();
  });

  it('files a name without a leading English article, by its first letter without diacritics', () => {
    expect(filingName('The Battle of Plassey')).toBe('Battle of Plassey');
    expect(filingName('An Ode')).toBe('Ode');
    expect(filingName('Theravada')).toBe('Theravada');
    expect(filingLetter('The Battle of Plassey')).toBe('B');
    expect(filingLetter('Āryabhaṭa')).toBe('A');
    expect(filingLetter('śaṅkara')).toBe('S');
    expect(filingLetter('4.2 ka event')).toBe('#');
    expect(filingLetter('अशोक')).toBe('अ');
    expect(filingPrefix('The Battle of Plassey')).toBe('Ba');
    expect(filingPrefix('Śiva')).toBe('Si');
    expect(filingPrefix('अशोक')).toBe('अ');
  });

  it('sorts A to Z in the page language, breaks ties by id and splits into pages', () => {
    const entries = [entry('event.c', 'Cholas'), entry('event.b2', 'Battle'), entry('event.a', 'The Āgra Fort'), entry('event.b1', 'battle'), entry('person.x', 'Aaron')];
    const pages = typeListing(entries, 'event', 'en', 2);
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
    expect(pages.map((p) => p.entries.map((e) => e.id))).toEqual([['event.a', 'event.b1'], ['event.b2', 'event.c']]);
    expect(typeListing(entries, 'site', 'en')).toEqual([]);
    expect(byLetter(pages.flatMap((p) => p.entries)).map((g) => [g.letter, g.entries.length])).toEqual([['A', 1], ['B', 2], ['C', 1]]);
  });

  it('leaves an index item with no type, such as a wheel cluster, out of every listing', () => {
    const entries = [entry('event.a', 'Ashoka'), { id: 'cluster.ramayana', name: 'Ramayana' }];
    expect(ENTITY_TYPES.flatMap((type) => typeListing(entries, type, 'en')).flatMap((p) => p.entries.map((e) => e.id))).toEqual(['event.a']);
  });

  it('lists every record of the archive exactly once, on pages of at most the page size, in every type', () => {
    const g = loadContentUncached();
    const entries = [...g.entities.values()].map((e) => ({ id: e.id, type: e.type, name: e.names.en }));
    const listed = ENTITY_TYPES.flatMap((type) => typeListing(entries, type, 'en')).flatMap((p) => {
      expect(p.entries.length).toBeLessThanOrEqual(LISTING_PAGE_SIZE);
      return p.entries.map((e) => e.id);
    });
    expect(listed.length).toBe(g.entities.size);
    expect(new Set(listed).size).toBe(g.entities.size);
  });

  it('has no record whose slug would collide with the listing page directory', () => {
    const g = loadContentUncached();
    expect([...g.entities.keys()].filter((id) => id.split('.')[1] === LISTING_PAGE_SEGMENT)).toEqual([]);
  });
});

describe('lists by kind', () => {
  const at = (id: string, scholarship: number | null, tradition: number | null = null, kind: Kind = 'person') => ({ id, kind, anchor: { scholarship, tradition } });

  it('has its own addresses, which no pattern for a record page takes', () => {
    expect(kindListingHref('person')).toBe('/archive/by-kind/person');
    expect(kindListingHref('person', 2)).toBe('/archive/by-kind/person/page/2');
    expect(ENTITY_TYPES).not.toContain(KIND_LISTING_SEGMENT);
    // The Worker would answer a request for Markdown there from a file that does not exist.
    expect('/archive/by-kind/person').not.toMatch(new RegExp(`^(?:${markdownPagesPattern()})$`));
    expect('/archive/person/ashoka').toMatch(new RegExp(`^(?:${markdownPagesPattern()})$`));
  });

  it('reads back the path segments of a page, and nothing that is not one', () => {
    for (const path of listPaths('person', 3)) expect(parseListPath(path)).toEqual({ group: 'person', page: path.length === 1 ? 1 : Number(path[2]) });
    for (const path of [[], ['a', 'page'], ['a', 'page', '1'], ['a', 'page', '0'], ['a', 'page', '02'], ['a', 'page', 'x'], ['a', 'pages', '2'], ['a', 'page', '2', 'b']]) expect(parseListPath(path), path.join('/')).toBeNull();
  });

  it('puts what only tradition dates first, then the rest in time order, ties by id, under their eras', () => {
    const list = inTimeOrder([at('b', 300), at('a', 300), at('old', -2000), at('told', null, -3100), at('told-first', null, -2_000_000), at('site', 0, null, 'site'), at('both', 1900, -3100)], 'person');
    expect(list.map((e) => e.id)).toEqual(['told-first', 'told', 'old', 'a', 'b', 'both']);
    expect(byEra(list).map((g) => [g.era, g.entries.map((e) => e.id)])).toEqual([['tradition', ['told-first', 'told']], ['harappan-vedic', ['old']], ['classical', ['a', 'b']], ['early-modern', ['both']]]);
  });

  it('chooses the best entry of each era, then the best of the rest, and gives them in time order', () => {
    const score: Record<string, number> = { e1: 90, e2: 80, e3: 70, c1: 1, c2: 5, m1: 3 };
    const list = [at('e1', -3100), at('e2', -3100), at('e3', -3100), at('c1', 100), at('c2', 200), at('m1', 1000)];
    const pick = (n: number) => representatives(list, (e) => score[e.id], n).map((e) => e.id);
    expect(pick(4)).toEqual(['e1', 'e2', 'c2', 'm1']);
    // Fewer places than eras: the eras whose best entry is best connected.
    expect(pick(2)).toEqual(['e1', 'c2']);
    expect(pick(10)).toEqual(list.map((e) => e.id));
  });

  it('lists every record of the archive exactly once across the kinds', () => {
    const g = loadContentUncached();
    const index = buildKaalchakraIndex(g).filter((i) => i.type);
    const listed = KINDS.flatMap((kind) => paginate(inTimeOrder(index, kind), LISTING_PAGE_SIZE)).flatMap((page) => {
      expect(page.length).toBeLessThanOrEqual(LISTING_PAGE_SIZE);
      expect(byEra(page).flatMap((g) => g.entries)).toEqual(page);
      return page.map((e) => e.id);
    });
    expect([...listed].sort()).toEqual([...g.entities.keys()].sort());
  });

  it('cuts a text at a word, and only when it is too long', () => {
    expect(shorten('one two three', 13)).toBe('one two three');
    expect(shorten('one two three four', 13)).toBe('one two...');
    expect(shorten('one two, three four', 14)).toBe('one two...');
  });
});
