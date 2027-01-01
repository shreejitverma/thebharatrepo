/**
 * The drawn tree as static markup, over the fictional Fixture epic (__fixtures__/fixture-epic.ts), whose combined tree
 * holds a father in law beside a human begetter (Fixture Garen), a divine father (Fixture Ivar), a rite's child
 * (Fixture Lera) and lines of a second telling (Fixture Kesh's mother in the variant telling).
 */

import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n/server';
import type { Locale } from '@/i18n/locales';
import { MAIN, VARIANT, epicGraph, f } from '@/lib/content/__fixtures__/fixture-epic';
import { deriveKinship } from '@/lib/content/kinship';
import type { ContentGraph } from '@/lib/content/load';
import { emptyTranslations, localizeGraph, type EntityTranslation } from '@/lib/content/translations';
import { hubData } from '@/lib/epics/hub-data';
import { MAHABHARATA } from '@/lib/epics/hubs';
import { buildTree, type TreeModel } from '@/lib/epics/tree';
import { drawingHtml, pageHtml, treeHtml } from './__fixtures__/tree-html';

function render(locale: Locale = 'en', graph: ContentGraph = epicGraph(), model: TreeModel = hubData(graph, MAHABHARATA).combined): string {
  const g = localizeGraph(graph, locale);
  return treeHtml({ model, g, i18n: i18n(locale), houseName: (h: string) => h });
}

const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const text = (s: string) => unescape(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
/** Text as it reads: tags dropped without a space, so punctuation stays where the markup puts it. */
const reads = (s: string) => unescape(s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());

describe('the tree drawing', () => {
  const html = render();
  const legend = /<section class="tree__legend"[\s\S]*?<\/section>/.exec(html)![0];

  it('keys every style it draws, and numbers the tellings of its badged lines', () => {
    const items = [...legend.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]));
    expect(items).toEqual(
      expect.arrayContaining([
        'By birth, or in law: the line a house descends through',
        'By adoption or fostering',
        'Begotten by one who is not the father in law',
        'Divine parentage, a boon or an emanation',
        "Born of a parent's rite",
        'In a telling other than the one shown first, numbered by telling',
        '2 Fixture epic, a regional variant (test fixture)',
      ]),
    );
    for (const style of ['birth', 'adoptive', 'begetter', 'divine', 'ritual']) expect(legend).toContain(`tree__edge--${style}`);
  });

  it('names each line with how every parent holds, and a line of another telling with its telling', () => {
    const titles = [...html.matchAll(/<path class="tree__edge-hit"[^>]*><title>([^<]*)<\/title>/g)].map((m) => unescape(m[1]));
    expect(titles).toContain('Fixture Garen, child of Fixture Calen, by law; Fixture Elin');
    expect(titles).toContain('Fixture Garen, child of Fixture Hesh, as begetter');
    expect(titles).toContain('Fixture Lera, child of Fixture Noru, by a rite');
    expect(titles).toContain('Fixture Kesh, child of Fixture Elin; As told in Fixture epic, a regional variant (test fixture)');
  });

  it('draws a numbered badge on every line of another telling, hidden from assistive technology', () => {
    const badges = [...html.matchAll(/<g class="tree__badge"[^>]*>[\s\S]*?<text[^>]*>(\d+)<\/text><\/g>/g)].map((m) => m[1]);
    const svg = /<svg [^>]*class="tree__svg"[\s\S]*?<\/svg>/.exec(html)![0];
    expect(badges.length).toBe([...svg.matchAll(/<g class="tree__edge [^"]*is-variant/g)].length);
    expect(new Set(badges)).toEqual(new Set(['2']));
    // Above every line: a badge among the lines would have the next ones drawn across its number.
    expect(svg.indexOf('class="tree__badge"')).toBeGreaterThan(svg.lastIndexOf('class="tree__edge-line"'));
  });

  it('numbers every telling of a line on its badge, and keys each number', () => {
    // A third telling repeats the variant's mother of Fixture Kesh (fixture-kesh.yaml), so that line is told in two tellings.
    const THIRD = 'fixture-third';
    const graph = epicGraph();
    const kesh = graph.entities.get(f('kesh'))!;
    const again = kesh.bonds!.filter((b) => b.telling === VARIANT).map((b) => ({ ...b, telling: THIRD }));
    const entities = new Map([...graph.entities, [kesh.id, { ...kesh, bonds: [...kesh.bonds!, ...again] }]]);
    const tellingOrder = [MAIN, VARIANT, THIRD];
    const model = buildTree({ persons: hubData(graph, MAHABHARATA).combined.nodes.map((n) => n.id), kinship: deriveKinship(entities.values(), tellingOrder), tellingOrder });
    const out = render('en', { ...graph, entities }, model);
    const badges = [...out.matchAll(/<g class="tree__badge"[^>]*>[\s\S]*?<text[^>]*>([^<]+)<\/text><\/g>/g)].map((m) => m[1]);
    expect(badges.filter((b) => b.includes(','))).toEqual(['2,3']);
    expect(new Set(badges)).toEqual(new Set(['2', '2,3']));
    const key = /<ul class="tree__badges"[\s\S]*?<\/ul>/.exec(out)![0];
    expect([...key.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]))).toEqual(['2 Fixture epic, a regional variant (test fixture)', `3 ${THIRD}`]);
  });

  it('lists each parent with how the bond holds in the accessible list', () => {
    const list = /<section class="tree__list"[\s\S]*$/.exec(html)![0].replace(/<details[\s\S]*?<\/details>/g, '');
    const garen = /<li data-id="person.fixture-garen">([\s\S]*?)<\/ul>/.exec(list)![1];
    expect(reads(garen)).toContain('Parents: Fixture Calen (by law), Fixture Elin');
    expect(reads(garen)).toContain('Parents: Fixture Hesh (as begetter)');
  });

  it('flags a parent whose bond the telling contests, in the list and in the line name', () => {
    // Fixture Garen's begetter, Fixture Hesh, is contested in the main telling: the only telling of that line.
    const graph = epicGraph();
    const garen = graph.entities.get(f('garen'))!;
    const bonds = garen.bonds!.map((b) => (b.target === f('hesh') ? { ...b, status: 'contested' as const } : b));
    const entities = new Map([...graph.entities, [garen.id, { ...garen, bonds }]]);
    const tellingOrder = [MAIN, VARIANT];
    const model = buildTree({ persons: hubData(graph, MAHABHARATA).combined.nodes.map((n) => n.id), kinship: deriveKinship(entities.values(), tellingOrder), tellingOrder });
    const out = render('en', { ...graph, entities }, model);
    const list = /<section class="tree__list"[\s\S]*$/.exec(out)![0].replace(/<details[\s\S]*?<\/details>/g, '');
    const garenItem = /<li data-id="person.fixture-garen">([\s\S]*?)<\/ul>/.exec(list)![1];
    expect(reads(garenItem)).toContain('Parents: Fixture Hesh (as begetter, contested in the telling)');
    // The uncontested line keeps its plain reading.
    expect(reads(garenItem)).toContain('Parents: Fixture Calen (by law), Fixture Elin');
    const titles = [...out.matchAll(/<path class="tree__edge-hit"[^>]*><title>([^<]*)<\/title>/g)].map((m) => unescape(m[1]));
    expect(titles).toContain('Fixture Garen, child of Fixture Hesh, as begetter, contested in the telling');
    expect(titles).toContain('Fixture Garen, child of Fixture Calen, by law; Fixture Elin');
    expect(render('hi', { ...graph, entities }, model)).toContain('कथा में विवादित');
  });

  it('names the tellings that contest a line when another telling of it states it', () => {
    // A third telling repeats the variant's mother of Fixture Kesh and contests it; the variant states it.
    const THIRD = 'fixture-third';
    const graph = epicGraph();
    const kesh = graph.entities.get(f('kesh'))!;
    const again = kesh.bonds!.filter((b) => b.telling === VARIANT).map((b) => ({ ...b, telling: THIRD, status: 'contested' as const }));
    const entities = new Map([...graph.entities, [kesh.id, { ...kesh, bonds: [...kesh.bonds!, ...again] }]]);
    const tellingOrder = [MAIN, VARIANT, THIRD];
    const model = buildTree({ persons: hubData(graph, MAHABHARATA).combined.nodes.map((n) => n.id), kinship: deriveKinship(entities.values(), tellingOrder), tellingOrder });
    const out = render('en', { ...graph, entities }, model);
    const titles = [...out.matchAll(/<path class="tree__edge-hit"[^>]*><title>([^<]*)<\/title>/g)].map((m) => unescape(m[1]));
    expect(titles.find((t) => t.startsWith('Fixture Kesh, child of Fixture Elin'))).toContain(`Fixture Elin, contested in ${THIRD}`);
    const list = /<section class="tree__list"[\s\S]*$/.exec(out)![0].replace(/<details[\s\S]*?<\/details>/g, '');
    const keshItem = /<li data-id="person.fixture-kesh">([\s\S]*?)<\/ul>/.exec(list)![1];
    expect(reads(keshItem)).toContain(`Fixture Elin (contested in ${THIRD})`);
    // On a Hindi page the English telling label keeps its language, as the line's "as told in" note does.
    const hi = /<section class="tree__list"[\s\S]*$/.exec(render('hi', { ...graph, entities }, model))![0];
    expect(hi).toContain(`(<span lang="en">${THIRD}</span> में विवादित)`);
  });

  it('words each parentage with its telling where the narrators of two give one parent two', () => {
    // The main telling has Fixture Kesh the child of Fixture Elin in law, the variant by birth: one line for both.
    const graph = epicGraph();
    const kesh = graph.entities.get(f('kesh'))!;
    const stated = kesh.bonds!.find((b) => b.telling === VARIANT && b.target === f('elin'))!;
    const entities = new Map([...graph.entities, [kesh.id, { ...kesh, bonds: [{ ...stated, telling: MAIN, parentage: 'legal' as const }, { ...stated, parentage: 'birth' as const }] }]]);
    const tellingOrder = [MAIN, VARIANT];
    const model = buildTree({ persons: [f('kesh'), f('elin')], kinship: deriveKinship(entities.values(), tellingOrder), tellingOrder });
    const holds = 'by law, as told in Fixture epic, main telling (test fixture); by birth, as told in Fixture epic, a regional variant (test fixture)';
    const out = render('en', { ...graph, entities }, model);
    expect(out).toContain(`<title>Fixture Kesh, child of Fixture Elin, ${holds}</title>`);
    expect(reads(out)).toContain(`Parents: Fixture Elin (${holds})`);
    expect(render('hi', { ...graph, entities }, model)).toContain('<span lang="en">Fixture epic, a regional variant (test fixture)</span> के अनुसार)');
  });

  it('opens in the telling of its corpus, or in all of them where it has no line of that one', () => {
    const graph = epicGraph();
    const model = hubData(graph, MAHABHARATA).combined;
    const checked = (m: TreeModel) => /<input[^>]*checked=""[^>]*value="([^"]+)"/.exec(render('en', graph, m))![1];
    expect(checked(model)).toBe(MAIN);
    expect(checked({ ...model, primary: 'mbh-ce' })).toBe('all');
  });

  it('is translated', () => {
    expect(render('hi')).toContain('विधिक पिता से भिन्न जनक से उत्पन्न');
  });

  describe('as a page and a file', () => {
    const graph = epicGraph();
    const model = hubData(graph, MAHABHARATA).combined;
    const props = { model, g: localizeGraph(graph, 'en'), i18n: i18n('en'), houseName: (h: string) => h };
    const page = pageHtml(props);
    const list = /<section class="tree__list"[\s\S]*?<\/section>/.exec(page)![0];

    it('lists, links and cites on the page alone every person and bond the drawing has', () => {
      for (const n of model.nodes) {
        const [, attributes] = new RegExp(`<li data-id="${n.id}"><(a|span)[^>]*`).exec(list) ?? [];
        expect(attributes, n.id).toBe('a');
        expect(list.split(`<li data-id="${n.id}">`)).toHaveLength(2);
      }
      for (const e of model.edges) expect(list.split(` id="cite-tree-${e.id}"`), e.id).toHaveLength(2);
      const drawing = drawingHtml(props);
      expect([...drawing.matchAll(/data-e="([^"]+)"/g)].map((m) => m[1])).toEqual(model.edges.map((e) => `tree-${e.id}`));
      for (const [, href] of drawing.matchAll(/<a href="([^"]+)"/g)) expect(list).toContain(`<a href="${href}"`);
    });

    it('cites every place of a bond in its disclosure, each with the number of a source given in full below', () => {
      const unnumbered: string[] = [];
      for (const e of model.edges) {
        const [cite, numbers] = new RegExp(`<details class="cite" id="cite-tree-${e.id}" data-sources="([^"]*)">[\\s\\S]*?</details>`).exec(list)!;
        for (const { c, b } of e.bonds.flatMap((b) => b.sources.map((c) => ({ b, c })))) {
          expect(reads(cite), e.id).toContain(`${c.locator}${b.speaker ? ', as' : ' ['}`);
          if (b.note) expect(reads(cite)).toContain(b.note);
        }
        for (const n of numbers.split(' ')) if (!new RegExp(`<li id="tree-source-${n}">[^\\n]*?/sources/`).test(page)) unnumbered.push(e.id);
      }
      expect(unnumbered).toEqual([]);
    });

    it('keeps the drawing out of the page, and shows its file to a reader without script', () => {
      expect(page).not.toContain('tree__node');
      expect(page).toContain('<noscript><iframe class="tree__still" src="/drawing.svg" title="Family tree drawing"></iframe></noscript>');
    });

    it('takes few elements for each person and bond of the list', () => {
      const elements = list.match(/<[a-z]/g)!.length;
      // A name and its qualifier, the lists a person opens, and for a bond its line, label and citation; a marriage is on two lines.
      expect(elements).toBeLessThan(6 * model.nodes.length + 8 * model.edges.length);
    });
  });

  describe('a person with a qualifier', () => {
    // Fixture Ivar is "son of Fixture Elin and the sky god" (fixture-ivar.yaml); Fixture Garen has none.
    const nodeOf = (out: string, who: string) => new RegExp(`<g class="tree__node" data-id="${f(who)}"[\\s\\S]*?</text>`).exec(out)![0];
    const small = (node: string) => [...node.matchAll(/<tspan class="tree__qualifier"[^>]*>([^<]*)<\/tspan>/g)].map((m) => unescape(m[1]));

    it('shows it under the name in the box, and in full in the accessible name', () => {
      const ivar = nodeOf(html, 'ivar');
      expect(ivar).toContain('<title>Fixture Ivar, son of Fixture Elin and the sky god</title>');
      expect(small(ivar)).toEqual(['son of Fixture Elin and', 'the sky god']);
      // The focus view names the person alone.
      expect(ivar).toContain('data-name="Fixture Ivar"');
      const garen = nodeOf(html, 'garen');
      expect(garen).toContain('<title>Fixture Garen</title>');
      expect(small(garen)).toEqual([]);
    });

    it('shows it in full in the list, inside the link of the name', () => {
      const list = /<section class="tree__list"[\s\S]*$/.exec(html)![0];
      const link = (who: string) => new RegExp(`<li data-id="${f(who)}"><a([^>]*)>([\\s\\S]*?)</a>`).exec(list)!;
      const [, attributes, shown] = link('ivar');
      // The link is named by its own text, so its name holds what it shows; the comma is for that name alone.
      expect(attributes).not.toContain('aria-label');
      expect(shown.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')).toBe('Fixture Ivar|, |son of Fixture Elin and the sky god|');
      expect(link('garen')[1]).not.toContain('aria-label');
      expect(text(link('garen')[2])).toBe('Fixture Garen');
    });

    it('shows the qualifier of the translation in another language', () => {
      const graph = epicGraph();
      const ivar = graph.entities.get(f('ivar'))!;
      const data = { id: ivar.id, name: 'फिक्स्चर इवार', summary: ivar.summary, qualifier: 'एलिन और आकाश देवता के पुत्र' } as EntityTranslation;
      const translations = new Map([['hi' as const, { ...emptyTranslations(), entities: new Map([[ivar.id, { file: 'ivar.yaml', data, stale: false }]]) }]]);
      const out = render('hi', { ...graph, translations }, hubData(graph, MAHABHARATA).combined);
      expect(nodeOf(out, 'ivar')).toContain('<title>फिक्स्चर इवार, एलिन और आकाश देवता के पुत्र</title>');
      expect(small(nodeOf(out, 'ivar')).join(' ')).toBe('एलिन और आकाश देवता के पुत्र');
    });
  });

  describe('a line only a character tells', () => {
    // Fixture Osha: only the god Fixture Jorun says Fixture Calen is his father in law (fixture-osha.yaml).
    const edge = /<g class="(tree__edge [^"]*)"[^>]*>(?:(?!<\/g>)[\s\S])*?<title>(Fixture Osha, child of Fixture Calen[^<]*)<\/title>/.exec(html)!;

    it('has a class of its own, a mark that is not a colour, and its teller in its name', () => {
      expect(edge[1].split(' ')).toContain('tree__edge--spoken');
      expect(edge[1]).not.toContain('tree__edge--birth');
      expect(edge[2]).toBe('Fixture Osha, child of Fixture Calen, by law; as Fixture Jorun tells it');
      const marks = /<g class="tree__marks" aria-hidden="true">[\s\S]*?<g class="tree__junctions">/.exec(html)![0];
      expect([...marks.matchAll(/<use /g)].length).toBe([...html.matchAll(/<g class="tree__edge tree__edge--spoken/g)].length - 1);
    });

    it('is keyed, only in a tree that has one', () => {
      expect(text(legend)).toContain('Told by a character, not by the narrator: descent or marriage');
      const model = hubData(epicGraph(), MAHABHARATA).combined;
      const without = render('en', epicGraph(), { ...model, edges: model.edges.filter((e) => !e.spoken) });
      expect(without).not.toContain('Told by a character');
      expect(without).not.toContain('<use');
    });

    it('names its teller in the list and in the citation the line opens', () => {
      const list = /<section class="tree__list"[\s\S]*$/.exec(html)![0];
      const osha = /<li data-id="person.fixture-osha">([\s\S]*?)<\/ul><\/li>/.exec(list)![1];
      expect(reads(osha.replace(/<details[\s\S]*?<\/details>/g, ''))).toContain('Parents: Fixture Calen (by law) as Fixture Jorun tells it');
      expect(text(osha)).toContain('As told in Fixture epic, main telling (test fixture) 1.1.64, as Fixture Jorun tells it [1]');
      // The narrator's lines name no teller.
      const garen = /<li data-id="person.fixture-garen">([\s\S]*?)<\/ul>/.exec(list)![1];
      expect(garen).not.toContain('tells it');
    });

    it('names each parent with their own teller where two characters each give one', () => {
      const said = (role: 'father' | 'mother', target: string, speaker: string) => ({ bond: 'child-of' as const, role, parentage: 'birth' as const, telling: MAIN, target: f(target), speaker: f(speaker), sources: [{ id: 'src.fixture-epic-edition', locator: '1.1.64' }] });
      const graph = epicGraph();
      const tovan = graph.entities.get(f('tovan'))!;
      const entities = new Map([...graph.entities, [tovan.id, { ...tovan, bonds: [said('father', 'calen', 'jorun'), said('mother', 'elin', 'osha')] }]]);
      const model = buildTree({ persons: [f('tovan'), f('calen'), f('elin')], kinship: deriveKinship(entities.values(), [MAIN]), tellingOrder: [MAIN] });
      const out = render('en', { ...graph, entities }, model);
      expect(out).toContain('<title>Fixture Tovan, child of Fixture Calen, as Fixture Jorun tells it; Fixture Elin, as Fixture Osha tells it</title>');
      expect(reads(out)).toContain('Parents: Fixture Calen (as Fixture Jorun tells it), Fixture Elin (as Fixture Osha tells it)');
    });

    it('words each parentage with its own teller where two characters give one parent two', () => {
      const said = (role: 'father' | 'mother', parentage: 'birth' | 'emanation', target: string, speaker: string) => ({ bond: 'child-of' as const, role, parentage, telling: MAIN, target: f(target), speaker: f(speaker), sources: [{ id: 'src.fixture-epic-edition', locator: '1.1.64' }] });
      const graph = epicGraph();
      const tovan = graph.entities.get(f('tovan'))!;
      const drawing = (locale: Locale, bonds: ReturnType<typeof said>[]) => {
        const entities = new Map([...graph.entities, [tovan.id, { ...tovan, bonds }]]);
        const model = buildTree({ persons: [f('tovan'), f('calen'), f('elin')], kinship: deriveKinship(entities.values(), [MAIN]), tellingOrder: [MAIN] });
        return render(locale, { ...graph, entities }, model);
      };
      const father = [said('father', 'birth', 'calen', 'jorun'), said('father', 'emanation', 'calen', 'osha')];
      const alone = drawing('en', father);
      expect(alone).toContain('<title>Fixture Tovan, child of Fixture Calen, by birth, as Fixture Jorun tells it; by emanation, as Fixture Osha tells it</title>');
      expect(reads(alone)).toContain('Parents: Fixture Calen (by birth, as Fixture Jorun tells it; by emanation, as Fixture Osha tells it)');
      expect(reads(alone)).not.toContain('Fixture Jorun and Fixture Osha tell it');
      expect(drawing('hi', father)).toContain('जन्म से, Fixture Jorun के कथन के अनुसार; अंश रूप में, Fixture Osha के कथन के अनुसार');
      // The other parent on the line keeps both tellers: they agree on her.
      const both = drawing('en', [...father, said('mother', 'birth', 'elin', 'jorun'), said('mother', 'birth', 'elin', 'osha')]);
      expect(both).toContain('by emanation, as Fixture Osha tells it; Fixture Elin, as Fixture Jorun and Fixture Osha tell it</title>');
      expect(reads(both)).toContain('by emanation, as Fixture Osha tells it), Fixture Elin (as Fixture Jorun and Fixture Osha tell it)');
    });

    it('is translated', () => {
      const hi = render('hi');
      expect(hi).toContain('कथावाचक का नहीं, किसी पात्र का कथन: वंश या विवाह');
      expect(hi).toContain('Fixture Jorun के कथन के अनुसार');
    });
  });
});
