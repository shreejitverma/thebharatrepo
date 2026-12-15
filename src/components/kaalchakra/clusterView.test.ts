import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KINDS } from '@/lib/content/labels';
import { buildKaalchakraIndex, clusterPlace, type KcItem } from '@/lib/content/kaalchakra';
import { familyGraph, p } from '@/lib/content/__fixtures__/family';
import { drawnMarks, listOrder, listRows, markedEntries, markFor } from './clusterView';
import WheelSvg from './WheelSvg';
import { orderedItems, toPlacedItem } from './shared';
import { BADGE_R, wheelMarks, wheelMarksDocument } from './wheelMarks';

const CLUSTER = 'cluster.e2e-fixture-epic';
const HOUSE = 'polity.e2e-fixture-first-house';
const index = orderedItems(buildKaalchakraIndex(familyGraph()), 'both');
const all = new Set(index.map((i) => i.id));
const entries = index.filter((i) => i.members === undefined);

describe('drawnMarks', () => {
  it('draws the cluster once and none of its members', () => {
    expect(drawnMarks(index, all, () => true).map((i) => i.id)).toEqual([CLUSTER, HOUSE].sort((a, b) => index.findIndex((i) => i.id === a) - index.findIndex((i) => i.id === b)));
  });

  it('keeps the cluster while one member matches, even when its own name does not', () => {
    const matched = new Set([p('heir')]);
    expect(drawnMarks(index, matched, () => true).map((i) => i.id)).toEqual([CLUSTER]);
  });

  it('drops the cluster when nothing of it matches, or when only members match and its ring is hidden', () => {
    expect(drawnMarks(index, new Set([HOUSE]), () => true).map((i) => i.id)).toEqual([HOUSE]);
    expect(drawnMarks(index, new Set([...all].filter((id) => id !== CLUSTER)), () => false).map((i) => i.id)).toEqual([HOUSE]);
  });

  it('is the plain filter when the index has no cluster', () => {
    const plain = buildKaalchakraIndex({ entities: familyGraph().entities });
    const some = new Set(plain.slice(0, 4).map((i) => i.id));
    expect(drawnMarks(plain, some, () => true)).toEqual(plain.filter((i) => some.has(i.id)));
  });
});

describe('markedEntries', () => {
  const byId = new Map(index.map((i) => [i.id, i]));
  const members = index.find((i) => i.id === CLUSTER)!.members!;

  it('gives the entries a mark stands for, every member of a matched cluster included, and never the cluster itself', () => {
    const got = markedEntries(drawnMarks(index, all, () => true), byId, all, () => true).map((i) => i.id);
    expect(new Set(got)).toEqual(new Set([HOUSE, ...members]));
    expect(got).not.toContain(CLUSTER);
  });

  it('gives only the matching members when the cluster is drawn for them', () => {
    const matched = new Set([p('heir')]);
    expect(markedEntries(drawnMarks(index, matched, () => true), byId, matched, () => true).map((i) => i.id)).toEqual([p('heir')]);
  });

  it('gives the members whose kind is shown when the cluster matches the filters itself', () => {
    const matched = new Set([CLUSTER]);
    const kind = byId.get(p('heir'))!.kind;
    const got = markedEntries(drawnMarks(index, matched, () => true), byId, matched, (m) => m.kind === kind);
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((m) => m.kind === kind && members.includes(m.id))).toBe(true);
    expect(markedEntries(drawnMarks(index, matched, () => true), byId, matched, () => false)).toEqual([]);
  });
});

describe('listRows and listOrder', () => {
  it('makes the cluster one row holding every matching member, in time order, and steps through it after the cluster', () => {
    const rows = listRows(drawnMarks(index, all, () => true), entries);
    const group = rows.find((r) => r.members)!;
    expect(group.item.id).toBe(CLUSTER);
    expect(group.members).toHaveLength(11);
    expect(rows.filter((r) => !r.members).map((r) => r.item.id)).toEqual([HOUSE]);
    const order = listOrder(rows).map((i) => i.id);
    expect(order).toHaveLength(13);
    expect(order.indexOf(CLUSTER)).toBe(order.indexOf(group.members![0].id) - 1);
  });

  it('leaves out a cluster none of whose members passes the filters', () => {
    const rows = listRows(drawnMarks(index, all, () => true), entries.filter((e) => e.id === HOUSE));
    expect(rows.map((r) => r.item.id)).toEqual([HOUSE]);
  });

  it('lists every entry when there is no cluster', () => {
    const plain = orderedItems(buildKaalchakraIndex({ entities: familyGraph().entities }), 'both');
    expect(listOrder(listRows(plain, plain))).toEqual(plain);
  });
});

describe('markFor', () => {
  it('points a member at its cluster and anything else at itself', () => {
    expect(markFor(index.find((i) => i.id === p('heir')))).toBe(CLUSTER);
    expect(markFor(index.find((i) => i.id === HOUSE))).toBe(HOUSE);
    expect(markFor(undefined)).toBeNull();
  });
});

describe('clusterPlace', () => {
  const at = (name: string, lat = 1, lon = 2) => ({ place: { name, lat, lon } });
  it('is the place the members name most often, the earliest winning a tie, and none without places', () => {
    expect(clusterPlace([{}, at('A'), at('B'), at('B')])).toEqual({ name: 'B', lat: 1, lon: 2 });
    expect(clusterPlace([at('A'), at('B')])).toEqual({ name: 'A', lat: 1, lon: 2 });
    expect(clusterPlace([{}, {}])).toBeUndefined();
  });

  it('is given to the cluster item only when a member has a place', () => {
    expect(index.find((i) => i.id === CLUSTER)).not.toHaveProperty('place');
    const g = familyGraph();
    const heir = g.entities.get(p('heir'))!;
    g.entities.set(heir.id, { ...heir, location: { name: 'Fixture city', lat: 20, lon: 80 } });
    const placed = buildKaalchakraIndex(g).find((i) => i.id === CLUSTER) as KcItem;
    expect(placed.place).toEqual({ name: 'Fixture city', lat: 20, lon: 80 });
  });
});

describe('the wheel mark of a cluster', () => {
  const drawn = drawnMarks(index, all, () => true);
  const marks = wheelMarks(drawn.map(toPlacedItem), KINDS, 'both');
  const mark = marks.find((m) => m.id === CLUSTER)!;

  it('is a badge with the count, the badge being its touch target', () => {
    expect(mark.badge).toMatchObject({ text: '11' });
    expect(mark.shapes.filter((s) => s.key === 'badge')).toEqual([expect.objectContaining({ tag: 'circle', attrs: expect.objectContaining({ r: BADGE_R, fill: 'var(--wheel-tag-bg)' }) })]);
    expect(marks.find((m) => m.id === HOUSE)!.badge).toBeUndefined();
  });

  it('shows the count upright in the overlay of an interactive wheel and in place in a static document', () => {
    const html = renderToStaticMarkup(createElement(WheelSvg, { items: drawn, kinds: KINDS, lens: 'both', selectedId: null, onSelect: () => {} }));
    expect(html).toMatch(/<text data-mode="upright"[^>]*class="kc-wheel__badge"[^>]*>11<\/text>/);
    expect(html).toContain(`data-id="${CLUSTER}" data-active="false" data-cluster=""`);
    expect(wheelMarksDocument(drawn.map(toPlacedItem), KINDS, 'both')).toMatch(/<text [^>]*fill="var\(--wheel-tag-ink\)">11<\/text>/);
  });
});
