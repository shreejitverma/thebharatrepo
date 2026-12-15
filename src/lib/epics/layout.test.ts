/**
 * The tree layout (layout.ts) and the drawn tree (tree.ts): deterministic, nothing overlapping, every bond drawn.
 * Run over the fictional two-house family of e2e/fixtures/content and over generated families.
 */

import { describe, expect, it } from 'vitest';
import { kinshipOf, deriveKinship, type AuthoredBond, type BondHolder } from '../content/kinship';
import { familyGraph, FIRST_TELLING, SECOND_TELLING, HOUSE, p } from '../content/__fixtures__/family';
import { layoutTree, placeRow, NODE_H, NODE_W, SPOUSE_GAP, UNIT_GAP, type Layout } from './layout';
import { buildTree, type TreeModel } from './tree';
import { hubHouses } from './houses';
import { RAMAYANA } from './hubs';
import { corpusTellings, primaryTelling } from './corpus';

function overlaps(layout: Pick<Layout, 'nodes'>): string[] {
  const boxes = [...layout.nodes.values()];
  const found: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x < b.x + NODE_W && b.x < a.x + NODE_W && a.y < b.y + NODE_H && b.y < a.y + NODE_H) found.push(`${a.id} / ${b.id}`);
    }
  }
  return found;
}

function treeOverlaps(t: TreeModel): string[] {
  return overlaps({ nodes: new Map(t.nodes.map((n) => [n.id, { ...n }])) });
}

/** Every child-of and spouse-of bond between two drawn persons, as "<from> <bond> <to> <telling> <role>". */
function bondsBetween(persons: readonly string[], holders: Iterable<BondHolder>): string[] {
  const drawn = new Set(persons);
  const out: string[] = [];
  for (const h of holders) {
    for (const b of h.bonds ?? []) {
      if ((b.bond === 'child-of' || b.bond === 'spouse-of') && drawn.has(h.id) && drawn.has(b.target)) out.push(`${h.id} ${b.bond} ${b.target} ${b.telling} ${b.role ?? ''}`);
    }
  }
  return out.sort();
}

function drawnBonds(t: TreeModel): string[] {
  return t.edges.flatMap((e) => e.bonds.map((b) => `${b.from} ${b.bond} ${b.to} ${b.telling} ${b.role ?? ''}`)).sort();
}

describe('placeRow', () => {
  it('keeps order and gaps, and stays as close as it can to the wishes', () => {
    expect(placeRow([0, 0, 0], [1, 1, 1], [0, 10, 10])).toEqual([-10, 0, 10]);
    expect(placeRow([0, 100, 200], [1, 1, 1], [0, 10, 10])).toEqual([0, 100, 200]);
    // A heavy wish wins over a light one.
    const [a, b] = placeRow([50, 50], [9, 1], [0, 20]);
    expect(b - a).toBe(20);
    expect(a).toBeCloseTo(48);
  });
});

describe('layoutTree', () => {
  it('puts children below parents, spouses side by side, and nothing on top of anything', () => {
    const layout = layoutTree({
      nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })),
      parents: [
        { child: 'c', parent: 'a' },
        { child: 'c', parent: 'b' },
        { child: 'd', parent: 'a' },
        { child: 'd', parent: 'b' },
        { child: 'f', parent: 'e' },
      ],
      marriages: [{ a: 'a', b: 'b' }, { a: 'd', b: 'e' }],
    });
    const n = (id: string) => layout.nodes.get(id)!;
    expect(n('c').gen).toBe(1);
    expect(n('d').gen).toBe(1);
    // e married d, so e is levelled to d's row and f is below.
    expect(n('e').gen).toBe(1);
    expect(n('f').gen).toBe(2);
    expect(Math.abs(n('a').x - n('b').x)).toBe(NODE_W + SPOUSE_GAP);
    expect(Math.abs(n('d').x - n('e').x)).toBe(NODE_W + SPOUSE_GAP);
    expect(overlaps(layout)).toEqual([]);
    expect([...layout.junctions.keys()]).toEqual(['a+b', 'd+e']);
  });

  it('gives the same layout whatever order the input comes in', () => {
    const input = {
      nodes: ['k', 'q1', 'q2', 'q3', 's1', 's2', 's3', 's4'].map((id) => ({ id })),
      parents: [
        { child: 's1', parent: 'k' },
        { child: 's1', parent: 'q1' },
        { child: 's2', parent: 'k' },
        { child: 's2', parent: 'q2' },
        { child: 's3', parent: 'k' },
        { child: 's3', parent: 'q3' },
        { child: 's4', parent: 'k' },
        { child: 's4', parent: 'q3' },
      ],
      marriages: [{ a: 'k', b: 'q1' }, { a: 'q2', b: 'k' }, { a: 'k', b: 'q3' }],
    };
    const reversed = { nodes: [...input.nodes].reverse(), parents: [...input.parents].reverse(), marriages: [...input.marriages].reverse() };
    const a = layoutTree(input);
    const b = layoutTree(reversed);
    expect([...b.nodes.entries()].sort()).toEqual([...a.nodes.entries()].sort());
    expect([...b.junctions.entries()].sort()).toEqual([...a.junctions.entries()].sort());
    expect(overlaps(a)).toEqual([]);
    // A king with three queens stands among them.
    const row = a.rows[0];
    expect(row.indexOf('k')).toBeGreaterThan(0);
    expect(row.indexOf('k')).toBeLessThan(row.length - 1);
  });

  it('never overlaps on generated families, and keeps every row in order', () => {
    // A deterministic pseudo-random generator, so a failure reproduces.
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let round = 0; round < 25; round++) {
      const people = Array.from({ length: 12 + Math.floor(rand() * 40) }, (_, i) => `p${String(i).padStart(2, '0')}`);
      const parents: { child: string; parent: string }[] = [];
      const marriages: { a: string; b: string }[] = [];
      people.forEach((child, i) => {
        if (i < 3) return;
        const n = Math.floor(rand() * 3);
        for (let k = 0; k < n; k++) parents.push({ child, parent: people[Math.floor(rand() * i)] });
      });
      for (let k = 0; k < people.length / 4; k++) marriages.push({ a: people[Math.floor(rand() * people.length)], b: people[Math.floor(rand() * people.length)] });
      const layout = layoutTree({ nodes: people.map((id) => ({ id })), parents, marriages });
      expect(overlaps(layout), `round ${round}`).toEqual([]);
      for (const row of layout.rows) {
        const xs = row.map((id) => layout.nodes.get(id)!.x);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_W + Math.min(SPOUSE_GAP, UNIT_GAP) - 0.5);
      }
      // A child is always below each of its parents, unless the parent married into a deeper row.
      for (const { child, parent } of parents) {
        if (child === parent) continue;
        expect(layout.nodes.get(child)!.gen, `${child} below ${parent}`).toBeGreaterThanOrEqual(layout.nodes.get(parent)!.gen + (layout.nodes.get(child)!.gen > layout.nodes.get(parent)!.gen ? 1 : 0));
      }
    }
  });
});

describe('the fixture family tree', () => {
  const g = familyGraph();
  const kinship = kinshipOf(g);
  const hub = { ...RAMAYANA, corpus: 'ramayana' };

  it('groups the persons into the named house and the family the bonds join', () => {
    const { houses, houseOf } = hubHouses(g, kinship, hub);
    expect(houses.map((h) => [h.id, h.named])).toEqual([
      [HOUSE, true],
      [p('neighbour-king'), false],
    ]);
    expect(houses[0].members).toEqual([p('elder-king'), p('heir'), p('twin-prince'), p('younger-prince')]);
    expect(houses[0].drawn).toEqual([p('elder-king'), p('first-queen'), p('found-princess'), p('heir'), p('second-queen'), p('sky-deity'), p('twin-prince'), p('younger-prince')]);
    expect(houses[1].members).toEqual([p('neighbour-king'), p('rival-lord'), p('born-princess'), p('found-princess')]);
    expect(houseOf.get(p('first-queen'))).toBeUndefined();
    expect(houses[0].lineages).toEqual(['lineage.e2e-fixture-first-recitation', 'lineage.e2e-fixture-second-recitation']);
  });

  it('draws every bond between the persons it draws, once, and nothing overlaps', () => {
    const { houses, houseOf, persons } = hubHouses(g, kinship, hub);
    const order = corpusTellings(g, hub.corpus);
    expect(primaryTelling(g, hub.corpus)).toBe(FIRST_TELLING);
    for (const set of [persons, ...houses.map((h) => h.drawn)]) {
      const t = buildTree({ persons: set, kinship, tellingOrder: order, houseOf, houseOrder: houses.map((h) => h.id) });
      expect(drawnBonds(t)).toEqual(bondsBetween(set, g.entities.values()));
      expect(treeOverlaps(t)).toEqual([]);
      for (const e of t.edges) expect(e.d).toMatch(/^M[\d.]+ [\d.]+[VHC]/);
    }
  });

  it('marks the variant, adoptive and divine edges, and the marriage between houses', () => {
    const { houses, houseOf, persons } = hubHouses(g, kinship, hub);
    const t = buildTree({ persons, kinship, tellingOrder: corpusTellings(g, hub.corpus), houseOf, houseOrder: houses.map((h) => h.id) });
    const descent = (child: string, parent: string) => t.edges.find((e) => e.kind === 'descent' && e.child === p(child) && e.parents!.includes(p(parent)))!;
    expect(descent('heir', 'elder-king')).toMatchObject({ style: 'birth', variant: false, parents: [p('elder-king'), p('first-queen')], tellings: [FIRST_TELLING] });
    expect(descent('heir', 'elder-king').bonds).toHaveLength(2);
    expect(descent('heir', 'sky-deity')).toMatchObject({ style: 'divine', variant: false });
    expect(descent('found-princess', 'neighbour-king')).toMatchObject({ style: 'adoptive', variant: false });
    expect(descent('found-princess', 'rival-lord')).toMatchObject({ style: 'birth', variant: true, tellings: [SECOND_TELLING] });
    const wedding = t.edges.find((e) => e.kind === 'marriage' && e.spouses!.includes(p('heir')))!;
    expect(wedding).toMatchObject({ joinsHouses: true, spouses: [p('found-princess'), p('heir')] });
    expect(t.tellings).toEqual([FIRST_TELLING, SECOND_TELLING]);
    // Collapsing the elder king hides his sons and their edges, and the heir's wedding, but not the found princess.
    const node = (id: string) => t.nodes.find((n) => n.id === p(id))!;
    expect(node('heir').hiddenBy).toContain(p('elder-king'));
    expect(node('found-princess').hiddenBy).not.toContain(p('elder-king'));
    expect(wedding.hiddenBy).toContain(p('elder-king'));
    expect(node('elder-king').collapsible).toBe(true);
    expect(node('heir').collapsible).toBe(false);
  });

  it('is deterministic', () => {
    const run = () => {
      const k = deriveKinship(g.entities.values(), [...g.tellings.keys()]);
      const { houses, houseOf, persons } = hubHouses(g, k, hub);
      return JSON.stringify(buildTree({ persons, kinship: k, tellingOrder: corpusTellings(g, hub.corpus), houseOf, houseOrder: houses.map((h) => h.id) }));
    };
    expect(run()).toBe(run());
  });

  it('draws a bond even when its parent sits in no house and the telling is not the primary one', () => {
    const extra: BondHolder[] = [...g.entities.values(), { id: 'person.x', bonds: [{ bond: 'child-of', target: p('rival-lord'), role: 'father', parentage: 'boon', telling: SECOND_TELLING, sources: [{ id: 'src.x', locator: '1' }] } as AuthoredBond] }];
    const k = deriveKinship(extra, [...g.tellings.keys()]);
    const t = buildTree({ persons: ['person.x', p('rival-lord')], kinship: k, tellingOrder: [FIRST_TELLING, SECOND_TELLING] });
    expect(t.edges).toHaveLength(1);
    expect(t.edges[0]).toMatchObject({ style: 'divine', variant: true });
  });
});
