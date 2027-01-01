/**
 * Content schemas for The Bharat Repo.
 *
 * The rules encoded here are the editorial contract:
 * - every entity has at least one dating,
 * - every dating and every claim cites at least one source,
 * - traditional reckoning is always grade D and always shown in the Tradition lens,
 * - grade D is never used for non-traditional methods.
 */

import { z } from 'zod';
import { PRESENT_YEAR, formatRange } from '../time';
import { rankDatings } from './lens';

import {
  PRECISIONS,
  GRADES,
  DATING_METHODS,
  ENTITY_ID,
  ENTITY_TYPES,
  KINDS,
  RELATION_KINDS,
  READING_LEVELS,
  CATEGORIES,
  REVIEW_STATUSES,
  ROUTE_KINDS,
  BOND_KINDS,
  BOND_ROLES,
  KIN_RELATIONS,
  PARENTAGES,
  TELLING_FAMILIES,
  LINEAGE_LINKS,
  LINEAGE_KINDS,
  PORTIONS,
  BOND_STATUSES,
  ORIGIN_MODES,
  TRADITIONAL_METHODS,
  isTraditional,
} from './labels';
import { NAMED_SCHEME_IDS, parseLocatorScheme, type LocatorShape } from './locators';

export * from './labels';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SOURCE_ID = /^src\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Language tag: language, optional script, optional region ("sa-Deva", "hi", "ta-Latn", "zh-Hant"). */
export const BCP47 = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/;

export const CitationRef = z.union([
  z.string().regex(SOURCE_ID, 'source ids look like src.author-year-short-title'),
  z.strictObject({
    id: z.string().regex(SOURCE_ID),
    locator: z.string().min(1).optional(),
  }),
]);
export type CitationRef = z.infer<typeof CitationRef>;

export function citationId(ref: CitationRef): string {
  return typeof ref === 'string' ? ref : ref.id;
}

/**
 * A year is either an astronomical year number, or a human-readable string that is converted here so
 * authors never do BCE arithmetic: "7000 BCE", "320 CE", "1947", "385 ka", "1.5 Ma", "1.97 Ga".
 */
export function parseYear(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const s = v.trim().replace(/,/g, '');
  let m = /^(\d+(?:\.\d+)?)\s*(BCE|BC)$/i.exec(s);
  if (m) return 1 - Number(m[1]);
  m = /^(\d+(?:\.\d+)?)\s*(CE|AD)?$/i.exec(s);
  if (m) return Number(m[1]);
  m = /^(\d+(?:\.\d+)?)\s*(ka|Ma|Ga)$/.exec(s);
  if (m) return PRESENT_YEAR - Math.round(Number(m[1]) * { ka: 1e3, Ma: 1e6, Ga: 1e9 }[m[2] as 'ka' | 'Ma' | 'Ga']);
  return v;
}

const Year = z.preprocess(parseYear, z.number({ message: 'year must be a number or a string like "7000 BCE", "320 CE", "385 ka", "1.5 Ma"' }).finite());

export const YearRangeSchema = z
  .strictObject({
    earliest: Year,
    latest: Year,
    best: Year.optional(),
    precision: z.enum(PRECISIONS),
    circa: z.boolean({ message: 'circa is required: true for any estimate' }),
  })
  .superRefine((r, ctx) => {
    if (r.earliest > r.latest) ctx.addIssue({ code: 'custom', message: `earliest (${r.earliest}) is after latest (${r.latest})` });
    if (r.best !== undefined && (r.best < r.earliest || r.best > r.latest)) {
      ctx.addIssue({ code: 'custom', message: `best (${r.best}) is outside [earliest, latest]` });
    }
    if (r.latest > 2100) ctx.addIssue({ code: 'custom', message: 'datings after 2100 CE are not history' });
  });

export const DatingSchema = z
  .strictObject({
    method: z.enum(DATING_METHODS),
    range: YearRangeSchema,
    grade: z.enum(GRADES),
    label: z.string().optional(),
    sources: z.array(CitationRef).min(1, 'every dating needs at least one source'),
    note: z.string().optional(),
    /**
     * Why this dating dates the entity itself although another dating of it is at least five times longer, such as a
     * competing dating of the same deposit, or a person's active period beside the lifespan. Without it the validator
     * treats such a dating, leading the ranking or not, as a single event in the entity's history, which belongs in a
     * claim.
     */
    primaryReason: z.string().min(10).optional(),
  })
  .superRefine((d, ctx) => {
    const trad = isTraditional(d.method);
    if (trad && d.grade !== 'D') ctx.addIssue({ code: 'custom', message: `traditional method ${d.method} must be grade D` });
    if (!trad && d.grade === 'D') ctx.addIssue({ code: 'custom', message: `grade D is reserved for traditional methods, not ${d.method}` });
    if (d.range.precision === 'cosmological' && !trad) {
      ctx.addIssue({ code: 'custom', message: 'cosmological precision is only for traditional reckoning' });
    }
  });
export type Dating = z.infer<typeof DatingSchema>;

/** A telling id, as registered in content/tellings.yaml: "valmiki-ce", "kamban". */
const TellingRef = z.string().regex(slug, 'a telling id from content/tellings.yaml, such as valmiki-ce');
const PersonRef = z.string().regex(/^person\.[a-z0-9]+(?:-[a-z0-9]+)*$/, 'a person id, such as person.someone');
const EVENT_ID = /^event\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const ClaimSchema = z.strictObject({
  text: z.string().min(10),
  grade: z.enum(GRADES),
  sources: z.array(CitationRef).min(1, 'every claim needs at least one source'),
  /** The telling this claim reports, when it holds in one telling of a story and not in the others. */
  telling: TellingRef.optional(),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const RelationSchema = z.strictObject({
  kind: z.enum(RELATION_KINDS),
  target: z.string().regex(ENTITY_ID),
  note: z.string().optional(),
});

/** A citation that must say where in the source the statement is: page, chapter, verse, edict or figure. */
export const LocatedCitation = z.strictObject({
  id: z.string().regex(SOURCE_ID, 'source ids look like src.author-year-short-title'),
  locator: z.string().min(1, 'this citation needs a locator (page, chapter, verse, edict, figure)'),
});
export type LocatedCitation = z.infer<typeof LocatedCitation>;

/**
 * A bond: what one telling of a story says ties this entity to another person, such as "child of", "spouse of" or
 * "slain by". Bonds are kinship and personal ties; `relations` stay structural (part of, authored, located at).
 * A bond carries no grade: it does not claim the tie is historical, it states that the named telling says so, at
 * the cited place. Authored on one record only; the build derives the other side (kinship.ts).
 */
export const BondSchema = z
  .strictObject({
    bond: z.enum(BOND_KINDS),
    target: z.string().regex(ENTITY_ID),
    /** For child-of: which parent the target is. */
    role: z.enum(BOND_ROLES).optional(),
    /** For child-of: how the tie holds. Divine, boon, adoptive and foster parents stand beside the birth parents. */
    parentage: z.enum(PARENTAGES).optional(),
    /** For kin-of: what the target is to this entity, as the text names it ("maternal-uncle": the target is this entity's maternal uncle). */
    relation: z.enum(KIN_RELATIONS).optional(),
    /** For incarnation-of, and only where the telling says it: a full or a partial portion of the target. Absent when the telling does not say. */
    portion: z.enum(PORTIONS).optional(),
    /** For child-of: true when the bond is read from a patronymic form and no passage states the tie outright. */
    patronymic: z.literal(true, { message: 'patronymic is true, or absent' }).optional(),
    /**
     * How the telling holds the bond, when it is not simply stated: contested, denied, conditional or foretold
     * (BOND_STATUSES in labels.ts). Kinship is derived from stated and contested bonds only.
     */
    status: z.enum(BOND_STATUSES).optional(),
    telling: TellingRef,
    sources: z.array(LocatedCitation).min(1, 'every bond cites where its telling says so: at least one source with a locator'),
    /**
     * The character who asserts the bond, when the narrator does not state it. Such a bond is shown as that
     * character's statement: it enters no derived kinship and no parent count (kinship.ts).
     */
    speaker: PersonRef.optional(),
    /** For slain-by: the event in which it happens, such as one day of a war. */
    event: z.string().regex(EVENT_ID, 'an event id, such as event.something').optional(),
    /** For spouse-of: how the marriage is made, in a few words (a svayamvara, a gift, a gandharva marriage). Translatable. */
    marriage: z.string().min(3).optional(),
    /** A qualification the text itself makes, such as the portion of a deity an incarnation carries. Translatable. */
    note: z.string().min(3).optional(),
  })
  .superRefine(checkBondShape);
export type Bond = z.infer<typeof BondSchema>;

/**
 * The rules one bond keeps on its own, shared by a bond on an entity and a bond a catalogue gives its members
 * (SharedBondSchema): which fields belong to which kind.
 */
function checkBondShape(b: { bond: (typeof BOND_KINDS)[number]; role?: unknown; parentage?: unknown; relation?: unknown; portion?: unknown; event?: unknown; marriage?: unknown; patronymic?: unknown }, ctx: z.RefinementCtx) {
  if (b.bond === 'child-of') {
    if (!b.role) ctx.addIssue({ code: 'custom', path: ['role'], message: 'a child-of bond says which parent the target is: role father or mother' });
    if (!b.parentage) ctx.addIssue({ code: 'custom', path: ['parentage'], message: `a child-of bond says how it holds: parentage ${PARENTAGES.join(', ')}` });
  } else {
    if (b.role) ctx.addIssue({ code: 'custom', path: ['role'], message: `role belongs to child-of bonds, not ${b.bond}` });
    if (b.parentage) ctx.addIssue({ code: 'custom', path: ['parentage'], message: `parentage belongs to child-of bonds, not ${b.bond}` });
  }
  if (b.bond === 'kin-of' && !b.relation) ctx.addIssue({ code: 'custom', path: ['relation'], message: `a kin-of bond says what the target is to this entity: relation ${KIN_RELATIONS.join(', ')}` });
  if (b.bond !== 'kin-of' && b.relation) ctx.addIssue({ code: 'custom', path: ['relation'], message: `relation belongs to kin-of bonds, not ${b.bond}` });
  if (b.bond !== 'incarnation-of' && b.portion) ctx.addIssue({ code: 'custom', path: ['portion'], message: `portion belongs to incarnation-of bonds, not ${b.bond}` });
  if (b.bond !== 'slain-by' && b.event) ctx.addIssue({ code: 'custom', path: ['event'], message: `event belongs to slain-by bonds, not ${b.bond}` });
  if (b.bond !== 'spouse-of' && b.marriage) ctx.addIssue({ code: 'custom', path: ['marriage'], message: `marriage belongs to spouse-of bonds, not ${b.bond}` });
  if (b.bond !== 'child-of' && b.patronymic) ctx.addIssue({ code: 'custom', path: ['patronymic'], message: `patronymic belongs to child-of bonds, not ${b.bond}` });
}

/**
 * A bond a catalogue gives every one of its members (content/lineages/, `sharedBonds`): the hundred sons of one
 * father are each child-of that father. The telling is the catalogue's, and the sources are the catalogue's own
 * source unless the bond names others. A name-only member receives the bond; an entity member carries its own
 * bonds, which must agree (kinship.ts, catalogueDisagreements).
 */
export const SharedBondSchema = z
  .strictObject({
    bond: z.enum(BOND_KINDS),
    target: z.string().regex(ENTITY_ID),
    role: z.enum(BOND_ROLES).optional(),
    parentage: z.enum(PARENTAGES).optional(),
    relation: z.enum(KIN_RELATIONS).optional(),
    portion: z.enum(PORTIONS).optional(),
    patronymic: z.literal(true).optional(),
    marriage: z.string().min(3).optional(),
    sources: z.array(LocatedCitation).min(1).optional(),
    note: z.string().min(3).optional(),
  })
  .superRefine(checkBondShape);
export type SharedBond = z.infer<typeof SharedBondSchema>;

/**
 * How a figure comes into the world when a telling says it is not by an ordinary birth: from the earth, a pot, a
 * fire altar, as two halves that are joined. One origin per entity; `joined-halves` also explains a second mother
 * by birth, in the origin's own telling (kinship.ts).
 */
export const OriginSchema = z.strictObject({
  mode: z.enum(ORIGIN_MODES),
  telling: TellingRef,
  sources: z.array(LocatedCitation).min(1, 'an origin cites where its telling says so: at least one source with a locator'),
  /** What the telling says of the birth, in a sentence. Translatable. */
  note: z.string().min(3).optional(),
});
export type Origin = z.infer<typeof OriginSchema>;

/**
 * Where the entity stands in a narrative's own order: the book it belongs to and its place among that book's
 * entries. `epicYear` counts years as the narrative itself does, from the event its dating profile is anchored on.
 * This is the story's own reckoning and never a date: it places nothing on the Kaalchakra.
 */
export const SequenceSchema = z.strictObject({
  corpus: z.string().regex(slug, 'a corpus is a slug, such as ramayana'),
  book: z.number().int().min(1),
  order: z.number().min(0),
  epicYear: z.number().int().optional(),
});
export type Sequence = z.infer<typeof SequenceSchema>;

const SideId = z.string().regex(slug, 'a side is a slug, such as the-first-host');

/** One day of a battle, on the event that is that day: who commands each side and how each side is arrayed. */
export const BattleSchema = z
  .strictObject({
    day: z.number().int().min(1),
    commanders: z.array(z.strictObject({ side: SideId, person: PersonRef })).default([]),
    formations: z
      .array(
        z.strictObject({
          side: SideId,
          /** The formation's name as the telling gives it. */
          name: z.string().min(1),
          /** The concept entity that describes the formation, when the archive has one. */
          concept: z.string().regex(ENTITY_ID).optional(),
          sources: z.array(LocatedCitation).min(1, 'a formation cites where the telling describes it: at least one source with a locator'),
        }),
      )
      .default([]),
    /** Translatable. */
    note: z.string().min(3).optional(),
  })
  .superRefine((b, ctx) => {
    const seen = new Set<string>();
    b.commanders.forEach((c, i) => {
      const key = `${c.side} ${c.person}`;
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['commanders', i], message: `${c.person} is listed twice as a commander of ${c.side}` });
      seen.add(key);
    });
  });
export type Battle = z.infer<typeof BattleSchema>;

/** Where a telling names or tells of an entity. */
export const AttestationSchema = z.strictObject({
  telling: TellingRef,
  source: z.string().regex(SOURCE_ID, 'source ids look like src.author-year-short-title'),
  locator: z.string().min(1).optional(),
});
export type Attestation = z.infer<typeof AttestationSchema>;

export const LocationSchema = z.strictObject({
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

/** An extent or a route applies for the entity's own datings, or for its own `from` to `to`, given together. */
function checkYears(x: { from?: number; to?: number }, ctx: z.RefinementCtx) {
  if ((x.from === undefined) !== (x.to === undefined)) ctx.addIssue({ code: 'custom', message: 'give both from and to, or neither' });
  if (x.from !== undefined && x.to !== undefined && x.from > x.to) ctx.addIssue({ code: 'custom', message: `from (${x.from}) is after to (${x.to})` });
}

/**
 * Approximate territorial extent of an entity, usually a polity, for the Map view. Optional: the map
 * draws an extent only where one has been authored, and an extent is a claim like any other, so it
 * carries a grade and at least one source.
 */
export const ExtentSchema = z
  .strictObject({
    /** Names the extent when an entity has several, for example "Under Ashoka, c. 250 BCE". */
    label: z.string().min(1).optional(),
    /** When the extent applies. Omit both to use the entity's own datings. */
    from: Year.optional(),
    to: Year.optional(),
    /** One closed ring of [longitude, latitude] vertices; the last vertex joins the first. */
    polygon: z
      .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
      .min(3, 'an extent polygon needs at least three [lon, lat] vertices')
      .max(400, 'keep an extent polygon to 400 vertices; it is an approximation'),
    grade: z.enum(GRADES),
    sources: z.array(CitationRef).min(1, 'every extent needs at least one source'),
    note: z.string().optional(),
  })
  .superRefine(checkYears);
export type Extent = z.infer<typeof ExtentSchema>;

/**
 * A route associated with an entity, such as a trade road a polity controlled or the way pilgrims walk to a shrine,
 * for the Map view. Like an extent it is an approximation and a claim: a grade, at least one source, and nothing
 * drawn where none is authored. `path` runs from the route's first stop to its last.
 */
export const RouteSchema = z
  .strictObject({
    /** Names the route, for example "Uttarapatha, Taxila to Pataliputra"; the map announces it with this name. */
    label: z.string().min(1),
    kind: z.enum(ROUTE_KINDS),
    /** When the route was in use as described. Omit both to use the entity's own datings. */
    from: Year.optional(),
    to: Year.optional(),
    /** An open line of [longitude, latitude] vertices through the route's stops, in order of travel. */
    path: z
      .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
      .min(2, 'a route path needs at least two [lon, lat] vertices')
      .max(200, 'keep a route path to 200 vertices; it is an approximation'),
    grade: z.enum(GRADES),
    sources: z.array(CitationRef).min(1, 'every route needs at least one source'),
    note: z.string().optional(),
  })
  .superRefine((r, ctx) => {
    checkYears(r, ctx);
    r.path.forEach(([lon, lat], i) => {
      const prev = r.path[i - 1];
      if (prev && prev[0] === lon && prev[1] === lat) ctx.addIssue({ code: 'custom', path: ['path', i], message: `vertex ${i} repeats the vertex before it` });
    });
  });
export type Route = z.infer<typeof RouteSchema>;

export const ReviewSchema = z
  .strictObject({
    status: z.enum(REVIEW_STATUSES),
    reviewer: z.string().nullable().default(null),
    lastReviewed: z.string().nullable().default(null),
    author: z.string().optional(),
  })
  .superRefine((r, ctx) => {
    if (r.status === 'reviewed' || r.status === 'published') {
      if (!r.reviewer?.trim()) {
        ctx.addIssue({ code: 'custom', path: ['reviewer'], message: `status ${r.status} requires the human reviewer's name` });
      }
      if (!z.iso.date().safeParse(r.lastReviewed).success) {
        ctx.addIssue({ code: 'custom', path: ['lastReviewed'], message: `status ${r.status} requires a review date in YYYY-MM-DD format` });
      }
    }
  });

export const ImageSchema = z.strictObject({
  commons: z.string().regex(/^File:.+/, 'use the Wikimedia Commons file title, e.g. File:Sanchi2.jpg'),
  alt: z.string().min(5),
  credit: z.string().min(2),
  license: z.string().min(2),
});

/** How many times longer than the leading dating another dating must be for the leading one to read as a single event. */
const EVENT_SPAN_RATIO = 5;

/**
 * A dating describes the entity's own existence (STYLE.md section 4), so a scholarship dating at most a fifth as long
 * as another scholarship dating of the entity, inside or outside it, reads as one event in the entity's history (a
 * speech, a capture, a founding, an inscription, the completion of one work). Returns each such dating with the longer
 * one, in the order of `datings`, unless it gives a primaryReason, and says whether it ranks first (see rankDatings):
 * a leading event would stand for the entity on cards and in sort order, and one below the span still shows on the
 * entity's page as a dating of the entity.
 */
function eventDatings(datings: readonly Dating[]): { event: Dating; span: Dating; leading: boolean }[] {
  const scholarly = datings.filter((d) => !isTraditional(d.method));
  const [lead] = rankDatings(scholarly, () => false);
  const years = (d: Dating) => d.range.latest - d.range.earliest + 1;
  return scholarly.flatMap((event) => {
    if (event.primaryReason) return [];
    const span = scholarly.find((d) => d !== event && years(d) >= EVENT_SPAN_RATIO * years(event));
    return span ? [{ event, span, leading: event === lead }] : [];
  });
}

/** Wording that marks a dating as the date of a text, or of a text's statement or attestation, rather than of the entity. */
const TEXT_DATE = /\b(?:date of the texts?|dates? the texts?|earliest (?:known )?(?:statement|mention|attestation|reference)|first (?:attested|stated|mentioned) in)\b/i;

export const EntitySchema = z
  .strictObject({
    id: z.string().regex(ENTITY_ID),
    type: z.enum(ENTITY_TYPES),
    kind: z.enum(KINDS),
    names: z.strictObject({
      en: z.string().min(1),
      iast: z.string().optional(),
      native: z.string().optional(),
      /** BCP 47 tag for `native` when the script default is wrong, e.g. "mr" for a Marathi name in Devanagari. */
      nativeLang: z.string().regex(BCP47, 'a BCP 47 tag such as "hi", "mr", "sa-Deva" or "ta"').optional(),
      /**
       * Other names a reader searches by, such as "Buddha" for Gautama Buddha. Search pins the entity first when a
       * query is exactly one of them (or its title, or its IAST name), so add only a name that means this entity.
       */
      alternates: z.array(z.string().min(1)).optional(),
      /**
       * Names this entity bears and deliberately shares with others, such as an epithet several figures carry.
       * They are listed on the page and never pin the entity in search, so they may repeat across entities.
       */
      shared: z.array(z.string().min(1)).min(1).optional(),
      /**
       * A few words that tell this entity from others of the same name, such as "son of X and Y". Shown beside the
       * name wherever namesakes could be confused. Translatable.
       */
      qualifier: z.string().min(3).max(80).optional(),
    }),
    summary: z.string().min(20).max(600),
    summaries: z
      .object({
        kids: z.string().min(20).max(400).optional(),
        teen: z.string().min(20).max(500).optional(),
      })
      .optional(),
    region: z.string().optional(),
    location: LocationSchema.optional(),
    extents: z.array(ExtentSchema).optional(),
    routes: z.array(RouteSchema).optional(),
    datings: z.array(DatingSchema).min(1, 'every entity needs at least one dating'),
    claims: z.array(ClaimSchema).default([]),
    relations: z.array(RelationSchema).default([]),
    /** Kinship and personal ties as one telling states them, on person entities only. See BondSchema. */
    bonds: z.array(BondSchema).min(1).optional(),
    /** How the figure comes into the world, when a telling says it is not by an ordinary birth (persons only). See OriginSchema. */
    origin: OriginSchema.optional(),
    /**
     * The story corpora this entity belongs to, such as [ramayana]: rows of content/corpora.yaml. A corpus entity must
     * say where it is attested (`attested`), and a cluster (content/clusters.yaml) gathers a corpus's traditionally
     * dated members into one mark.
     */
    corpus: z.array(z.string().regex(slug, 'a corpus is a slug, such as ramayana')).min(1).optional(),
    /** The tellings that name or tell of this entity, each with the edition and place. Required for a corpus entity. */
    attested: z.array(AttestationSchema).min(1).optional(),
    /** The entity's place in its story's own order. See SequenceSchema. */
    sequence: SequenceSchema.optional(),
    /** One day of a battle (events only). See BattleSchema. */
    battle: BattleSchema.optional(),
    /**
     * The dating profile and phase the traditional datings were expanded from (content/dating-profiles.yaml). Never
     * authored: an entity file writes the line `- { profile, phase }` among its datings, and the loader replaces it
     * with the profile's datings and records it here, so the export and its re-import can prove the datings are the
     * profile's.
     */
    datingProfile: z.strictObject({ profile: z.string().regex(slug), phase: z.string().regex(slug) }).optional(),
    /**
     * Former ids of entities merged into this one. Each alias keeps its old URLs working: the build turns it
     * into permanent redirects from /archive/<type>/<slug> and /kaalchakra?id=<id> to this entity.
     */
    aliases: z.array(z.string().regex(ENTITY_ID, 'an alias is a former entity id, such as concept.old-slug')).default([]),
    wikidata: z.string().regex(/^Q\d+$/).nullable().optional(),
    image: ImageSchema.optional(),
    debate: z.string().optional(),
    tags: z.array(z.string()).default([]),
    review: ReviewSchema,
  })
  .superRefine((e, ctx) => {
    if (!e.id.startsWith(`${e.type}.`)) ctx.addIssue({ code: 'custom', message: `id ${e.id} must start with "${e.type}."` });
    if (e.type === 'cosmology' && e.datings.some((d) => !isTraditional(d.method))) {
      ctx.addIssue({ code: 'custom', message: 'cosmology entities may only carry traditional datings' });
    }
    // A dating places the entity itself. For a figure or event known only from tradition, the date of the texts
    // that tell of it is evidence about those texts: it belongs on the text entity or in a claim, or the marker
    // reads as a scholarly date for the figure.
    e.datings.forEach((d, i) => {
      if (e.type !== 'text' && !isTraditional(d.method) && TEXT_DATE.test(`${d.label ?? ''} ${d.note ?? ''}`)) {
        ctx.addIssue({ code: 'custom', path: ['datings', i], message: `this ${d.method} dating dates a text, not ${e.id}; record the attestation as a claim or on the text entity` });
      }
    });
    for (const { event, span, leading } of eventDatings(e.datings)) {
      const what = `the grade ${event.grade} ${event.method} dating ${formatRange(event.range)}`;
      const longer = `the grade ${span.grade} dating ${formatRange(span.range)} is at least ${EVENT_SPAN_RATIO} times longer`;
      ctx.addIssue({
        code: 'custom',
        path: ['datings', e.datings.indexOf(event)],
        message: leading
          ? `${what} would stand for ${e.id}, but ${longer}; record that event as a claim and keep the span as the dating, or give a primaryReason when the shorter dating dates the entity itself`
          : `${what} reads as a single event in the history of ${e.id}: ${longer}; record that event as a claim, or give a primaryReason when the shorter dating dates the entity itself`,
      });
    }
    if (e.aliases.includes(e.id)) ctx.addIssue({ code: 'custom', path: ['aliases'], message: `alias ${e.id} is the entity's own id` });
    const seen = new Set<string>();
    for (const a of e.aliases) {
      if (seen.has(a)) ctx.addIssue({ code: 'custom', path: ['aliases'], message: `alias ${a} is listed twice` });
      seen.add(a);
    }
    for (const c of (e.corpus ?? []).filter((x, i, all) => all.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: ['corpus'], message: `corpus ${c} is listed twice` });
    if (e.corpus && !e.attested) {
      ctx.addIssue({ code: 'custom', path: ['attested'], message: `${e.id} belongs to the ${e.corpus.join(', ')} corpus, so it must say where it is attested: attested [{ telling, source, locator }]` });
    }
    if (e.bonds && e.type !== 'person') ctx.addIssue({ code: 'custom', path: ['bonds'], message: `bonds join persons, and ${e.id} is a ${e.type}; use relations for structural links` });
    if (e.origin && e.type !== 'person') ctx.addIssue({ code: 'custom', path: ['origin'], message: `origin says how a person comes into the world, and ${e.id} is a ${e.type}` });
    if (e.battle && e.type !== 'event') ctx.addIssue({ code: 'custom', path: ['battle'], message: `a battle block belongs on the event that is that day, and ${e.id} is a ${e.type}` });
    if (e.sequence && !e.corpus?.includes(e.sequence.corpus)) ctx.addIssue({ code: 'custom', path: ['sequence', 'corpus'], message: `sequence is in corpus ${e.sequence.corpus}, which is not among the entity's corpus values` });
    const pinned = [e.names.en, e.names.iast, ...(e.names.alternates ?? [])];
    for (const name of e.names.shared ?? []) {
      if (pinned.includes(name)) ctx.addIssue({ code: 'custom', path: ['names', 'shared'], message: `"${name}" is both a shared name and a name of this entity alone; a shared name never pins the entity, so list it once` });
    }
  });
export type Entity = z.infer<typeof EntitySchema>;

export const SOURCE_TYPES = [
  'primary-text',
  'translation',
  'inscription',
  'excavation-report',
  'coin-catalogue',
  'manuscript',
  'foreign-account',
  'journal-article',
  'book',
  'book-chapter',
  'reference-work',
  'museum-record',
  'dataset',
  'government-record',
  'web',
] as const;

export const SourceSchema = z
  .strictObject({
    id: z.string().regex(SOURCE_ID),
    type: z.enum(SOURCE_TYPES),
    title: z.string().min(3),
    authors: z.array(z.string().min(2)).default([]),
    editors: z.array(z.string().min(2)).default([]),
    year: z.number().int().optional(),
    publisher: z.string().optional(),
    journal: z.string().optional(),
    volume: z.string().optional(),
    pages: z.string().optional(),
    doi: z
      .string()
      .regex(/^10\.\d{4,9}\/\S+$/, 'bare DOI without https://doi.org/')
      .optional(),
    isbn: z
      .string()
      .regex(/^(97[89])?\d{9}[\dX]$/, 'ISBN-10 or ISBN-13 digits only, no hyphens')
      .optional(),
    oclc: z.string().regex(/^\d+$/).optional(),
    url: z.string().url().optional(),
    corpus: z.string().optional(),
    note: z.string().optional(),
    /**
     * The shape of a locator in this source, such as "kanda.sarga.verse" or "kanda.sarga.verse|App.I.n" (locators.ts).
     * When set, every locator that cites this source must fit it.
     */
    locatorScheme: z.string().min(1).optional(),
    /**
     * The verse counts the locators are checked against: the id of a file locator-shapes/<id>.json of a content root.
     * Several source records of one numbering (a printed edition and its e-text) name the same shape, and a shape
     * file never names a source, so renaming a source never edits a shape. Needs a named locatorScheme.
     */
    locatorShape: z.string().regex(slug, 'a shape id is a slug, such as ramayana-ce').optional(),
    /**
     * Former ids of this source, such as an id that named the wrong author or year. Each keeps its old
     * /sources/<slug> URL working: the build turns it into a permanent redirect to this source. Content must
     * cite the live id; citing an alias is an error.
     */
    aliases: z.array(z.string().regex(SOURCE_ID, 'an alias is a former source id, such as src.author-year-title')).optional(),
  })
  .superRefine((s, ctx) => {
    if (s.locatorScheme) {
      const parsed = parseLocatorScheme(s.locatorScheme);
      if (!parsed.ok) ctx.addIssue({ code: 'custom', path: ['locatorScheme'], message: parsed.message });
      else if (s.locatorShape && !parsed.scheme.named) {
        ctx.addIssue({ code: 'custom', path: ['locatorShape'], message: `a locator shape counts the verses of a named scheme (${NAMED_SCHEME_IDS.join(', ')}); "${s.locatorScheme}" is a pattern, which has no chapters to count` });
      }
    } else if (s.locatorShape) {
      ctx.addIssue({ code: 'custom', path: ['locatorShape'], message: 'a locator shape belongs to a locator scheme: give locatorScheme too' });
    }
    if (s.aliases?.includes(s.id)) ctx.addIssue({ code: 'custom', path: ['aliases'], message: `alias ${s.id} is the source's own id` });
    for (const a of (s.aliases ?? []).filter((x, i, all) => all.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: ['aliases'], message: `alias ${a} is listed twice` });
    if (s.type === 'journal-article' && !s.doi && !s.url) {
      ctx.addIssue({ code: 'custom', message: 'journal articles need a DOI (or a stable URL such as JSTOR for pre-DOI articles)' });
    }
    if ((s.type === 'book' || s.type === 'book-chapter' || s.type === 'translation' || s.type === 'reference-work') && !s.isbn && !s.oclc && !s.url && !s.doi) {
      ctx.addIssue({ code: 'custom', message: 'books need an ISBN, OCLC number, DOI or stable URL (e.g. archive.org)' });
    }
    if (!s.doi && !s.isbn && !s.oclc && !s.url) {
      ctx.addIssue({ code: 'custom', message: 'every source needs a verifiable identifier: doi, isbn, oclc or url' });
    }
    if (s.authors.length === 0 && s.editors.length === 0 && !s.publisher && !s.corpus) {
      ctx.addIssue({ code: 'custom', message: 'a source needs authors, editors, a publisher or a corpus' });
    }
  });
export type Source = z.infer<typeof SourceSchema>;

export const ArticleFrontmatterSchema = z.strictObject({
  title: z.string().min(3),
  summary: z.string().min(20).max(400),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tags: z.array(z.string()).default([]),
  /** The article's own placement in time. */
  datings: z.array(DatingSchema).min(1, 'every article needs a place in time'),
  /** Entities this article is about; each must exist. */
  entities: z.array(z.string().regex(ENTITY_ID)).default([]),
  readingLevel: z.enum(['kids', 'teen', 'adult']).default('adult'),
  review: ReviewSchema,
});
export type ArticleFrontmatter = z.infer<typeof ArticleFrontmatterSchema>;

export const CorrectionSchema = z.strictObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  target: z.string().min(1),
  before: z.string().min(1),
  after: z.string().min(1),
  reason: z.string().min(10),
  sources: z.array(CitationRef).default([]),
});
export type Correction = z.infer<typeof CorrectionSchema>;


/* ---------- Debates (content/debates/<slug>.yaml) ---------- */

export const DEBATE_ID = /^debate\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** An article reference: "<category>/<slug>", for example "history/maurya-empire". */
export const ARTICLE_REF = new RegExp(`^(${CATEGORIES.join('|')})/[a-z0-9]+(?:-[a-z0-9]+)*$`);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const ProponentSchema = z.strictObject({
  /** A named person (or a named tradition such as "Theravada chronicle tradition"). */
  name: z.string().min(3),
  /** One line on who they are, for example "Indologist, editor of the Gottingen symposium volumes". */
  role: z.string().min(3).optional(),
  /** Their own statement of the position, when it is in the bibliography. */
  work: CitationRef.optional(),
});

export const EvidenceSchema = z.strictObject({
  text: z.string().min(20),
  grade: z.enum(GRADES),
  sources: z.array(LocatedCitation).min(1, 'every evidence item needs at least one source with a locator'),
});

export const PositionSchema = z
  .strictObject({
    id: z.string().regex(slug, 'position ids are slugs, e.g. long-chronology'),
    label: z.string().min(3),
    /** Scholarship or Tradition. Tradition positions are grade D, as datings are. */
    lens: z.enum(['scholarship', 'tradition']),
    /** The position at its strongest, in the words a proponent would accept. */
    statement: z.string().min(40).max(1500),
    /** Overall standing of the position's evidence. */
    grade: z.enum(GRADES),
    /** The range this position proposes, when it proposes one; drawn on the debate's timeline. */
    range: YearRangeSchema.optional(),
    proponents: z.array(ProponentSchema).min(1, 'every position needs at least one named proponent'),
    evidence: z.array(EvidenceSchema).min(1, 'every position needs at least one cited evidence item'),
    /** The strongest objections the position has to answer. */
    objections: z.array(z.string().min(10)).default([]),
  })
  .superRefine((p, ctx) => {
    if (p.lens === 'tradition' && p.grade !== 'D') ctx.addIssue({ code: 'custom', message: `tradition position ${p.id} must be grade D` });
    if (p.lens === 'scholarship' && p.grade === 'D') ctx.addIssue({ code: 'custom', message: `grade D is reserved for tradition positions, not ${p.id}` });
  });
export type DebatePosition = z.infer<typeof PositionSchema>;

export const DebateSchema = z
  .strictObject({
    id: z.string().regex(DEBATE_ID, 'debate ids look like debate.<slug>'),
    title: z.string().min(3),
    /**
     * Other names a reader searches the debate by, such as "Ram Setu" for "Ram Setu (Adam's Bridge): geology and
     * tradition". Search pins the debate first when a query is exactly one of them, after any record titled with
     * the query, so add only a name that no entity or article is titled with.
     */
    alternates: z.array(z.string().min(1)).optional(),
    question: z.string().min(10).regex(/\?$/, 'the question ends with a question mark'),
    summary: z.string().min(20).max(1200),
    /**
     * Owner rule: no debate page is published without owner approval. Unpublished debates are validated
     * but excluded from the static build, the sitemap, search and every link.
     */
    published: z.boolean().default(false),
    approval: z.strictObject({ by: z.string().min(2), date: z.string().regex(ISO_DATE), note: z.string().optional() }).optional(),
    /** Evidence every position accepts, shown before the positions. */
    commonGround: z.array(EvidenceSchema).default([]),
    positions: z.array(PositionSchema).min(2, 'a debate needs at least two positions'),
    whatWouldChangeThis: z.array(z.string().min(20)).min(1, 'say what evidence would change the picture'),
    relatedEntities: z.array(z.string().regex(ENTITY_ID)).min(1, 'a debate is placed in time through at least one related entity'),
    relatedArticles: z.array(z.string().regex(ARTICLE_REF, 'article references look like history/maurya-empire')).default([]),
    tags: z.array(z.string()).default([]),
    review: ReviewSchema,
  })
  .superRefine((d, ctx) => {
    if (d.published && !d.approval) ctx.addIssue({ code: 'custom', path: ['approval'], message: 'published debates need owner approval: add approval { by, date }' });
    const ids = d.positions.map((p) => p.id);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: ['positions'], message: `duplicate position id ${id}` });
  });
export type Debate = z.infer<typeof DebateSchema>;

/* ---------- Learning paths and quizzes (content/learning/<slug>.yaml) ---------- */

export const LEARNING_ID = /^learn\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const LearningStepSchema = z
  .strictObject({
    entity: z.string().regex(ENTITY_ID).optional(),
    article: z.string().regex(ARTICLE_REF, 'article references look like history/maurya-empire').optional(),
    /** Heading for the step; defaults to the entity name or article title. */
    title: z.string().min(3).optional(),
    /** What to look for in this step, written at the path's reading level. */
    note: z.string().min(20).max(600),
  })
  .superRefine((s, ctx) => {
    if (Boolean(s.entity) === Boolean(s.article)) ctx.addIssue({ code: 'custom', message: 'a step references exactly one of entity or article' });
  });
export type LearningStep = z.infer<typeof LearningStepSchema>;

const TRICK_CHOICE = /^(all|none|both|neither) of (the )?(above|these|them)\.?$/i;

export const QuizChoiceSchema = z.strictObject({
  text: z.string().min(1),
  correct: z.boolean().default(false),
  /** Why this choice is right, or why it is wrong. Every choice is explained. */
  explanation: z.string().min(10),
});

export const QuizQuestionSchema = z
  .strictObject({
    id: z.string().regex(slug, 'question ids are slugs, e.g. q1 or edict-xiii'),
    question: z.string().min(10),
    choices: z.array(QuizChoiceSchema).min(2).max(5),
    /** Sources that support the correct answer. */
    sources: z.array(CitationRef).min(1, 'every correct answer must be supported by a cited source'),
  })
  .superRefine((q, ctx) => {
    const correct = q.choices.filter((c) => c.correct).length;
    if (correct !== 1) ctx.addIssue({ code: 'custom', path: ['choices'], message: `exactly one choice is correct (found ${correct})` });
    const texts = q.choices.map((c) => c.text.trim().toLowerCase());
    if (new Set(texts).size !== texts.length) ctx.addIssue({ code: 'custom', path: ['choices'], message: 'choices must be distinct' });
    for (const c of q.choices) {
      if (TRICK_CHOICE.test(c.text.trim())) ctx.addIssue({ code: 'custom', path: ['choices'], message: `no trick questions: "${c.text}" is not allowed` });
    }
    if (/\b(NOT|EXCEPT|NEVER)\b/.test(q.question)) ctx.addIssue({ code: 'custom', path: ['question'], message: 'no trick questions: ask what is true, not which option is NOT' });
  });
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;

export const LearningPathSchema = z
  .strictObject({
    id: z.string().regex(LEARNING_ID, 'learning path ids look like learn.<slug>'),
    title: z.string().min(3),
    level: z.enum(READING_LEVELS),
    /** Who the path is for, in a phrase: "Ages 13 to 17, in class or at home". */
    audience: z.string().min(3),
    summary: z.string().min(20).max(600),
    /** Where the path sits on the Kaalchakra when its steps span more than its subject (for example a modern decipherment of an ancient script). */
    focus: YearRangeSchema.optional(),
    goals: z.array(z.string().min(10)).min(1, 'say what the learner will be able to do'),
    steps: z.array(LearningStepSchema).min(2, 'a path has at least two steps'),
    quiz: z.array(QuizQuestionSchema).default([]),
    tags: z.array(z.string()).default([]),
    review: ReviewSchema,
  })
  .superRefine((p, ctx) => {
    const refs = p.steps.map((s) => s.entity ?? s.article);
    for (const r of refs.filter((x, i) => refs.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: ['steps'], message: `step ${r} appears twice` });
    const ids = p.quiz.map((q) => q.id);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: ['quiz'], message: `duplicate question id ${id}` });
    // Choices are shown in the order written, so a quiz whose answer always sits in one slot gives itself away.
    const slots = new Set(p.quiz.map((q) => q.choices.findIndex((c) => c.correct)));
    if (p.quiz.length >= 3 && slots.size === 1) {
      ctx.addIssue({ code: 'custom', path: ['quiz'], message: `every correct answer is choice ${[...slots][0] + 1}; vary where the correct answer sits` });
    }
  });
export type LearningPath = z.infer<typeof LearningPathSchema>;

/* ---------- Tellings (content/tellings.yaml) ---------- */

/**
 * A telling: one named version of a story, such as the critical edition of the Valmiki Ramayana or Kamban's
 * Iramavataram. Bonds, attestations and lineages name the telling they report, so no telling is ever shown as a
 * departure from another. A row is added only when one of its editions is a registered source.
 */
export const TellingSchema = z.strictObject({
  id: z.string().regex(slug, 'telling ids are slugs, such as valmiki-ce'),
  label: z.string().min(3),
  /** The text entity this is a telling of or in, when the archive has one. */
  text: z.string().regex(ENTITY_ID).optional(),
  family: z.enum(TELLING_FAMILIES),
  /** The corpus the telling belongs to (content/corpora.yaml). A telling that serves several corpora (a Purana, the Vedic texts) has none. */
  corpus: z.string().regex(slug, 'a corpus is a slug, such as ramayana').optional(),
  editions: z.array(z.string().regex(SOURCE_ID, 'an edition is a source id, such as src.author-year-short-title')).min(1, 'a telling names at least one registered edition'),
  /**
   * The telling a page shows first. One telling of each corpus carries it, and one telling without a corpus may: the
   * registry's own default, listed first (load.ts).
   */
  default: z.literal(true, { message: 'default is true on exactly one telling, and absent on the others' }).optional(),
});
export type Telling = z.infer<typeof TellingSchema>;

/* ---------- Lineages (content/lineages/<slug>.yaml) ---------- */

export const LINEAGE_ID = /^lineage\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const HOUSE_ID = /^house\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

const NodeKey = z.string().regex(slug, 'node keys are slugs, such as kakutstha');
const NodeName = z.strictObject({ en: z.string().min(1), iast: z.string().optional(), native: z.string().optional() });

/** A member's mother or begetter, as the passage names them: an entity, a name-only member of the same lineage, or a bare name. */
export const MotherRefSchema = z.union([z.strictObject({ entity: PersonRef }), z.strictObject({ node: NodeKey }), z.strictObject({ name: NodeName })]);
export type MotherRef = z.infer<typeof MotherRefSchema>;

const LineageMemberBase = {
  /** How the member follows the member it descends from. Required on every member of a recitation after the first. */
  link: z.enum(LINEAGE_LINKS).optional(),
  /** The key (entity id or node key) of the member this one follows, when it is not the member listed just before it. This is how a recitation branches. */
  parent: z.union([z.string().regex(ENTITY_ID), NodeKey]).optional(),
  /** The mother the passage names for this member. A lineage never creates a bond: for two entities the child-of bond must exist. */
  mother: MotherRefSchema.optional(),
  /**
   * The begetter the passage names for this member, when he is not the member it follows: a son raised up by a seer
   * within a royal line follows the king and has the seer as begetter. For two entities the child-of bond, of
   * parentage begetter or divine, must exist.
   */
  begetter: MotherRefSchema.optional(),
  /** Where in the lineage's source this member is named, when it is not the lineage's own locator. */
  locator: z.string().min(1).optional(),
  /**
   * The key the same figure has in another recitation of the house: on a name-only member, the id of the entity
   * another recitation names, or the node key of another spelling; on an entity member, a node key only.
   */
  alignKey: z.union([z.string().regex(ENTITY_ID), NodeKey], { message: 'an alignKey is an entity id or a node key' }).optional(),
};

/**
 * One name in a recited lineage: an entity of the archive, or a name-only node for a figure the texts only list.
 * A node has no page; its key is shared by every recitation of the house that names the same figure, which is how
 * recitations are aligned (lineages.ts).
 */
export const LineageMemberSchema = z.union([
  z.strictObject({ entity: z.string().regex(ENTITY_ID), ...LineageMemberBase }),
  z.strictObject({ node: NodeKey, name: NodeName, ...LineageMemberBase }),
]);
export type LineageMember = z.infer<typeof LineageMemberSchema>;

/** The key a member is aligned by: its entity id, or its node key. An entity id has a dot and a node key has none, so the two never collide. */
export function lineageMemberKey(m: LineageMember): string {
  return 'entity' in m ? m.entity : m.node;
}

/**
 * One passage's account of a house, in one telling.
 *
 * - A recitation (the default `kind`) is a line of descent or succession: the first member is its root, and every
 *   later member follows the member before it, or the member its `parent` names.
 * - A catalogue is a list of names the passage gives together (the hundred sons of one father). Its `sharedBonds`
 *   give every member the same bonds.
 *
 * Two recitations of one house are two records, even when they disagree: the comparison shows both.
 */
export const LineageSchema = z
  .strictObject({
    id: z.string().regex(LINEAGE_ID, 'lineage ids look like lineage.<slug>'),
    /** Absent for a recitation. */
    kind: z.enum(LINEAGE_KINDS).optional(),
    /** The house: a row of content/houses.yaml (house.<slug>). An entity id, such as a polity, is still accepted. */
    house: z.union([z.string().regex(HOUSE_ID), z.string().regex(ENTITY_ID)], { message: 'a house is a row of content/houses.yaml, such as house.<slug>' }),
    telling: TellingRef,
    /** Who recites the line, to whom and on what occasion. */
    context: z.string().min(10),
    source: LocatedCitation,
    /** Catalogues only: the bonds every member has. */
    sharedBonds: z.array(SharedBondSchema).min(1).optional(),
    /** In the order recited, eldest first. Every member of a recitation after the first says how it follows. */
    members: z.array(LineageMemberSchema).min(1, 'a lineage has at least two members'),
    review: ReviewSchema,
  })
  .superRefine((l, ctx) => {
    const catalogue = l.kind === 'catalogue';
    if (!catalogue && l.members.length < 2) ctx.addIssue({ code: 'custom', path: ['members'], message: 'a lineage has at least two members' });
    if (!catalogue && l.sharedBonds) ctx.addIssue({ code: 'custom', path: ['sharedBonds'], message: 'sharedBonds belong to a catalogue; in a recitation each member says how it follows' });
    const seen = new Set<string>();
    /** Alignment key (alignKey, else the member's own key) -> the member that first took it. */
    const aligns = new Map<string, string>();
    l.members.forEach((m, i) => {
      const key = lineageMemberKey(m);
      if (catalogue) {
        if (m.link || m.parent) ctx.addIssue({ code: 'custom', path: ['members', i], message: `a catalogue lists names side by side: link and parent belong to a recitation, not to ${key}` });
      } else {
        if (i === 0 && m.link) ctx.addIssue({ code: 'custom', path: ['members', 0, 'link'], message: 'the first member follows nobody, so it has no link' });
        if (i === 0 && m.parent) ctx.addIssue({ code: 'custom', path: ['members', 0, 'parent'], message: 'the first member follows nobody, so it has no parent' });
        if (i > 0 && !m.link) ctx.addIssue({ code: 'custom', path: ['members', i, 'link'], message: `member ${key} must say how it follows the member before it: link ${LINEAGE_LINKS.join(', ')}` });
        // A parent is always an earlier member, so a recitation is a tree by construction and cannot loop.
        if (i > 0 && m.parent !== undefined && !seen.has(m.parent)) {
          ctx.addIssue({ code: 'custom', path: ['members', i, 'parent'], message: m.parent === key ? `member ${key} is not its own parent` : `parent ${m.parent} is not a member listed before ${key}` });
        }
      }
      const twice = seen.has(key);
      if (twice) ctx.addIssue({ code: 'custom', path: ['members', i], message: `${'entity' in m ? 'entity' : 'node'} ${key} appears twice; a lineage names each figure once` });
      seen.add(key);
      const align = m.alignKey ?? key;
      const holder = aligns.get(align);
      if (holder === undefined) aligns.set(align, key);
      else if (!twice) ctx.addIssue({ code: 'custom', path: ['members', i, ...(m.alignKey ? ['alignKey'] : [])], message: `member ${key} aligns as ${align}, as member ${holder} does; two members of one lineage never share an alignment row` });
      if ('entity' in m && m.alignKey !== undefined && ENTITY_ID.test(m.alignKey)) ctx.addIssue({ code: 'custom', path: ['members', i, 'alignKey'], message: `entity ${key} aligns by its own id; an alignKey on an entity member is a node key` });
      if (m.mother && 'node' in m.mother && m.mother.node === key) ctx.addIssue({ code: 'custom', path: ['members', i, 'mother'], message: `member ${key} is not its own mother` });
      if (m.begetter && 'node' in m.begetter && m.begetter.node === key) ctx.addIssue({ code: 'custom', path: ['members', i, 'begetter'], message: `member ${key} is not its own begetter` });
      if (m.begetter && catalogue) ctx.addIssue({ code: 'custom', path: ['members', i, 'begetter'], message: `a begetter stands beside the member a recitation member follows; ${key} is in a catalogue, whose members share their bonds` });
    });
    l.members.forEach((m, i) => {
      if (m.mother && 'node' in m.mother && !seen.has(m.mother.node)) ctx.addIssue({ code: 'custom', path: ['members', i, 'mother'], message: `mother names node ${m.mother.node}, which is not a member of this lineage; give her name instead` });
      if (m.begetter && 'node' in m.begetter && !seen.has(m.begetter.node)) ctx.addIssue({ code: 'custom', path: ['members', i, 'begetter'], message: `begetter names node ${m.begetter.node}, which is not a member of this lineage; give his name instead` });
    });
  });
export type Lineage = z.infer<typeof LineageSchema>;

/* ---------- Clusters (content/clusters.yaml) ---------- */

/**
 * A wheel cluster: the members of one story corpus that carry only traditional datings, drawn on the Kaalchakra
 * as one mark with a count instead of one mark each (clusters.ts). The rule is fixed: an entity is a member when
 * its `corpus` names the cluster's corpus and none of its datings is scholarly. A scholarly dated entity of the
 * corpus (a text, a festival, a dispute) keeps its own mark.
 */
export const ClusterSchema = z.strictObject({
  id: z.string().regex(slug, 'cluster ids are slugs, such as ramayana'),
  label: z.string().min(3),
  /** One or two sentences for the cluster's panel on the Kaalchakra. */
  summary: z.string().min(20).max(400),
  /** Site path of the page that gathers the corpus, such as /ramayana. */
  hub: z.string().regex(/^\/[a-z0-9]+(?:[/-][a-z0-9]+)*$/, 'a hub is a site path, such as /ramayana'),
  corpus: z.string().regex(slug, 'a corpus is a slug, such as ramayana'),
  /** The wheel ring the cluster's mark is drawn on. */
  kind: z.enum(KINDS),
  /** Which members of the corpus the cluster gathers. There is one rule, and it is the default: those with only traditional datings. */
  rule: z.literal('traditional-only').optional(),
});
export type Cluster = z.infer<typeof ClusterSchema>;

/* ---------- Corpora (content/corpora.yaml) ---------- */

/** A story corpus: the body of tellings of one story, such as the Ramayana. An entity's `corpus` names rows of this registry. */
export const CorpusSchema = z.strictObject({
  id: z.string().regex(slug, 'corpus ids are slugs, such as ramayana'),
  label: z.string().min(2),
});
export type Corpus = z.infer<typeof CorpusSchema>;

/* ---------- Houses (content/houses.yaml) ---------- */

/**
 * A house: a line of descent a corpus tells of. A house is not a polity entity. It may point at a historical polity
 * of the same name, with a note that says how the two stand to each other; the polity's record is never rewritten
 * as the story's house. It may name a `root`, the person it begins with: the root and the root's household
 * descendants are of this house whatever house the recitations of an older line put them in (src/lib/epics/houses.ts).
 */
export const HouseSchema = z
  .strictObject({
    id: z.string().regex(HOUSE_ID, 'house ids look like house.<slug>'),
    label: z.string().min(2),
    corpus: z.string().regex(slug, 'a corpus is a slug, such as ramayana'),
    polity: z.string().regex(/^polity\.[a-z0-9]+(?:-[a-z0-9]+)*$/, 'a polity entity id, such as polity.something').optional(),
    polityNote: z.string().min(10).optional(),
    /** The person the house begins with, a person entity of its corpus; no two houses share one. */
    root: z.string().regex(/^person\.[a-z0-9]+(?:-[a-z0-9]+)*$/, 'a root is a person entity id, such as person.something').optional(),
  })
  .superRefine((h, ctx) => {
    if (h.polityNote && !h.polity) ctx.addIssue({ code: 'custom', path: ['polityNote'], message: 'polityNote explains the polity the house points at; give polity too' });
  });
export type House = z.infer<typeof HouseSchema>;

/* ---------- Order of battle (content/mahabharata/order-of-battle.yaml) ---------- */

/** Where the order of battle sits under a content root. One row per war. */
export const ORDER_OF_BATTLE_FILE = 'mahabharata/order-of-battle.yaml';

/** What a leader commands: the whole host, or one of the divisions the telling divides it into. */
export const COMMANDS = ['host', 'division'] as const;
export type Command = (typeof COMMANDS)[number];

const Located = z.array(LocatedCitation).min(1, 'cite where the telling says it: at least one source with a locator');
const Akshauhinis = z.number().int().min(1, 'a count of akshauhinis is a whole number from 1');

/**
 * Whoever a telling names: a person with a record (`person`), or a name only (`name`), as a member of a lineage is.
 * A name-only king has no page; once a record is entered, `person` replaces `name` (order-of-battle.ts warns).
 */
const Named = { person: PersonRef.optional(), name: NodeName.optional() };

function checkNamed(l: { person?: string; name?: unknown }, ctx: z.RefinementCtx) {
  if ((l.person === undefined) === (l.name === undefined)) ctx.addIssue({ code: 'custom', message: 'name either a person (person: person.<slug>) or, for one without a record, a name (name: { en, iast })' });
}

/**
 * One king or warrior on a side, as one telling gives it: that they are there (`sources`), the troops they bring
 * (`akshauhinis`) and what they command (`command`), each statement with its own place. At least one of the three.
 */
export const LeaderSchema = z
  .strictObject({
    ...Named,
    /** The realm or people the telling gives them: a name only, never a link to a historical polity. */
    realm: NodeName.optional(),
    telling: TellingRef,
    sources: Located.optional(),
    /** Only where the telling counts the troops; a host it leaves uncounted has none. */
    akshauhinis: z.strictObject({ count: Akshauhinis, sources: Located }).optional(),
    command: z.strictObject({ of: z.enum(COMMANDS), sources: Located }).optional(),
    note: z.string().min(3).optional(),
  })
  .superRefine((l, ctx) => {
    checkNamed(l, ctx);
    if (!l.sources && !l.akshauhinis && !l.command) ctx.addIssue({ code: 'custom', path: ['sources'], message: 'cite where the telling puts this leader on the side' });
  });
export type Leader = z.infer<typeof LeaderSchema>;

export const BattleSideSchema = z.strictObject({
  /** The slug the `battle` blocks of the war's days use for this side. */
  side: SideId,
  /** The side's name, as the pages show it. */
  name: NodeName,
  /** The telling's own total, one per telling. Never computed: a telling's count of its parts need not add up to it. */
  strength: z.array(z.strictObject({ telling: TellingRef, akshauhinis: Akshauhinis, sources: Located, note: z.string().min(3).optional() })).default([]),
  leaders: z.array(LeaderSchema).min(1, 'a side has at least one leader'),
});
export type BattleSide = z.infer<typeof BattleSideSchema>;

/** Someone a telling says joined neither side. */
export const NeutralSchema = z.strictObject({ ...Named, realm: NodeName.optional(), telling: TellingRef, sources: Located, note: z.string().min(3).optional() }).superRefine(checkNamed);
export type Neutral = z.infer<typeof NeutralSchema>;

/** The order of battle of one war: its sides, how strong each is, who leads and who comes with troops, and who stays out. */
export const OrderOfBattleSchema = z
  .strictObject({
    /** The event that is the war, which its days are `part-of`. */
    war: z.string().regex(/^event\.[a-z0-9]+(?:-[a-z0-9]+)*$/, 'the war is an event id, such as event.something'),
    /** What the telling counts as one akshauhini. */
    unit: z.strictObject({ telling: TellingRef, sources: Located, note: z.string().min(3) }).optional(),
    sides: z.array(BattleSideSchema).min(2, 'a war has at least two sides'),
    apart: z.array(NeutralSchema).default([]),
  })
  .superRefine((o, ctx) => {
    const sides = new Set<string>();
    const key = (l: { person?: string; name?: { en: string }; telling: string }) => `${l.person ?? l.name?.en} ${l.telling}`;
    o.sides.forEach((s, i) => {
      if (sides.has(s.side)) ctx.addIssue({ code: 'custom', path: ['sides', i, 'side'], message: `side ${s.side} is listed twice` });
      sides.add(s.side);
      const totals = new Set<string>();
      s.strength.forEach((t, j) => {
        if (totals.has(t.telling)) ctx.addIssue({ code: 'custom', path: ['sides', i, 'strength', j], message: `${s.side} has two totals in telling ${t.telling}; a telling gives one, and a second goes in its note` });
        totals.add(t.telling);
      });
      const leaders = new Set<string>();
      s.leaders.forEach((l, j) => {
        if (leaders.has(key(l))) ctx.addIssue({ code: 'custom', path: ['sides', i, 'leaders', j], message: `${l.person ?? l.name?.en} is listed twice on side ${s.side} in telling ${l.telling}; put what the telling says of one leader in one row` });
        leaders.add(key(l));
      });
    });
    const apart = new Set<string>();
    o.apart.forEach((l, i) => {
      if (apart.has(key(l))) ctx.addIssue({ code: 'custom', path: ['apart', i], message: `${l.person ?? l.name?.en} is listed twice in telling ${l.telling}` });
      apart.add(key(l));
      if (o.sides.some((s) => s.leaders.some((x) => key(x) === key(l)))) ctx.addIssue({ code: 'custom', path: ['apart', i], message: `${l.person ?? l.name?.en} is on a side in telling ${l.telling}, so that telling does not set them apart` });
    });
  });
export type OrderOfBattle = z.infer<typeof OrderOfBattleSchema>;

/* ---------- Dating profiles (content/dating-profiles.yaml) ---------- */

const WholeYear = z.preprocess(parseYear, z.number({ message: 'year must be a number or a string like "3138 BCE"' }).int());

/** One traditional reckoning of a profile's anchor event: a method, the year it gives and the sources that state it. */
export const ReckoningSchema = z.strictObject({
  id: z.string().regex(slug),
  method: z.enum(TRADITIONAL_METHODS),
  /** The year this reckoning gives the anchor event. */
  year: WholeYear,
  label: z.string().min(3),
  sources: z.array(CitationRef).min(1, 'every reckoning needs at least one source'),
  note: z.string().min(1).optional(),
});
export type Reckoning = z.infer<typeof ReckoningSchema>;

/** A window of years relative to the anchor event: `from` and `to` are whole years, negative before it. */
export const PhaseSchema = z
  .strictObject({
    id: z.string().regex(slug),
    label: z.string().min(3),
    from: z.number().int(),
    to: z.number().int(),
    precision: z.enum(PRECISIONS).default('year'),
    circa: z.boolean().default(false),
    /** The phase that is the anchor event itself. Its datings carry each reckoning's label unchanged. */
    anchor: z.literal(true).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.from > p.to) ctx.addIssue({ code: 'custom', message: `from (${p.from}) is after to (${p.to})` });
    if (p.anchor && (p.from !== 0 || p.to !== 0)) ctx.addIssue({ code: 'custom', path: ['anchor'], message: 'the anchor phase is the anchor event itself: from 0, to 0' });
  });
export type Phase = z.infer<typeof PhaseSchema>;

/**
 * A dating profile gives the entities of a corpus their traditional datings from one place. It holds the
 * traditional reckonings of one anchor event (a war, a coronation) and phases placed relative to that event. An
 * entity writes `- { profile, phase }` among its datings and receives one dating per reckoning, so the reckonings,
 * their sources and their wording cannot drift from one entity to the next.
 */
export const DatingProfileSchema = z
  .strictObject({
    id: z.string().regex(slug, 'dating profile ids are slugs, such as mbh-war'),
    label: z.string().min(3),
    corpus: z.string().regex(slug, 'a corpus is a slug, such as ramayana'),
    /** The event the reckonings date and the phases count from, in a few words. */
    anchor: z.string().min(3),
    reckonings: z.array(ReckoningSchema).min(1, 'a dating profile has at least one reckoning'),
    phases: z.array(PhaseSchema).min(1, 'a dating profile has at least one phase'),
  })
  .superRefine((p, ctx) => {
    for (const list of ['reckonings', 'phases'] as const) {
      const ids = p[list].map((x) => x.id);
      for (const dup of ids.filter((x, i) => ids.indexOf(x) !== i)) ctx.addIssue({ code: 'custom', path: [list], message: `duplicate id ${dup}` });
    }
    if (p.phases.filter((x) => x.anchor).length > 1) ctx.addIssue({ code: 'custom', path: ['phases'], message: 'one phase at most is the anchor' });
    // Every dating the profile can produce is checked here, at the profile, so an entity never receives a bad one.
    for (const phase of p.phases) {
      for (const raw of expandDatingProfile(p, phase.id) ?? []) {
        const parsed = DatingSchema.safeParse(raw);
        if (!parsed.success) {
          for (const issue of parsed.error.issues) ctx.addIssue({ code: 'custom', path: ['phases'], message: `phase ${phase.id}: ${issue.path.join('.')}: ${issue.message}` });
        }
      }
    }
  });
export type DatingProfile = z.infer<typeof DatingProfileSchema>;

/** A dating line of an entity file that asks for a profile's datings: `- { profile: mbh-war, phase: war }`. */
export const DatingProfileLineSchema = z.strictObject({
  profile: z.string().regex(slug, 'a dating profile id is a slug, such as mbh-war'),
  phase: z.string().regex(slug, 'a phase id is a slug, such as war'),
});
export type DatingProfileLine = z.infer<typeof DatingProfileLineSchema>;

/** True for a raw dating line that names a profile instead of stating a dating. */
export function isProfileLine(raw: unknown): boolean {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && 'profile' in raw;
}

/**
 * The datings one phase of a profile stands for: one per reckoning, in the profile's order, each grade D with the
 * reckoning's method, sources and note. Years are astronomical year numbers. Undefined when the profile has no
 * such phase.
 */
export function expandDatingProfile(profile: Pick<DatingProfile, 'reckonings' | 'phases'>, phaseId: string): Dating[] | undefined {
  const phase = profile.phases.find((p) => p.id === phaseId);
  if (!phase) return undefined;
  return profile.reckonings.map((r) => ({
    method: r.method,
    range: { earliest: r.year + phase.from, latest: r.year + phase.to, precision: phase.precision, circa: phase.circa },
    grade: 'D' as const,
    label: phase.anchor ? r.label : `${phase.label} (${r.label})`,
    sources: r.sources,
    ...(r.note ? { note: r.note } : {}),
  }));
}

/* ---------- Locator shapes (content/locator-shapes/<id>.json) ---------- */

const BOOK_KEY = '(?:[1-9]\\d*|[A-Z]{2,4})';
const Count = z.number().int().positive();

/**
 * The shape of one edition, counted from its e-text (locators.ts): a finding aid for the locator check, never a
 * source. `stars` and `appendices` are optional: an e-text without star passages or appendices lists none, and a
 * citation of one is then checked by pattern only.
 */
export const LocatorShapeSchema: z.ZodType<LocatorShape> = z.strictObject({
  /** The shape's id, which source records name in `locatorShape`; the file is named after it. Usually the edition, such as ramayana-ce. */
  id: z.string().regex(slug, 'a shape id is a slug, such as ramayana-ce'),
  /** The named scheme the keys are written in; it must be the `locatorScheme` of every source that names the shape. */
  scheme: z.enum(NAMED_SCHEME_IDS),
  /** Where the counts come from: the e-text, its version or download date, and how they were counted. */
  basis: z.string().min(10),
  chapters: z.record(z.string().regex(new RegExp(`^${BOOK_KEY}\\.[1-9]\\d*$`), 'chapter keys look like "1.57" or "HV.23"'), Count),
  stars: z.record(z.string().regex(new RegExp(`^${BOOK_KEY}$`), 'star keys are a book, such as "1" or "HV"'), Count).optional(),
  appendices: z.record(z.string().regex(new RegExp(`^${BOOK_KEY}\\.(?:I|II)\\.[1-9]\\d*[A-Z]?$`), 'appendix keys look like "1.I.63", "4.I.4D" or "HV.I.29"'), Count).optional(),
});

export { slug as SLUG };
