import { describe, expect, it } from 'vitest';
import { CORRECTIONS_PAGE_SIZE, correctionAnchors, correctionDays, correctionHrefs, correctionTarget, correctionsHref, shortenTarget } from './corrections';
import { loadContentUncached } from './load';
import type { Correction } from './schema';

const fix = (date: string, target: string, before = 'x'): Correction => ({ date, target, before, after: 'y', reason: 'z', sources: [] });

describe('the corrections log by day', () => {
  it('gives the days newest first, each in the order of its anchors, in pages', () => {
    const days = correctionDays([fix('2026-11-21', 'b'), fix('2026-12-01', 'c'), fix('2026-12-01', 'a'), fix('2026-12-01', 'b')], 2);
    expect(days.map((d) => [d.date, d.count, d.pages.map((p) => p.map((e) => e.correction.target))])).toEqual([
      ['2026-12-01', 3, [['a', 'b'], ['c']]],
      ['2026-11-21', 1, [['b']]],
    ]);
    expect(correctionsHref('2026-12-01', 2)).toBe('/corrections/2026-12-01/page/2');
  });

  it('shows every correction of the archive once, at the address its links give, with the anchor it always had', () => {
    const { corrections } = loadContentUncached();
    const hrefs = correctionHrefs(corrections);
    expect([...hrefs.keys()].sort()).toEqual([...correctionAnchors(corrections)].sort());
    expect(hrefs.size).toBe(corrections.length);
    for (const [anchor, href] of hrefs) expect(href).toMatch(new RegExp(`^/corrections/${anchor.slice(11, 21)}(?:/page/\\d+)?#${anchor}$`));
    for (const day of correctionDays(corrections)) for (const page of day.pages) expect(page.length).toBeLessThanOrEqual(CORRECTIONS_PAGE_SIZE);
  });
});

describe('the target of a correction', () => {
  const g = {
    entities: new Map([['person.ashoka', { names: { en: 'Ashoka' } }], ['concept.new', { names: { en: 'The new name' } }]]),
    sources: new Map([['src.a-book', { title: 'A book' }]]),
    articles: [{ category: 'history', slug: 'maurya-empire', title: 'The Maurya Empire' }],
    aliases: new Map([['concept.old', 'concept.new']]),
    sourceAliases: new Map(),
  } as unknown as Parameters<typeof correctionTarget>[0];

  it('names and links a record, a source or an article given as an id or an address', () => {
    expect(correctionTarget(g, 'person.ashoka')).toEqual([{ text: 'Ashoka', href: '/archive/person/ashoka', key: 'person.ashoka' }]);
    expect(correctionTarget(g, '/archive/person/ashoka')).toEqual([{ text: 'Ashoka', href: '/archive/person/ashoka', key: 'person.ashoka' }]);
    expect(correctionTarget(g, 'concept.old')).toEqual([{ text: 'The new name', href: '/archive/concept/new', key: 'concept.new' }]);
    expect(correctionTarget(g, '/sources/a-book')).toEqual([{ text: 'A book', href: '/sources/a-book', key: 'src.a-book' }]);
    expect(correctionTarget(g, '/history/maurya-empire')).toEqual([{ text: 'The Maurya Empire', href: '/history/maurya-empire', key: 'history/maurya-empire' }]);
  });

  it('keeps the words between several, and whatever names no page', () => {
    expect(correctionTarget(g, 'person.ashoka and /history/maurya-empire').map((p) => p.text)).toEqual(['Ashoka', ' and ', 'The Maurya Empire']);
    for (const text of ['lineage.some-recitation', '/sources', 'person.nobody, in part', 'Relations on 2 entities']) expect(correctionTarget(g, text)).toEqual([{ text }]);
  });

  it('is cut at a word of the whole text, each part keeping what it names', () => {
    const parts = [{ text: 'One two', key: 'a.b' }, { text: ' and ' }, { text: 'Three four', key: 'c.d' }];
    expect(shortenTarget(parts, 22)).toEqual(parts);
    expect(shortenTarget(parts, 21)).toEqual([parts[0], parts[1], { text: 'Three...', key: 'c.d' }]);
    expect(shortenTarget(parts, 15)).toEqual([parts[0], { text: ' and...' }]);
    expect(shortenTarget(parts, 10)).toEqual([{ text: 'One...', key: 'a.b' }]);
  });
});
