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
import { LOCALE_CODES, type Locale } from '@/i18n/locales';
import { familyIsEmpty, kinshipOf } from '@/lib/content/kinship';
import { loadContentUncached, type ContentGraph } from '@/lib/content/load';
import { primaryTellingOf } from '@/lib/epics/corpus';
import { hubHears } from '@/lib/epics/houses';
import { hubData } from '@/lib/epics/hub-data';
import { HUBS } from '@/lib/epics/hubs';
import { spokenKin } from '@/lib/epics/spoken';
import { emptyTranslations, localizeGraph, type EntityTranslation } from '@/lib/content/translations';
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

  it('draws kin only a character gives on lines of their own, names the teller, and keeps them out of the narrated groups', () => {
    // Fixture Osha: only the god Fixture Jorun says Fixture Calen is his father in law (fixture-osha.yaml). Where a
    // drawing has no room for him among the narrated kin, its caption explains no line.
    expect(groups('osha').get('Parents')!.some((s) => s.includes('Fixture Calen'))).toBe(false);
    expect(groups('osha').get('What characters say')!.some((s) => s.includes('Fixture Calen') && s.includes('said by Fixture Jorun'))).toBe(true);
    for (const who of ['osha', 'calen', 'garen']) {
      const figure = /<figure class="family-mini">[\s\S]*?<\/figure>/.exec(render(epicGraph(), who, 'en'))![0];
      expect(figure.includes('Lines with a quotation mark'), who).toBe(figure.includes('spoken-mark'));
    }
  });

  it('shows a qualifier under a name in the drawing, in full in its title and in that of the link beside it', () => {
    // Fixture Elin's son Fixture Ivar is "son of Fixture Elin and the sky god" (fixture-ivar.yaml).
    const html = render(epicGraph(), 'ivar', 'en');
    const figure = /<figure class="family-mini">[\s\S]*?<\/figure>/.exec(html)![0];
    const boxes = [...figure.matchAll(/<g class="family-mini__box family-mini__box--focus"><title>([^<]*)<\/title>[\s\S]*?<\/text>/g)];
    expect(boxes.map((m) => m[1])).toEqual(['Fixture Ivar, son of Fixture Elin and the sky god', 'Fixture Ivar, son of Fixture Elin and the sky god']);
    for (const [box] of boxes) expect([...box.matchAll(/family-mini__qualifier[^>]*>([^<]*)</g)].map((m) => m[1]).join(' ')).toMatch(/^son of Fixture Elin/);
    // A drawing whose persons have none keeps its lower boxes.
    const heights = (of: string) => new Set([...of.matchAll(/<rect [^>]*height="(\d+)"/g)].map((m) => m[1]));
    expect(heights(figure)).toEqual(new Set(['56']));
    const graph = epicGraph();
    const ivar = graph.entities.get(f('ivar'))!;
    const plain = { ...graph, entities: new Map([...graph.entities, [ivar.id, { ...ivar, names: { ...ivar.names, qualifier: undefined } }]]) };
    expect(heights(/<figure class="family-mini">[\s\S]*?<\/figure>/.exec(render(plain, 'ivar', 'en'))![0])).toEqual(new Set(['40']));
    expect(render(epicGraph(), 'garen', 'en')).toMatch(/<a [^>]*title="son of Fixture Elin and the sky god"[^>]*>Fixture Ivar<\/a>/);
  });

  it('draws a family for a person known only from what a character says', () => {
    const graph = epicGraph();
    const tovan = graph.entities.get(f('tovan'))!;
    const said = { bond: 'child-of' as const, role: 'father' as const, parentage: 'birth' as const, telling: MAIN, target: f('calen'), speaker: f('jorun'), sources: [{ id: 'src.fixture-epic-edition', locator: '1.1.64' }] };
    const told = { ...graph, entities: new Map([...graph.entities, [tovan.id, { ...tovan, bonds: [said] }]]) };
    const html = render(told, 'tovan', 'en');
    const figure = /<figure class="family-mini">[\s\S]*?<\/figure>/.exec(html)![0];
    expect(figure).toContain('<title>Fixture Calen, as Fixture Jorun tells it</title>');
    // One line in each of the two drawings, wide and narrow, each with its mark, and one caption for both.
    expect([...figure.matchAll(/class="is-spoken"/g)]).toHaveLength(2);
    expect([...figure.matchAll(/class="spoken-mark"/g)]).toHaveLength(2);
    expect([...figure.matchAll(/Lines with a quotation mark: as Fixture Jorun tells it, not the narrator\./g)]).toHaveLength(1);
    expect(render(told, 'tovan', 'hi')).toContain('Fixture Jorun के कथन के अनुसार, कथावाचक के नहीं।');
  });

  it('gives everyone a character gives kin to a drawing and a link to a tree that draws them, in the real archive', () => {
    const g = localizeGraph(loadContentUncached(), 'en');
    const kinship = kinshipOf(g);
    // Whatever corpus the record lists: Savitri's names the Ramayana, and her kin are told in the Mahabharata.
    const drawnIn = HUBS.map((h) => ({ hears: hubHears(g, h), drawn: new Set(hubData(g, h).combined.nodes.map((n) => n.id)) }));
    const people = [...g.entities.values()].filter((e) => e.type === 'person' && drawnIn.some((h) => h.drawn.has(e.id) && Object.values(spokenKin(kinship.get(e.id))).flat().some((l) => h.hears(l.telling))));
    expect(people.map((e) => e.id)).toContain('person.savitri');
    expect(people.length).toBeGreaterThan(0);
    for (const e of people) {
      const html = renderToStaticMarkup(createElement(FamilyPanel, { g, e, family: kinship.get(e.id)!, primary: primaryTellingOf(g, e)!, i18n: i18n('en') }));
      expect(html.includes('<figure class="family-mini">'), e.id).toBe(true);
      const [, path] = /<p class="family__tree"><a[^>]*href="([^"#]*)#focus=/.exec(html) ?? [];
      const hub = HUBS.find((h) => path?.startsWith(`${h.path}/tree`));
      expect(hub && hubData(g, hub).combined.nodes.some((n) => n.id === e.id), e.id).toBe(true);
    }
  });

  it('marks the line to a box that only counts spoken kin', () => {
    // Four wives only a character gives: neither drawing has room for all of them, and no line may read as the narrator's.
    const graph = epicGraph();
    const tovan = graph.entities.get(f('tovan'))!;
    const wed = (target: string) => ({ bond: 'spouse-of' as const, telling: MAIN, target: f(target), speaker: f('jorun'), sources: [{ id: 'src.fixture-epic-edition', locator: '1.1.64' }] });
    const html = render({ ...graph, entities: new Map([...graph.entities, [tovan.id, { ...tovan, bonds: ['elin', 'fara', 'dara', 'zia'].map(wed) }]]) }, 'tovan', 'en');
    const lines = [...html.matchAll(/<g class="family-mini__lines">([\s\S]*?)<\/g>/g)].flatMap((m) => [...m[1].matchAll(/<path[^>]*>/g)].map((x) => x[0]));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toContain('is-spoken');
    expect(html).toMatch(/and \d more, as Fixture Jorun tells it/);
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
      translations: new Map([['hi', { ...emptyTranslations(), entities: new Map([[calen.id, { file: 'test', data, stale: false }]]) }]]),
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

/**
 * Start tags that make the HTML parser close an open <p> (HTML Living Standard, "in body" insertion mode). React
 * writes whatever nesting it is given, so a <details> inside a <p> reaches the browser as a closed <p> followed by
 * the <details>, a tree React then fails to hydrate (React error #418, as on /archive/person/hanuman).
 */
const CLOSES_P = new Set(
  'address article aside blockquote center details dialog dir div dl dd dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li listing main menu nav ol p plaintext pre search section summary table ul xmp'.split(' '),
);
/** Elements that bound the button scope the parser searches for an open <p>. */
const P_SCOPE = new Set('applet button caption html marquee object table td template th'.split(' '));
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));

/** Each place in static markup where the parser would close a <p> that React still has open, as "<p> > <tag>". */
function closedParagraphs(html: string): string[] {
  const out: string[] = [];
  const open: string[] = [];
  for (const [, end, name] of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>/g)) {
    const tag = name.toLowerCase();
    if (end) {
      const at = open.lastIndexOf(tag);
      if (at >= 0) open.length = at;
      continue;
    }
    if (CLOSES_P.has(tag)) {
      for (let i = open.length - 1; i >= 0 && !P_SCOPE.has(open[i]); i--) {
        if (open[i] === 'p') {
          out.push(`<p> > <${tag}>`);
          break;
        }
      }
    }
    if (!VOID.has(tag)) open.push(tag);
  }
  return out;
}

describe('the family panel markup', () => {
  it('finds a block element inside a paragraph', () => {
    expect(closedParagraphs('<p>a <details><summary>b</summary><div>c</div></details></p>')).toEqual(['<p> > <details>', '<p> > <summary>', '<p> > <div>']);
    expect(closedParagraphs('<div><p>a <span>b</span></p><ul><li>c</li></ul></div>')).toEqual([]);
    expect(closedParagraphs('<p><button><div>a</div></button></p>')).toEqual([]);
  });

  /** The people of a graph whose pages show the panel, as the entity page decides (src/app/[lang]/archive/[type]/[slug]/page.tsx). */
  function panels(graph: ContentGraph, locale: Locale): { id: string; html: string }[] {
    const g = localizeGraph(graph, locale);
    const kinship = kinshipOf(g);
    return [...g.entities.values()].flatMap((e) => {
      const family = kinship.get(e.id);
      const primary = primaryTellingOf(g, e);
      if (!family || !primary || familyIsEmpty(family)) return [];
      return [{ id: e.id, html: renderToStaticMarkup(createElement(FamilyPanel, { g, e, family, primary, i18n: i18n(locale) })) }];
    });
  }

  /** Every misnested element of every panel, by person; empty when the browser parses each panel as React wrote it. */
  function misnested(graph: ContentGraph, locale: Locale): Record<string, string[]> {
    return Object.fromEntries(
      panels(graph, locale)
        .map(({ id, html }) => [id, closedParagraphs(html)] as const)
        .filter(([, found]) => found.length),
    );
  }

  it('nests only phrasing content in a paragraph, for every fixture person and language', () => {
    // Fixture Osha's line of descent climbs by parent links, each rung citing its bond (a <details>) in the link line.
    for (const locale of LOCALE_CODES) {
      expect(panels(epicGraph(), locale).some((p) => p.id === f('osha') && p.html.includes('ladder__via'))).toBe(true);
      expect(misnested(epicGraph(), locale), locale).toEqual({});
    }
  });

  it('nests only phrasing content in a paragraph, for every person of the archive and language', () => {
    const graph = loadContentUncached();
    for (const locale of LOCALE_CODES) expect(misnested(graph, locale), locale).toEqual({});
  });
});
