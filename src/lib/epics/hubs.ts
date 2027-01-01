/**
 * Epic hubs: the pages that gather one story corpus (docs/ramayana/design.md, "Surfaces"). A hub is a static route
 * of its own (src/app/[lang]/ramayana, src/app/[lang]/mahabharata), and everything under it (family trees, lineages,
 * the war, the hub sections) is built by the generic code in this directory from the hub's corpus, so an epic adds a
 * hub by adding a row here and a route directory that renders the same components.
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
  /**
   * The text entities of the epic. The hub links each one that exists, and lists the tellings of them (registry rows
   * naming one as `text` and no other corpus) even before any record cites them.
   */
  texts: readonly string[];
  /** Slugs of the published debates the hub links to. The hub only links them; it never publishes or alters a debate. */
  debates: readonly string[];
  /** The hub has a war view at <path>/war (a route directory binding warRoute), shown once a day of a war is entered. */
  war: boolean;
  /** The hub has a section for the route a figure of the story travels (the Ramayana's exile). */
  route: boolean;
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
  war: false,
  route: true,
};

export const MAHABHARATA: Hub = {
  id: 'mahabharata',
  path: '/mahabharata',
  corpus: 'mahabharata',
  // The eighteen parvans in the order of the Pune critical edition, named as it names them.
  books: [
    { id: 'adi', iast: 'Ādiparvan' },
    { id: 'sabha', iast: 'Sabhāparvan' },
    { id: 'aranyaka', iast: 'Āraṇyakaparvan' },
    { id: 'virata', iast: 'Virāṭaparvan' },
    { id: 'udyoga', iast: 'Udyogaparvan' },
    { id: 'bhishma', iast: 'Bhīṣmaparvan' },
    { id: 'drona', iast: 'Droṇaparvan' },
    { id: 'karna', iast: 'Karṇaparvan' },
    { id: 'shalya', iast: 'Śalyaparvan' },
    { id: 'sauptika', iast: 'Sauptikaparvan' },
    { id: 'stri', iast: 'Strīparvan' },
    { id: 'shanti', iast: 'Śāntiparvan' },
    { id: 'anushasana', iast: 'Anuśāsanaparvan' },
    { id: 'ashvamedhika', iast: 'Āśvamedhikaparvan' },
    { id: 'ashramavasika', iast: 'Āśramavāsikaparvan' },
    { id: 'mausala', iast: 'Mausalaparvan' },
    { id: 'mahaprasthanika', iast: 'Mahāprasthānikaparvan' },
    { id: 'svargarohana', iast: 'Svargārohaṇaparvan' },
  ],
  texts: ['text.mahabharata', 'text.harivamsha', 'text.bhagavad-gita'],
  debates: ['date-of-the-mahabharata-war', 'dwarka-underwater-findings'],
  war: true,
  route: false,
};

export const HUBS: readonly Hub[] = [RAMAYANA, MAHABHARATA];

/** The hub that gathers a corpus, if any. */
export function hubForCorpus(corpus: string): Hub | undefined {
  return HUBS.find((h) => h.corpus === corpus);
}

/* ---------- Paths under a hub ---------- */

/** The slug of an entity id, the part after the type: polity.ikshvaku-dynasty is ikshvaku-dynasty. */
export function slugOf(id: string): string {
  return id.slice(id.indexOf('.') + 1);
}

export function treeHref(hub: Pick<Hub, 'path'>, house?: string, focus?: string): string {
  return `${hub.path}/tree${house ? `/${slugOf(house)}` : ''}${focus ? `#focus=${focus}` : ''}`;
}

/** The name of the combined tree's drawing among those of the houses; no house may take it as its slug. */
export const ALL_HOUSES = 'all';

/** The file of a tree's drawing, which the tree page reads in (TreeDrawing.tsx). */
export function drawingHref(hub: Pick<Hub, 'path'>, house?: string): string {
  return `${hub.path}/drawings/${house ? slugOf(house) : ALL_HOUSES}.svg`;
}

/** The path segment under /<hub>/lineages that holds the comparison views; no lineage may take it as its slug. */
export const COMPARE_SEGMENT = 'compare';

export function lineageHref(hub: Pick<Hub, 'path'>, lineageId?: string): string {
  return `${hub.path}/lineages${lineageId ? `/${slugOf(lineageId)}` : ''}`;
}

export function compareHref(hub: Pick<Hub, 'path'>, house: string): string {
  return `${hub.path}/lineages/${COMPARE_SEGMENT}/${slugOf(house)}`;
}

/** The war view of a hub; `day` is the event of one day, whose card the link scrolls to. */
export function warHref(hub: Pick<Hub, 'path'>, day?: string): string {
  return `${hub.path}/war${day ? `#${slugOf(day)}` : ''}`;
}
