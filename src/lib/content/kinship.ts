/**
 * Bonds: the integrity checks of the authored `bonds` and the kinship the build derives from them.
 *
 * A bond is authored once, on one record, and says what one telling states: "<this entity> child-of <target>, as
 * its father, by birth, in valmiki-ce at 1.17.6". Nothing else is authored. Parents, children, spouses, full and
 * half siblings, co-wives and in-laws are all derived here, per telling, so two tellings that disagree are both
 * shown and neither overrides the other.
 *
 * Pure functions with type-only imports of the schema: the Cloudflare Worker derives the same kinship from the open
 * data export (src/lib/mcp/archive.ts).
 */

import { BOND_KINDS, MUTUAL_BONDS, SYMMETRIC_BONDS, type BondKind, type BondRole, type KinRelation, type KinTerm, type Parentage } from './labels';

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
  telling: string;
  sources: readonly BondCitation[];
  note?: string;
}

export interface BondHolder {
  id: string;
  bonds?: readonly AuthoredBond[];
}

/* ---------- Checks ---------- */

type CheckedEntity = BondHolder & { type: string; relations: readonly { kind: string; target: string }[] };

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

  for (const e of entities.values()) {
    const birth = new Map<string, AuthoredBond>();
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

      const k = key(e.id, b.bond, b.target);
      const seen = authored.get(k) ?? new Set<string>();
      seen.add(b.telling);
      authored.set(k, seen);
      // The same statement twice is a duplicate. A different role or relation to the same person is another statement.
      const statement = `${k} ${b.role ?? b.relation ?? ''} ${b.telling}`;
      if (stated.has(statement)) problems.push({ id: e.id, message: `${where} is listed twice; one bond per target, kind, role or relation, and telling (give one bond several sources instead)` });
      stated.add(statement);

      if (b.bond === 'child-of' && b.parentage === 'birth' && b.role) {
        const slot = `${b.telling} ${b.role}`;
        const other = birth.get(slot);
        if (!other) birth.set(slot, b);
        else if (other.target !== b.target) {
          const samePlace = places(other).some((place) => places(b).includes(place));
          problems.push(
            samePlace
              ? { id: e.id, message: `telling ${b.telling} gives ${e.id} two birth ${b.role}s, ${other.target} and ${b.target}, at the same place (${places(b).find((place) => places(other).includes(place))}); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage` }
              : { id: e.id, warning: true, message: `telling ${b.telling} gives ${e.id} two birth ${b.role}s, ${other.target} (${other.sources.map((s) => s.locator).join('; ')}) and ${b.target} (${b.sources.map((s) => s.locator).join('; ')}); kept as a contradiction within the text, each at its own place` },
          );
        }
      }
    }
  }

  // One side only: a bond and its mirror image are the same statement, and the site shows it on both pages.
  for (const e of entities.values()) {
    const reported = new Set<string>();
    for (const b of e.bonds ?? []) {
      if (MUTUAL_BONDS.includes(b.bond) || !authored.has(key(b.target, b.bond, e.id)) || b.target === e.id) continue;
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

  // Birth descent may not loop, in any one telling or when every telling is laid together.
  const edgesOf = (telling?: string) => {
    const edges = new Map<string, string[]>();
    for (const e of entities.values()) {
      for (const b of e.bonds ?? []) {
        if (b.bond !== 'child-of' || b.parentage !== 'birth' || b.target === e.id || (telling !== undefined && b.telling !== telling)) continue;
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
  const household = (links: readonly KinLink[]) => links.filter((l) => l.parentage && HOUSEHOLD.includes(l.parentage));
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
  /** For derived kin, the people the link runs through: the shared parents of siblings, the shared spouse of co-wives, the spouse or child of an in-law. */
  via?: string[];
  /** For a parent, child or spouse: where the telling says so, from the authored bond. */
  sources?: BondCitation[];
  note?: string;
  /** For a parent, child or spouse: the record the bond is authored on and its place in that record's `bonds`, which is how a translation's note finds it. */
  authored?: BondOrigin;
}

/** A bond the build derives nothing from (stated kinship, incarnation, alliance, devotion, service, slaying, curse), seen from one of its two ends. */
export interface TieLink {
  id: string;
  bond: BondKind;
  /** kin-of only: what the target of the bond is to its author. Outbound, the other person is this to the entity; inbound, the entity is this to the other. */
  relation?: KinRelation;
  /** outbound: this entity authored the bond, "<this> slain-by <id>". inbound: the other did, "<id> slain-by <this>". */
  direction: 'outbound' | 'inbound';
  telling: string;
  sources: BondCitation[];
  note?: string;
  authored: BondOrigin;
}

export interface Family {
  parents: KinLink[];
  children: KinLink[];
  spouses: KinLink[];
  siblings: KinLink[];
  coSpouses: KinLink[];
  inLaws: KinLink[];
  ties: TieLink[];
}

export const FAMILY_GROUPS = ['parents', 'spouses', 'siblings', 'children', 'coSpouses', 'inLaws'] as const satisfies readonly (keyof Family)[];

const emptyFamily = (): Family => ({ parents: [], children: [], spouses: [], siblings: [], coSpouses: [], inLaws: [], ties: [] });

/** Parentages that make a household: the ones siblings by adoption and in-laws are derived through. Divine, boon and emanation parents are shown, and derive nothing. */
const HOUSEHOLD: readonly Parentage[] = ['birth', 'adoptive', 'foster'];

const TERM_ORDER: readonly KinTerm[] = ['father', 'mother', 'spouse', 'full-sibling', 'half-sibling', 'sibling', 'adoptive-sibling', 'child', 'co-wife', 'co-husband', 'co-spouse', 'parent-in-law', 'child-in-law'];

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
      if (b.bond === 'child-of' && b.role && b.parentage) {
        family(e.id).parents.push({ id: b.target, term: b.role, telling: b.telling, parentage: b.parentage, sources: sources(b), ...noted(b) });
        family(b.target).children.push({ id: e.id, term: 'child', telling: b.telling, parentage: b.parentage, sources: sources(b), ...noted(b) });
        push(inTelling(parentsIn, b.telling), e.id, { parent: b.target, role: b.role, parentage: b.parentage });
        push(inTelling(childrenIn, b.telling), b.target, { child: e.id, parentage: b.parentage });
        (b.role === 'father' ? fathers : mothers).add(b.target);
      } else if (b.bond === 'spouse-of') {
        family(e.id).spouses.push({ id: b.target, term: 'spouse', telling: b.telling, sources: sources(b), ...noted(b) });
        family(b.target).spouses.push({ id: e.id, term: 'spouse', telling: b.telling, sources: sources(b), ...noted(b) });
        for (const [x, y] of [[e.id, b.target], [b.target, e.id]]) {
          const m = inTelling(spousesIn, b.telling);
          m.set(x, (m.get(x) ?? new Set()).add(y));
        }
      } else if (b.bond !== 'child-of') {
        const relation = b.relation ? { relation: b.relation } : {};
        family(e.id).ties.push({ id: b.target, bond: b.bond, ...relation, direction: 'outbound', telling: b.telling, sources: sources(b), ...noted(b) });
        family(b.target).ties.push({ id: e.id, bond: b.bond, ...relation, direction: 'inbound', telling: b.telling, sources: sources(b), ...noted(b) });
      }
    }
  }

  // Siblings, per telling: full when both birth parents are shared, half when one is and the telling gives each a
  // different birth parent of the other role, and plain siblings when it is silent on that other parent (a missing
  // mother is not a different mother). A parent shared through an adoption or a fostering makes siblings by
  // adoption, unless the telling already makes the two siblings by birth.
  for (const [telling, parents] of parentsIn) {
    const children = childrenIn.get(telling)!;
    for (const [x, own] of parents) {
      const birthEdges = own.filter((p) => p.parentage === 'birth');
      const birth = birthEdges.map((p) => p.parent);
      const found = new Map<string, { term: KinTerm; via: Set<string> }>();
      for (const edge of own.filter((p) => HOUSEHOLD.includes(p.parentage))) {
        for (const { child: y, parentage } of children.get(edge.parent) ?? []) {
          if (y === x || !HOUSEHOLD.includes(parentage)) continue;
          const theirEdges = (parents.get(y) ?? []).filter((p) => p.parentage === 'birth');
          const theirs = theirEdges.map((p) => p.parent);
          const shared = birth.filter((p) => theirs.includes(p));
          const differ = (['father', 'mother'] as const).some((role) => {
            const a = birthEdges.filter((p) => p.role === role).map((p) => p.parent);
            const b = theirEdges.filter((p) => p.role === role).map((p) => p.parent);
            return a.length > 0 && b.length > 0 && !a.some((p) => b.includes(p));
          });
          const term: KinTerm = shared.length === 0 ? 'adoptive-sibling' : shared.length === 2 && birth.length === 2 && theirs.length === 2 ? 'full-sibling' : differ ? 'half-sibling' : 'sibling';
          const entry = found.get(y) ?? { term, via: new Set<string>() };
          for (const p of term === 'adoptive-sibling' ? [edge.parent] : shared) entry.via.add(p);
          found.set(y, entry);
        }
      }
      for (const [y, { term, via }] of found) family(x).siblings.push({ id: y, term, telling, via: [...via].sort(compare) });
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
      for (const s of own) for (const p of parentsIn.get(telling)?.get(s) ?? []) if (HOUSEHOLD.includes(p.parentage) && p.parent !== x) parentsInLaw.set(p.parent, (parentsInLaw.get(p.parent) ?? new Set()).add(s));
      for (const [p, via] of parentsInLaw) {
        family(x).inLaws.push({ id: p, term: 'parent-in-law', telling, via: [...via].sort(compare) });
        family(p).inLaws.push({ id: x, term: 'child-in-law', telling, via: [...via].sort(compare) });
      }
    }
  }

  const rank = new Map(tellingOrder.map((id, i) => [id, i]));
  const byTelling = (a: string, b: string) => (rank.get(a) ?? tellingOrder.length) - (rank.get(b) ?? tellingOrder.length) || compare(a, b);
  for (const f of families.values()) {
    for (const group of FAMILY_GROUPS) f[group].sort((a, b) => TERM_ORDER.indexOf(a.term) - TERM_ORDER.indexOf(b.term) || byTelling(a.telling, b.telling) || compare(a.id, b.id));
    f.ties.sort((a, b) => BOND_KINDS.indexOf(a.bond) - BOND_KINDS.indexOf(b.bond) || compare(a.direction, b.direction) * -1 || byTelling(a.telling, b.telling) || compare(a.id, b.id));
  }
  return new Map([...families].sort(([a], [b]) => compare(a, b)));
}

const derived = new WeakMap<object, Map<string, Family>>();

/** The kinship of a content graph, derived once per graph: the pages of one build ask for it thousands of times. */
export function kinshipOf(g: { entities: ReadonlyMap<string, BondHolder>; tellings: ReadonlyMap<string, unknown> }): Map<string, Family> {
  let kinship = derived.get(g.entities);
  if (!kinship) derived.set(g.entities, (kinship = deriveKinship(g.entities.values(), [...g.tellings.keys()])));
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
    ties: f.ties.filter((l) => l.telling === telling),
  };
}

export function familyIsEmpty(f: Family): boolean {
  return FAMILY_GROUPS.every((group) => f[group].length === 0) && f.ties.length === 0;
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
