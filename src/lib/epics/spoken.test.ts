/**
 * Kinship a character tells, in the trees: drawn as its own class with its teller, never instead of or as the
 * narrator's, and enough to give a person known only from speech a tree. Small families made for each rule, then the
 * fixture hubs and the archive's own trees.
 */

import { describe, expect, it } from 'vitest';
import { deriveKinship, type AuthoredBond, type BondHolder } from '../content/kinship';
import { loadContentUncached } from '../content/load';
import { kinshipOf } from '../content/kinship';
import { epicGraph, f } from '../content/__fixtures__/fixture-epic';
import { hubData } from './hub-data';
import { hubHears } from './houses';
import { HUBS, MAHABHARATA, RAMAYANA } from './hubs';
import { junctionId, NODE_H, NODE_W } from './layout';
import { spokenKin } from './spoken';
import { buildTree, type TreeEdge, type TreeModel } from './tree';

const MAIN = 'main';
const OTHER = 'other';
const id = (name: string) => `person.${name}`;
const bond = (b: Partial<AuthoredBond> & { target: string }, telling = MAIN) => ({ telling, sources: [{ id: 'src.x', locator: '1.1' }], ...b, target: id(b.target) }) as AuthoredBond;
const child = (target: string, role: 'father' | 'mother', extra: Partial<AuthoredBond> = {}, telling = MAIN) => bond({ bond: 'child-of', role, parentage: 'birth', ...extra, target }, telling);
const spouse = (target: string, extra: Partial<AuthoredBond> = {}, telling = MAIN) => bond({ bond: 'spouse-of', ...extra, target }, telling);
const says = (speaker: string) => ({ speaker: id(speaker) });
/** The tree of a small family: name -> its bonds. */
function tree(family: Record<string, AuthoredBond[]>, hears?: (telling: string) => boolean): TreeModel {
  const holders: BondHolder[] = Object.entries(family).map(([name, bonds]) => ({ id: id(name), bonds }));
  return buildTree({ persons: holders.map((h) => h.id), kinship: deriveKinship(holders, [MAIN, OTHER]), tellingOrder: [MAIN, OTHER], hears });
}
const spokenEdges = (t: TreeModel) => t.edges.filter((e) => e.spoken);
const joins = (e: TreeEdge) => (e.kind === 'marriage' ? e.spouses! : [e.child!, ...e.parents!]).map((x) => x.replace('person.', ''));

describe('a spoken line', () => {
  it('is drawn apart, with its teller, for a descent and a marriage no narrator states', () => {
    const t = tree({ king: [spouse('queen', says('seer'))], queen: [], son: [child('king', 'father', says('seer')), child('queen', 'mother', says('seer'))] });
    expect(t.edges.map((e) => [e.kind, joins(e), e.spoken])).toEqual([
      ['marriage', ['king', 'queen'], true],
      ['descent', ['son', 'king', 'queen'], true],
    ]);
    for (const e of t.edges) {
      expect(e.bonds.map((b) => b.speaker)).toEqual(e.bonds.map(() => id('seer')));
      expect(e.quote, e.kind).toBeDefined();
    }
    // The son stands below, and the marriage has its quotation mark where a narrator's has a junction mark.
    const y = (name: string) => t.nodes.find((n) => n.id === id(name))!.y;
    expect(y('son')).toBeGreaterThan(y('king'));
    expect(t.junctions).toEqual([]);
  });

  it('adds nothing where the narrator of the same telling states the tie, whatever parentage the character gives', () => {
    const narrated = { father: [spouse('mother')], mother: [], son: [child('father', 'father'), child('mother', 'mother')] };
    const both = { father: [spouse('mother'), spouse('mother', says('bard'))], mother: [], son: [...narrated.son, child('father', 'father', { ...says('bard'), parentage: 'legal' })] };
    expect(tree(both)).toEqual(tree(narrated));
  });

  it("gives way to the first telling's narrator, and stands beside another telling's", () => {
    // A character of the other telling repeats what the narrator of the first states: nothing is added.
    expect(spokenEdges(tree({ father: [], son: [child('father', 'father'), child('father', 'father', says('bard'), OTHER)] }))).toEqual([]);
    // A character of the first telling says what only the other telling's narrator states: both are drawn, each apart.
    const t = tree({ father: [spouse('mother', {}, OTHER), spouse('mother', says('bard'))], mother: [], son: [child('father', 'father', {}, OTHER), child('father', 'father', says('bard'))] });
    expect(t.edges.map((e) => [e.kind, e.spoken ?? false, e.variant])).toEqual([
      ['marriage', true, false],
      ['descent', true, false],
      ['marriage', false, true],
      ['descent', false, true],
    ]);
    const [said, told] = t.edges.filter((e) => e.kind === 'marriage');
    expect(said.d).not.toBe(told.d);
    expect(said.quote).not.toEqual({ x: told.badge!.x, y: told.badge!.y });
    expect(t.junctions).toHaveLength(1);
  });

  it('is not drawn for a bond that is denied, conditional or foretold, and carries a contest', () => {
    for (const status of ['denied', 'conditional', 'foretold'] as const) expect(tree({ father: [], son: [child('father', 'father', { ...says('bard'), status })] }).edges).toEqual([]);
    const [e] = tree({ father: [], son: [child('father', 'father', { ...says('bard'), status: 'contested' })] }).edges;
    expect(e).toMatchObject({ spoken: true, bonds: [{ contested: true, speaker: id('bard') }] });
  });

  it('is one line for a parent several characters name, with a bond for each', () => {
    const t = tree({ father: [spouse('mother', says('a')), spouse('mother', says('b'))], mother: [], son: [child('father', 'father', says('a')), child('father', 'father', says('b')), child('mother', 'mother', says('a'))] });
    expect(t.edges.map((e) => [e.kind, joins(e), e.bonds.map((b) => [b.to, b.speaker])])).toEqual([
      ['marriage', ['father', 'mother'], [[id('mother'), id('a')], [id('mother'), id('b')]]],
      ['descent', ['son', 'father', 'mother'], [[id('father'), id('a')], [id('father'), id('b')], [id('mother'), id('a')]]],
    ]);
  });

  it('leaves the narrated part of a family where it was when it joins two persons already standing so', () => {
    const narrated = { king: [spouse('queen')], queen: [], a: [child('king', 'father')], b: [child('king', 'father')] };
    const before = tree(narrated);
    const after = tree({ ...narrated, a: [...narrated.a, child('queen', 'mother', says('bard'))] });
    const boxes = (t: TreeModel) => t.nodes.map((n) => [n.id, n.gen]);
    expect(boxes(after)).toEqual(boxes(before));
    expect(after.edges.filter((e) => !e.spoken).map((e) => [e.kind, joins(e), e.style])).toEqual(before.edges.map((e) => [e.kind, joins(e), e.style]));
  });

  it('collapses with its parent, and can be left out by telling', () => {
    const family = { father: [], son: [child('father', 'father', says('bard'))] };
    const t = tree(family);
    expect(t.nodes.find((n) => n.id === id('father'))!.collapsible).toBe(true);
    expect(t.nodes.find((n) => n.id === id('son'))!.hiddenBy).toEqual([id('father')]);
    expect(t.edges[0].hiddenBy).toEqual([id('father')]);
    expect(tree(family, (telling) => telling !== MAIN).edges).toEqual([]);
  });
});

describe('who a hub draws for what characters say', () => {
  it("draws the fixture's spoken father in law beside the narrator's parents, in no group of the kinship", () => {
    const g = epicGraph();
    const e = hubData(g, MAHABHARATA).combined.edges.filter((x) => x.spoken && x.child === f('osha'));
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ parents: [f('calen')], bonds: [{ parentage: 'legal', speaker: f('jorun') }] });
    expect(kinshipOf(g).get(f('osha'))!.parents.map((l) => l.id)).not.toContain(f('calen'));
  });

  it("hears its own epic's characters and not the other epic's", () => {
    const g = loadContentUncached();
    expect(hubHears(g, RAMAYANA)('valmiki-ce')).toBe(true);
    expect(hubHears(g, MAHABHARATA)('valmiki-ce')).toBe(false);
    expect(hubHears(g, MAHABHARATA)('mbh-ce')).toBe(true);
    expect(hubHears(g, RAMAYANA)('mbh-ce')).toBe(false);
  });

  const g = loadContentUncached();
  const kinship = kinshipOf(g);
  for (const hub of HUBS) {
    const d = hubData(g, hub);
    const hears = hubHears(g, hub);
    const kinOf = (who: string) => {
      const k = spokenKin(kinship.get(who), d.primary);
      return [...k.parents, ...k.spouses, ...k.children].filter((l) => hears(l.telling)).map((l) => l.id);
    };

    it(`${hub.id}: every person of the corpus a character gives kin to is in the combined tree, joined to that kin`, () => {
      const drawn = new Set(d.combined.nodes.map((n) => n.id));
      const joined = new Set(spokenEdges(d.combined).flatMap((e) => (e.kind === 'marriage' ? [e.spouses!.join(' ')] : e.parents!.map((p) => [e.child!, p].sort().join(' ')))));
      const people = [...g.entities.values()].filter((e) => e.type === 'person' && e.corpus?.includes(hub.corpus) && kinOf(e.id).length);
      expect(people.length).toBeGreaterThan(0);
      for (const e of people) {
        expect(drawn.has(e.id), e.id).toBe(true);
        for (const other of kinOf(e.id)) expect(joined.has([e.id, other].sort().join(' ')), `${e.id} ${other}`).toBe(true);
      }
    });

    it(`${hub.id}: a house's tree adds only the spoken kin of its members, all joined to the tree`, () => {
      for (const h of d.named) {
        const t = d.trees.get(h.id)!;
        const members = new Set(h.members);
        const narrated = new Set(h.members.flatMap((m) => [m, ...kinship.get(m)!.parents.map((l) => l.id), ...kinship.get(m)!.spouses.map((l) => l.id)]));
        for (const n of t.nodes) if (!narrated.has(n.id)) expect(spokenEdges(t).some((e) => joinsPersons(e).includes(n.id) && joinsPersons(e).some((x) => members.has(x))), `${h.id} ${n.id}`).toBe(true);
      }
    });

    it(`${hub.id}: every spoken line names its tellers and has its mark clear of every box`, () => {
      for (const t of [d.combined, ...d.trees.values()]) {
        for (const e of spokenEdges(t)) {
          expect(e.bonds.every((b) => b.speaker && g.entities.has(b.speaker)), e.id).toBe(true);
          const { x, y } = e.quote!;
          expect(t.nodes.filter((n) => x > n.x && x < n.x + NODE_W && y > n.y && y < n.y + NODE_H).map((n) => n.id), joinsPersons(e).join(' ')).toEqual([]);
        }
        const marks = spokenEdges(t).map((e) => `${e.quote!.x} ${e.quote!.y}`);
        expect(new Set(marks).size).toBe(marks.length);
        // No couple is married on one line twice: the narrator's mark and a spoken line's never share a place.
        for (const e of spokenEdges(t)) if (e.kind === 'marriage' && t.junctions.some((j) => j.id === junctionId(e.spouses![0], e.spouses![1]))) expect(t.edges.some((o) => o !== e && o.d === e.d), e.id).toBe(false);
      }
    });
  }
});

function joinsPersons(e: TreeEdge): string[] {
  return e.kind === 'marriage' ? e.spouses! : [e.child!, ...e.parents!];
}
