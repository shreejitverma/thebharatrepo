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

describe('the line of descent', () => {
  /** The ladders of a person: each path's heading and its rungs' names, top to bottom. */
  function ladders(who: string, locale: Locale = 'en') {
    const html = render(epicGraph(), who, locale);
    const section = /<section class="ladder" id="ancestry"[\s\S]*?<\/section><\/div><\/div><\/section>/.exec(html)?.[0] ?? '';
    const text = (s: string) => s.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      html,
      section,
      paths: [...section.matchAll(/<section class="ladder__path"[^>]*>([\s\S]*?)<\/ol>/g)].map((m) => ({
        head: text(/<h4[^>]*>([\s\S]*?)<\/h4>/.exec(m[1])![1]),
        rungs: [...m[1].matchAll(/<a[^>]*class="ladder__name"[^>]*>([^<]*)<|<span[^>]*class="ladder__name"[^>]*>([^<]*)</g)].map((r) => r[1] ?? r[2]),
      })),
    };
  }

  it('climbs each recitation that names the person to its root, side by side', () => {
    // Fixture Calen is named by both recitations of the Lunar house, which disagree above Fixture Orun.
    const { paths } = ladders('calen');
    expect(paths.map((p) => p.head)).toEqual(['Recited in Fixture epic, main telling (test fixture) at 1.3', 'Recited in Fixture epic, main telling (test fixture) at 1.2.1-20']);
    expect(paths[0].rungs).toEqual(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Beshan', 'Fixture Dovan', 'Fixture Amun']);
    expect(paths[1].rungs).toEqual(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Besh', 'Fixture Amun']);
  });

  it('shows the father in law first, with the begetter beside him', () => {
    // The verse recitation names Fixture Hesh beside Fixture Calen for Fixture Garen (fixture-lunar-verse.yaml).
    const { section, paths } = ladders('garen');
    expect(paths).toHaveLength(1);
    expect(paths[0].rungs.slice(0, 2)).toEqual(['Fixture Garen', 'Fixture Calen']);
    const calen = /<li class="ladder__step">[\s\S]*?Fixture Calen[\s\S]*?<\/li><\/ul>/.exec(section)![0];
    expect(calen.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('begotten by Fixture Hesh');
    expect(section).toContain('root of the recitation');
  });

  it('follows the parent links of a telling when no recitation names the person, and says where they end', () => {
    const { section, paths } = ladders('osha');
    expect(paths[0].head).toBe('From the parent links alone; no recitation reaches this line yet');
    expect(section).toContain('The parent links end here.');
    // One set per telling whose links differ, each carrying the telling for the filter.
    expect([...section.matchAll(/class="ladder__set" data-t="([^"]+)"/g)].map((m) => m[1])).toEqual([MAIN, 'fixture-variant']);
  });

  it('has none for a person with no parent and no recitation', () => {
    expect(ladders('hesh').section).toBe('');
  });

  it('is translated', () => {
    expect(ladders('calen', 'hi').section).toContain('वंश-रेखा');
  });
});
