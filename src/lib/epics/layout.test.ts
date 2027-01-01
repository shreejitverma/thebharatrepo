/**
 * The tree layout (layout.ts) and the drawn tree (tree.ts): deterministic, nothing overlapping, every bond drawn.
 * Run over the fictional two-house family of e2e/fixtures/content and over generated families.
 */

import { describe, expect, it } from 'vitest';
import { kinshipOf, deriveKinship, type AuthoredBond, type BondHolder } from '../content/kinship';
import { familyGraph, FIRST_TELLING, SECOND_TELLING, HOUSE, p } from '../content/__fixtures__/family';
import { generations } from './houses';
import { layoutTree, placeRow, NODE_H, NODE_W, SPOUSE_GAP, UNIT_GAP, type Layout } from './layout';
import { buildTree, edgeStyle, PARENTAGE_STYLE, SECONDARY_STYLES, type TreeModel } from './tree';
import { hubHouses } from './houses';
import { MAHABHARATA, RAMAYANA } from './hubs';
import { hubData } from './hub-data';
import { epicGraph, f, MAIN, VARIANT } from '../content/__fixtures__/fixture-epic';
import { PARENTAGES } from '../content/labels';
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

describe('generations', () => {
  const of = (parents: Record<string, string[]>, spouses: [string, string][] = [], doubtful?: (child: string, parent: string) => boolean) => {
    const ids = [...new Set([...Object.keys(parents), ...Object.values(parents).flat(), ...spouses.flat()])];
    return Object.fromEntries(generations(ids, (id) => parents[id] ?? [], (id) => spouses.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])), doubtful));
  };

  it('puts a child below its deepest parent and a spouse in the row of the other', () => {
    expect(of({ b: ['a'], c: ['b'], d: ['c', 'x'] }, [['x', 'b']])).toEqual({ a: 0, b: 1, x: 1, c: 2, d: 3 });
  });

  it('leaves a marriage across one line of descent where the two stand, and no row empty', () => {
    // m is the wife of a king and of his grandson: levelled with one, she cannot be levelled with the other.
    const rows = of({ b: ['a'], c: ['b'], d: ['c'] }, [['m', 'a'], ['m', 'c']]);
    expect(rows).toEqual({ a: 0, m: 0, b: 1, c: 2, d: 3 });
  });

  it('takes the narrator at his word where a character turns the generations round', () => {
    const loop = { a: ['b'], b: ['a'] };
    expect(of(loop, [], (child) => child === 'a')).toEqual({ a: 0, b: 1 });
    expect(of(loop, [], (child) => child === 'b')).toEqual({ a: 1, b: 0 });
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

  it('sets a couple as far apart as the mark of their line needs, and no other', () => {
    const couples = layoutTree({ nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })), parents: [], marriages: [{ a: 'a', b: 'b', gap: 60 }, { a: 'c', b: 'd', gap: 10 }] });
    const apart = (a: string, b: string) => Math.abs(couples.nodes.get(a)!.x - couples.nodes.get(b)!.x) - NODE_W;
    expect([apart('a', 'b'), apart('c', 'd')]).toEqual([60, SPOUSE_GAP]);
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

  it('numbers every telling of a line the telling shown first does not state, on its badge', () => {
    const THIRD = 'third-telling';
    const bond = (b: Partial<AuthoredBond>, telling: string) => ({ telling, sources: [{ id: 'src.x', locator: '1' }], ...b }) as AuthoredBond;
    const holders: BondHolder[] = [
      { id: 'person.a', bonds: [bond({ bond: 'child-of', target: 'person.p', role: 'father', parentage: 'birth' }, FIRST_TELLING)] },
      {
        id: 'person.x',
        bonds: [SECOND_TELLING, THIRD].flatMap((telling) => [bond({ bond: 'child-of', target: 'person.p', role: 'father', parentage: 'boon' }, telling), bond({ bond: 'spouse-of', target: 'person.s' }, telling)]),
      },
    ];
    const t = buildTree({ persons: ['person.a', 'person.p', 'person.s', 'person.x'], kinship: deriveKinship(holders, [FIRST_TELLING, SECOND_TELLING, THIRD]), tellingOrder: [FIRST_TELLING, SECOND_TELLING, THIRD] });
    expect(t.tellings).toEqual([FIRST_TELLING, SECOND_TELLING, THIRD]);
    const descent = t.edges.find((e) => e.kind === 'descent' && e.child === 'person.x')!;
    const marriage = t.edges.find((e) => e.kind === 'marriage')!;
    expect(descent).toMatchObject({ variant: true, tellings: [SECOND_TELLING, THIRD], badge: { ns: [2, 3] } });
    expect(marriage).toMatchObject({ variant: true, tellings: [SECOND_TELLING, THIRD], badge: { ns: [2, 3] } });
    expect(t.edges.find((e) => e.child === 'person.a')!.badge).toBeUndefined();
  });
});

describe('two fathers: the Fixture epic tree', () => {
  // Lines of kinship are compared with the bonds kinship derives from. A denied bond is drawn nowhere, and what a
  // character says has lines of its own (spoken.test.ts).
  const g = epicGraph();
  const t = hubData(g, MAHABHARATA).combined;
  const descent = (child: string, parent: string, style?: string) => t.edges.find((e) => e.kind === 'descent' && e.child === f(child) && e.parents!.includes(f(parent)) && (!style || e.style === style))!;
  const curve = (d: string) => d.includes('C');

  it('draws every parentage by a style the lookup table gives it, the unknown as a secondary curve', () => {
    for (const parentage of PARENTAGES) expect(PARENTAGE_STYLE[parentage], parentage).toBeDefined();
    expect(edgeStyle('legal')).toBe('birth');
    expect(edgeStyle('begetter')).toBe('begetter');
    expect(edgeStyle('ritual')).toBe('ritual');
    expect(edgeStyle('boon')).toBe('divine');
    expect(edgeStyle(undefined)).toBe('birth');
    expect(edgeStyle('something-new' as never)).toBe('divine');
    expect([...SECONDARY_STYLES].sort()).toEqual(['begetter', 'divine', 'ritual']);
  });

  it('runs the main line from the father in law and the birth mother, and draws the begetter beside it as a curve', () => {
    // Fixture Garen: Fixture Calen his father in law, Fixture Hesh his begetter, Fixture Elin his mother (fixture-garen.yaml).
    const main = descent('garen', 'calen');
    expect(main).toMatchObject({ style: 'birth', variant: false, parents: [f('calen'), f('elin')], tellings: [MAIN] });
    expect(main.bonds.map((b) => [b.to, b.parentage])).toEqual([
      [f('calen'), 'legal'],
      [f('elin'), 'birth'],
    ]);
    expect(curve(main.d)).toBe(false);
    const begetter = descent('garen', 'hesh');
    expect(begetter).toMatchObject({ style: 'begetter', variant: false, parents: [f('hesh')] });
    expect(curve(begetter.d)).toBe(true);
  });

  it("draws a deity's share and a rite's child as secondary curves, each ending at its own place on the child", () => {
    const divine = descent('ivar', 'jorun');
    expect(divine).toMatchObject({ style: 'divine', variant: false });
    expect(curve(divine.d)).toBe(true);
    const ritual = descent('lera', 'noru');
    expect(ritual).toMatchObject({ style: 'ritual', variant: false });
    expect(curve(ritual.d)).toBe(true);
    // Where each curve meets the child's top, from the end of its path: never the same point for two styles.
    const end = (d: string) => d.split(' ').slice(-2).join(' ');
    expect(end(divine.d)).not.toBe(end(descent('ivar', 'calen').d));
  });

  it("numbers a line of another telling with a badge naming that telling's place in the list", () => {
    // Fixture Kesh: the variant telling makes Fixture Elin his mother (fixture-kesh.yaml).
    const variant = descent('kesh', 'elin');
    expect(variant).toMatchObject({ style: 'birth', variant: true, tellings: [VARIANT] });
    expect(t.tellings).toEqual([MAIN, VARIANT]);
    expect(variant.badge).toMatchObject({ ns: [2] });
    expect(curve(variant.d)).toBe(true);
    for (const e of t.edges) expect(e.badge === undefined, e.id).toBe(!e.variant);
  });

  it('draws every bond kinship derives between its persons, once, with nothing overlapping', () => {
    const drawn = new Set(t.nodes.map((n) => n.id));
    const kinship = kinshipOf(g);
    const derived = [...drawn].flatMap((id) => (kinship.get(id)?.parents ?? []).filter((l) => drawn.has(l.id)).map((l) => `${id} child-of ${l.id} ${l.telling} ${l.term}`)).sort();
    const narrated = { ...t, edges: t.edges.filter((e) => !e.spoken) };
    expect(drawnBonds(narrated).filter((b) => b.includes(' child-of '))).toEqual(derived);
    expect(treeOverlaps(t)).toEqual([]);
  });
});
