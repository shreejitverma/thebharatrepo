/**
 * Real queries against real Pagefind indexes, run as the search page runs them (Search.tsx): prepareQuery, search, then
 * isGenuineResult on the top result. Pagefind files Indic words without their vowel signs, so "कर्ण" shares an entry with
 * "कारण" and "किरण", and the page used to show nothing when another word of the entry ranked first.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as indexer from 'pagefind';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { emptySelection } from './facets';
import { hitsIn, packNames, namePackOf, startOf, type NamePack } from './names';
import { NAMESAKES, SPELLING_MARKS, exactHash, exactKey, exactValues, foldNasals, nasalSpellings } from './normalise';
import { RANKING, exactHits, isGenuineResult, matchedWords, pinExact, prepareQuery, similarSpellings, type Pagefind, type PagefindResult } from './pagefind';

const made: string[] = [];
/** The name index of each index made, as scripts/build-search.ts writes it. */
const names = new Map<Pagefind, Map<string, NamePack>>();

/**
 * Builds an index of `texts` (url to text) with the build's settings and loads Pagefind's browser code on it. A page
 * in `titles` carries the exact-name values of its title.
 */
async function indexOf(language: string, texts: Record<string, string>, titles: Record<string, string> = {}): Promise<Pagefind> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagefind-spelling-'));
  made.push(dir);
  const { index } = await indexer.createIndex({ includeCharacters: SPELLING_MARKS });
  if (!index) throw new Error('no index');
  for (const [url, content] of Object.entries(texts)) {
    const { errors } = await index.addCustomRecord({ url, content, language, meta: { title: url } });
    if (errors.length) throw new Error(errors.join('; '));
  }
  const { errors } = await index.writeFiles({ outputPath: dir });
  if (errors.length) throw new Error(errors.join('; '));
  // The browser code reads the page language from the document and its files through fetch.
  vi.stubGlobal('document', { currentScript: null, querySelector: () => ({ getAttribute: () => language }) });
  const pagefind = (await import(/* @vite-ignore */ pathToFileURL(path.join(dir, 'pagefind.js')).href)) as Pagefind;
  await pagefind.options({ basePath: `${dir}/`, baseUrl: '/', ranking: RANKING });
  await pagefind.init();
  await pagefind.filters();
  const records = await Promise.all((await pagefind.search(null)).results.map(async (r) => ({ id: r.id, data: await r.data() })));
  names.set(pagefind, packNames(records.map(({ id, data }) => ({ record: { id, url: data.url, meta: {}, filters: {}, start: startOf(data.content) }, values: titles[data.url] ? exactValues(titles[data.url]) : [] }))));
  return pagefind;
}

/** The URLs the search page would list for a query, best first; none when it judges the results a fallback. */
async function find(pagefind: Pagefind, query: string): Promise<string[]> {
  const term = await prepareQuery(pagefind, query);
  const { results } = await pagefind.search(term);
  if (!results.length) return [];
  const top = await results[0].data();
  if (!(await isGenuineResult(pagefind, term, matchedWords(top)))) return [];
  return Promise.all(results.map(async (r) => (await r.data()).url));
}

/** The URLs the search page lists for a query with the exact names first, and those it pins as exact names. */
async function listed(pagefind: Pagefind, query: string): Promise<{ pinned: string[]; all: string[] }> {
  const { results } = await pagefind.search(await prepareQuery(pagefind, query));
  const pack = names.get(pagefind)?.get(namePackOf(exactHash(exactKey(query))));
  if (!pack) throw new Error('no name index');
  const { groups } = hitsIn(pack, query, emptySelection());
  const all = pinExact(results, groups);
  const urls = (list: PagefindResult[]) => Promise.all(list.map(async (r) => (await r.data()).url));
  return { pinned: await urls(exactHits(all, groups)), all: await urls(all) };
}

/** Whether a query finds words spelled as it is, only similar ones (the page then says so), or nothing. */
async function outcome(pagefind: Pagefind, query: string): Promise<'exact' | 'similar' | 'nothing'> {
  if ((await find(pagefind, query)).length) return 'exact';
  return (await similarSpellings(pagefind, query)) ? 'similar' : 'nothing';
}

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => new Response(fs.readFileSync(String(url).split('?')[0])));
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await indexer.close();
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  // Closing the indexer waits for its process, which on a busy machine takes longer than the default 10 seconds.
}, 60_000);

describe('Hindi words that share their consonants', () => {
  let hi: Pagefind;
  beforeAll(async () => {
    const often = (word: string) => Array(12).fill(word).join(' ');
    hi = await indexOf('hi', {
      '/karna': 'कुंती के पुत्र कर्ण ने अंग देश पर राज किया और कर्णपर्व उनके नाम पर है।',
      '/karan': `${often('कारण')} ${often('किरण')} ${often('करण')}`,
      '/varna': 'समाज के चार वर्ण और उनका वर्णन।',
      '/varuna': often('वरुण'),
      '/purna': 'यह काम पूर्ण हुआ।',
      '/purana': `${often('पुराण')} ${often('प्राण')}`,
      '/kram': often('क्रम'),
      '/karma': 'कर्म का फल।',
      '/hakra': 'घग्गर-हाकरा नदी।',
      '/ghar': 'वह घर गई।',
      '/mughal': 'मुग़ल काल।',
      '/kshatriya': 'क्षत्रिय कुल।',
      '/history': 'इतिहास की पुस्तक।',
      '/guest': 'अतिथि का सत्कार।',
    });
  });

  it.each([
    ['कर्ण', ['/karna']],
    ['वर्ण', ['/varna']],
    ['पूर्ण', ['/purna']],
    ['कर्म', ['/karma']],
    ['पुराण', ['/purana']],
    ['वरुण', ['/varuna']],
    ['करण', ['/karan']],
  ])('%s finds the pages that have it, and no page of a word spelled otherwise', async (query, urls) => {
    expect(await find(hi, query)).toEqual(urls);
  });

  it.each([
    ['a part of a compound', 'हाकरा', '/hakra'],
    ['a two-letter stem', 'घरों', '/ghar'],
    ['a one-letter stem', 'गए', '/ghar'],
    ['a long ending', 'इतिहासकारों', '/history'],
    ['a nukta as written', 'मुग़ल', '/mughal'],
    ['a nukta left out', 'मुगल', '/mughal'],
    ['a zero-width joiner', 'क्\u200dषत्रिय', '/kshatriya'],
    ['a nukta typed as one character', 'मु\u095aल', '/mughal'],
    ['a word being typed', 'कर्णप', '/karna'],
    ['two words', 'कर्ण कुंती', '/karna'],
  ])('finds %s: %s', async (_, query, url) => {
    expect(await find(hi, query)).toEqual([url]);
  });

  it('falls back to similar spellings only when nothing is spelled as the query', async () => {
    expect(await find(hi, 'अतिथी')).toEqual([]);
    expect(await outcome(hi, 'अतिथी')).toBe('similar');
    const similar = await similarSpellings(hi, 'अतिथी');
    expect(await Promise.all(similar!.map(async (r) => (await r.data()).url))).toEqual(['/guest']);
    // The next query is exact again.
    expect(await find(hi, 'कर्ण')).toEqual(['/karna']);
    for (const query of ['कर्ण', 'वर्ण', 'पूर्ण', 'घरों', 'मुगल', 'अतिथि']) expect(await outcome(hi, query), query).toBe('exact');
  });

  it('still answers nonsense with nothing, not with similar spellings', async () => {
    for (const query of ['कखगघङचछ', 'झझझझटटट', 'कर्ण झझझझटटट', 'xyzzyplugh']) expect(await outcome(hi, query), query).toBe('nothing');
  });
});

describe('the two spellings of a nasal', () => {
  let hi: Pagefind;
  beforeAll(async () => {
    hi = await indexOf('hi', {
      '/ganga': 'भगीरथ गंगा को पृथ्वी पर लाते हैं।',
      '/bhagiratha': 'गंगा के तट पर भगीरथ का तप।',
      '/native': 'नदी का संस्कृत नाम गङ्गा है।',
      '/gandharva': 'गन्धर्व चित्ररथ का गान।',
      '/kishkindha': 'किष्किन्धाकाण्ड में सुग्रीव की कथा।',
      '/sharnga': 'विष्णु का धनुष शार्ङ्ग।',
      '/ganaka': 'गगन और गण।',
      '/kumbha': 'राक्षस कुम्भ लड़ता है।',
      '/nikumbha': 'कुम्भ और निकुम्भ।',
      '/kumbh-mela': 'प्रयाग का कुंभ मेला।',
      '/danda': 'राजा दण्ड का राज्य।',
    });
  });

  it.each([
    ['the conjunct for a word indexed with the anusvara', 'गङ्गा', ['/bhagiratha', '/ganga']],
    ['the spelling most pages have, as typed', 'गंगा', ['/bhagiratha', '/ganga']],
    ['the anusvara for a word indexed with the conjunct', 'गंधर्व', ['/gandharva']],
    ['a word indexed with the conjunct, as typed', 'गन्धर्व', ['/gandharva']],
    ['a word typed with one nasal of each kind', 'किष्किंधाकाण्ड', ['/kishkindha']],
    ['a word being typed', 'किष्किंध', ['/kishkindha']],
    ['a nasal after a virama', 'शार्ङ्ग', ['/sharnga']],
    ['one word of two', 'गङ्गा भगीरथ', ['/bhagiratha', '/ganga']],
    ['a namesake in the spelling fewer pages have, as typed', 'कुंभ', ['/kumbh-mela']],
    ['a namesake in the spelling more pages have, as typed', 'कुम्भ', ['/kumbha', '/nikumbha']],
    ['a namesake the index has only in the other spelling', 'दंड', ['/danda']],
    ['a namesake with punctuation, as typed', 'कुंभ,', ['/kumbh-mela']],
  ])('finds %s: %s', async (_, query, urls) => {
    expect((await find(hi, query)).sort()).toEqual(urls);
  });

  it('finds a misspelling of a word whose nasal the index spells otherwise, as a similar one', async () => {
    expect(await outcome(hi, 'गंधर्वि')).not.toBe('nothing');
    expect(await outcome(hi, 'झंझझटट')).toBe('nothing');
  });
});

describe('the exact names pinned for the two spellings of a nasal', () => {
  let hi: Pagefind;
  beforeAll(async () => {
    hi = await indexOf(
      'hi',
      {
        '/ganga': 'भगीरथ गंगा को पृथ्वी पर लाते हैं।',
        '/gandharva': 'गन्धर्व चित्ररथ का गान।',
        '/kumbha': 'राक्षस कुम्भ लड़ता है।',
        '/kumbh-mela': 'प्रयाग का कुंभ मेला।',
        '/danda': 'राजा दण्ड का राज्य।',
        '/angada': 'वाली के पुत्र अङ्गद।',
        '/guru-angad': 'सिखों के गुरु अंगद।',
        '/kumbhakarna': 'रावण के भाई कुम्भकर्ण।',
        '/rana-kumbha': 'मेवाड़ के महाराणा कुंभकर्ण।',
      },
      { '/ganga': 'गंगा', '/gandharva': 'गन्धर्व', '/kumbha': 'कुम्भ', '/danda': 'दण्ड', '/angada': 'अङ्गद', '/guru-angad': 'अंगद', '/kumbhakarna': 'कुम्भकर्ण', '/rana-kumbha': 'कुंभकर्ण' },
    );
  });

  it.each([
    ['गङ्गा', '/ganga'],
    ['गंगा', '/ganga'],
    ['गंधर्व', '/gandharva'],
    ['कुम्भ', '/kumbha'],
    ['अङ्गद', '/angada'],
    ['अंगद', '/guru-angad'],
    ['कुम्भकर्ण', '/kumbhakarna'],
    ['कुंभकर्ण', '/rana-kumbha'],
    ['दण्ड', '/danda'],
  ])('pins the record named %s, and no namesake', async (query, url) => {
    const { pinned, all } = await listed(hi, query);
    expect(pinned).toEqual([url]);
    expect(all[0]).toBe(url);
  });

  it.each([
    ['कुंभ', ['/kumbh-mela', '/rana-kumbha']],
    ['दंड', ['/danda']],
  ])('pins nothing for %s, whose namesake alone is a title', async (query, urls) => {
    const { pinned, all } = await listed(hi, query);
    expect(pinned).toEqual([]);
    expect(all.sort()).toEqual(urls);
  });
});

describe('English words', () => {
  let en: Pagefind;
  beforeAll(async () => {
    en = await indexOf('en', {
      '/ashoka': 'The emperor Aśoka and his edicts.',
      '/scythian': 'The Indo-Scythian kings.',
      '/public': 'A public library.',
      '/karna': 'Karna (कर्ण), son of Kunti.',
      '/karana': Array(12).fill('कारण').join(' '),
    });
  });

  it.each([
    ['asoka', '/ashoka'],
    ['aśoka', '/ashoka'],
    ['scythian', '/scythian'],
    ['publications', '/public'],
    ['कर्ण', '/karna'],
  ])('%s is found, with Latin diacritics optional', async (query, url) => {
    expect(await find(en, query)).toEqual([url]);
  });

  it('still answers nonsense with nothing', async () => {
    for (const query of ['xyzzyplugh', 'publicxqzwvkj', 'asoka xyzzyplugh']) expect(await outcome(en, query), query).toBe('nothing');
  });
});

/**
 * The same over every Hindi translation in the archive, so a word that new content brings cannot be lost again. A
 * query takes a few milliseconds and there are thousands of words, so it asks for every word that ends in "र्ण", for
 * "पड़ा", which was lost wherever a danda follows it, and for an even sample of the rest. The sample shifts as content
 * grows, and so do the words whose pages the index cuts in two (LAST_LETTER in pagefind.ts).
 */
describe('the words of the Hindi translations', () => {
  const SAMPLE = 600;
  const NUKTA_BEFORE_DANDA = 'पड़ा';
  const root = path.join(process.cwd(), 'content', 'i18n', 'hi');

  it('are each found, with every record that has them, and most by a misspelling too', { timeout: 120_000 }, async () => {
    const texts: Record<string, string> = {};
    for (const file of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (/\.(yaml|md)$/.test(file)) texts[`/${file}`] = fs.readFileSync(path.join(root, file), 'utf8').normalize('NFC');
    }
    const records = new Map<string, string[]>();
    for (const [url, text] of Object.entries(texts)) {
      for (const word of new Set(text.match(/[\p{L}\p{M}\p{N}]+/gu))) {
        if (/^\p{Script=Devanagari}{2,}$/u.test(word)) records.set(word, [...(records.get(word) ?? []), url]);
      }
    }
    const words = [...records.keys()].filter((w) => records.get(w)!.length >= 3).sort();
    const step = Math.ceil(words.length / SAMPLE);
    const asked = words.filter((w, i) => w.endsWith('र्ण') || w === NUKTA_BEFORE_DANDA || i % step === 0);
    expect(asked).toEqual(expect.arrayContaining(['कर्ण', 'वर्ण', 'पूर्ण', NUKTA_BEFORE_DANDA]));

    const hi = await indexOf('hi', texts);
    const lost: string[] = [];
    for (const word of asked) {
      const term = await prepareQuery(hi, word);
      const { results } = await hi.search(term);
      const top = results.length ? await results[0].data() : null;
      if (!top || !(await isGenuineResult(hi, term, matchedWords(top)))) lost.push(`${word}: nothing found`);
      else if (results.length < records.get(word)!.length) lost.push(`${word}: ${results.length} of ${records.get(word)!.length} records`);
    }
    expect(lost).toEqual([]);

    // A word typed with its nasal written the other way finds as many records as the spelling the archive uses. A
    // namesake is two words, each found in its own spelling (above).
    const nasals = words.filter((w) => nasalSpellings(w).length > 1 && !NAMESAKES.has(foldNasals(w)));
    const askedNasals = nasals.filter((_, i) => i % Math.ceil(nasals.length / 150) === 0);
    expect(askedNasals.length).toBeGreaterThan(75);
    const missed: string[] = [];
    for (const word of askedNasals) {
      for (const typed of nasalSpellings(word).slice(1)) {
        const { results } = await hi.search(await prepareQuery(hi, typed));
        if (results.length < records.get(word)!.length) missed.push(`${typed}: ${results.length} of the ${records.get(word)!.length} records with ${word}`);
      }
    }
    expect(missed).toEqual([]);

    // The commonest slip: the last vowel sign long for short, or short for long. 176 of 225 such words found something
    // before queries asked for their own spelling, so at least that share must still.
    const SWAP: Record<string, string> = { 'ि': 'ी', 'ी': 'ि', 'ु': 'ू', 'ू': 'ु' };
    const slips = words.filter((w) => w.length >= 4 && SWAP[w.at(-1)!]).map((w) => w.slice(0, -1) + SWAP[w.at(-1)!]).filter((w) => !records.has(w));
    const tried = slips.filter((_, i) => i % Math.ceil(slips.length / 200) === 0);
    let found = 0;
    for (const word of tried) if ((await outcome(hi, word)) !== 'nothing') found++;
    expect(tried.length).toBeGreaterThan(100);
    expect(found / tried.length).toBeGreaterThanOrEqual(176 / 225);
  });
});
