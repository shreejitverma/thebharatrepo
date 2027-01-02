/**
 * Everything a hub's pages draw from, derived once per content graph: its story, its houses, its lineages, its
 * tellings, its wars and a laid-out tree per named house plus the combined tree. Layouts depend on ids only, so they
 * are computed from the English graph and shared by every language; names are filled in when a page renders.
 */

import type { ContentGraph, LineageDoc } from '../content/load';
import { kinshipOf } from '../content/kinship';
import { lineagesByHouse } from '../content/lineages';
import { corpusTellings, inCorpus, primaryTelling } from './corpus';
import { hubHouses, hubLineages, hubHears, type House } from './houses';
import { ALL_HOUSES, COMPARE_SEGMENT, slugOf, type Hub } from './hubs';
import { buildTree, type TreeModel } from './tree';
import { corpusWars, warHasContent, type War } from './war';

type Graph = Pick<ContentGraph, 'entities' | 'tellings' | 'lineages' | 'houses' | 'ordersOfBattle'>;

export interface HubData {
  hub: Hub;
  tellings: string[];
  primary: string | undefined;
  /**
   * The tellings the hub lists, in registry order: those its records cite, those the registry gives its corpus, and
   * those of its texts that name no other corpus.
   */
  listedTellings: string[];
  /** The story by book: for each book of hub.books, its entries (not persons) whose sequence names the hub's corpus, in story order. */
  story: string[][];
  /** Persons of the corpus in no house, by id. */
  others: string[];
  /** The wars of the corpus, with their days and orders of battle, for the war view. */
  wars: War[];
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

/**
 * The tellings a hub lists (HubData.listedTellings): every telling its records cite, every registry row whose corpus
 * is the hub's, and every row with no corpus whose text is one of the hub's texts. A telling of one epic told inside
 * another's text (the Ramopakhyana of the Mahabharata, a telling of the Ramayana) names its own corpus, so it is
 * listed by its own hub only.
 */
export function hubTellings(g: Pick<ContentGraph, 'tellings'>, hub: Pick<Hub, 'corpus' | 'texts'>, cited: readonly string[]): string[] {
  return [...g.tellings.values()]
    .filter((row) => cited.includes(row.id) || (row.corpus ?? (row.text && hub.texts.includes(row.text) ? hub.corpus : undefined)) === hub.corpus)
    .map((row) => row.id);
}

/** The story of a corpus by book: entries that are not persons and whose sequence names the corpus, in story order, then id. */
export function hubStory(g: Pick<ContentGraph, 'entities'>, hub: Pick<Hub, 'corpus' | 'books'>): string[][] {
  const books: { id: string; order: number }[][] = hub.books.map(() => []);
  for (const e of g.entities.values()) {
    const s = e.sequence;
    if (e.type === 'person' || !s || s.corpus !== hub.corpus || !inCorpus(e, hub.corpus) || s.book > books.length) continue;
    books[s.book - 1].push({ id: e.id, order: s.order });
  }
  return books.map((b) => b.sort((x, y) => x.order - y.order || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map((x) => x.id));
}

/**
 * Whether a hub has anything of its own to show: an episode, a character, a tree, a lineage, a war or a
 * telling. A hub with none has only its book list and links elsewhere, so it stays out of search engines and the
 * sitemap until its corpus is entered.
 */
export function hubHasContent(d: HubData): boolean {
  return d.story.some((b) => b.length > 0) || d.houses.length > 0 || d.others.length > 0 || d.combined.nodes.length > 0 || d.lineages.length > 0 || warHasContent(d.wars) || d.listedTellings.length > 0;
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
  const hears = hubHears(g, hub);
  const combined = buildTree({ persons, kinship, tellingOrder: tellings, houseOf, houseOrder, hears });
  const named = houses.filter((h) => h.named);
  const trees = new Map(named.map((h) => [h.id, buildTree({ persons: h.drawn, kinship, tellingOrder: tellings, houseOf, houseOrder, hears })]));
  for (const h of named) if (slugOf(h.id) === ALL_HOUSES) throw new Error(`${h.id}: the slug "${ALL_HOUSES}" is the name of the combined tree's drawing under ${hub.path}/drawings; choose another`);
  const lineages = hubLineages(g, hub) as LineageDoc[];
  for (const l of lineages) if (slugOf(l.id) === COMPARE_SEGMENT) throw new Error(`${l.id}: the slug "${COMPARE_SEGMENT}" is the path of the comparison views under ${hub.path}/lineages; choose another`);
  const byHouse = lineagesByHouse(lineages, tellings);
  const comparable = new Map([...byHouse].map(([house, ls]) => [house, ls.filter((l) => l.kind !== 'catalogue')] as const).filter(([, ls]) => ls.length > 1));
  const housed = new Set(houses.flatMap((h) => h.members));
  const others = [...g.entities.values()].filter((e) => e.type === 'person' && inCorpus(e, hub.corpus) && !housed.has(e.id)).map((e) => e.id).sort();
  const data: HubData = {
    hub,
    tellings,
    primary: primaryTelling(g, hub.corpus),
    listedTellings: hubTellings(g, hub, tellings),
    story: hubStory(g, hub),
    others,
    wars: hub.war ? corpusWars(g, kinship, hub.corpus) : [],
    houses,
    houseOf,
    named,
    combined,
    trees,
    lineages,
    lineagesByHouse: byHouse,
    comparable,
  };
  byHub.set(hub.id, data);
  return data;
}
