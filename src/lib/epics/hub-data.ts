/**
 * Everything a hub's pages draw from, derived once per content graph: its houses, its lineages, its tellings and a
 * laid-out tree per named house plus the combined tree. Layouts depend on ids only, so they are computed from the
 * English graph and shared by every language; names are filled in when a page renders.
 */

import type { ContentGraph, LineageDoc } from '../content/load';
import { kinshipOf } from '../content/kinship';
import { lineagesByHouse } from '../content/lineages';
import { corpusTellings, primaryTelling } from './corpus';
import { hubHouses, hubLineages, type House } from './houses';
import { COMPARE_SEGMENT, slugOf, type Hub } from './hubs';
import { buildTree, type TreeModel } from './tree';

type Graph = Pick<ContentGraph, 'entities' | 'tellings' | 'lineages' | 'houses'>;

export interface HubData {
  hub: Hub;
  tellings: string[];
  primary: string | undefined;
  houses: House[];
  houseOf: ReadonlyMap<string, string>;
  /** Named houses, which have pages of their own. */
  named: House[];
  /** The combined tree, and one per named house, by house id. */
  combined: TreeModel;
  trees: Map<string, TreeModel>;
  lineages: LineageDoc[];
  /** house id -> its lineages (recitations and catalogues), primary telling first. */
  lineagesByHouse: Map<string, LineageDoc[]>;
  /** house id -> its recitations, primary telling first, for each house with two or more: the houses with a comparison view. A catalogue is no column of it. */
  comparable: Map<string, LineageDoc[]>;
}

export interface LineageSummary<L> {
  recitations: number;
  catalogues: number;
  /** The lineage a card for the list opens: its first recitation, else its first catalogue. */
  lead: L | undefined;
}

/** How many recitations and catalogues a list of lineages holds, and which one a card for it opens. */
export function lineageSummary<L extends { kind?: string }>(ls: readonly L[]): LineageSummary<L> {
  const catalogues = ls.filter((l) => l.kind === 'catalogue').length;
  return { recitations: ls.length - catalogues, catalogues, lead: ls.find((l) => l.kind !== 'catalogue') ?? ls[0] };
}

const cache = new WeakMap<object, Map<string, HubData>>();

export function hubData(g: Graph, hub: Hub): HubData {
  let byHub = cache.get(g.entities);
  if (!byHub) cache.set(g.entities, (byHub = new Map()));
  const known = byHub.get(hub.id);
  if (known) return known;
  const kinship = kinshipOf(g);
  const tellings = corpusTellings(g, hub.corpus);
  const { houses, houseOf, persons } = hubHouses(g, kinship, hub);
  const houseOrder = houses.map((h) => h.id);
  const combined = buildTree({ persons, kinship, tellingOrder: tellings, houseOf, houseOrder });
  const named = houses.filter((h) => h.named);
  const trees = new Map(named.map((h) => [h.id, buildTree({ persons: h.drawn, kinship, tellingOrder: tellings, houseOf, houseOrder })]));
  const lineages = hubLineages(g, hub) as LineageDoc[];
  for (const l of lineages) if (slugOf(l.id) === COMPARE_SEGMENT) throw new Error(`${l.id}: the slug "${COMPARE_SEGMENT}" is the path of the comparison views under ${hub.path}/lineages; choose another`);
  const byHouse = lineagesByHouse(lineages, tellings);
  const comparable = new Map([...byHouse].map(([house, ls]) => [house, ls.filter((l) => l.kind !== 'catalogue')] as const).filter(([, ls]) => ls.length > 1));
  const data: HubData = { hub, tellings, primary: primaryTelling(g, hub.corpus), houses, houseOf, named, combined, trees, lineages, lineagesByHouse: byHouse, comparable };
  byHub.set(hub.id, data);
  return data;
}
