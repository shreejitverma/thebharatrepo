/**
 * A story corpus as the epic surfaces read it: its entities, the tellings it uses and the one a page shows first.
 *
 * The registry (content/tellings.yaml) has one default telling, the critical edition of the Valmiki Ramayana. A
 * corpus that cites it shows it first; a corpus that does not (the Mahabharata, or the fictional e2e fixture family)
 * shows first the earliest telling in registry order that it cites, so its own primary text leads and no telling of
 * one epic is ever shown as the default of another. With a registry that gives each corpus its default, only this
 * function changes.
 *
 * Pure functions over the content graph.
 */

import type { ContentGraph } from '../content/load';
import type { Entity } from '../content/schema';

type Graph = Pick<ContentGraph, 'entities' | 'tellings' | 'lineages'>;

export function inCorpus(e: Pick<Entity, 'corpus'>, corpus: string): boolean {
  return (e.corpus ?? []).includes(corpus);
}

/** The entities of a corpus, in id order. */
export function corpusEntities(g: Pick<ContentGraph, 'entities'>, corpus: string): Entity[] {
  return [...g.entities.values()].filter((e) => inCorpus(e, corpus)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Every telling an entity names: in its bonds, its attestations and its claims. */
export function tellingsOf(e: Pick<Entity, 'bonds' | 'attested' | 'claims'>): Set<string> {
  return new Set([...(e.bonds ?? []).map((b) => b.telling), ...(e.attested ?? []).map((a) => a.telling), ...e.claims.flatMap((c) => (c.telling ? [c.telling] : []))]);
}

const cache = new WeakMap<object, Map<string, string[]>>();

/** The tellings a corpus cites (its entities' bonds, attestations and claims, and lineages of its members), in registry order, the default first. */
export function corpusTellings(g: Graph, corpus: string): string[] {
  let byCorpus = cache.get(g.entities);
  if (!byCorpus) cache.set(g.entities, (byCorpus = new Map()));
  const known = byCorpus.get(corpus);
  if (known) return known;
  const used = new Set<string>();
  const members = new Set<string>();
  for (const e of g.entities.values()) {
    if (!inCorpus(e, corpus)) continue;
    members.add(e.id);
    for (const t of tellingsOf(e)) used.add(t);
  }
  for (const l of g.lineages) if (l.members.some((m) => 'entity' in m && members.has(m.entity))) used.add(l.telling);
  const ordered = [...g.tellings.keys()].filter((t) => used.has(t));
  byCorpus.set(corpus, ordered);
  return ordered;
}

/** The registry's default telling, the first row of the registry. */
export function registryDefault(g: Pick<ContentGraph, 'tellings'>): string | undefined {
  return g.tellings.keys().next().value;
}

/** The telling a corpus shows first (see the module comment); undefined for a corpus that cites none. */
export function primaryTelling(g: Graph, corpus: string): string | undefined {
  return corpusTellings(g, corpus)[0];
}

/** The telling an entity's page shows first: its first corpus's, or the registry default for an entity outside every corpus. */
export function primaryTellingOf(g: Graph, e: Pick<Entity, 'corpus'>): string | undefined {
  for (const c of e.corpus ?? []) {
    const t = primaryTelling(g, c);
    if (t) return t;
  }
  return registryDefault(g);
}
