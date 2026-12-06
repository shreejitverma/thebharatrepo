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
