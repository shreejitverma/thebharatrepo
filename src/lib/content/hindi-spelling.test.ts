import { describe, expect, it } from 'vitest';
import { nasalSpellingWarnings } from './hindi-spelling';

const at = (file: string, summary: string) => ({ file: `content/i18n/hi/${file}`, data: { summary } });
const check = (...files: ReturnType<typeof at>[]) => nasalSpellingWarnings(files).map((w) => `${w.file.replace('content/i18n/hi/', '')}: ${w.message}`);

describe('the two spellings of a nasal in the Hindi translations', () => {
  it('names each file that spells a word otherwise than most do', () => {
    expect(check(at('a.yaml', 'गंगा के तट पर'), at('b.yaml', 'देवी गंगा'), at('c.yaml', 'गङ्गा, गङ्गा।'))).toEqual(['c.yaml: "गङ्गा" is spelled "गंगा" in 2 file(s); a word has one spelling (docs/i18n.md, Rules)']);
    // A name that keeps the conjunct is judged the same way.
    expect(check(at('a.yaml', 'गन्धर्व'), at('b.yaml', 'गन्धर्व'), at('c.yaml', 'गंधर्व'))).toEqual(['c.yaml: "गंधर्व" is spelled "गन्धर्व" in 2 file(s); a word has one spelling (docs/i18n.md, Rules)']);
  });

  it('takes the anusvara for the usual form on a tie, also within one file', () => {
    expect(check(at('a.yaml', 'दम्पती'), at('b.yaml', 'दंपती'))).toEqual(['a.yaml: "दम्पती" is spelled "दंपती" in 1 file(s); a word has one spelling (docs/i18n.md, Rules)']);
    expect(check(at('a.yaml', 'दंपती और दम्पती'))).toHaveLength(1);
  });

  it('accepts a word in one spelling, a namesake, and nasals that are not two spellings', () => {
    expect(check(at('a.yaml', 'इन्द्र इंद्रप्रस्थ'), at('b.yaml', 'इन्द्र'))).toEqual([]);
    expect(check(at('a.yaml', 'राक्षस कुम्भ'), at('b.yaml', 'कुंभ मेला'))).toEqual([]);
    expect(check(at('a.yaml', 'सम्मान जन्म शार्ङ्ग'), at('b.yaml', 'संमान'))).toEqual([]);
  });

  it('leaves out the articles on Sanskrit, which quote its words', () => {
    expect(check(at('articles/language/sandhi.md', 'सन्धि'), at('b.yaml', 'संधि'))).toEqual([]);
  });
});
