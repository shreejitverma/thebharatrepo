/**
 * A hub as the rest of the site points to it: whether it is linked at all (the home page and the footer link a hub
 * only once its corpus has an entity and its page has something to show, so no link leads to a page kept out of
 * search engines), what a card for it counts, and the journeys its route section opens on the Kaalchakra map.
 *
 * Pure functions over the content graph. Counts are of the hub's own data (hubData), so a card counts what the hub
 * page lists: its characters are the persons of its houses and its other characters, its episodes those of its story.
 */

import type { ContentGraph } from '../content/load';
import type { Entity, Route } from '../content/schema';
import { inCorpus } from './corpus';
import { hubData, hubHasContent } from './hub-data';
import { HUBS, type Hub } from './hubs';

type Graph = Pick<ContentGraph, 'entities' | 'tellings' | 'lineages' | 'houses' | 'ordersOfBattle'>;

export interface HubSummary {
  hub: Hub;
  /** Entities of the hub's corpus, of every type. */
  records: number;
  /** Persons the hub lists by house, and its other characters. */
  characters: number;
  /** Episodes of the hub's story, in every book. */
  episodes: number;
}

export function hubSummary(g: Graph, hub: Hub): HubSummary {
  const d = hubData(g, hub);
  let records = 0;
  for (const e of g.entities.values()) if (inCorpus(e, hub.corpus)) records++;
  const characters = new Set([...d.houses.flatMap((h) => h.members), ...d.others]).size;
  const episodes = d.story.reduce((n, b) => n + b.length, 0);
  return { hub, records, characters, episodes };
}

/** The hubs the home page and the footer link, in HUBS order: those whose corpus has an entity and whose page has content. */
export function linkedHubs(g: Graph): HubSummary[] {
  return HUBS.map((hub) => hubSummary(g, hub)).filter((s) => s.records > 0 && hubHasContent(hubData(g, s.hub)));
}

/** Whether a route is a journey: the way a figure of the story travels, rather than a road or a pilgrimage. */
export function isJourney(r: Pick<Route, 'kind'>): boolean {
  return r.kind === 'journey';
}

/**
 * The entities of a hub's corpus that carry a journey, in story order (book, then place in the book), then those the
 * story does not place, each group by id.
 */
export function hubJourneys(g: Pick<ContentGraph, 'entities'>, hub: Pick<Hub, 'corpus'>): string[] {
  const LAST = Number.MAX_SAFE_INTEGER;
  const key = (e: Entity) => (e.sequence?.corpus === hub.corpus ? [e.sequence.book, e.sequence.order] : [LAST, LAST]);
  return [...g.entities.values()]
    .filter((e) => inCorpus(e, hub.corpus) && (e.routes ?? []).some(isJourney))
    .sort((a, b) => {
      const [ka, kb] = [key(a), key(b)];
      return ka[0] - kb[0] || ka[1] - kb[1] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    })
    .map((e) => e.id);
}
