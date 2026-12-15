/**
 * Epic hubs: the pages that gather one story corpus (docs/ramayana/design.md, "Surfaces"). A hub is a static route
 * of its own (src/app/[lang]/ramayana), and everything under it (family trees, lineages, the hub sections) is built
 * by the generic code in this directory from the hub's corpus, so the Mahabharata adds a hub by adding a row here
 * and a route directory that renders the same components.
 *
 * Client-safe: plain data.
 */

export interface HubBook {
  /** Slug, also the key of the book's label in the message catalogue (epic.json, hubs.<hub>.books.<id>). */
  id: string;
  /** The book's name in IAST, shown beside the translated label. */
  iast: string;
}

export interface Hub {
  /** Slug, also the key of the hub's strings in the message catalogue (epic.json, hubs.<id>). */
  id: string;
  /** Site path of the hub, the `hub` of its wheel cluster (content/clusters.yaml). */
  path: string;
  /** The corpus the hub gathers: entities whose `corpus` lists it. */
  corpus: string;
  /** The books of the epic in narrative order, which is not historical time. */
  books: readonly HubBook[];
  /** Text entities whose tellings (registry rows naming them as `text`) the hub lists even before any record cites them. */
  texts: readonly string[];
  /** Slugs of the published debates the hub links to. The hub only links them; it never publishes or alters a debate. */
  debates: readonly string[];
}

export const RAMAYANA: Hub = {
  id: 'ramayana',
  path: '/ramayana',
  corpus: 'ramayana',
  books: [
    { id: 'bala', iast: 'Bālakāṇḍa' },
    { id: 'ayodhya', iast: 'Ayodhyākāṇḍa' },
    { id: 'aranya', iast: 'Araṇyakāṇḍa' },
    { id: 'kishkindha', iast: 'Kiṣkindhākāṇḍa' },
    { id: 'sundara', iast: 'Sundarakāṇḍa' },
    { id: 'yuddha', iast: 'Yuddhakāṇḍa' },
    { id: 'uttara', iast: 'Uttarakāṇḍa' },
  ],
  texts: ['text.valmiki-ramayana'],
  debates: ['date-of-the-ramayana', 'ram-setu'],
};

export const HUBS: readonly Hub[] = [RAMAYANA];

/** The hub that gathers a corpus, if any. */
export function hubForCorpus(corpus: string): Hub | undefined {
  return HUBS.find((h) => h.corpus === corpus);
}

/** The hub of an entity: the first of its corpora that has one. */
export function hubOf(e: { corpus?: readonly string[] }): Hub | undefined {
  for (const c of e.corpus ?? []) {
    const hub = hubForCorpus(c);
    if (hub) return hub;
  }
  return undefined;
}

/* ---------- Paths under a hub ---------- */

/** The slug of an entity id, the part after the type: polity.ikshvaku-dynasty is ikshvaku-dynasty. */
export function slugOf(id: string): string {
  return id.slice(id.indexOf('.') + 1);
}

export function treeHref(hub: Pick<Hub, 'path'>, house?: string, focus?: string): string {
  return `${hub.path}/tree${house ? `/${slugOf(house)}` : ''}${focus ? `#focus=${focus}` : ''}`;
}

/** The path segment under /<hub>/lineages that holds the comparison views; no lineage may take it as its slug. */
export const COMPARE_SEGMENT = 'compare';

export function lineageHref(hub: Pick<Hub, 'path'>, lineageId?: string): string {
  return `${hub.path}/lineages${lineageId ? `/${slugOf(lineageId)}` : ''}`;
}

export function compareHref(hub: Pick<Hub, 'path'>, house: string): string {
  return `${hub.path}/lineages/${COMPARE_SEGMENT}/${slugOf(house)}`;
}
