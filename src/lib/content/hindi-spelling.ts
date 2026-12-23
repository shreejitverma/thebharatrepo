/**
 * One spelling for each word of the Hindi translations. A nasal before a consonant of its own class has two correct
 * spellings in Devanagari, "गंगा" and "गङ्गा"; docs/i18n.md (Rules) says which words take which. A word that occurs in
 * both is a slip in one of them, whichever the rule gives it, so this needs no list of the names that keep the conjunct.
 */
import { NAMESAKES, foldNasals } from '../search/normalise';
import type { ContentProblem } from './load';

/** Articles on the Sanskrit language quote its words as Sanskrit writes them. */
const QUOTES_SANSKRIT = /\/articles\/language\//;

const DEVANAGARI_WORD = /[\u0900-\u0963\u0970-\u097f]+/g;

/** A warning for each file that writes a word's nasals otherwise than most files do. On a tie, the conjunct is the odd one. */
export function nasalSpellingWarnings(translations: Iterable<{ file: string; data: unknown }>): ContentProblem[] {
  /** The files of each spelling of each word that has such a nasal, by the word with its nasals folded. */
  const byWord = new Map<string, Map<string, Set<string>>>();
  for (const { file, data } of translations) {
    if (QUOTES_SANSKRIT.test(file)) continue;
    for (const spelling of new Set(JSON.stringify(data).match(DEVANAGARI_WORD))) {
      const word = foldNasals(spelling);
      if (NAMESAKES.has(word)) continue;
      const spellings = byWord.get(word) ?? new Map<string, Set<string>>();
      byWord.set(word, spellings);
      spellings.set(spelling, (spellings.get(spelling) ?? new Set()).add(file));
    }
  }
  const warnings: ContentProblem[] = [];
  for (const [word, spellings] of byWord) {
    if (spellings.size === 1) continue;
    const [[usual, files], ...others] = [...spellings].sort(([a, inA], [b, inB]) => inB.size - inA.size || Number(b === word) - Number(a === word));
    for (const [spelling, inFiles] of others) {
      for (const file of inFiles) warnings.push({ file, message: `"${spelling}" is spelled "${usual}" in ${files.size} file(s); a word has one spelling (docs/i18n.md, Rules)` });
    }
  }
  return warnings.sort((a, b) => a.file.localeCompare(b.file));
}
