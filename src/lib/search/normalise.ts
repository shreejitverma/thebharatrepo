/**
 * Text normalisation shared by the indexer (SearchIndexMeta, rendered at build time) and the search page
 * (query time). Both sides must fold text identically, or an exact-name lookup silently misses. Client-safe:
 * no node APIs.
 */

import { fnv1a } from '../hash';

/**
 * The attribute in which a page declares its exact values (SearchIndexMeta): the hash (exactHash) of its normalised title
 * and of each alternate name, the alternate names marked with ALIAS_MARK. scripts/build-search.ts collects them into the
 * name index (./names.ts), which Search asks who bears exactly the query. The mark lets Search put a record whose title is the
 * query before one that only has it as an alternate name ("mahavira" is the Jain teacher's title and the
 * mathematician's IAST name), then the records that share the name with others, then figures only a lineage names.
 *
 * Hashes, not the keys themselves, keep the index small. The build fails if two distinct keys ever share a hash.
 */
export const EXACT_ATTRIBUTE = 'data-exact';

/** Prefix of an alternate name's exact value. Not a base-36 digit, so it never collides with a title hash. */
export const ALIAS_MARK = '~';

/** Prefix of the value of a name a record shares with others: `names.shared`, or a title without its closing "(son of X)". */
export const SHARED_MARK = '=';

/** Prefix of the value of a figure only a lineage names (lineage-names.ts), which has no record. */
export const NAME_ONLY_MARK = '+';

/** Letters NFD does not decompose into a base letter and a mark. */
const FOLD: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** Each nasal of Devanagari with the consonants of its own class, before which it may also be written as anusvara. */
const NASAL_CLASSES = [
  ['ङ', 'कखगघ'],
  ['ञ', 'चछजझ'],
  ['ण', 'टठडढ'],
  ['न', 'तथदध'],
  ['म', 'पफबभ'],
] as const;
const VIRAMA = '\u094d';
const ANUSVARA = '\u0902';
/** A conjunct nasal and the sign before it: at the start of a word and after a virama ("शार्ङ्ग") no anusvara can stand. */
const CONJUNCT_NASAL = new RegExp(`([\\u0900-\\u094c\\u0950-\\u0963])(?:${NASAL_CLASSES.map(([n, own]) => `${n}${VIRAMA}(?=[${own}])`).join('|')})`, 'g');
const ANUSVARA_NASALS = NASAL_CLASSES.map(([nasal, own]) => [new RegExp(`${ANUSVARA}(?=[${own}])`, 'g'), `${nasal}${VIRAMA}`] as const);

/** Writes a nasal before a consonant of its own class as anusvara: "गङ्गा" and "गंगा" are one word, both correct. */
export function foldNasals(s: string): string {
  return s.replace(CONJUNCT_NASAL, `$1${ANUSVARA}`);
}

/** The spellings of a word by its nasals: as given, then all as anusvara, then all as conjuncts. One when it has no such nasal. */
export function nasalSpellings(word: string): string[] {
  const folded = foldNasals(word);
  const conjunct = ANUSVARA_NASALS.reduce((w, [anusvara, nasal]) => w.replace(anusvara, nasal), folded);
  return [...new Set([word, folded, conjunct])];
}

/**
 * Words that have both spellings because they are two words (docs/i18n.md, Rules), by their nasals folded: the conjunct
 * is the name in the epics, the anusvara its namesake or an ordinary word. अङ्गद is Vali's son (अंगद the Sikh Guru),
 * कम्पन a rakshasa (कंपन a vibration), कुम्भ Kumbhakarna's son (कुंभ a pot, the sign, the fair), कुम्भकर्ण Ravana's
 * brother (कुंभकर्ण the Maharana of Mewar), दण्ड Ikshvaku's son (दंड a staff or punishment), दुन्दुभि a danava (दुंदुभि
 * a drum), मतङ्ग the sage of the Ramayana (मतंग the author of the Brihaddeshi), सुन्दर the fifth book (सुंदर beautiful),
 * सुन्दरी Malyavan's wife (सुंदरी a beautiful woman, the goddess), जयन्त Indra's son (जयंत the Panchala warrior), काण्ड a
 * division of a text (कांड an incident). Search looks such a word up as typed and never takes one for the other as an
 * exact name, and content:validate lets both stand.
 */
export const NAMESAKES: ReadonlySet<string> = new Set(
  ['अङ्गद', 'कम्पन', 'कुम्भ', 'कुम्भकर्ण', 'दण्ड', 'दुन्दुभि', 'मतङ्ग', 'सुन्दर', 'सुन्दरी', 'जयन्त', 'काण्ड', 'काण्डों'].map(foldNasals),
);

/** foldNasals for one bare word, which leaves a namesake as it is spelled. */
export function foldWord(word: string): string {
  const folded = foldNasals(word);
  return NAMESAKES.has(folded) ? word : folded;
}

/**
 * Lowercase letters and digits only, Latin diacritics removed, so "Ṛgveda." compares equal to "rgveda".
 * Only the combining diacritical marks of Latin text (U+0300 to U+036F) are folded away: the vowel signs and
 * virama of an Indic script are marks too, and dropping them would make "राम" and "रम" the same name.
 */
export function normaliseWord(w: string): string {
  return w
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (c) => FOLD[c])
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '');
}

/** The nukta signs of the Indic scripts. Typed text often omits them ("मुगल" for "मुग़ल"). */
const NUKTA = /[\u093c\u09bc\u0a3c\u0abc\u0b3c\u0cbc]/g;

export function foldNukta(s: string): string {
  return s.normalize('NFD').replace(NUKTA, '').normalize('NFC');
}

/**
 * The marks of Indic scripts that Pagefind's indexer would drop from a word: it keeps letters and vowel signs, but
 * files "कर्ण" as spelled "करण", without the virama. Passed to it as `includeCharacters` (scripts/build-search.ts), they
 * are kept, so a word can be found by its own spelling (prepareQuery in ./pagefind.ts). The nuktas are left out on
 * purpose: the indexer then records such a word both with and without its nukta, and either spelling finds it.
 */
export const SPELLING_MARKS = Array.from({ length: 0x0e00 - 0x0900 }, (_, i) => String.fromCodePoint(0x0900 + i))
  .filter((c) => /\p{M}/u.test(c) && !/\p{Alphabetic}/u.test(c) && foldNukta(c) === c)
  .join('');

/**
 * The key a title or name is looked up by: lowercase, diacritics folded (IAST to ASCII), punctuation
 * stripped, whitespace collapsed. Hyphens, dashes and slashes separate words, so "Ghaggar-Hakra" and
 * "ghaggar hakra" share a key; other punctuation joins ("Ashoka's" is "ashokas"). A leading "The" is dropped,
 * so "date of the buddha" names the debate "The date of the Buddha" and "the ramayana" names "Ramayana"; a
 * "the" anywhere else, or a title that is only "The", is kept. The two ways to write a nasal in Devanagari share a key,
 * except in a namesake (foldWord). Returns "" when nothing is left.
 */
export function exactKey(s: string): string {
  const words = s
    .replace(/[\p{Pd}/\\]/gu, ' ')
    .split(/\s+/)
    .map((w) => foldWord(normaliseWord(w)))
    .filter(Boolean);
  return (words.length > 1 && words[0] === 'the' ? words.slice(1) : words).join(' ');
}

/** Every distinct non-empty key among a page's title and alternate names. */
export function exactKeys(names: (string | null | undefined)[]): string[] {
  return [...new Set(names.map((n) => exactKey(n ?? '')).filter(Boolean))];
}

/**
 * A 64-bit hash of a key in base 36 (at most 14 characters), from two 32-bit ones. One alone was enough for 13,000 names; an archive of 15,000 records
 * has 42,000 in Hindi, among which two with the same 32 bits are likely sooner or later (it happened in the trial), and the build then fails.
 */
export function exactHash(key: string): string {
  return fnv1a(key).toString(36) + fnv1a(key, 0x9747b28c).toString(36).padStart(7, '0');
}

/** The exact value of an alternate name's key: its hash, marked so a lookup can tell it from a title. */
export function aliasValue(hash: string): string {
  return `${ALIAS_MARK}${hash}`;
}

/** The values a lookup of a name's hash asks for, best first: titled with it, named it alone, sharing it, only named it by a lineage. */
export function lookupValues(hash: string): [title: string, alias: string, shared: string, nameOnly: string] {
  return [hash, aliasValue(hash), `${SHARED_MARK}${hash}`, `${NAME_ONLY_MARK}${hash}`];
}

/**
 * The names an entity shares with others, for its exact values: those it lists (`names.shared`), and its title without
 * a closing parenthesis, which is how a title tells namesakes apart ("Nala (king of Nishadha)"). The second also holds
 * in a language whose sidecar translates the title but not the shared names.
 */
export function sharedNames(title: string, shared: readonly string[] = []): string[] {
  const bare = title.replace(/\s*\([^()]*\)\s*$/, '');
  return [...shared, ...(bare && bare !== title ? [bare] : [])];
}

/**
 * The exact values of a page: the hash of its title's key, then the marked hash of each alternate
 * name whose key differs from the title's. A title with no key (punctuation only) adds no value of its own.
 *
 * With `titleIsAlias`, the title is written as an alternate name too. A bibliography entry is titled with the
 * name of the work it records ("The Mahabharata", a translation), so a reader who types that name still finds
 * it among the pinned hits, but after the archive record titled with the name: the record the reader named.
 *
 * `shared` names, which others bear too, come last: they rank a record before partial matches and after every record
 * the name means alone.
 */
export function exactValues(title: string, names: (string | null | undefined)[] = [], { titleIsAlias = false, shared = [] }: { titleIsAlias?: boolean; shared?: readonly string[] } = {}): string[] {
  const own = exactKey(title);
  const aliasKeys = exactKeys(names).filter((k) => k !== own);
  const aliases = aliasKeys.map((k) => aliasValue(exactHash(k)));
  // A name that is also the title or an alternate name already ranks higher under it.
  const others = exactKeys([...shared])
    .filter((k) => k !== own && !aliasKeys.includes(k))
    .map((k) => `${SHARED_MARK}${exactHash(k)}`);
  if (!own) return [...aliases, ...others];
  return [titleIsAlias ? aliasValue(exactHash(own)) : exactHash(own), ...aliases, ...others];
}

/** The exact values of a figure only a lineage names: each of its names, marked so that every record comes before it. */
export function nameOnlyValues(names: readonly string[]): string[] {
  return exactKeys([...names]).map((k) => `${NAME_ONLY_MARK}${exactHash(k)}`);
}
