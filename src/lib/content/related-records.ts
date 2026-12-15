/**
 * "Related records" on an entity page (articles have their own "Related reading", related.ts): a few records near this one that its Connections section does not already
 * link, found from what the data states, never guessed.
 *
 * A record is a candidate when it shares something with this one:
 *
 * 1. a polity both are connected to (an event and a ruler of the same dynasty, two sites of one kingdom);
 * 2. any other record both are connected to (two events at one site, two texts of one tradition);
 * 3. a cited source, weighted by how specific the source is: a monograph cited by three records says more than a
 *    survey cited by three hundred.
 *
 * Candidates run in that order, and within each by an overlapping period (in the same lens: a traditional
 * reckoning never overlaps a scholarly dating), then by the nearest date, then by id. When they are fewer than the
 * limit, records of the same type and period fill the rest: overlapping ones first, then the nearest in time, in the
 * same lens only.
 *
 * Records the page already links as connections (relations in either direction) are left out, and so is the
 * record itself. The result depends only on ids, relations, sources and datings, which are the same in every
 * language, so every language lists the same records in the same order.
 */

import { citationId, isTraditional, type Entity } from './schema';
import { primaryDating } from './lens';
import type { EntityType } from './labels';

/** About eight links: enough to lead on, few enough to stay a short list. */
export const RELATED_RECORDS_LIMIT = 8;

export type RelatedReason = 'polity' | 'connection' | 'sources' | 'period';

export interface RelatedRecord {
  id: string;
  /** The strongest thing this record shares with the page's record. */
  reason: RelatedReason;
}

/** The parts of an entity this module reads. */
export type RelatedEntity = Pick<Entity, 'id' | 'type' | 'relations' | 'datings' | 'claims' | 'extents' | 'routes'>;

interface Node {
  id: string;
  type: EntityType;
  neighbours: Set<string>;
  sources: Set<string>;
  /** The primary dating's range and anchor, and whether it is a traditional reckoning. */
  earliest: number;
  latest: number;
  anchor: number;
  traditional: boolean;
}

interface Index {
  nodes: Map<string, Node>;
  citers: Map<string, string[]>;
  byType: Map<EntityType, Node[]>;
  cache: Map<string, RelatedRecord[]>;
}

const indexes = new WeakMap<ReadonlyMap<string, RelatedEntity>, Index>();

function citedSources(e: RelatedEntity): Set<string> {
  const ids = new Set<string>();
  for (const block of [...e.datings, ...e.claims, ...(e.extents ?? []), ...(e.routes ?? [])]) for (const ref of block.sources) ids.add(citationId(ref));
  return ids;
}

function buildIndex(entities: ReadonlyMap<string, RelatedEntity>, inbound: ReadonlyMap<string, readonly { from: string }[]>): Index {
  const nodes = new Map<string, Node>();
  const citers = new Map<string, string[]>();
  const byType = new Map<EntityType, Node[]>();
  for (const e of entities.values()) {
    const neighbours = new Set<string>();
    for (const r of e.relations) if (r.target !== e.id && entities.has(r.target)) neighbours.add(r.target);
    for (const r of inbound.get(e.id) ?? []) if (r.from !== e.id && entities.has(r.from)) neighbours.add(r.from);
    const d = primaryDating(e.datings);
    const node: Node = {
      id: e.id,
      type: e.type,
      neighbours,
      sources: citedSources(e),
      earliest: d.range.earliest,
      latest: d.range.latest,
      anchor: d.range.best ?? (d.range.earliest + d.range.latest) / 2,
      traditional: isTraditional(d.method),
    };
    nodes.set(e.id, node);
    for (const s of node.sources) {
      const list = citers.get(s);
      if (list) list.push(e.id);
      else citers.set(s, [e.id]);
    }
    const list = byType.get(e.type);
    if (list) list.push(node);
    else byType.set(e.type, [node]);
  }
  return { nodes, citers, byType, cache: new Map() };
}

function overlaps(a: Node, b: Node): boolean {
  return a.traditional === b.traditional && a.earliest <= b.latest && b.earliest <= a.latest;
}

function distance(a: Node, b: Node): number {
  return a.traditional === b.traditional ? Math.abs(a.anchor - b.anchor) : Number.POSITIVE_INFINITY;
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function compute(index: Index, self: Node, limit: number): RelatedRecord[] {
  const shared = new Map<string, { polity: number; connection: number; sources: number }>();
  const entry = (id: string) => {
    let s = shared.get(id);
    if (!s) shared.set(id, (s = { polity: 0, connection: 0, sources: 0 }));
    return s;
  };
  const excluded = (id: string) => id === self.id || self.neighbours.has(id);
  for (const n of self.neighbours) {
    const via = index.nodes.get(n)!;
    for (const c of via.neighbours) if (!excluded(c)) entry(c)[via.type === 'polity' ? 'polity' : 'connection'] += 1;
  }
  for (const s of self.sources) {
    const list = index.citers.get(s) ?? [];
    // 1 / log2(2 + other citers): about 0.63 for a source one other record cites, 0.11 for one cited by five hundred.
    const weight = 1 / Math.log2(1 + list.length);
    for (const c of list) if (!excluded(c)) entry(c).sources += weight;
  }
  const candidates = [...shared].map(([id, s]) => {
    const node = index.nodes.get(id)!;
    return { id, ...s, overlap: overlaps(self, node), distance: distance(self, node) };
  });
  candidates.sort(
    (a, b) =>
      b.polity - a.polity ||
      b.connection - a.connection ||
      Number(b.overlap) - Number(a.overlap) ||
      b.sources - a.sources ||
      a.distance - b.distance ||
      byId(a.id, b.id),
  );
  const picked: RelatedRecord[] = candidates.slice(0, limit).map((c) => ({ id: c.id, reason: c.polity ? 'polity' : c.connection ? 'connection' : 'sources' }));
  if (picked.length < limit) {
    const taken = new Set(picked.map((p) => p.id));
    const period = (index.byType.get(self.type) ?? [])
      .filter((n) => !excluded(n.id) && !taken.has(n.id) && n.traditional === self.traditional)
      .map((n) => ({ n, overlap: overlaps(self, n), distance: distance(self, n) }))
      .sort((a, b) => Number(b.overlap) - Number(a.overlap) || a.distance - b.distance || byId(a.n.id, b.n.id))
      .slice(0, limit - picked.length)
      .map((c) => c.n);
    for (const n of period) picked.push({ id: n.id, reason: 'period' });
  }
  return picked;
}

/**
 * Up to `limit` related records for the entity `id`, strongest first (see the module comment). Empty for an
 * unknown id. The work for one graph is indexed once and each record's answer kept, so a build that renders every
 * entity page pays for the index once.
 */
export function relatedRecords(
  entities: ReadonlyMap<string, RelatedEntity>,
  inbound: ReadonlyMap<string, readonly { from: string }[]>,
  id: string,
  limit = RELATED_RECORDS_LIMIT,
): RelatedRecord[] {
  let index = indexes.get(entities);
  if (!index) indexes.set(entities, (index = buildIndex(entities, inbound)));
  const self = index.nodes.get(id);
  if (!self) return [];
  const key = `${id}|${limit}`;
  let result = index.cache.get(key);
  if (!result) index.cache.set(key, (result = compute(index, self, limit)));
  return result;
}
