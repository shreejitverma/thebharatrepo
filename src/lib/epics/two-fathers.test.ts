/**
 * A child of two fathers or two mothers, as a character of the epics tells of Ila and of Vasishtha (each of Mitra and
 * Varuna): two parents who are no couple, so each has a line of their own to the child, often from different rows.
 * Each line must be one a reader can follow: through nobody's box, to its own place on the child, with its own
 * quotation mark in the clear. Small families first, then the fixture (fixture-brea.yaml) in the combined tree, a
 * house's tree and the small drawing, then every tree the archive draws.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import FamilyMini from '@/components/epics/FamilyMini';
import { i18n } from '@/i18n/server';
import { epicGraph, f, LUNAR, MAIN } from '../content/__fixtures__/fixture-epic';
import { deriveKinship, familyInTelling, kinshipOf, type AuthoredBond, type BondHolder } from '../content/kinship';
import { loadContentUncached } from '../content/load';
import { localizeGraph } from '../content/translations';
import { hubData } from './hub-data';
import { HUBS, MAHABHARATA } from './hubs';
import { buildTree, type TreeEdge, type TreeModel } from './tree';
import { pointsOf, unclear } from './__fixtures__/unclear';

const endOf = (e: TreeEdge) => pointsOf(e.d).at(-1)!;

const TELLINGS = ['main', 'other'];
const id = (name: string) => `person.${name}`;
const child = (target: string, role: 'father' | 'mother', extra: Partial<AuthoredBond> = {}): AuthoredBond => ({ bond: 'child-of', target: id(target), role, parentage: 'birth', telling: 'main', sources: [{ id: 'src.x', locator: '1.1' }], ...extra }) as AuthoredBond;
function tree(family: Record<string, AuthoredBond[]>): TreeModel {
  const holders: BondHolder[] = Object.entries(family).map(([name, bonds]) => ({ id: id(name), bonds }));
  return buildTree({ persons: holders.map((h) => h.id), kinship: deriveKinship(holders, TELLINGS), tellingOrder: TELLINGS });
}
const linesTo = (t: TreeModel, who: string) => t.edges.filter((e) => e.child === who && e.spoken);

describe('a child of two fathers or two mothers a character names', () => {
  // One father is the other's nephew, so he stands a row lower, among brothers who fill the row the farther line passes.
  const family = (role: 'father' | 'mother', telling: string) => ({
    root: [],
    far: [child('root', 'father')],
    b0: [child('root', 'father')],
    ...Object.fromEntries(['n1', 'n2', 'near', 'n3', 'n4'].map((n) => [n, [child('b0', 'father')]])),
    son: [child('near', role, { telling, speaker: id('root') }), child('far', role, { telling, speaker: id('root') })],
  });

  for (const role of ['father', 'mother'] as const) {
    for (const telling of TELLINGS) {
      it(`has two lines to follow: two ${role}s, in the ${telling} telling`, () => {
        const t = tree(family(role, telling));
        const lines = linesTo(t, id('son'));
        expect(lines.map((e) => e.parents)).toEqual([[id('far')], [id('near')]]);
        const row = (who: string) => t.nodes.find((n) => n.id === id(who))!.gen;
        expect(row('near')).toBe(row('far') + 1);
        expect(unclear(t)).toEqual([]);
        // Their marks are told apart, and so are the places where they reach the child.
        const [a, b] = lines.map((e) => e.quote!);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(13);
        expect(Math.abs(endOf(lines[0]).x - endOf(lines[1]).x)).toBeGreaterThanOrEqual(5);
      });
    }
  }

  it('sets several curves that come in on one side beside one another, in the order they come', () => {
    const t = tree({ a: [], b: [], c: [], ...Object.fromEntries(['k1', 'k2', 'k3', 'k4', 'k5'].map((k) => [k, [child('c', 'father')]])), son: ['a', 'b', 'c'].map((p) => child(p, 'father', { telling: 'other', speaker: id('k1') })) });
    expect(unclear(t)).toEqual([]);
    const lines = linesTo(t, id('son'));
    expect(new Set(lines.map((e) => endOf(e).x)).size).toBe(3);
    const left = (e: TreeEdge) => t.nodes.find((n) => n.id === e.parents![0])!.x;
    const order = [...lines].sort((x, y) => left(x) - left(y)).map((e) => endOf(e).x);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  it('is so for two divine fathers of the narrator, whose curves have one style', () => {
    const t = tree({ a: [], b: [], son: [child('a', 'father', { parentage: 'divine' }), child('b', 'father', { parentage: 'divine' })] });
    expect(t.edges).toHaveLength(2);
    expect(unclear(t)).toEqual([]);
  });
});

describe('the fixture daughter of two fathers', () => {
  const g = epicGraph();
  const d = hubData(g, MAHABHARATA);

  it.each([['the combined tree', d.combined] as const, ['the tree of the house', d.trees.get(LUNAR)!] as const])('has a clear line to each in %s', (_name, t) => {
    const lines = linesTo(t, f('brea'));
    expect(lines.map((e) => e.parents![0]).sort()).toEqual([f('belan'), f('calen')]);
    // What makes the case: one father stands higher, so his line passes the other's row.
    const rows = lines.map((e) => t.nodes.find((n) => n.id === e.parents![0])!.gen);
    expect(new Set(rows).size).toBe(2);
    expect(unclear(t)).toEqual([]);
  });

  it('has both above her in the small drawing, each on a line with its own mark', () => {
    const e = g.entities.get(f('brea'))!;
    const html = renderToStaticMarkup(createElement(FamilyMini, { g: localizeGraph(g, 'en'), focus: e, family: familyInTelling(kinshipOf(g).get(e.id)!, MAIN), telling: MAIN, i18n: i18n('en') }));
    for (const shape of ['wide', 'narrow']) {
      const svg = new RegExp(`<svg[^>]*family-mini__svg--${shape}[\\s\\S]*?</svg>`).exec(html)![0];
      const boxes = [...svg.matchAll(/<title>([^<]*)<\/title>[\s\S]*?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/g)].map((m) => ({ title: m[1], x: Number(m[2]), y: Number(m[3]), w: Number(m[4]) }));
      const fathers = boxes.filter((b) => b.title.startsWith('Fixture Belan') || b.title.startsWith('Fixture Calen'));
      expect(fathers.map((b) => b.title), shape).toEqual(['Fixture Belan, as Fixture Jorun tells it', 'Fixture Calen, as Fixture Jorun tells it']);
      expect(fathers[0].y).toBe(fathers[1].y);
      expect(fathers[1].x).toBeGreaterThanOrEqual(fathers[0].x + fathers[0].w);
      const marks = [...svg.matchAll(/class="spoken-mark" transform="translate\(([\d.]+) ([\d.]+)\)/g)].map((m) => Number(m[1]));
      expect(marks, shape).toEqual(fathers.map((b) => b.x + b.w / 2));
    }
  });
});

describe('the trees of the archive', () => {
  const g = loadContentUncached();
  for (const hub of HUBS) {
    const d = hubData(g, hub);
    it.each([['every house together', d.combined] as const, ...d.trees])(`${hub.id}, %s: no curve runs through a box, and every mark is in the clear`, (_name, t) => {
      expect(unclear(t)).toEqual([]);
    });
  }
});
