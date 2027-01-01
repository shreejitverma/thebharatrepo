import { describe, expect, it } from 'vitest';
import { fieldOfStart, fieldOfWord, fieldWords } from './text-match';

const text = fieldWords([['ashoka'], ['asoka', 'अशोक'], [], ['maurya', 'emperor', 'ashokan', 'कलिंग']]);

describe('finding words in the fields of a text', () => {
  it('names the first field that has the whole word, in any script', () => {
    expect(['ashoka', 'asoka', 'अशोक', 'maurya', 'कलिंग'].map((w) => fieldOfWord(text, w))).toEqual([0, 1, 1, 3, 3]);
    expect(['ashok', 'shoka', 'अशो', 'nobody', 'maurya emperor'].map((w) => fieldOfWord(text, w))).toEqual([-1, -1, -1, -1, 3]);
  });

  it('names the first field that has a longer word with the start, not the word itself', () => {
    expect(fieldOfStart(text, 'asho')).toBe(0);
    expect(fieldOfStart(text, 'ashoka')).toBe(3);
    expect(fieldOfStart(text, 'अशो')).toBe(1);
    expect(fieldOfStart(text, 'emperor')).toBe(-1);
  });

  it('holds nothing for a text with no words, and keeps Latin text apart from the rest', () => {
    expect(fieldWords([[], []])).toEqual({ latin: '', wide: '' });
    expect(text.latin).not.toMatch(/[^\u0000-\u00ff]/);
    expect(fieldOfWord(fieldWords([['x']]), 'अ')).toBe(-1);
  });
});
