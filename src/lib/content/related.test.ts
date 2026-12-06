import { describe, expect, it } from 'vitest';
import { RELATED_LIMIT, relatedArticles } from './related';
import { loadContentUncached } from './load';

const dating = (year: number) => [{ method: 'scholarly-consensus' as const, grade: 'B' as const, range: { earliest: year, latest: year } }];
const article = (category: string, slug: string, entities: string[], year: number) => ({ category, slug, title: slug, entities, datings: dating(year) });

describe('related reading', () => {
  const maurya = article('history', 'maurya', ['person.ashoka', 'polity.maurya'], -300);
  const edicts = article('literature', 'edicts', ['person.ashoka'], -250);
  const buddhism = article('philosophy', 'buddhism', ['tradition.buddhism'], -400);
  const gupta = article('history', 'gupta', ['polity.gupta'], 400);
  const mughal = article('history', 'mughal', ['polity.mughal'], 1600);
  const music = article('music', 'raga', ['concept.raga'], 1000);
  const entities = new Map([
    ['person.ashoka', { relations: [{ kind: 'related-to', target: 'tradition.buddhism' }] }],
    ['polity.maurya', { relations: [] }],
  ]) as never;
  const inbound = new Map([['polity.maurya', [{ from: 'polity.gupta' }]]]);
  const g = { articles: [maurya, edicts, buddhism, gupta, mughal, music], entities, inbound };

  it('ranks shared records first, then related records, then the same category nearest in time', () => {
    expect(relatedArticles(g, maurya).map((a) => a.slug)).toEqual(['edicts', 'gupta', 'buddhism', 'mughal']);
    // gupta: related to Maurya (1) and the same category (1) = 2; buddhism: related to Ashoka = 1; mughal: category only = 1, further in time.
  });

  it('never lists the article itself or one with nothing in common', () => {
    const list = relatedArticles(g, maurya, 10);
    expect(list).not.toContain(maurya);
    expect(list).not.toContain(music);
    expect(relatedArticles(g, music)).toEqual([]);
  });

  it('gives every article in the archive related reading, at most the limit', () => {
    const real = loadContentUncached();
    const counts = real.articles.map((a) => relatedArticles(real, a).length);
    expect(Math.max(...counts)).toBeLessThanOrEqual(RELATED_LIMIT);
    // Every category has several articles, so every article has something to read next.
    expect(counts.filter((n) => n === 0)).toEqual([]);
  });
});
