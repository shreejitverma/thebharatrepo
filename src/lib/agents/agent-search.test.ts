import { describe, expect, it } from 'vitest';
import { createAgentSearch, fold, pagePath, words, type AgentIndex, type AgentRecord } from './agent-search';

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
    expect(s.counts()).toEqual({ entity: 2, article: 1, learning: 1, debate: 0, source: 1, 'lineage-name': 0 });
  });
});

describe('a query that is a whole name', () => {
  const entity = (slug: string, title: string, more: Partial<AgentRecord> = {}): AgentRecord => ({ path: `/archive/person/${slug}`, type: 'entity', title, label: 'People', summary: 'A figure of the epic.', ...more });
  const inLineage = (member: string, title: string, names: string[] = []): AgentRecord => ({ path: `/epic/lineages/line#member-${member}`, type: 'lineage-name', title, label: 'Name in a lineage', summary: 'Named only in a lineage of the Solar house.', names, lineage: 'lineage.line' });
  // In the reverse of the order they should be found in, so nothing rests on the order of the index.
  const names = createAgentSearch({
    site: SITE,
    records: [
      inLineage('nala', 'Nala', ['नल']),
      inLineage('nalaka', 'Nalaka'),
      { path: '/history/nala', type: 'article', title: 'Kings in exile', label: 'History', summary: 'Nala and Rama.', tags: ['nala'] },
      entity('nala-builder', 'Nala (bridge builder)', { shared: ['Nala'], qualifier: 'vanara who builds the bridge' }),
      entity('bahuka', 'Bahuka', { names: ['Naḷa', 'नल'] }),
      { path: '/sources/nala', type: 'source', title: 'The Nala', label: 'Source', summary: 'A. Editor. 1900' },
      entity('nala', 'Nala'),
    ],
  });
  const paths = (query: string, options = {}) => names.search(query, options).map((r) => r.url.replace(SITE, ''));

  it('lists the record titled with it, those that have it, those that share it, the figures only a lineage names, then the rest', () => {
    const found = paths('nala');
    expect(found[0]).toBe('/archive/person/nala');
    expect(new Set(found.slice(1, 3))).toEqual(new Set(['/sources/nala', '/archive/person/bahuka']));
    expect(found.slice(3, 5)).toEqual(['/archive/person/nala-builder', '/epic/lineages/line#member-nala']);
    // A tag is a word of the article and no name of it; a longer name only begins with the query.
    expect(new Set(found.slice(5))).toEqual(new Set(['/history/nala', '/epic/lineages/line#member-nalaka']));
  });

  it('compares names as the site does: accents, case, punctuation and a leading "The" aside', () => {
    for (const query of ['NALA', 'Nāla', 'the Nala', 'Nala.']) expect(paths(query)[0], query).toBe('/archive/person/nala');
    expect(paths('नल')).toEqual(['/archive/person/bahuka', '/epic/lineages/line#member-nala']);
  });

  it('says which lineage names a figure without a record, and gives no Markdown page for it', () => {
    const [found] = names.search('nala', { type: 'lineage-name' });
    expect(found).toEqual({ title: 'Nala', type: 'lineage-name', label: 'Name in a lineage', summary: 'Named only in a lineage of the Solar house.', url: `${SITE}/epic/lineages/line#member-nala`, lineage: 'lineage.line' });
    // Only the names are searched: its house would otherwise return every member.
    expect(names.search('solar')).toEqual([]);
    expect([names.lineageOn('/epic/lineages/line'), names.lineageOn('/epic/lineages'), names.lineageOn('/archive/person/nala')]).toEqual(['lineage.line', undefined, undefined]);
  });

  it('tells namesakes apart by their qualifier, which is searched as the summary is', () => {
    expect(names.search('nala').find((r) => r.url.endsWith('nala-builder'))!.qualifier).toBe('vanara who builds the bridge');
    expect(paths('vanara bridge')).toEqual(['/archive/person/nala-builder']);
  });
});

describe('namesakes that differ by the spelling of a nasal', () => {
  const record = (slug: string, title: string, names: string[], summary = '') => ({ path: `/archive/person/${slug}`, type: 'entity' as const, title, label: 'People', summary, names });
  const namesakes = createAgentSearch({
    site: SITE,
    records: [
      record('kumbha', 'Kumbha', ['कुम्भ'], 'A rakshasa.'),
      record('kumbh-mela', 'Kumbh Mela', [], 'The fair at Prayag, कुंभ.'),
      record('angada', 'Angada', ['अङ्गद']),
      record('guru-angad', 'Guru Angad', ['अंगद']),
      record('kumbhakarna', 'Kumbhakarna', ['कुम्भकर्ण']),
      record('rana-kumbha', 'Rana Kumbha', ['कुंभकर्ण']),
      record('danda', 'Danda', ['दण्ड'], 'A king.'),
      record('danda-studies', 'Danda studies', ['राजा दण्ड']),
      record('dandaka', 'Dandaka forest', ['दण्डक']),
      record('ganga', 'Ganga', ['गङ्गा']),
    ],
  });
  const found = (query: string) => namesakes.search(query).map((r) => r.title);

  it.each([
    ['अङ्गद', ['Angada']],
    ['अंगद', ['Guru Angad']],
    ['कुम्भकर्ण', ['Kumbhakarna']],
    ['कुंभकर्ण', ['Rana Kumbha']],
  ])('finds the record named %s as typed, and not its namesake', (query, titles) => {
    expect(found(query)).toEqual(titles);
  });

  it('puts neither the rakshasa first for the fair nor the fair for the rakshasa', () => {
    expect(found('कुंभ')).not.toContain('Kumbha');
    expect(found('कुंभ')).toContain('Kumbh Mela');
    expect(found('कुम्भ')[0]).toBe('Kumbha');
    expect(found('कुम्भ')).not.toContain('Kumbh Mela');
  });

  it('finds a namesake the index has only in the other spelling, but not as an exact name', () => {
    expect(found('दण्ड')).toEqual(['Danda', 'Danda studies', 'Dandaka forest']);
    // Not only the longer word, which the typed spelling begins too.
    expect(found('दंड').sort()).toEqual(['Danda', 'Danda studies', 'Dandaka forest']);
    // An exact name comes before a better title match; a name in the other spelling is no exact name.
    const ranked = createAgentSearch({ site: SITE, records: [record('king', 'King', ['दण्ड']), record('titled', 'राजा दण्ड', [])] });
    expect(ranked.search('दण्ड')[0].title).toBe('King');
    expect(ranked.search('दंड')[0].title).toBe('राजा दण्ड');
  });

  it('still finds any other word by either spelling, and longer words by their beginning', () => {
    for (const query of ['गङ्गा', 'गंगा']) expect(found(query)).toEqual(['Ganga']);
    for (const query of ['कुम्भक', 'कुंभक']) expect(found(query).sort()).toEqual(['Kumbhakarna', 'Rana Kumbha']);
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
