/**
 * Bonds: the integrity checks of the authored `bonds` and the kinship the build derives from them.
 *
 * A bond is authored once, on one record, and says what one telling states: "<this entity> child-of <target>, as
 * its father, by birth, in valmiki-ce at 1.17.6". Nothing else is authored. Parents, children, spouses, siblings
 * (full, half, through the legal father, by adoption), co-spouses, in-laws, cousins and the way up to the root of a recited line are
 * all derived here, per telling, so two tellings that disagree are both shown and neither overrides the other.
 *
 * Two lines of parentage run side by side. The birth line says whom a child comes from (birth, begetter, divine,
 * ritual, boon, emanation); the legal line says whose child it is in law (birth, legal). They coincide in the
 * ordinary case, `birth`, and part where a telling says so: a son begotten for a husband by another is child-of the
 * husband `legal` and of the begetter `begetter` or `divine`.
 *
 * A bond a character asserts (`speaker`) is that character's statement. It is returned on its own (`asserted`) and
 * enters no derived kinship and no parent count. So is a bond the telling denies, leaves conditional or only
 * foretells (`status`), returned as `qualified`. A bond the telling itself contests is derived from, and flagged.
 *
 * Pure functions with type-only imports of the schema: the Cloudflare Worker derives the same kinship from the open
 * data export (src/lib/mcp/archive.ts).
 */

import {
  BIRTH_LINE, BOND_KINDS, HOUSEHOLD_PARENTAGES, LEGAL_LINE, MUTUAL_BONDS, SYMMETRIC_BONDS, holdsInTelling,
  type BondKind, type BondRole, type BondStatus, type KinRelation, type KinTerm, type LineageLink, type Parentage, type Portion,
} from './labels';
import type { LineageLike, LineageMemberLike, LineageName, MotherRefLike } from './lineages';

export interface BondCitation {
  id: string;
  locator: string;
}

/** A bond as authored (BondSchema), in the shape both the content graph and the open data export carry. */
export interface AuthoredBond {
  bond: BondKind;
  target: string;
  role?: BondRole;
  parentage?: Parentage;
  /** kin-of only: what the target is to the author of the bond. */
  relation?: KinRelation;
  /** incarnation-of only: a full or a partial portion. */
  portion?: Portion;
  /** child-of only: the bond is read from a patronymic form. */
  patronymic?: true;
  /** How the telling holds the bond, when it is not simply stated. */
  status?: BondStatus;
  telling: string;
  sources: readonly BondCitation[];
  /** The character who asserts the bond, when the narrator does not. */
  speaker?: string;
  /** slain-by only: the event in which it happens. */
  event?: string;
  /** spouse-of only: how the marriage is made. */
  marriage?: string;
  note?: string;
}

export interface BondHolder {
  id: string;
  bonds?: readonly AuthoredBond[];
  /** How the figure comes into the world, when a telling says it is not by an ordinary birth. */
  origin?: { mode: string; telling: string };
}

const onBirthLine = (p: Parentage | undefined) => p !== undefined && BIRTH_LINE.includes(p);
const onLegalLine = (p: Parentage | undefined) => p !== undefined && LEGAL_LINE.includes(p);
const inHousehold = (p: Parentage | undefined) => p !== undefined && HOUSEHOLD_PARENTAGES.includes(p);

/** The reference of a name-only member of a lineage: its lineage id, "#" and its node key. Never a valid entity id. */
export function nodeRef(lineageId: string, key: string): string {
  return `${lineageId}#${key}`;
}

/** The lineage and node key of a node reference, or null for anything else (an entity id). */
export function parseNodeRef(ref: string): { lineage: string; node: string } | null {
  const at = ref.indexOf('#');
  return at < 0 ? null : { lineage: ref.slice(0, at), node: ref.slice(at + 1) };
}

/* ---------- Checks ---------- */

type CheckedEntity = BondHolder & { type: string; relations: readonly { kind: string; target: string }[]; corpus?: readonly string[] };

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The strongly connected components of a directed graph that hold more than one node, each as one closed walk
 * through it starting at its smallest id, so a cycle is reported once and reads the same on every run.
 */
export function cycles(edges: ReadonlyMap<string, readonly string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let next = 0;
  // Tarjan's algorithm with an explicit stack: a recited line of descent can be hundreds of generations deep.
  for (const root of [...edges.keys()].sort(compare)) {
    if (index.has(root)) continue;
    const work: { node: string; child: number }[] = [{ node: root, child: 0 }];
    while (work.length) {
      const frame = work[work.length - 1];
      const { node } = frame;
      if (frame.child === 0) {
        index.set(node, next);
        low.set(node, next);
        next++;
        stack.push(node);
        onStack.add(node);
      }
      const targets = edges.get(node) ?? [];
      if (frame.child < targets.length) {
        const target = targets[frame.child++];
        if (!index.has(target)) work.push({ node: target, child: 0 });
        else if (onStack.has(target)) low.set(node, Math.min(low.get(node)!, index.get(target)!));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.node, Math.min(low.get(parent.node)!, low.get(node)!));
      if (low.get(node) === index.get(node)) {
        const component: string[] = [];
        let member: string;
        do {
          member = stack.pop()!;
          onStack.delete(member);
          component.push(member);
        } while (member !== node);
        if (component.length > 1) components.push(component);
      }
    }
  }
  return components
    .map((component) => {
      const inside = new Set(component);
      const start = [...component].sort(compare)[0];
      // Breadth-first from the start back to itself, inside the component: the shortest closed walk.
      const from = new Map<string, string>();
      const queue = [start];
      while (queue.length) {
        const node = queue.shift()!;
        for (const target of [...(edges.get(node) ?? [])].sort(compare)) {
          if (!inside.has(target)) continue;
          if (target === start) {
            const walk = [node];
            while (walk[0] !== start) walk.unshift(from.get(walk[0])!);
            return [...walk, start];
          }
          if (!from.has(target)) {
            from.set(target, node);
            queue.push(target);
          }
        }
      }
      return [start, start];
    })
    .sort((a, b) => compare(a[0], b[0]));
}

export interface BondProblem {
  id: string;
  message: string;
  /** Advisory: reported, and never fails the build. A text may contradict itself, and the archive records both places. */
  warning?: true;
}

/**
 * Every rule a set of bonds must keep beyond the shape of one bond (BondSchema) and its citations (checked with
 * every other citation in load.ts). Each problem is filed against the entity that carries the offending bond.
 *
 * A text can contradict itself within one telling (one figure is another's elder brother in one verse and his son
 * in the next chapter). Both statements are recorded, each with its own locator, so a contradiction between bonds
 * cited to different places is a warning, and only one cited to the same place is an error.
 */
export function checkBonds(all: Iterable<CheckedEntity>, tellings: ReadonlySet<string>): BondProblem[] {
  const entities = new Map([...all].map((e) => [e.id, e]));
  const problems: BondProblem[] = [];
  /** "<from> <bond> <role or relation> <target> <telling>": the exact statements already seen. */
  const stated = new Set<string>();
  const places = (b: AuthoredBond) => b.sources.map((s) => `${s.id} ${s.locator}`);
  /** "<from> <bond> <target>" -> the tellings it is authored in. */
  const authored = new Map<string, Set<string>>();
  const key = (from: string, bond: BondKind, target: string) => `${from} ${bond} ${target}`;

  /** "<from> <bond> <target>" of the narrator's bonds only: a character's assertion is nobody's reverse authoring. */
  const narrated = new Set<string>();

  for (const e of entities.values()) {
    /** "<telling> <role>" -> the narrator's child-of bonds of that slot, in the order authored. */
    const slots = new Map<string, AuthoredBond[]>();
    for (const b of e.bonds ?? []) {
      const where = `bond ${b.bond} -> ${b.target} (${b.telling}${b.relation ? `, ${b.relation}` : ''})`;
      if (b.target === e.id) {
        problems.push({ id: e.id, message: `${where} points at the entity itself` });
        continue;
      }
      const target = entities.get(b.target);
      if (!target) problems.push({ id: e.id, message: `${where}: unknown entity ${b.target}` });
      else if (target.type !== 'person') problems.push({ id: e.id, message: `${where}: ${b.target} is a ${target.type}; a bond joins two persons (a deity is a person tagged deity)` });
      if (!tellings.has(b.telling)) problems.push({ id: e.id, message: `${where}: unknown telling ${b.telling}; tellings are registered in content/tellings.yaml` });
      if (b.speaker !== undefined) {
        const speaker = entities.get(b.speaker);
        if (!speaker) problems.push({ id: e.id, message: `${where}: unknown speaker ${b.speaker}` });
        else if (speaker.type !== 'person') problems.push({ id: e.id, message: `${where}: speaker ${b.speaker} is a ${speaker.type}; a bond is asserted by a person` });
      }
      if (b.event !== undefined) {
        const event = entities.get(b.event);
        if (!event) problems.push({ id: e.id, message: `${where}: unknown event ${b.event}` });
        else if (event.type !== 'event') problems.push({ id: e.id, message: `${where}: event ${b.event} is a ${event.type}; a slaying happens in an event` });
      }

      const k = key(e.id, b.bond, b.target);
      if (b.speaker === undefined && holdsInTelling(b.status)) narrated.add(k);
      const seen = authored.get(k) ?? new Set<string>();
      seen.add(b.telling);
      authored.set(k, seen);
      // The same statement twice is a duplicate. A different role, parentage, relation, speaker or status to the same person is another statement.
      const statement = `${k} ${b.role ?? b.relation ?? ''}${b.parentage ? ` ${b.parentage}` : ''} ${b.telling}${b.speaker ? ` ${b.speaker}` : ''}${b.status && b.status !== 'stated' ? ` ${b.status}` : ''}`;
      if (stated.has(statement)) problems.push({ id: e.id, message: `${where} is listed twice; one bond per target, kind, role or relation, and telling (give one bond several sources instead)` });
      stated.add(statement);

      // Only what the narrator simply states is counted: rival accounts the telling itself contests may name two
      // fathers, and a parent named in an unstated sense may be one already named in another.
      if (b.bond === 'child-of' && b.parentage && b.parentage !== 'unstated' && b.role && b.speaker === undefined && (b.status ?? 'stated') === 'stated') {
        const slot = `${b.telling} ${b.role}`;
        slots.set(slot, [...(slots.get(slot) ?? []), b]);
      }
    }

    // Parent counts, per telling and role.
    for (const [slot, bonds] of slots) {
      const [telling, role] = slot.split(' ');
      // A child born as two halves of two mothers: its origin, in its own telling, accounts for a second mother on the birth line, and for nothing else.
      const halves = role === 'mother' && e.origin?.mode === 'joined-halves' && e.origin.telling === telling;
      /** How many parents of the role the birth line holds: one, or the two halves. */
      const room = halves ? 2 : 1;
      const many = halves ? 'more than two' : 'two';
      /** Files a pair of parents that cannot both stand: an error at one place, a recorded contradiction at two. */
      const conflict = (other: AuthoredBond, b: AuthoredBond, what: string, advice: string) => {
        if (other.target === b.target) return;
        const shared = places(b).find((place) => places(other).includes(place));
        problems.push(
          shared !== undefined
            ? { id: e.id, message: `telling ${telling} gives ${e.id} ${what}, ${other.target} and ${b.target}, at the same place (${shared}); ${advice}` }
            : { id: e.id, warning: true, message: `telling ${telling} gives ${e.id} ${what}, ${other.target} (${other.sources.map((x) => x.locator).join('; ')}) and ${b.target} (${b.sources.map((x) => x.locator).join('; ')}); kept as a contradiction within the text, each at its own place` },
        );
      };
      const birth = bonds.filter((b) => b.parentage === 'birth');
      for (const b of birth.slice(room)) conflict(birth[0], b, `${many} birth ${role}s`, 'a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage');
      if (birth.length) {
        // `birth` says the begetter and the parent in law are one person, so neither line has room for a second.
        for (const b of bonds.filter((x) => x.parentage === 'begetter' || x.parentage === 'ritual').slice(Math.max(0, room - birth.length))) conflict(birth[0], b, `a birth ${role} and a second ${role} on the birth line (${b.parentage})`, `parentage birth already makes ${birth[0].target} the begetter; where another begot the child, the parent in law is parentage legal`);
        for (const b of bonds.filter((x) => x.parentage === 'legal')) conflict(birth[0], b, `a birth ${role} and a second ${role} in law`, `parentage birth already makes ${birth[0].target} the parent in law; where another is the parent in law, ${birth[0].target} is parentage begetter or divine`);
      } else {
        const line = bonds.filter((b) => onBirthLine(b.parentage));
        for (const b of line.slice(room)) conflict(line[0], b, `${many} ${role}s on the birth line (${line[0].parentage}, ${b.parentage})`, 'a person comes from one, unless an origin of joined-halves gives two mothers in its telling; a parent in law only is parentage legal, and one who raises the child is adoptive or foster');
        const legal = bonds.filter((b) => b.parentage === 'legal');
        for (const b of legal.slice(1)) conflict(legal[0], b, `two ${role}s in law`, 'a person has one parent in law of each role; a second is begetter, divine, adoptive or foster');
      }
    }
  }

  // One side only: a bond and its mirror image are the same statement, and the site shows it on both pages.
  for (const e of entities.values()) {
    const reported = new Set<string>();
    for (const b of e.bonds ?? []) {
      if (b.speaker !== undefined || !holdsInTelling(b.status) || MUTUAL_BONDS.includes(b.bond) || !narrated.has(key(b.target, b.bond, e.id)) || b.target === e.id) continue;
      // File the problem once, against the later id, so the fix is to delete that record's copy.
      if (compare(e.id, b.target) < 0 || reported.has(`${b.bond} ${b.target}`)) continue;
      reported.add(`${b.bond} ${b.target}`);
      problems.push({
        id: e.id,
        message: SYMMETRIC_BONDS.includes(b.bond)
          ? `bond ${b.bond} -> ${b.target} is also authored on ${b.target}; ${b.bond} reads the same both ways, so author it once, on one record, for every telling`
          : `bond ${b.bond} -> ${b.target} is authored in reverse on ${b.target} (${b.bond} -> ${e.id}); the two cannot both hold, and the inverse is derived, never authored`,
      });
    }
  }

  // Descent on the birth line may not loop, in any one telling or when every telling is laid together.
  const edgesOf = (telling?: string) => {
    const edges = new Map<string, string[]>();
    for (const e of entities.values()) {
      for (const b of e.bonds ?? []) {
        if (b.bond !== 'child-of' || !onBirthLine(b.parentage) || b.speaker !== undefined || !holdsInTelling(b.status) || b.target === e.id || (telling !== undefined && b.telling !== telling)) continue;
        edges.set(e.id, [...(edges.get(e.id) ?? []), b.target]);
      }
    }
    return edges;
  };
  const reportedLoops = new Set<string>();
  const usedTellings = [...new Set([...entities.values()].flatMap((e) => (e.bonds ?? []).map((b) => b.telling)))].sort(compare);
  for (const telling of usedTellings) {
    for (const walk of cycles(edgesOf(telling))) {
      reportedLoops.add([...new Set(walk)].sort(compare).join(' '));
      problems.push({ id: walk[0], message: `birth descent loops in telling ${telling}: ${walk.join(' child-of ')}; nobody is their own ancestor` });
    }
  }
  for (const walk of cycles(edgesOf())) {
    if (reportedLoops.has([...new Set(walk)].sort(compare).join(' '))) continue;
    problems.push({ id: walk[0], message: `birth descent loops when the tellings are laid together: ${walk.join(' child-of ')}; check which telling has the generations reversed` });
  }

  // Kinship is said once, as a bond: a related-to relation on the same pair would show the other person twice.
  for (const e of entities.values()) {
    for (const r of e.relations) {
      if (r.kind !== 'related-to') continue;
      const bonded = BOND_KINDS.find((bond) => authored.has(key(e.id, bond, r.target)) || authored.has(key(r.target, bond, e.id)));
      if (bonded) problems.push({ id: e.id, message: `relation related-to -> ${r.target} repeats the ${bonded} bond between ${e.id} and ${r.target}; remove the relation, the bond says more` });
    }
  }

  // Teaching between two figures of a story corpus is a pupil-of bond, which names its telling and passage.
  // `taught` and `student-of` stay for historical teachers.
  for (const e of entities.values()) {
    for (const r of e.relations) {
      const target = entities.get(r.target);
      if ((r.kind !== 'taught' && r.kind !== 'student-of') || e.type !== 'person' || target?.type !== 'person' || !e.corpus?.length || !target.corpus?.length) continue;
      const [pupil, teacher] = r.kind === 'student-of' ? [e.id, r.target] : [r.target, e.id];
      problems.push({ id: e.id, message: `relation ${r.kind} -> ${r.target} joins two persons of a story corpus; write it as a pupil-of bond on ${pupil} with target ${teacher}, its telling and its source` });
    }
  }

  // A kin-of bond is for kinship the parent links cannot produce. Where they already produce it, it is redundant.
  const kinship = deriveKinship(entities.values());
  for (const e of entities.values()) {
    for (const b of e.bonds ?? []) {
      if (b.bond !== 'kin-of' || !b.relation || b.target === e.id) continue;
      if (derivedRelations(kinship, e.id, b.target, b.telling).has(b.relation)) {
        problems.push({ id: e.id, warning: true, message: `bond kin-of -> ${b.target} (${b.telling}, ${b.relation}) repeats what the parent and spouse bonds of telling ${b.telling} already give; kin-of is for kinship those bonds cannot produce` });
      }
    }
  }
  return problems;
}

/**
 * The kin-of relations that the child-of and spouse-of bonds of one telling already give between two people:
 * what `other` is to `self`. An uncle and an aunt cannot be told apart from the bonds, so a parent's sibling is both.
 */
export function derivedRelations(kinship: ReadonlyMap<string, Family>, self: string, other: string, telling: string): Set<KinRelation> {
  const of = (id: string) => {
    const f = kinship.get(id);
    return f ? familyInTelling(f, telling) : undefined;
  };
  const household = (links: readonly KinLink[]) => links.filter((l) => inHousehold(l.parentage));
  const ids = (links: readonly KinLink[] | undefined) => (links ?? []).map((l) => l.id);
  const out = new Set<KinRelation>();
  const mine = of(self);
  if (!mine) return out;
  const parents = household(mine.parents);
  if (ids(mine.siblings).includes(other)) out.add('sibling');
  for (const l of mine.inLaws) if (l.id === other) out.add(l.term === 'parent-in-law' ? 'parent-in-law' : 'child-in-law');
  for (const parent of parents) {
    const theirs = of(parent.id);
    if (!theirs) continue;
    if (ids(household(theirs.parents)).includes(other)) out.add('grandparent');
    if (ids(theirs.siblings).includes(other)) for (const relation of parent.term === 'mother' ? (['maternal-uncle', 'maternal-aunt'] as const) : (['paternal-uncle', 'paternal-aunt'] as const)) out.add(relation);
    for (const sibling of theirs.siblings) if (ids(household(of(sibling.id)?.children ?? [])).includes(other)) out.add('cousin');
  }
  for (const child of household(mine.children)) if (ids(household(of(child.id)?.children ?? [])).includes(other)) out.add('grandchild');
  for (const sibling of mine.siblings) {
    const theirs = of(sibling.id);
    if (ids(household(theirs?.children ?? [])).includes(other)) out.add('nephew-niece');
    if (ids(theirs?.spouses).includes(other)) out.add('sibling-in-law');
  }
  for (const spouse of mine.spouses) if (ids(of(spouse.id)?.siblings).includes(other)) out.add('sibling-in-law');
  return out;
}

/* ---------- Derived kinship ---------- */

export interface BondOrigin {
  on: string;
  index: number;
}

/** One person in another's family, as one telling has it. */
export interface KinLink {
  id: string;
  term: KinTerm;
  telling: string;
  /** For a parent or child: how the child-of bond holds. */
  parentage?: Parentage;
  /**
   * For derived kin, the people the link runs through: the shared parents of siblings, the shared spouse of
   * co-spouses, the spouse or child of an in-law, the spouse or sibling of a sibling-in-law, and for a cousin the
   * parent and that parent's sibling.
   */
  via?: string[];
  /** For a half-sibling or a sibling: true when the two also have a father in law who is not a shared begetter. */
  legal?: true;
  /** For a spouse: how the marriage is made, from the authored bond. */
  marriage?: string;
  /** For a parent or child: the bond is read from a patronymic form. */
  patronymic?: true;
  /** The telling itself contests the bond this link comes from, or for a sibling a parent bond it runs through. */
  contested?: true;
  /** For a parent, child or spouse: where the telling says so, from the authored bond. */
  sources?: BondCitation[];
  note?: string;
  /** For a parent, child or spouse: the record the bond is authored on and its place in that record's `bonds`, which is how a translation's note finds it. */
  authored?: BondOrigin;
}

/** A bond the build derives nothing from (stated kinship, incarnation, rebirth, teaching, alliance, devotion, service, slaying, curse, boon), seen from one of its two ends. */
export interface TieLink {
  id: string;
  bond: BondKind;
  /** kin-of only: what the target of the bond is to its author. Outbound, the other person is this to the entity; inbound, the entity is this to the other. */
  relation?: KinRelation;
  /** incarnation-of only: a full or a partial portion. */
  portion?: Portion;
  /** slain-by only: the event in which it happens. */
  event?: string;
  /** The telling itself contests the bond. */
  contested?: true;
  /** outbound: this entity authored the bond, "<this> slain-by <id>". inbound: the other did, "<id> slain-by <this>". */
  direction: 'outbound' | 'inbound';
  telling: string;
  sources: BondCitation[];
  note?: string;
  authored: BondOrigin;
}

/** A bond of any kind that enters no derived kinship, seen from one of its two ends, with what a parent or spouse bond says. */
export interface SetApartLink extends TieLink {
  /** child-of only. */
  role?: BondRole;
  parentage?: Parentage;
  patronymic?: true;
  /** spouse-of only. */
  marriage?: string;
}

/** A bond a character asserts and the narrator does not state. */
export interface AssertedLink extends SetApartLink {
  /** The person who says so. */
  speaker: string;
}

/** A bond the telling denies, leaves under a condition or only foretells, whoever says it. */
export interface QualifiedLink extends SetApartLink {
  status: Exclude<BondStatus, 'stated' | 'contested'>;
  speaker?: string;
}

export interface Family {
  parents: KinLink[];
  children: KinLink[];
  spouses: KinLink[];
  siblings: KinLink[];
  coSpouses: KinLink[];
  inLaws: KinLink[];
  /** The siblings of a spouse and the spouses of a sibling. */
  siblingsInLaw: KinLink[];
  /** The children of a parent's sibling. */
  cousins: KinLink[];
  ties: TieLink[];
  /** What characters assert of this person. Never part of the groups above. */
  asserted: AssertedLink[];
  /** What the telling denies, leaves under a condition or only foretells of this person. Never part of the groups above. */
  qualified: QualifiedLink[];
}

export const FAMILY_GROUPS = ['parents', 'spouses', 'siblings', 'children', 'coSpouses', 'inLaws', 'siblingsInLaw', 'cousins'] as const satisfies readonly (keyof Family)[];

const emptyFamily = (): Family => ({ parents: [], children: [], spouses: [], siblings: [], coSpouses: [], inLaws: [], siblingsInLaw: [], cousins: [], ties: [], asserted: [], qualified: [] });

const TERM_ORDER: readonly KinTerm[] = [
  'father', 'mother', 'spouse', 'full-sibling', 'half-sibling', 'sibling', 'legal-sibling', 'adoptive-sibling', 'child', 'co-wife', 'co-husband', 'co-spouse', 'parent-in-law', 'child-in-law', 'sibling-in-law', 'cousin',
];

/**
 * The family of every entity that has one, derived from the authored bonds. `tellingOrder` lists the telling ids
 * in registry order (the default first), which is the order a person's links are listed in.
 */
export function deriveKinship(holders: Iterable<BondHolder>, tellingOrder: readonly string[] = []): Map<string, Family> {
  const list = [...holders];
  const families = new Map<string, Family>();
  const family = (id: string) => {
    let f = families.get(id);
    if (!f) families.set(id, (f = emptyFamily()));
    return f;
  };
  const sources = (b: AuthoredBond) => b.sources.map((s) => ({ id: s.id, locator: s.locator }));

  interface ParentEdge { parent: string; role: BondRole; parentage: Parentage }
  /** telling -> child -> its parents; telling -> parent -> its children; telling -> person -> spouses. */
  const parentsIn = new Map<string, Map<string, ParentEdge[]>>();
  const childrenIn = new Map<string, Map<string, { child: string; parentage: Parentage }[]>>();
  const spousesIn = new Map<string, Map<string, Set<string>>>();
  /** "<telling> <child> <parent>" of the child-of bonds the telling contests. */
  const contestedParent = new Set<string>();
  const fathers = new Set<string>();
  const mothers = new Set<string>();
  const push = <K, V>(map: Map<K, V[]>, k: K, v: V) => map.set(k, [...(map.get(k) ?? []), v]);
  const inTelling = <V>(map: Map<string, Map<string, V>>, telling: string) => {
    let m = map.get(telling);
    if (!m) map.set(telling, (m = new Map()));
    return m;
  };

  for (const e of list) {
    for (const [index, b] of (e.bonds ?? []).entries()) {
      if (b.target === e.id) continue;
      const noted = (bond: AuthoredBond) => ({ ...(bond.note ? { note: bond.note } : {}), authored: { on: e.id, index } });
      const relation = b.relation ? { relation: b.relation } : {};
      const contested = b.status === 'contested' ? { contested: true as const } : {};
      const patronymic = b.patronymic ? { patronymic: true as const } : {};
      const detail = { ...relation, ...(b.portion ? { portion: b.portion } : {}), ...(b.event ? { event: b.event } : {}), ...contested };
      if (b.speaker !== undefined || !holdsInTelling(b.status)) {
        // Set apart: recorded at both ends, and nothing is derived from it.
        const said = { bond: b.bond, ...detail, ...(b.role ? { role: b.role } : {}), ...(b.parentage ? { parentage: b.parentage } : {}), ...patronymic, ...(b.marriage ? { marriage: b.marriage } : {}), telling: b.telling, sources: sources(b), ...noted(b) };
        if (!holdsInTelling(b.status)) {
          const qualified = { ...said, status: b.status as QualifiedLink['status'], ...(b.speaker ? { speaker: b.speaker } : {}) };
          family(e.id).qualified.push({ id: b.target, direction: 'outbound', ...qualified });
          family(b.target).qualified.push({ id: e.id, direction: 'inbound', ...qualified });
        } else {
          family(e.id).asserted.push({ id: b.target, direction: 'outbound', ...said, speaker: b.speaker! });
          family(b.target).asserted.push({ id: e.id, direction: 'inbound', ...said, speaker: b.speaker! });
        }
      } else if (b.bond === 'child-of' && b.role && b.parentage) {
        family(e.id).parents.push({ id: b.target, term: b.role, telling: b.telling, parentage: b.parentage, ...patronymic, ...contested, sources: sources(b), ...noted(b) });
        family(b.target).children.push({ id: e.id, term: 'child', telling: b.telling, parentage: b.parentage, ...patronymic, ...contested, sources: sources(b), ...noted(b) });
        if (b.status === 'contested') contestedParent.add(`${b.telling} ${e.id} ${b.target}`);
        push(inTelling(parentsIn, b.telling), e.id, { parent: b.target, role: b.role, parentage: b.parentage });
        push(inTelling(childrenIn, b.telling), b.target, { child: e.id, parentage: b.parentage });
        (b.role === 'father' ? fathers : mothers).add(b.target);
      } else if (b.bond === 'spouse-of') {
        const marriage = b.marriage ? { marriage: b.marriage } : {};
        family(e.id).spouses.push({ id: b.target, term: 'spouse', telling: b.telling, ...marriage, ...contested, sources: sources(b), ...noted(b) });
        family(b.target).spouses.push({ id: e.id, term: 'spouse', telling: b.telling, ...marriage, ...contested, sources: sources(b), ...noted(b) });
        for (const [x, y] of [[e.id, b.target], [b.target, e.id]]) {
          const m = inTelling(spousesIn, b.telling);
          m.set(x, (m.get(x) ?? new Set()).add(y));
        }
      } else if (b.bond !== 'child-of') {
        family(e.id).ties.push({ id: b.target, bond: b.bond, ...detail, direction: 'outbound', telling: b.telling, sources: sources(b), ...noted(b) });
        family(b.target).ties.push({ id: e.id, bond: b.bond, ...detail, direction: 'inbound', telling: b.telling, sources: sources(b), ...noted(b) });
      }
    }
  }

  const unique = (ids: readonly string[]) => [...new Set(ids)];
  /**
   * The parents of one role a person comes from. A `birth` parent is the begetter, and a divine, boon or emanation
   * parent beside one is a share in the birth; without a `birth` parent the birth line is whoever is on it.
   */
  const begetters = (own: readonly ParentEdge[], role: BondRole) => {
    const ofRole = own.filter((p) => p.role === role);
    const birth = ofRole.filter((p) => p.parentage === 'birth');
    const line = ofRole.filter((p) => onBirthLine(p.parentage) && p.parentage !== 'unstated');
    // A parent named in an unstated sense stands in only where the telling names no begetter of that role.
    return unique((birth.length ? birth : line.length ? line : ofRole.filter((p) => p.parentage === 'unstated')).map((p) => p.parent));
  };
  const legalFathers = (own: readonly ParentEdge[]) => unique(own.filter((p) => p.role === 'father' && onLegalLine(p.parentage)).map((p) => p.parent));
  const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const overlap = (a: readonly string[], b: readonly string[]) => a.filter((x) => b.includes(x));

  // Siblings, per telling, one link per pair. On the birth line: full when both have a father and a mother there and
  // both are the same; half when they share a parent there and the telling gives each a different parent of the
  // other role; plain siblings when it is silent on that other parent (a missing mother is not a different mother).
  // Off it: siblings through the legal father when they have the same father in law, and otherwise siblings by adoption when a
  // household parent is shared.
  for (const [telling, parents] of parentsIn) {
    const children = childrenIn.get(telling)!;
    for (const [x, own] of parents) {
      const bf = begetters(own, 'father');
      const bm = begetters(own, 'mother');
      const lf = legalFathers(own);
      const candidates = unique(own.flatMap((edge) => (children.get(edge.parent) ?? []).map((c) => c.child))).filter((y) => y !== x);
      /** Flags a sibling link that runs through a parent bond the telling contests, on either side. */
      const flagged = (link: KinLink, y: string): KinLink => (link.via!.some((p) => contestedParent.has(`${telling} ${x} ${p}`) || contestedParent.has(`${telling} ${y} ${p}`)) ? { ...link, contested: true } : link);
      for (const y of candidates) {
        const theirs = parents.get(y) ?? [];
        const obf = begetters(theirs, 'father');
        const obm = begetters(theirs, 'mother');
        const sharedF = overlap(bf, obf);
        const sharedM = overlap(bm, obm);
        const sharedL = overlap(lf, legalFathers(theirs));
        const full = bf.length > 0 && bm.length > 0 && sameSet(bf, obf) && sameSet(bm, obm);
        if (full || sharedF.length > 0 || sharedM.length > 0) {
          // Half when a role is recorded for both and differs: no parent of it shared, or (a child of two mothers) not the same ones.
          const differ = ([[bf, obf], [bm, obm]] as const).some(([mine, other]) => mine.length > 0 && other.length > 0 && !sameSet(mine, other));
          const link: KinLink = { id: y, term: full ? 'full-sibling' : differ ? 'half-sibling' : 'sibling', telling, via: unique([...sharedF, ...sharedM]).sort(compare) };
          // Worth saying only where the law adds something: a father in law who is not the shared begetter.
          if (!full && sharedL.some((p) => !sharedF.includes(p))) link.legal = true;
          family(x).siblings.push(flagged(link, y));
        } else if (sharedL.length > 0) {
          family(x).siblings.push(flagged({ id: y, term: 'legal-sibling', telling, via: [...sharedL].sort(compare) }, y));
        } else {
          const theirHousehold = theirs.filter((p) => inHousehold(p.parentage)).map((p) => p.parent);
          const via = unique(own.filter((p) => inHousehold(p.parentage) && theirHousehold.includes(p.parent)).map((p) => p.parent));
          if (via.length > 0) family(x).siblings.push(flagged({ id: y, term: 'adoptive-sibling', telling, via: via.sort(compare) }, y));
        }
      }
    }
  }

  for (const [telling, spouses] of spousesIn) {
    for (const [x, own] of spouses) {
      // Co-spouses: the other spouses of one's spouse. Which word fits follows from the shared spouse, who is a
      // father or a mother somewhere in the bonds; when the bonds do not say, the neutral word is used.
      const co = new Map<string, Set<string>>();
      for (const s of own) for (const y of spouses.get(s) ?? []) if (y !== x) co.set(y, (co.get(y) ?? new Set()).add(s));
      for (const [y, via] of co) {
        const shared = [...via];
        const term: KinTerm = shared.every((s) => fathers.has(s) && !mothers.has(s)) ? 'co-wife' : shared.every((s) => mothers.has(s) && !fathers.has(s)) ? 'co-husband' : 'co-spouse';
        family(x).coSpouses.push({ id: y, term, telling, via: shared.sort(compare) });
      }
      // Parents-in-law: the household parents of one's spouse.
      const parentsInLaw = new Map<string, Set<string>>();
      for (const s of own) for (const p of parentsIn.get(telling)?.get(s) ?? []) if (inHousehold(p.parentage) && p.parent !== x) parentsInLaw.set(p.parent, (parentsInLaw.get(p.parent) ?? new Set()).add(s));
      for (const [p, via] of parentsInLaw) {
        family(x).inLaws.push({ id: p, term: 'parent-in-law', telling, via: [...via].sort(compare) });
        family(p).inLaws.push({ id: x, term: 'child-in-law', telling, via: [...via].sort(compare) });
      }
    }
  }

  // Siblings-in-law and cousins run through the siblings just derived, of every kind.
  const siblingsOf = (id: string, telling: string) => (families.get(id)?.siblings ?? []).filter((l) => l.telling === telling).map((l) => l.id);
  for (const [telling, spouses] of spousesIn) {
    const found = new Map<string, Map<string, Set<string>>>();
    const add = (x: string, y: string, via: string) => {
      if (x === y) return;
      const mine = found.get(x) ?? new Map<string, Set<string>>();
      found.set(x, mine);
      mine.set(y, (mine.get(y) ?? new Set()).add(via));
    };
    for (const [x, own] of spouses) {
      for (const s of own) {
        // The spouse's siblings, and from their side the sibling's spouse.
        for (const sibling of siblingsOf(s, telling)) {
          if (own.has(sibling)) continue;
          add(x, sibling, s);
          add(sibling, x, s);
        }
      }
    }
    for (const [x, others] of found) for (const [y, via] of others) family(x).siblingsInLaw.push({ id: y, term: 'sibling-in-law', telling, via: [...via].sort(compare) });
  }
  for (const [telling, parents] of parentsIn) {
    const children = childrenIn.get(telling)!;
    for (const [x, own] of parents) {
      const mine = new Set(siblingsOf(x, telling));
      const found = new Map<string, Set<string>>();
      for (const parent of unique(own.filter((p) => onBirthLine(p.parentage) || onLegalLine(p.parentage)).map((p) => p.parent))) {
        for (const sibling of siblingsOf(parent, telling)) {
          for (const { child, parentage } of children.get(sibling) ?? []) {
            if ((!onBirthLine(parentage) && !onLegalLine(parentage)) || child === x || mine.has(child)) continue;
            found.set(child, (found.get(child) ?? new Set()).add(parent).add(sibling));
          }
        }
      }
      for (const [y, via] of found) family(x).cousins.push({ id: y, term: 'cousin', telling, via: [...via].sort(compare) });
    }
  }

  const rank = new Map(tellingOrder.map((id, i) => [id, i]));
  const byTelling = (a: string, b: string) => (rank.get(a) ?? tellingOrder.length) - (rank.get(b) ?? tellingOrder.length) || compare(a, b);
  const byTie = (a: TieLink, b: TieLink) => BOND_KINDS.indexOf(a.bond) - BOND_KINDS.indexOf(b.bond) || compare(a.direction, b.direction) * -1 || byTelling(a.telling, b.telling) || compare(a.id, b.id);
  for (const f of families.values()) {
    for (const group of FAMILY_GROUPS) f[group].sort((a, b) => TERM_ORDER.indexOf(a.term) - TERM_ORDER.indexOf(b.term) || byTelling(a.telling, b.telling) || compare(a.id, b.id));
    f.ties.sort(byTie);
    f.asserted.sort(byTie);
    f.qualified.sort(byTie);
  }
  return new Map([...families].sort(([a], [b]) => compare(a, b)));
}

/**
 * The name-only members of every catalogue as holders of the catalogue's shared bonds, so a hundred listed sons are
 * each a child of their father without a hundred entity files. A holder's id is its node reference (nodeRef). An
 * entity member is not listed: it carries its own bonds, which must agree with the catalogue (catalogueDisagreements).
 */
export function catalogueHolders(lineages: readonly LineageLike[]): BondHolder[] {
  const out: BondHolder[] = [];
  for (const l of lineages) {
    if (l.kind !== 'catalogue' || !l.sharedBonds?.length) continue;
    for (const m of l.members) {
      if ('entity' in m) continue;
      out.push({ id: nodeRef(l.id, m.node), bonds: l.sharedBonds.map(({ sources, ...bond }) => ({ ...bond, telling: l.telling, sources: sources ?? (l.source ? [l.source] : []) })) });
    }
  }
  return out;
}

const derived = new WeakMap<object, Map<string, Family>>();

/** The kinship of a content graph, derived once per graph: the pages of one build ask for it thousands of times. */
export function kinshipOf(g: { entities: ReadonlyMap<string, BondHolder>; tellings: ReadonlyMap<string, unknown>; lineages?: readonly LineageLike[] }): Map<string, Family> {
  let kinship = derived.get(g.entities);
  if (!kinship) derived.set(g.entities, (kinship = deriveKinship([...g.entities.values(), ...catalogueHolders(g.lineages ?? [])], [...g.tellings.keys()])));
  return kinship;
}

/** A family with only what one telling says. */
export function familyInTelling(f: Family, telling: string): Family {
  return {
    parents: f.parents.filter((l) => l.telling === telling),
    children: f.children.filter((l) => l.telling === telling),
    spouses: f.spouses.filter((l) => l.telling === telling),
    siblings: f.siblings.filter((l) => l.telling === telling),
    coSpouses: f.coSpouses.filter((l) => l.telling === telling),
    inLaws: f.inLaws.filter((l) => l.telling === telling),
    siblingsInLaw: f.siblingsInLaw.filter((l) => l.telling === telling),
    cousins: f.cousins.filter((l) => l.telling === telling),
    ties: f.ties.filter((l) => l.telling === telling),
    asserted: f.asserted.filter((l) => l.telling === telling),
    qualified: f.qualified.filter((l) => l.telling === telling),
  };
}

export function familyIsEmpty(f: Family): boolean {
  return FAMILY_GROUPS.every((group) => f[group].length === 0) && f.ties.length === 0 && f.asserted.length === 0 && f.qualified.length === 0;
}

/**
 * The people around `focus`, out to `depth` steps along parent, child and spouse links, each with the family it has
 * (in one telling when `telling` is given). The focus is at distance 0 and comes first; the rest follow by distance,
 * then id. Returns an empty list when the focus has no family.
 */
export function familyAround(kinship: ReadonlyMap<string, Family>, focus: string, options: { telling?: string; depth?: number } = {}): { id: string; distance: number; family: Family }[] {
  const depth = options.depth ?? 1;
  const of = (id: string): Family | undefined => {
    const f = kinship.get(id);
    return f && options.telling !== undefined ? familyInTelling(f, options.telling) : f;
  };
  const start = of(focus);
  if (!start || familyIsEmpty(start)) return [];
  const distance = new Map<string, number>([[focus, 0]]);
  const queue = [focus];
  while (queue.length) {
    const id = queue.shift()!;
    const d = distance.get(id)!;
    if (d >= depth - 1) continue;
    const f = of(id);
    for (const link of f ? [...f.parents, ...f.spouses, ...f.children] : []) {
      if (distance.has(link.id)) continue;
      distance.set(link.id, d + 1);
      queue.push(link.id);
    }
  }
  return [...distance]
    .sort(([a, da], [b, db]) => da - db || compare(a, b))
    .map(([id, d]) => ({ id, distance: d, family: of(id) ?? emptyFamily() }));
}

/* ---------- Ancestry: bonds up to a recitation, then each recitation to its root ---------- */

export type AncestorRef = { entity: string } | { lineage: string; node: string; name: LineageName };

export interface AncestryStep {
  ref: AncestorRef;
  /** How this step is reached from the step below it. Absent on the first step, the person asked about. */
  via?:
    | { kind: 'bond'; role: BondRole; parentage: Parentage; telling: string; sources: BondCitation[] }
    | { kind: 'lineage'; lineage: string; link: LineageLink; locator?: string; mother?: MotherRefLike; begetter?: MotherRefLike };
  /**
   * The other parents, on the birth line or the legal line, of the step below: where the line runs through the
   * father in law, the begetter stands here, so both are shown.
   */
  alongside: KinLink[];
}

export interface AncestryPath {
  /** The recitation the path follows to its root. Absent when the bonds end before reaching any recitation. */
  lineage?: string;
  /** From the person asked about (first) upwards. */
  steps: AncestryStep[];
  /** True when the path ends at the root of a recitation. */
  complete: boolean;
}

const memberKeyOf = (m: LineageMemberLike) => ('entity' in m ? m.entity : m.node);
const memberRef = (l: LineageLike, m: LineageMemberLike): AncestorRef => ('entity' in m ? { entity: m.entity } : { lineage: l.id, node: m.node, name: m.name });

/** The steps from one member of a recitation up to its root, the member itself excluded. */
function recitationSteps(l: LineageLike, index: number): AncestryStep[] {
  const indexOf = new Map(l.members.map((m, i) => [memberKeyOf(m), i]));
  const steps: AncestryStep[] = [];
  const visited = new Set([index]);
  for (let at = index; at > 0; ) {
    const child = l.members[at];
    const next = child.parent === undefined ? at - 1 : indexOf.get(child.parent);
    if (next === undefined || visited.has(next)) break;
    steps.push({
      ref: memberRef(l, l.members[next]),
      via: { kind: 'lineage', lineage: l.id, link: child.link ?? 'descendant', ...(child.locator ? { locator: child.locator } : {}), ...(child.mother ? { mother: child.mother } : {}), ...(child.begetter ? { begetter: child.begetter } : {}) },
      alongside: [],
    });
    visited.add(next);
    at = next;
  }
  return steps;
}

/**
 * The ways from a person up to the root of their house, in one telling. The bonds of the telling are followed
 * upwards through the parent the line runs through (the father in law, else the father on the birth line, else the
 * mother likewise) until a person who is a member of a recitation is reached; from there each recitation that names
 * that person is followed to its root, giving one path per recitation. Recitations of every telling are followed:
 * each is one passage's account, and two that disagree give two paths. When the bonds end before any recitation,
 * the single path is incomplete. Where the line runs through a father in law, the begetter is `alongside`.
 *
 * `id` may be a name-only member of a recitation (nodeRef); its path is that recitation's.
 */
export function ancestryPaths(kinship: ReadonlyMap<string, Family>, lineages: readonly LineageLike[], id: string, telling: string): AncestryPath[] {
  const recitations = lineages.filter((l) => l.kind !== 'catalogue');
  const node = parseNodeRef(id);
  if (node) {
    const lineage = recitations.find((l) => l.id === node.lineage);
    const index = lineage?.members.findIndex((m) => 'node' in m && m.node === node.node) ?? -1;
    if (!lineage || index < 0) return [];
    return [{ lineage: lineage.id, steps: [{ ref: memberRef(lineage, lineage.members[index]), alongside: [] }, ...recitationSteps(lineage, index)], complete: true }];
  }
  const steps: AncestryStep[] = [{ ref: { entity: id }, alongside: [] }];
  const visited = new Set([id]);
  for (let at = id; ; ) {
    const memberships = recitations.flatMap((l) => {
      const index = l.members.findIndex((m) => 'entity' in m && m.entity === at);
      return index < 0 ? [] : [{ lineage: l, index }];
    });
    if (memberships.length > 0) return memberships.map(({ lineage, index }) => ({ lineage: lineage.id, steps: [...steps, ...recitationSteps(lineage, index)], complete: true }));
    const parents = (kinship.get(at)?.parents ?? []).filter((l) => l.telling === telling);
    const up =
      parents.find((l) => l.term === 'father' && onLegalLine(l.parentage)) ??
      parents.find((l) => l.term === 'father' && onBirthLine(l.parentage)) ??
      parents.find((l) => l.term === 'mother' && onLegalLine(l.parentage)) ??
      parents.find((l) => l.term === 'mother' && onBirthLine(l.parentage));
    if (!up || visited.has(up.id)) return [{ steps, complete: false }];
    steps.push({
      ref: { entity: up.id },
      via: { kind: 'bond', role: up.term as BondRole, parentage: up.parentage!, telling, sources: up.sources ?? [] },
      alongside: parents.filter((l) => l !== up && l.id !== up.id && (onBirthLine(l.parentage) || onLegalLine(l.parentage))),
    });
    visited.add(up.id);
    at = up.id;
  }
}

/* ---------- Catalogues and the bonds of their entity members ---------- */

/**
 * A catalogue's shared bonds give its name-only members their bonds. An entity in the catalogue carries its own
 * bonds instead, and they must say what the catalogue says: for each shared bond the entity has a bond of the same
 * kind to the same target in the catalogue's telling, stated by the narrator, with the same role, parentage,
 * relation and portion. Returns one message per entity member whose bonds are missing one or state it differently.
 */
export function catalogueDisagreements(lineage: LineageLike, holders: ReadonlyMap<string, BondHolder>): { entity: string; message: string }[] {
  if (lineage.kind !== 'catalogue' || !lineage.sharedBonds) return [];
  const out: { entity: string; message: string }[] = [];
  const describe = (b: { bond: BondKind; target: string; role?: string; parentage?: string; relation?: string; portion?: string }) =>
    `${b.bond} -> ${b.target}${b.role ? ` (${b.role}, ${b.parentage})` : ''}${b.relation ? ` (${b.relation})` : ''}${b.portion ? ` (${b.portion})` : ''}`;
  for (const m of lineage.members) {
    if (!('entity' in m)) continue;
    const holder = holders.get(m.entity);
    if (!holder) continue;
    for (const shared of lineage.sharedBonds) {
      if (shared.target === m.entity) continue;
      const own = (holder.bonds ?? []).filter((b) => b.bond === shared.bond && b.target === shared.target && b.telling === lineage.telling && b.speaker === undefined && holdsInTelling(b.status));
      if (own.length === 0) {
        out.push({ entity: m.entity, message: `the catalogue gives every member the bond ${describe(shared)} in telling ${lineage.telling}, and ${m.entity} does not carry it; an entity in a catalogue states its own bonds` });
      } else if (!own.some((b) => b.role === shared.role && b.parentage === shared.parentage && b.relation === shared.relation && b.portion === shared.portion)) {
        out.push({ entity: m.entity, message: `the catalogue gives every member the bond ${describe(shared)} in telling ${lineage.telling}, and ${m.entity} states it as ${describe(own[0])}; make the two agree` });
      }
    }
  }
  return out;
}
