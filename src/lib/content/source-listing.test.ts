import { describe, expect, it } from 'vitest';
import { loadContentUncached } from './load';
import { OTHER_LETTER, SOURCE_LISTS, SOURCE_PAGE_SIZE, sourceFilingName, sourceGroups, sourceLetter, sourceListHref } from './source-listing';
import { MESSAGES } from '../../i18n/messages';
import { SOURCE_TYPES } from './schema';

const work = (id: string, authors: string[], title: string, type: 'book' | 'web' = 'book', rest: { editors?: string[]; publisher?: string } = {}) => ({ id, type, authors, editors: [], title, ...rest });

describe('bibliography lists', () => {
  it('files a work under the first word its citation prints', () => {
    expect(sourceLetter(work('src.a', ['Romila Thapar'], 'Asoka'))).toBe('r');
    expect(sourceLetter(work('src.b', ['Āryabhaṭa'], 'Āryabhaṭīya'))).toBe('a');
    expect(sourceLetter(work('src.c', [], 'Kargil War', 'web', { publisher: 'The Clinton Library' }))).toBe('c');
    expect(sourceLetter(work('src.d', [], 'Essays', 'book', { editors: ['Zoe Editor'] }))).toBe('z');
    expect(sourceFilingName(work('src.e', [], '‘It all comes from me’'))).toMatch(/^It all/);
    expect(sourceLetter(work('src.f', [], '13 Dec 1946'))).toBe(OTHER_LETTER);
    expect(sourceLetter(work('src.g', ['अशोक'], 'लेख'))).toBe(OTHER_LETTER);
  });

  it('gives the letters in order with the rest last, the types in the order of the schema, and pages of a size', () => {
    const works = [work('src.1', [], '1857'), work('src.z', ['Zed'], 'Z', 'web'), work('src.a2', ['Anna'], 'B'), work('src.a1', ['Anna'], 'B'), work('src.a3', ['Arun'], 'C')];
    expect(sourceGroups(works, 'by-letter', 2).map((g) => [g.group, g.pages.map((p) => p.map((s) => s.id))])).toEqual([
      ['a', [['src.a1', 'src.a2'], ['src.a3']]],
      ['z', [['src.z']]],
      [OTHER_LETTER, [['src.1']]],
    ]);
    expect(sourceGroups(works, 'by-type').map((g) => [g.group, g.sources.length])).toEqual([['book', 4], ['web', 1]]);
    expect(sourceListHref('by-letter', 'a', 2)).toBe('/sources/by-letter/a/page/2');
  });

  it('holds every source of the archive once in each list, and no source slug collides with a list', () => {
    const g = loadContentUncached();
    for (const list of SOURCE_LISTS) {
      const ids = sourceGroups(g.sources.values(), list).flatMap((group) => group.pages).flatMap((page) => {
        expect(page.length).toBeLessThanOrEqual(SOURCE_PAGE_SIZE);
        return page.map((s) => s.id);
      });
      expect(ids.sort()).toEqual([...g.sources.keys()].sort());
      expect(g.sources.has(`src.${list}`)).toBe(false);
    }
  });

  it('names every type of source in every language', () => {
    for (const messages of Object.values(MESSAGES)) expect(Object.keys(messages.sources.index.types)).toEqual([...SOURCE_TYPES]);
  });
});
