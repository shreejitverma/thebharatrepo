/**
 * The marks of a tree hold for any content, not only for what the archive has today: generated families far worse than
 * any text, with many parents, spouses, tellings and spoken bonds, are drawn with every line clear of every box and every
 * mark clear of everything else. Each family comes from a fixed seed, so a failure reproduces.
 */

import { describe, expect, it } from 'vitest';
import { PARENTAGES } from '../content/labels';
import { deriveKinship, type AuthoredBond, type BondHolder } from '../content/kinship';
import { unclear } from './__fixtures__/unclear';
import { badgeWidth, markWidth, placeMarks } from './marks';
import { settle } from './routing';
import { buildTree, type TreeModel } from './tree';

const TELLINGS = ['t1', 't2', 't3', 't4', 't5', 't6'];
const id = (name: string) => `person.${name}`;

function random(seed: number) {
  let s = seed;
  const next = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return { chance: (p: number) => next() < p, below: (n: number) => Math.floor(next() * n), pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] };
}

const bond = (extra: Partial<AuthoredBond> & { target: string; telling: string }) => ({ sources: [{ id: 'src.x', locator: '1.1' }], ...extra }) as AuthoredBond;
function tree(family: ReadonlyMap<string, AuthoredBond[]>): TreeModel {
  const holders: BondHolder[] = [...family].map(([name, bonds]) => ({ id: id(name), bonds }));
  return buildTree({ persons: holders.map((h) => h.id), kinship: deriveKinship(holders, TELLINGS), tellingOrder: TELLINGS });
}

interface Shape {
  rows: number;
  /** At most this many persons in a row, parents of a child, and marriages begun by a person. */
  width: number;
  parents: number;
  spouses: number;
  /** How often a bond is a character's, of a telling other than the first, and across more than one row. */
  spoken: number;
  variant: number;
  far: number;
  /** How often a character turns the generations round: the child above, or beside, the parent. */
  reversed?: number;
}

function family(seed: number, shape: Shape): Map<string, AuthoredBond[]> {
  const r = random(seed);
  const rows = Array.from({ length: shape.rows }, (_, g) => Array.from({ length: 1 + r.below(shape.width) }, (_, i) => `g${g}p${i}`));
  const out = new Map<string, AuthoredBond[]>(rows.flat().map((p) => [p, []]));
  const everyone = rows.flat();
  /** One to all tellings, so that some badges have many numbers; each statement by the narrator or by a character. */
  const state = (from: string, b: Partial<AuthoredBond> & { target: string }) => {
    const first = r.chance(shape.variant) ? 1 : 0;
    for (let t = first; t < TELLINGS.length; t++) {
      if (t > first && !r.chance(0.25)) continue;
      out.get(from)!.push(bond({ ...b, target: id(b.target), telling: TELLINGS[t], ...(r.chance(shape.spoken) ? { speaker: id(r.pick(everyone)) } : {}) } as AuthoredBond));
    }
  };
  rows.forEach((row, g) => {
    for (const p of row) {
      for (let k = r.below(shape.spouses + 1); k > 0; k--) {
        const other = r.pick(r.chance(shape.far) ? everyone : row);
        if (other !== p) state(p, { bond: 'spouse-of', target: other });
      }
      if (g === 0) continue;
      for (let k = r.below(shape.parents + 1); k > 0; k--) state(p, { bond: 'child-of', target: r.pick(rows[r.chance(shape.far) ? r.below(g) : g - 1]), role: r.pick(['father', 'mother'] as const), parentage: r.pick(PARENTAGES) });
      if (r.chance(shape.reversed ?? 0)) out.get(r.pick(rows[g - 1]))!.push(bond({ bond: 'child-of', target: id(p), role: 'father', parentage: 'birth', telling: r.pick(TELLINGS), speaker: id(p) } as AuthoredBond));
    }
  });
  return out;
}

const SHAPES: [string, number, Shape][] = [
  ['families like the archive\'s, denser', 60, { rows: 5, width: 9, parents: 3, spouses: 2, spoken: 0.3, variant: 0.3, far: 0.1 }],
  ['many parents, most of them spoken', 40, { rows: 4, width: 8, parents: 12, spouses: 1, spoken: 0.8, variant: 0.5, far: 0.3 }],
  ['many spouses, in every telling', 40, { rows: 3, width: 9, parents: 2, spouses: 6, spoken: 0.5, variant: 0.6, far: 0 }],
  ['marriages and descents across the rows', 40, { rows: 7, width: 6, parents: 3, spouses: 2, spoken: 0.5, variant: 0.5, far: 0.6 }],
  ['characters who turn the generations round', 40, { rows: 5, width: 6, parents: 2, spouses: 1, spoken: 0.5, variant: 0.3, far: 0.2, reversed: 0.3 }],
];

describe('the marks of generated families', () => {
  it.each(SHAPES)('%s: every line is clear of the boxes and every mark of everything', (_name, rounds, shape) => {
    let marked = 0;
    for (let seed = 1; seed <= rounds; seed++) {
      const t = tree(family(seed * 7919, shape));
      expect(unclear(t), `seed ${seed * 7919}`).toEqual([]);
      for (const e of t.edges) {
        expect(Boolean(e.quote), e.id).toBe(Boolean(e.spoken));
        expect(Boolean(e.badge), e.id).toBe(e.variant);
        expect(e.d).not.toMatch(/NaN|undefined/);
        marked += Number(Boolean(e.quote)) + Number(Boolean(e.badge));
      }
    }
    // The families are what the test is for only if their lines carry marks.
    expect(marked).toBeGreaterThan(rounds * 10);
  }, 60_000);

  it('a child of thirty parents, each named by a character of another telling', () => {
    const parents = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const of = (telling: (i: number) => string) => new Map<string, AuthoredBond[]>([...parents.map((p) => [p, []] as [string, AuthoredBond[]]), ['child', parents.map((p, i) => bond({ bond: 'child-of', target: id(p), role: 'father', parentage: 'birth', telling: telling(i), speaker: id('p0') } as AuthoredBond))]]);
    for (const telling of [() => 't1', () => 't2', (i: number) => TELLINGS[i % TELLINGS.length]]) {
      const t = tree(of(telling));
      expect(t.edges).toHaveLength(30);
      expect(unclear(t)).toEqual([]);
    }
  });
});

describe('a mark', () => {
  it('is as wide as what it holds', () => {
    expect(markWidth({ quote: false })).toBe(0);
    expect(markWidth({ quote: false, ns: [2] })).toBe(badgeWidth('2'));
    expect(markWidth({ quote: true, ns: [2, 3, 4] })).toBeGreaterThan(markWidth({ quote: true }) + badgeWidth('2,3,4'));
  });

  it('asks for a deeper space where its line has no clear place, and stands off the boxes meanwhile', () => {
    const layout = { nodes: new Map([['a', { id: 'a', x: 0, y: 0, gen: 0 }]]), junctions: new Map(), rows: [['a']], width: 200, height: 200 };
    const line = { spots: [{ x: 76, y: 32 }, { x: 76, y: 90 }], space: 1 };
    const fixed = { junctions: [], collapsible: [] };
    expect(placeMarks([{ mark: { quote: true }, line }], layout, fixed)).toEqual({ marks: [{ quote: { x: 76, y: 90 } }], crowded: new Set() });
    const two = placeMarks([{ mark: { quote: true }, line }, { mark: { quote: true }, line }], layout, fixed);
    expect(two.crowded).toEqual(new Set([1]));
    expect(two.marks[1]).toEqual({ quote: { x: 76, y: 90 } });
  });
});

describe('the ends of a child\'s lines', () => {
  it('stay where they want to be, in order, and move only from what is taken', () => {
    expect(settle([-20, 0, 20], [])).toEqual([-20, 0, 20]);
    expect(settle([18], [18])).toEqual([13]);
    expect(settle([0, 0, 0], [], 10)).toEqual([0, 5, 10]);
  });

  it('stand closer when they are many, and never on one point', () => {
    const at = settle(Array.from({ length: 60 }, () => 0), [0, 8, -8]);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set([...at, 0, 8, -8]).size).toBe(63);
  });
});
