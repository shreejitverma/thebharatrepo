import { describe, expect, it } from 'vitest';
import { LISTING_PAGE_SEGMENT, LISTING_PAGE_SIZE, byLetter, filingLetter, filingName, filingPrefix, typeListing, typeListingHref } from './listing';
import { loadContentUncached } from './load';
import { ENTITY_TYPES } from './labels';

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
