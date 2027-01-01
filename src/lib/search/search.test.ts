import { describe, expect, it } from 'vitest';
import { FACETS, FACET_VALUES, activeFilterCount, parseSearchParams, toPagefindFilters, toSearchParams, withoutFacet } from './facets';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SearchIndexMeta from '@/components/SearchIndexMeta';
import { LOCALE_CODES } from '@/i18n/locales';
import { getMessages } from '@/i18n/messages';
import { fnv1a } from '../hash';
import { ALIAS_MARK, EXACT_ATTRIBUTE, aliasValue, exactValues, exactHash, exactKey, exactKeys, foldNasals, lookupValues, nameOnlyValues, nasalSpellings, normaliseWord, sharedNames } from './normalise';
import { exactHits, excerptParts, excerptWithEllipses, facetCounts, isGenuineMatch, matchedWords, pinExact } from './pagefind';

describe('search URL state', () => {
  it('keeps the legacy ?q= contract', () => {
    const s = parseSearchParams(new URLSearchParams('q=Harappa'));
    expect(s.q).toBe('Harappa');
    expect(activeFilterCount(s.filters)).toBe(0);
    expect(toSearchParams(s).toString()).toBe('q=Harappa');
  });

  it('parses repeated and comma-separated facets, drops unknown values and duplicates, and orders by option order', () => {
    const s = parseSearchParams(new URLSearchParams('q=%20ashoka%20&grade=C&grade=A,zz&grade=A&kind=article&lens=tradition&category=nowhere'));
    expect(s).toEqual({ q: 'ashoka', filters: { kind: ['article'], category: [], grade: ['A', 'C'], lens: ['tradition'] } });
    expect(toSearchParams(s).toString()).toBe('q=ashoka&kind=article&grade=A&grade=C&lens=tradition');
  });

  it('round-trips through the URL', () => {
    const s = { q: 'Rigveda hymn', filters: { kind: ['text', 'source'], category: ['history'], grade: ['B'], lens: ['scholarship'] } };
    expect(parseSearchParams(toSearchParams(s))).toEqual(s);
  });

  it('builds OR-within-facet Pagefind filters naming every facet', () => {
    expect(toPagefindFilters({ kind: ['text', 'person'], category: [], grade: ['A'], lens: [] })).toEqual({
      kind: { any: ['text', 'person'] },
      category: { any: [] },
      grade: { any: ['A'] },
      lens: { any: [] },
    });
  });

  it('drops one facet for counting its options', () => {
    const f = { kind: ['text'], category: [], grade: ['A'], lens: ['tradition'] };
    expect(withoutFacet(f, 'grade')).toEqual({ kind: ['text'], category: [], grade: [], lens: ['tradition'] });
    expect(f.grade).toEqual(['A']);
  });

  it('offers every entity kind plus articles, sources, learning paths and debates, and all five grades', () => {
    expect(FACET_VALUES.kind).toEqual(expect.arrayContaining(['text', 'person', 'cosmology', 'article', 'source', 'learning-path', 'debate']));
    expect(FACET_VALUES.grade).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('has a label for every facet value in every language', () => {
    for (const locale of LOCALE_CODES) {
      const { labels, search } = getMessages(locale);
      const shown = { kind: { ...labels.kind, ...search.ui.kind }, category: labels.category, grade: labels.grade, lens: labels.lens };
      for (const f of FACETS) for (const value of FACET_VALUES[f]) expect(shown[f], `${locale} ${f}`).toHaveProperty([value], expect.stringMatching(/\S/));
    }
  });
});

describe('excerptParts', () => {
  it('splits highlights and decodes entities as text, never as markup', () => {
    expect(excerptParts('the <mark>Maurya</mark> empire &amp; &lt;b&gt;Ashoka&lt;/b&gt;')).toEqual([
      { text: 'the ', mark: false },
      { text: 'Maurya', mark: true },
      { text: ' empire & <b>Ashoka</b>', mark: false },
    ]);
  });
  it('drops any raw tag other than mark', () => {
    expect(excerptParts('<img src=x onerror=alert(1)>safe')).toEqual([{ text: 'safe', mark: false }]);
  });
});

describe('excerptWithEllipses', () => {
  const content = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu.';
  const text = (excerpt: string) => excerptWithEllipses(excerpt, content).map((p) => p.text).join('');
  it('marks only the ends that are cut', () => {
    expect(text('Alpha beta <mark>gamma</mark>')).toBe('Alpha beta gamma...');
    expect(text('kappa <mark>lambda</mark> mu.')).toBe('...kappa lambda mu.');
    expect(text('epsilon <mark>zeta</mark> eta')).toBe('...epsilon zeta eta...');
    expect(text(content)).toBe(content);
  });
});

describe('isGenuineMatch', () => {
  it('accepts exact, prefix, diacritic-insensitive and stemmed matches', () => {
    expect(isGenuineMatch('Ashoka', ['Ashoka,'])).toBe(true);
    expect(isGenuineMatch('asho', ['Ashoka'])).toBe(true);
    expect(isGenuineMatch('rgveda', ['Ṛgveda.'])).toBe(true);
    expect(isGenuineMatch('running', ['run'])).toBe(true);
    expect(isGenuineMatch('Harappan cities', ['Harappan', 'City'])).toBe(true);
  });
  it('rejects Pagefind falling back to a short prefix of a nonsense term', () => {
    expect(isGenuineMatch('xyzzyplugh', ['X.'])).toBe(false);
    expect(isGenuineMatch('zzzqqxxnomatch', ['Z.'])).toBe(false);
    expect(isGenuineMatch('vvvvjjjj', ['v'])).toBe(false);
    expect(isGenuineMatch('Harappan qqqqzzzz', ['Harappan', 'q'])).toBe(false);
  });
  it('treats an empty query as matching', () => {
    expect(isGenuineMatch('  ', [])).toBe(true);
  });
  it('reads matched words from content locations', () => {
    expect(matchedWords({ content: 'The Maurya empire and Ashoka.', locations: [1, 4, 9] })).toEqual(['Maurya', 'Ashoka.']);
    expect(normaliseWord('Ash-Mound')).toBe('ashmound');
  });
});

describe('exact-name normalisation', () => {
  it('lowercases and folds IAST diacritics to ASCII', () => {
    expect(exactKey('Aśoka')).toBe('asoka');
    expect(exactKey('Āryabhaṭa')).toBe('aryabhata');
    expect(exactKey('Ṛgveda')).toBe('rgveda');
    expect(exactKey('Kṛṣṇa')).toBe('krsna');
    expect(exactKey('Pāṇini')).toBe('panini');
    expect(exactKey('Śaṅkara')).toBe('sankara');
    expect(exactKey('Saṃskṛta')).toBe('samskrta');
    expect(exactKey('Duḥkha')).toBe('duhkha');
    expect(exactKey('Jñāna')).toBe('jnana');
    expect(exactKey('Ṝ ḹ ḷ ṁ')).toBe('r l l m');
  });
  it('folds letters NFD leaves whole', () => {
    expect(exactKey('Straße')).toBe('strasse');
    expect(exactKey('Æsop Øresund Łódź')).toBe('aesop oresund lodz');
  });
  it('strips punctuation and collapses whitespace', () => {
    expect(exactKey('  Gautama   Buddha ')).toBe('gautama buddha');
    expect(exactKey('Gautama\tBuddha\n')).toBe('gautama buddha');
    expect(exactKey("Ashoka's Edicts.")).toBe('ashokas edicts');
    expect(exactKey('Lion Capital (Sarnath), 250 BCE?')).toBe('lion capital sarnath 250 bce');
    expect(exactKey('Arts & Crafts')).toBe('arts crafts');
  });
  it('treats hyphens, dashes and slashes as word breaks', () => {
    expect(exactKey('Ghaggar-Hakra')).toBe('ghaggar hakra');
    expect(exactKey('Indus–Sarasvati')).toBe('indus sarasvati');
    expect(exactKey('Shaka/Saka')).toBe('shaka saka');
  });
  it('gives the same key to the indexed title and the ways a reader types it', () => {
    for (const q of ['ashoka', 'ASHOKA', ' Ashoka ', 'ashoka.']) expect(exactKey(q)).toBe(exactKey('Ashoka'));
    for (const q of ['asoka', 'aśoka', 'Aśoka', 'ASOKA']) expect(exactKey(q)).toBe(exactKey('Aśoka'));
    expect(exactKey('ashoka')).not.toBe(exactKey('Aśoka'));
  });
  it('drops a leading "The" on either side, but not a "the" inside the title or a title that is only "The"', () => {
    expect(exactKey('The date of the Buddha')).toBe('date of the buddha');
    expect(exactKey('date of the buddha')).toBe(exactKey('The date of the Buddha'));
    expect(exactKey('the Ramayana')).toBe(exactKey('Ramayana'));
    expect(exactKey('  THE  Ramayana. ')).toBe('ramayana');
    expect(exactKey('Date of the Buddha, the')).toBe('date of the buddha the');
    expect(exactKey('date of buddha')).not.toBe(exactKey('The date of the Buddha'));
    expect(exactKey('The')).toBe('the');
    expect(exactKey('Theravada')).toBe('theravada');
  });
  it('returns an empty key for text with no letters or digits', () => {
    expect(exactKey('')).toBe('');
    expect(exactKey(' - . ? ')).toBe('');
  });
  it('lists each distinct non-empty key once', () => {
    expect(exactKeys(['Ashoka', 'Aśoka', undefined, null, '', 'ashoka'])).toEqual(['ashoka', 'asoka']);
    expect(exactKeys(['Āryabhaṭa', 'Aryabhata'])).toEqual(['aryabhata']);
  });
  it('keeps word normalisation for the genuine-match check unchanged', () => {
    expect(normaliseWord('Ṛgveda.')).toBe('rgveda');
    expect(normaliseWord('Ash-Mound')).toBe('ashmound');
  });
});

describe('the two spellings of a nasal in Devanagari', () => {
  it('compares a conjunct nasal equal to the anusvara, before each consonant class', () => {
    for (const [conjunct, anusvara] of [['गङ्गा', 'गंगा'], ['पञ्चवटी', 'पंचवटी'], ['दण्डक', 'दंडक'], ['गन्धर्व', 'गंधर्व'], ['निकुम्भ', 'निकुंभ']]) {
      expect(foldNasals(conjunct)).toBe(anusvara);
      expect(exactKey(conjunct)).toBe(exactKey(anusvara));
    }
  });

  it('gives the two spellings of a namesake two keys, alone, with punctuation and beside other words', () => {
    for (const [name, namesake] of [['कुम्भ', 'कुंभ'], ['अङ्गद', 'अंगद'], ['कुम्भकर्ण', 'कुंभकर्ण'], ['दण्ड', 'दंड']]) {
      expect(exactKey(name)).not.toBe(exactKey(namesake));
      expect(exactKey(`"${name}"`)).toBe(exactKey(name));
      expect(exactKey(`${name} गङ्गा`)).toBe(exactKey(`${name} गंगा`));
      expect(exactKey(`${name} गंगा`)).not.toBe(exactKey(`${namesake} गंगा`));
    }
  });

  it('leaves a nasal that cannot be an anusvara: after a virama, at the start of a word, before another class or a nasal', () => {
    for (const w of ['शार्ङ्ग', 'म्पु', 'जन्म', 'अन्न', 'सम्मान', 'तुम्हारा', 'कन्या']) expect(nasalSpellings(w)).toEqual([w]);
  });

  it('lists the spellings of a word, the given one first', () => {
    expect(nasalSpellings('गंगा')).toEqual(['गंगा', 'गङ्गा']);
    expect(nasalSpellings('किष्किंधाकाण्ड')).toEqual(['किष्किंधाकाण्ड', 'किष्किंधाकांड', 'किष्किन्धाकाण्ड']);
    expect(nasalSpellings('राम')).toEqual(['राम']);
    expect(nasalSpellings('ashoka')).toEqual(['ashoka']);
  });
});

describe('the exact values written at index time', () => {
  const valuesIn = (html: string) => (new RegExp(`${EXACT_ATTRIBUTE}="([^"]*)"`).exec(html)?.[1] ?? '').split(' ').filter(Boolean);

  it('hashes keys in 64 bits, so that no two of an archive many times this size are likely to share one', () => {
    expect(exactHash('ashoka')).toMatch(/^[0-9a-z]{8,14}$/);
    // Two names that share their first 32 bits, found in an archive of 15,000 records.
    const [a, b] = [exactKey('दिल्ली सल्तनत की स्थापना'), exactKey('Natarikapa: Chhau Dance of Purulia')];
    expect(fnv1a(a)).toBe(fnv1a(b));
    expect(exactHash(a)).not.toBe(exactHash(b));
  });

  it('carries the hashed title and the marked hashed alternate names, which the query hash matches', () => {
    const html = renderToStaticMarkup(createElement(SearchIndexMeta, { title: 'Ashoka', names: ['Aśoka'], kind: 'person', filters: { kind: ['person'] } }));
    expect(valuesIn(html)).toEqual([exactHash('ashoka'), aliasValue(exactHash('asoka'))]);
    for (const q of ['Ashoka', ' ASHOKA. ']) expect(valuesIn(html)).toContain(exactHash(exactKey(q)));
    for (const q of ['asoka', 'aśoka']) expect(valuesIn(html)).toContain(aliasValue(exactHash(exactKey(q))));
    expect(valuesIn(html)).not.toContain(exactHash(exactKey('ashoka edicts')));
  });

  it('marks alternate names so they never collide with a title hash', () => {
    expect(ALIAS_MARK).not.toMatch(/[0-9a-z]/);
    expect(aliasValue('abc')).toBe(`${ALIAS_MARK}abc`);
    expect(exactValues('Mahavira (mathematician)', ['Mahāvīra'])).toEqual([exactHash('mahavira mathematician'), aliasValue(exactHash('mahavira'))]);
  });

  it('writes one value when the alternate name folds to the title, and none for an empty name', () => {
    const html = renderToStaticMarkup(createElement(SearchIndexMeta, { title: 'Gautama Buddha', names: [undefined, 'Gautama  Buddha'], kind: 'person', filters: {} }));
    expect(valuesIn(html)).toEqual([exactHash('gautama buddha')]);
    expect(exactValues(' . ', [''])).toEqual([]);
    expect(exactValues(' . ', ['Ashoka'])).toEqual([aliasValue(exactHash('ashoka'))]);
  });

  it('writes shared names and the bare name of a qualified title under a mark of their own', () => {
    expect(sharedNames('Nala (king of Nishadha)', ['Nala'])).toEqual(['Nala', 'Nala']);
    expect(sharedNames('नल (निषध के राजा)', ['Nala'])).toEqual(['Nala', 'नल']);
    expect(sharedNames('Nala')).toEqual([]);
    const [title, alias, shared, nameOnly] = lookupValues(exactHash('nala'));
    expect(new Set([title[0], alias[0], shared[0], nameOnly[0]].filter((c) => !/[0-9a-z]/.test(c))).size).toBe(3);
    expect(exactValues('Nala (king of Nishadha)', ['Bahuka'], { shared: ['Nala', 'Nala'] })).toEqual([exactHash('nala king of nishadha'), aliasValue(exactHash('bahuka')), shared]);
    // A name the record already has alone is not written again as shared.
    expect(exactValues('Mahavira (mathematician)', ['Mahāvīra'], { shared: ['Mahavira'] })).toEqual([exactHash('mahavira mathematician'), aliasValue(exactHash('mahavira'))]);
    expect(nameOnlyValues(['Nala', 'nala'])).toEqual([nameOnly]);
    const html = renderToStaticMarkup(createElement(SearchIndexMeta, { title: 'Angaraparna', shared: ['Chitraratha'], kind: 'person', filters: {} }));
    expect(valuesIn(html)).toEqual([exactHash('angaraparna'), lookupValues(exactHash('chitraratha'))[2]]);
  });

  it('writes a source title as an alternate name, so the record titled with that name pins before the book', () => {
    // A bibliography entry is titled with the name of the work it records; the archive record of the work is what
    // a reader who types the name means, so the source joins the pinned hits only as an alternate-name match.
    const html = renderToStaticMarkup(createElement(SearchIndexMeta, { title: 'The Mahabharata', titleIsAlias: true, kind: 'source', filters: { kind: ['source'] } }));
    expect(valuesIn(html)).toEqual([aliasValue(exactHash('mahabharata'))]);
    expect(exactValues('The Mahabharata', [], { titleIsAlias: true })).toEqual([aliasValue(exactHash('mahabharata'))]);
    expect(exactValues('Mahabharata')).toEqual([exactHash('mahabharata')]);
  });

  it('gives a debate titled "The ..." the key a reader types without "the"', () => {
    const html = renderToStaticMarkup(createElement(SearchIndexMeta, { title: 'The date of the Buddha', kind: 'debate', filters: { kind: ['debate'] } }));
    expect(valuesIn(html)).toEqual([exactHash(exactKey('date of the buddha'))]);
  });

  it('is not a facet: facet counts drop it', () => {
    const counts = { kind: { person: 3 }, house: { Kuru: 1 }, grade: { A: 2 } };
    expect(facetCounts(counts)).toEqual({ kind: { person: 3 }, grade: { A: 2 } });
    expect(facetCounts({})).toEqual({});
  });
});

describe('exact-name pinning', () => {
  const r = (id: string, from = 'ranked') => ({ id, from });
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it('moves an exact hit to the front and keeps the rest in ranked order', () => {
    const ranked = [r('lion-capital'), r('edict-xiii'), r('ashoka-in-india'), r('ashoka')];
    expect(ids(pinExact(ranked, [[r('ashoka', 'exact')]]))).toEqual(['ashoka', 'lion-capital', 'edict-xiii', 'ashoka-in-india']);
  });

  it('uses the ranked result object, which carries the matched words, when there is one', () => {
    const ranked = [r('a'), r('b')];
    expect(pinExact(ranked, [[r('b', 'exact')]])[0]).toBe(ranked[1]);
  });

  it('orders several exact hits by rank, then appends hits the ranked results lack', () => {
    const ranked = [r('a'), r('b'), r('c'), r('d')];
    const exact = [r('x', 'exact'), r('d', 'exact'), r('b', 'exact'), r('y', 'exact')];
    expect(ids(pinExact(ranked, [exact]))).toEqual(['b', 'd', 'x', 'y', 'a', 'c']);
  });

  it('pins a hit found only through an alternate name, without duplicating anything', () => {
    const ranked = [r('src.asoka-and-the-decline'), r('src.asoka-edicts')];
    const out = pinExact(ranked, [[r('person.ashoka', 'exact'), r('person.ashoka', 'exact')]]);
    expect(ids(out)).toEqual(['person.ashoka', 'src.asoka-and-the-decline', 'src.asoka-edicts']);
    expect(out[0].from).toBe('exact');
  });

  it('keeps only the exact hits in the pinned order, not the lookup order', () => {
    // The term matched nothing: the lookup returns its hits in index order, while pinExact orders them by the
    // fallback rank, and the first fragments rendered come from the pinned list.
    const ranked = [r('a'), r('b'), r('c'), r('d')];
    const exact = [r('x', 'exact'), r('d', 'exact'), r('b', 'exact'), r('y', 'exact')];
    expect(ids(exactHits(pinExact(ranked, [exact]), [exact]))).toEqual(['b', 'd', 'x', 'y']);
    expect(exactHits(pinExact(ranked, [[]]), [[]])).toEqual([]);
  });

  it('pages through more exact hits than the first batch without repeating or skipping one', () => {
    const exact = ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'].map((id) => r(id, 'exact'));
    const pinned = pinExact(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'z'].map((id) => r(id)), [exact]);
    const results = exactHits(pinned, [exact]);
    const firstBatch = pinned.slice(0, 6);
    // "Show more" continues from the number of results already shown.
    const shown = [...firstBatch, ...results.slice(firstBatch.length)];
    expect(ids(shown)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  it('counts an exact hit listed twice once', () => {
    const exact = [r('b', 'exact'), r('b', 'exact')];
    expect(ids(exactHits(pinExact([r('a'), r('b')], [exact]), [exact]))).toEqual(['b']);
  });

  it('puts hits titled with the query before hits that have it only as an alternate name', () => {
    // A shorter page that mentions the name ranks highest, and the alternate-name hit ranks above the titled one.
    const ranked = [r('src.mahavira-ganita'), r('person.mahavira-mathematician'), r('person.mahavira')];
    const exact = [r('person.mahavira-mathematician', 'exact'), r('person.mahavira', 'exact')];
    const titled = [r('person.mahavira', 'exact')];
    expect(ids(pinExact(ranked, [titled, exact]))).toEqual(['person.mahavira', 'person.mahavira-mathematician', 'src.mahavira-ganita']);
    // Without the title lookup every hit counts as one group, ordered by rank.
    expect(ids(pinExact(ranked, [exact]))).toEqual(['person.mahavira-mathematician', 'person.mahavira', 'src.mahavira-ganita']);
  });

  it('orders titled hits the ranked results lack before ranked alternate-name hits', () => {
    const ranked = [r('alias-a'), r('other')];
    const exact = [r('alias-a', 'exact'), r('titled-x', 'exact')];
    const groups = [[r('titled-x', 'exact')], exact];
    const out = pinExact(ranked, groups);
    expect(ids(out)).toEqual(['titled-x', 'alias-a', 'other']);
    expect(ids(exactHits(out, groups))).toEqual(['titled-x', 'alias-a']);
  });

  it('lists every bearer of a name before partial matches: titled, then alone, then shared, then only named by a lineage', () => {
    // The live case: "nala" ranked Nalanda and Nalakubara above the Nala of Nishadha, who shares the name.
    const ranked = [r('nalanda'), r('member-nala'), r('nalakubara'), r('nala-of-nishadha'), r('nala')];
    const lineage = [r('member-nala', 'exact'), r('nala', 'exact'), r('nala-of-nishadha', 'exact')];
    expect(ids(pinExact(ranked, [[r('nala', 'exact')], [], [r('nala-of-nishadha', 'exact')], lineage]))).toEqual(['nala', 'nala-of-nishadha', 'member-nala', 'nalanda', 'nalakubara']);
  });

  it('changes nothing without an exact hit', () => {
    const ranked = [r('a'), r('b')];
    expect(pinExact(ranked, [])).toBe(ranked);
    expect(pinExact(ranked, [[], []])).toBe(ranked);
    expect(pinExact([], [[r('a')]]).map((x) => x.id)).toEqual(['a']);
  });
});
