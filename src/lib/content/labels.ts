/**
 * Client-safe constants and labels (no zod import).
 *
 * The *_LABELS constants are the English labels, read from the message catalogue (src/i18n/messages/en/labels.json)
 * so each label is written once. Pages render in their own language through getMessages(locale).labels; these
 * constants serve the code that is English by nature (scripts, exports, validator messages) and the interactive
 * Kaalchakra, whose interface is not translated yet.
 */

import en from '../../i18n/messages/en/labels.json';

export const PRECISIONS = ['day', 'year', 'decade', 'century', 'millennium', 'ka', 'Ma', 'cosmological'] as const;

export const GRADES = ['A', 'B', 'C', 'D', 'E'] as const;
export type Grade = (typeof GRADES)[number];

export const GRADE_LABELS: Record<Grade, string> = en.grade;

export const TRADITIONAL_METHODS = ['traditional-puranic', 'traditional-siddhantic', 'traditional-sampradaya'] as const;

export const DATING_METHODS = [
  'archaeological-radiocarbon',
  'archaeological-stratigraphic',
  'luminescence',
  'epigraphic',
  'numismatic',
  'foreign-synchronism',
  'textual-internal',
  'linguistic',
  'astronomical-reference',
  'art-historical',
  'genetic',
  'geological',
  'documentary',
  'scholarly-consensus',
  ...TRADITIONAL_METHODS,
] as const;
export type DatingMethod = (typeof DATING_METHODS)[number];

export const METHOD_LABELS: Record<DatingMethod, string> = en.method;

export function isTraditional(method: DatingMethod): boolean {
  return (TRADITIONAL_METHODS as readonly string[]).includes(method);
}

export const ENTITY_TYPES = ['event', 'person', 'text', 'site', 'polity', 'artifact', 'tradition', 'concept', 'cosmology'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];
/** An entity id: its type, a dot and a slug, such as artifact.ashoka-major-rock-edict-xiii. */
export const ENTITY_ID = new RegExp(`^(${ENTITY_TYPES.join('|')})\\.[a-z0-9]+(?:-[a-z0-9]+)*$`);

/** Rings of the Kaalchakra wheel, innermost first. */
export const KINDS = [
  'cosmology',
  'prehistory',
  'civilisation',
  'polity',
  'text',
  'person',
  'science',
  'art',
  'dharma',
  'site',
  'event',
] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABELS: Record<Kind, string> = en.kind;

/** Article categories, one directory each under _content/. */
export const CATEGORIES = ['history', 'philosophy', 'science', 'literature', 'art-and-culture', 'music', 'language'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = en.category;

/**
 * Relation kinds. A relation always reads as a sentence with the entity that declares it as the
 * subject: "<this entity> <kind> <target>".
 */
export const RELATION_KINDS = [
  'part-of',
  'authored',
  'authored-by',
  'ruled',
  'ruled-by',
  'patronised',
  'patronised-by',
  'succeeded',
  'preceded',
  'commented-on',
  'located-at',
  'excavated-at',
  'issued-by',
  'founded',
  'founded-by',
  'taught',
  'student-of',
  'influenced',
  'contemporary-of',
  'related-to',
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

/** Kinds that mean the same in both directions: "A contemporary-of B" is "B contemporary-of A". */
export const SYMMETRIC_RELATIONS: readonly RelationKind[] = ['contemporary-of', 'related-to'];

/** Kinds with a named inverse: "A ruled B" is "B ruled-by A". Listed in both directions. */
export const RELATION_INVERSE: Partial<Record<RelationKind, RelationKind>> = {
  authored: 'authored-by',
  'authored-by': 'authored',
  ruled: 'ruled-by',
  'ruled-by': 'ruled',
  patronised: 'patronised-by',
  'patronised-by': 'patronised',
  succeeded: 'preceded',
  preceded: 'succeeded',
  founded: 'founded-by',
  'founded-by': 'founded',
  taught: 'student-of',
  'student-of': 'taught',
};

/**
 * Kinds that cannot hold in both directions between the same two entities: nothing is part of its own
 * part, and nobody succeeds their own successor. Mutual influence and mutual commentary are possible,
 * so those kinds are not listed.
 */
export const ONE_WAY_RELATIONS: readonly RelationKind[] = [
  'part-of',
  'authored',
  'authored-by',
  'ruled',
  'ruled-by',
  'patronised',
  'patronised-by',
  'succeeded',
  'preceded',
  'located-at',
  'excavated-at',
  'issued-by',
  'founded',
  'founded-by',
  'taught',
  'student-of',
];

/** Phrase for an outgoing relation, read as "<this entity> <phrase> <target>". */
export const RELATION_LABELS: Record<RelationKind, string> = en.relation;

/**
 * Phrase for an incoming relation seen from its target, read as "<this entity> <phrase> <source>".
 * "X part-of this" becomes "this includes X".
 */
export const RELATION_INBOUND_LABELS: Record<RelationKind, string> = en.relationInbound;

/**
 * Bond kinds: kinship and the other personal ties a text states between two figures. Like a relation, a bond reads
 * as a sentence with the entity that declares it as the subject: "<this entity> <bond> <target>". A bond is authored
 * on one record only; the inverse ("parent of") is derived when the site is built, never written (kinship.ts).
 */
export const BOND_KINDS = ['child-of', 'spouse-of', 'kin-of', 'incarnation-of', 'ally-of', 'devotee-of', 'minister-of', 'servant-of', 'slain-by', 'cursed-by'] as const;
export type BondKind = (typeof BOND_KINDS)[number];

/** Bonds that mean the same in both directions; each is authored once, on either record. */
export const SYMMETRIC_BONDS: readonly BondKind[] = ['spouse-of', 'ally-of'];

/**
 * Directed bonds that two figures can hold towards each other in one story: two warriors who kill each other, two
 * sages who curse each other. Every other directed bond is one-way, so authoring it in both directions is an error.
 */
export const MUTUAL_BONDS: readonly BondKind[] = ['slain-by', 'cursed-by'];

/** Which parent a child-of bond names. */
export const BOND_ROLES = ['father', 'mother'] as const;
export type BondRole = (typeof BOND_ROLES)[number];

/** How a child-of bond holds. Only `birth` builds descent (siblings, cycles, one father and one mother per telling). */
export const PARENTAGES = ['birth', 'adoptive', 'foster', 'divine', 'boon', 'emanation'] as const;
export type Parentage = (typeof PARENTAGES)[number];

/**
 * What a kin-of bond says the target is to the entity that declares it: "X kin-of Y, relation maternal-uncle" means
 * Y is X's maternal uncle. For kinship a text states that the parent links cannot produce, because a parent in
 * between is unnamed, and for a sibling the text names as one without naming the parents.
 */
export const KIN_RELATIONS = [
  'maternal-uncle', 'paternal-uncle', 'maternal-aunt', 'paternal-aunt', 'grandparent', 'grandchild', 'nephew-niece', 'cousin', 'parent-in-law', 'child-in-law', 'sibling-in-law', 'sibling',
] as const;
export type KinRelation = (typeof KIN_RELATIONS)[number];
/** What the target of a kin-of bond is to its author: "maternal uncle". */
export const KIN_RELATION_LABELS: Record<KinRelation, string> = en.kinRelation;
/** What the author of a kin-of bond is to its target: for maternal-uncle, "sister's child". */
export const KIN_RELATION_INBOUND_LABELS: Record<KinRelation, string> = en.kinRelationInbound;

/** Phrase for an authored bond, read as "<this entity> <phrase> <target>". */
export const BOND_LABELS: Record<BondKind, string> = en.bond;
/** Phrase for the same bond seen from its target, read as "<this entity> <phrase> <source>". */
export const BOND_INBOUND_LABELS: Record<BondKind, string> = en.bondInbound;
export const PARENTAGE_LABELS: Record<Parentage, string> = en.parentage;

/** Kinship the build derives from bonds (kinship.ts), as a noun for the other person: "<other> is this entity's <term>". */
export const KIN_TERMS = [
  'father', 'mother', 'child', 'spouse', 'full-sibling', 'half-sibling', 'sibling', 'adoptive-sibling', 'co-wife', 'co-husband', 'co-spouse', 'parent-in-law', 'child-in-law',
] as const;
export type KinTerm = (typeof KIN_TERMS)[number];
export const KIN_LABELS: Record<KinTerm, string> = en.kin;

/** Families of tellings (content/tellings.yaml): the tradition a telling of a story belongs to. */
export const TELLING_FAMILIES = ['valmiki', 'epic-purana', 'sanskrit-later', 'regional', 'jain', 'buddhist', 'southeast-asian', 'folk'] as const;
export type TellingFamily = (typeof TELLING_FAMILIES)[number];
export const TELLING_FAMILY_LABELS: Record<TellingFamily, string> = en.tellingFamily;

/** How a member of a lineage follows the member before it (content/lineages/). */
export const LINEAGE_LINKS = ['son', 'successor', 'descendant'] as const;
export type LineageLink = (typeof LINEAGE_LINKS)[number];
export const LINEAGE_LINK_LABELS: Record<LineageLink, string> = en.lineageLink;

/** What a route on the Map view was used for; the map draws trade routes solid and pilgrimage routes dotted. */
export const ROUTE_KINDS = ['trade', 'pilgrimage'] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];

export const ROUTE_KIND_LABELS: Record<RouteKind, string> = en.routeKind;

/** Reading levels, fullest first. Summaries: adult = `summary`, teen = `summaries.teen`, kids = `summaries.kids`. */
export const READING_LEVELS = ['adult', 'teen', 'kids'] as const;
export type ReadingLevel = (typeof READING_LEVELS)[number];

export const READING_LEVEL_LABELS: Record<ReadingLevel, string> = en.readingLevel;

export const READING_LEVEL_AUDIENCE: Record<ReadingLevel, string> = en.readingLevelAudience;

/**
 * Editorial review states. `draft` (and the legacy `machine-checked`) await a human editor; `reviewed`
 * records the editor's sign-off; `published` is a reviewed revision that has been released.
 */
export const REVIEW_STATUSES = ['draft', 'machine-checked', 'reviewed', 'published'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** True while a record still needs a human editor's sign-off. */
export function awaitingReview(status: ReviewStatus): boolean {
  return status === 'draft' || status === 'machine-checked';
}

/** The review status as one clause, for the "Review status:" line on entity and article pages; English unless `terms` is given. */
export function reviewStatusText(review: { status: ReviewStatus; reviewer: string | null; lastReviewed: string | null }, terms: Record<ReviewStatus, string> = en.review): string {
  return terms[review.status].replace('{reviewer}', review.reviewer ?? '').replace('{date}', review.lastReviewed ?? '');
}
