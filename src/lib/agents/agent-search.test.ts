import { describe, expect, it } from 'vitest';
import { createAgentSearch, fold, pagePath, words, type AgentIndex } from './agent-search';

const SITE = 'https://www.thebharatrepo.com';

const index: AgentIndex = {
  site: SITE,
  records: [
    { path: '/archive/person/ashoka', type: 'entity', title: 'Ashoka', label: 'People', summary: 'The third Maurya emperor, who proclaimed dhamma in edicts.', names: ['Aśoka', 'अशोक'], when: 'c. 273 to 232 BCE' },
    { path: '/archive/text/ashokan-edicts', type: 'entity', title: 'Edicts of Ashoka', label: 'Texts', summary: 'Inscriptions on rocks and pillars across the subcontinent.' },
    { path: '/history/the-mauryas', type: 'article', title: 'The Mauryas', label: 'History', summary: 'How Chandragupta and Ashoka built the first pan-Indian empire.' },
    { path: '/sources/thapar-2012-asoka-decline-mauryas', type: 'source', title: 'Asoka and the Decline of the Mauryas', label: 'Source', summary: 'Romila Thapar. 2012. Oxford University Press' },
    { path: '/learn/zero-adult', type: 'learning', title: 'Zero and Indian mathematics', label: 'Learning path, full level', summary: 'From Pingala to Brahmagupta.' },
  ],
};
const s = createAgentSearch(index);

describe('agent search', () => {
  it('folds accents and case, and splits words in any script', () => {
    expect(fold('Aśoka')).toBe('asoka');
    expect(words('Valmiki Rāmāyaṇa, अशोक!')).toEqual(['valmiki', 'ramayana', 'अशोक']);
    expect(words('गङ्गा')).toEqual(words('गंगा'));
  });

  it('finds a record by any of its names, accents ignored, Devanagari included', () => {
    expect(s.search('asoka')[0].title).toBe('Ashoka');
    expect(s.search('अशोक')[0].title).toBe('Ashoka');
  });

  it('puts the record whose whole title is the query first, then ranks title matches above summary matches', () => {
    expect(s.search('Edicts of Ashoka').map((r) => r.title)[0]).toBe('Edicts of Ashoka');
    const ashoka = s.search('ashoka').map((r) => r.title);
    expect(ashoka[0]).toBe('Ashoka');
    expect(ashoka.indexOf('Edicts of Ashoka')).toBeLessThan(ashoka.indexOf('The Mauryas'));
  });

  it('needs every word to match, and matches a word by its beginning from three letters', () => {
    expect(s.search('ashoka brahmagupta')).toEqual([]);
    expect(s.search('maury').map((r) => r.title)).toContain('The Mauryas');
    expect(s.search('ma')).toEqual([]);
  });

  it('filters by type and caps the limit', () => {
    expect(s.search('ashoka', { type: 'article' }).map((r) => r.type)).toEqual(['article']);
    expect(s.search('ashoka', { limit: 1 })).toHaveLength(1);
    expect(s.search('ashoka', { limit: 10_000 }).length).toBeLessThanOrEqual(50);
  });

  it('gives every result an absolute page URL and Markdown URL, and the dating when there is one', () => {
    expect(s.search('ashoka')[0]).toEqual({
      title: 'Ashoka',
      type: 'entity',
      label: 'People',
      when: 'c. 273 to 232 BCE',
      summary: 'The third Maurya emperor, who proclaimed dhamma in edicts.',
      url: `${SITE}/archive/person/ashoka`,
      markdownUrl: `${SITE}/archive/person/ashoka.md`,
    });
  });

  it('returns nothing for a query without words', () => {
    expect(s.search('  ,;!  ')).toEqual([]);
  });

  it('browses one type a page at a time, and counts every type', () => {
    const first = s.browse('entity', 0, 1);
    expect(first).toMatchObject({ total: 2, offset: 0, nextOffset: 1 });
    expect(s.browse('entity', 1, 1).nextOffset).toBeNull();
    expect(s.counts()).toEqual({ entity: 2, article: 1, learning: 1, debate: 0, source: 1 });
  });
});

describe('pagePath', () => {
  it('takes a path, a site URL on either host, with or without .md or a trailing slash', () => {
    expect(pagePath('/archive/person/ashoka', SITE)).toBe('/archive/person/ashoka');
    expect(pagePath('archive/person/ashoka.md', SITE)).toBe('/archive/person/ashoka');
    expect(pagePath('https://thebharatrepo.com/archive/person/ashoka/', SITE)).toBe('/archive/person/ashoka');
    expect(pagePath('/', SITE)).toBe('/');
    expect(pagePath('/home.md', SITE)).toBe('/');
  });

  it('refuses another site, and anything that is not a plain path', () => {
    expect(pagePath('https://example.com/archive/person/ashoka', SITE)).toBeNull();
    expect(pagePath('/archive/../../etc', SITE)).toBeNull();
    expect(pagePath('/search?q=x', SITE)).toBeNull();
    expect(pagePath('   ', SITE)).toBeNull();
  });
});
