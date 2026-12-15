import { describe, expect, it } from 'vitest';
import { emptyCitedBy, type CitedBy } from '../content/references';
import { MIN_SOURCE_CITATIONS, sourceCitationTotal, sourceIndexable } from './indexing';

/** A citation list of `n` placeholders per kind: only the lengths count here. */
function cited(counts: Partial<Record<keyof CitedBy, number>>): CitedBy {
  const list = (n = 0) => Array.from({ length: n }, () => ({}));
  return Object.fromEntries(Object.keys(emptyCitedBy()).map((kind) => [kind, list(counts[kind as keyof CitedBy])])) as unknown as CitedBy;
}

describe('source page indexing', () => {
  it('counts the articles, archive records and corrections that cite a source, not quizzes or debates', () => {
    expect(sourceCitationTotal(undefined)).toBe(0);
    expect(sourceCitationTotal(emptyCitedBy())).toBe(0);
    expect(sourceCitationTotal(cited({ articles: 1, entities: 2, corrections: 3, quizzes: 4, debates: 5 }))).toBe(6);
  });

  it('indexes an English source page from the threshold up, and no page in another language', () => {
    expect(MIN_SOURCE_CITATIONS).toBe(2);
    expect(sourceIndexable('en', undefined)).toBe(false);
    expect(sourceIndexable('en', cited({ entities: 1, quizzes: 3, debates: 2 }))).toBe(false);
    expect(sourceIndexable('en', cited({ entities: 2 }))).toBe(true);
    expect(sourceIndexable('en', cited({ articles: 1, corrections: 1 }))).toBe(true);
    expect(sourceIndexable('hi', cited({ articles: 9, entities: 9, corrections: 9 }))).toBe(false);
  });
});
