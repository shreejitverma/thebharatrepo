/**
 * The drawn tree as static markup, over the fictional Fixture epic (__fixtures__/fixture-epic.ts), whose combined tree
 * holds a father in law beside a human begetter (Fixture Garen), a divine father (Fixture Ivar), a rite's child
 * (Fixture Lera) and lines of a second telling (Fixture Kesh's mother in the variant telling).
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n/server';
import type { Locale } from '@/i18n/locales';
import { MAIN, VARIANT, epicGraph, f } from '@/lib/content/__fixtures__/fixture-epic';
import { deriveKinship } from '@/lib/content/kinship';
import type { ContentGraph } from '@/lib/content/load';
import { localizeGraph } from '@/lib/content/translations';
import { hubData } from '@/lib/epics/hub-data';
import { MAHABHARATA } from '@/lib/epics/hubs';
import { buildTree, type TreeModel } from '@/lib/epics/tree';
import TreeView from './TreeView';

function render(locale: Locale = 'en', graph: ContentGraph = epicGraph(), model: TreeModel = hubData(graph, MAHABHARATA).combined): string {
  const g = localizeGraph(graph, locale);
  return renderToStaticMarkup(createElement(TreeView, { model, g, i18n: i18n(locale), houseName: (h: string) => h, id: 'tree' }));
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
    const badges = [...html.matchAll(/<g class="tree__badge" aria-hidden="true">[\s\S]*?<text[^>]*>(\d+)<\/text><\/g>/g)].map((m) => m[1]);
    const svg = /<svg class="tree__svg"[\s\S]*?<\/svg>/.exec(html)![0];
    expect(badges.length).toBe([...svg.matchAll(/<g class="tree__edge [^"]*is-variant/g)].length);
    expect(new Set(badges)).toEqual(new Set(['2']));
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
    const badges = [...out.matchAll(/<g class="tree__badge" aria-hidden="true">[\s\S]*?<text[^>]*>([^<]+)<\/text><\/g>/g)].map((m) => m[1]);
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

  it('is translated', () => {
    expect(render('hi')).toContain('विधिक पिता से भिन्न जनक से उत्पन्न');
  });
});
