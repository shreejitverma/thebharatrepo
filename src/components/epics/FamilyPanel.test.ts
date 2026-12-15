/**
 * The HTML family panel, rendered to static markup over the fictional Fixture epic of e2e/fixtures/content
 * (__fixtures__/fixture-epic.ts). The expectations come from the fixture files: Fixture Zia's two birth fathers are
 * both `status: contested` (fixture-zia.yaml), Fixture Garen and Fixture Ivar share the father in law Fixture Calen
 * beside different begetters (fixture-garen.yaml, fixture-ivar.yaml), and Calen married Fixture Elin "chosen at a
 * bridegroom choice" (fixture-calen.yaml). STYLE.md section 18 says each of these is marked wherever the link shows.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n/server';
import type { Locale } from '@/i18n/locales';
import { kinshipOf } from '@/lib/content/kinship';
import type { ContentGraph } from '@/lib/content/load';
import { localizeGraph, type EntityTranslation } from '@/lib/content/translations';
import { MAIN, epicGraph, f } from '@/lib/content/__fixtures__/fixture-epic';
import FamilyPanel from './FamilyPanel';

/** The panel of a person as static markup, from the graph in one language. */
function render(graph: ContentGraph, who: string, locale: Locale): string {
  const g = localizeGraph(graph, locale);
  const e = g.entities.get(f(who))!;
  return renderToStaticMarkup(createElement(FamilyPanel, { g, e, family: kinshipOf(g).get(e.id)!, primary: MAIN, i18n: i18n(locale) }));
}

/** The text of each entry of a group, by the group's heading. */
function groups(who: string, locale: Locale = 'en'): Map<string, string[]> {
  const g = localizeGraph(epicGraph(), locale);
  const e = g.entities.get(f(who))!;
  const html = renderToStaticMarkup(createElement(FamilyPanel, { g, e, family: kinshipOf(g).get(e.id)!, primary: MAIN, i18n: i18n(locale) }));
  const text = (s: string) => s.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const out = new Map<string, string[]>();
  for (const [, dt, dd] of html.matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)) out.set(text(dt), [...dd.matchAll(/<li[^>]*class="kin"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])));
  return out;
}

describe('the family panel', () => {
  it('flags a parent the telling contests, and a sibling reached through one', () => {
    const zia = groups('zia');
    expect(zia.get('Parents')).toEqual(expect.arrayContaining([expect.stringMatching(/^Fixture Quen father, by birth contested in the telling/), expect.stringMatching(/^Fixture Noru father, by birth contested in the telling/)]));
    const siblings = zia.get('Siblings')!;
    expect(siblings.length).toBeGreaterThan(0);
    for (const s of siblings) expect(s).toContain('contested in the telling');
    expect(groups('zia', 'hi').get('माता-पिता')!.every((s) => s.includes('कथा में विवादित'))).toBe(true);
  });

  it('leaves a stated parent unflagged', () => {
    expect(groups('ivar').get('Parents')!.some((s) => s.includes('contested'))).toBe(false);
  });

  it('marks siblings who also share the legal father, and gives a marriage its text', () => {
    expect(groups('garen').get('Siblings')).toEqual(expect.arrayContaining([expect.stringMatching(/^Fixture Ivar half-sibling also of the same legal father/)]));
    expect(groups('calen').get('Spouses')).toEqual(expect.arrayContaining([expect.stringMatching(/^Fixture Elin chosen at a bridegroom choice/)]));
  });

  it('tags a marriage text with the language it is written in, translated or not', () => {
    // A Hindi translation of Fixture Calen gives his marriage to Fixture Elin its own text; Fixture Dara's stays English.
    const base = epicGraph();
    const calen = base.entities.get(f('calen'))!;
    const HINDI = 'स्वयंवर में चुनी गई';
    const data = {
      id: calen.id,
      name: 'फ़िक्सचर कलेन',
      summary: 'परीक्षण के लिए गढ़ा गया एक काल्पनिक राजा, सामग्री नहीं।',
      bonds: (calen.bonds ?? []).map((b) => (b.bond === 'spouse-of' && b.target === f('elin') ? { marriage: HINDI } : {})),
      review: { status: 'draft', author: 'test' },
    } as unknown as EntityTranslation;
    const graph: ContentGraph = {
      ...base,
      translations: new Map([['hi', { entities: new Map([[calen.id, { file: 'test', data, stale: false }]]), sources: new Map(), learningPaths: new Map(), articles: new Map() }]]),
    };
    const span = (html: string, text: string) => html.match(new RegExp(`<span class="kin__term"( lang="[^"]*")?>${text}</span>`));
    const translated = span(render(graph, 'calen', 'hi'), HINDI);
    expect(translated).not.toBeNull();
    expect(translated![1]).toBeUndefined();
    expect(span(render(graph, 'dara', 'hi'), 'given in marriage by her father')![1]).toBe(' lang="en"');
    expect(span(render(graph, 'calen', 'en'), 'bride price')![1]).toBeUndefined();
  });
});
