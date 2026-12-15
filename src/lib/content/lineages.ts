/**
 * Lineages: the integrity checks of content/lineages/ and the alignment of the recitations of one house.
 *
 * A lineage is one passage's account of a house, in one telling. A recitation is a line of descent or succession:
 * texts disagree about a line (names dropped, added or in another order), so each recitation is its own record and
 * none is corrected to match another. A member follows the member before it, or the member its `parent` names, which
 * is how a recitation branches. A catalogue is a list of names a passage gives together, with the bonds they share.
 *
 * A lineage never creates a bond for an entity: a `child` (or `son`) link between two entities, and a `mother` that
 * is an entity, must already be a child-of bond in the same telling, which is checked here.
 *
 * Pure functions with type-only imports of the schema, so the Cloudflare Worker aligns recitations from the open
 * data export with the same code (src/lib/mcp/archive.ts).
 */

import { catalogueDisagreements, type AuthoredBond, type BondCitation } from './kinship';
import { ENTITY_ID, holdsInTelling, isChildLink, type LineageKind, type LineageLink } from './labels';

export interface LineageName {
  en: string;
  iast?: string;
  native?: string;
}

/** A member's mother or begetter, as the passage names them: an entity, a name-only member of the same lineage, or a bare name. */
export type MotherRefLike = { entity: string } | { node: string } | { name: LineageName };

interface MemberFields {
  link?: LineageLink;
  /** The key of the member this one follows, when it is not the member listed just before it. */
  parent?: string;
  mother?: MotherRefLike;
  /** The begetter the passage names, when he is not the member this one follows. */
  begetter?: MotherRefLike;
  /** Where in the lineage's source this member is named. */
  locator?: string;
  /** A key shared with the same figure in another recitation of the house. */
  alignKey?: string;
}

export type LineageMemberLike = ({ entity: string } & MemberFields) | ({ node: string; name: LineageName } & MemberFields);

/** A bond a catalogue gives every member: an authored bond without its telling, and with sources only when they are not the catalogue's own. */
export type SharedBondLike = Omit<AuthoredBond, 'telling' | 'sources' | 'speaker' | 'event' | 'status'> & { sources?: readonly BondCitation[] };

export interface LineageLike {
  id: string;
  /** Absent for a recitation. */
  kind?: LineageKind;
  /** A house id (house.<slug>, a row of houses.yaml) or, as before houses had a registry, an entity id. */
  house: string;
  telling: string;
  source?: BondCitation;
  sharedBonds?: readonly SharedBondLike[];
  members: readonly LineageMemberLike[];
}

export function memberKey(m: LineageMemberLike): string {
  return 'entity' in m ? m.entity : m.node;
}

/** The key a member is aligned by across the recitations of a house: its `alignKey`, else its own key. */
export function alignmentKey(m: LineageMemberLike): string {
  return m.alignKey ?? memberKey(m);
}

/** The entity a member stands for: its own, or for a name-only member the entity its `alignKey` names. */
function alignedEntity(m: LineageMemberLike): string | undefined {
  return 'entity' in m ? m.entity : m.alignKey !== undefined && ENTITY_ID.test(m.alignKey) ? m.alignKey : undefined;
}

/** The key of the member a recitation member follows: its `parent`, or the member listed before it. Undefined for the first member and in a catalogue. */
export function parentKey(lineage: Pick<LineageLike, 'kind' | 'members'>, index: number): string | undefined {
  if (lineage.kind === 'catalogue' || index <= 0) return undefined;
  return lineage.members[index].parent ?? memberKey(lineage.members[index - 1]);
}

/* ---------- Checks ---------- */

interface LineageEntity {
  id: string;
  type: string;
  bonds?: readonly AuthoredBond[];
}

/**
 * The rules a lineage must keep against the rest of the archive. The shape of one file (unique members, a link on
 * every member after the first, a located source) is in LineageSchema; its citation is checked with every other
 * citation in load.ts. `houses` holds the ids of content/houses.yaml; a house that is no row of it must be an entity.
 */
export function checkLineages(lineages: readonly LineageLike[], entities: ReadonlyMap<string, LineageEntity>, tellings: ReadonlySet<string>, houses: ReadonlySet<string> = new Set()): { id: string; message: string }[] {
  const problems: { id: string; message: string }[] = [];
  /** Slug -> the entities that carry it, whatever their type. */
  const slugs = new Map<string, string[]>();
  for (const id of entities.keys()) {
    const slug = id.slice(id.indexOf('.') + 1);
    slugs.set(slug, [...(slugs.get(slug) ?? []), id]);
  }
  for (const l of lineages) {
    const problem = (message: string) => problems.push({ id: l.id, message });
    if (l.house.startsWith('house.')) {
      if (!houses.has(l.house)) problem(`house: unknown house ${l.house}; houses are registered in content/houses.yaml`);
    } else if (!entities.has(l.house)) problem(`house: unknown entity ${l.house}`);
    l.sharedBonds?.forEach((b, i) => {
      const target = entities.get(b.target);
      if (!target) problem(`sharedBonds[${i}]: unknown entity ${b.target}`);
      else if (target.type !== 'person') problem(`sharedBonds[${i}]: ${b.target} is a ${target.type}; a bond joins two persons`);
    });
    if (!tellings.has(l.telling)) problem(`unknown telling ${l.telling}; tellings are registered in content/tellings.yaml`);
    l.members.forEach((m, i) => {
      const at = `members[${i}]`;
      /** The person a member's mother or begetter names, when it names an existing person entity. */
      const named = (field: 'mother' | 'begetter') => {
        const ref = m[field];
        if (!ref || !('entity' in ref)) return undefined;
        const p = entities.get(ref.entity);
        if (!p) problem(`${at}: ${field}: unknown entity ${ref.entity}`);
        else if (p.type !== 'person') problem(`${at}: ${field}: ${ref.entity} is a ${p.type}; a ${field} is a person`);
        else return p.id;
        return undefined;
      };
      const mother = named('mother');
      const begetter = named('begetter');
      if ('node' in m && m.alignKey !== undefined && ENTITY_ID.test(m.alignKey)) {
        const aligned = entities.get(m.alignKey);
        if (!aligned) problem(`${at}: alignKey: unknown entity ${m.alignKey}`);
        else if (aligned.type !== 'person') problem(`${at}: alignKey: ${m.alignKey} is a ${aligned.type}; the members of a lineage are persons`);
      }
      if ('node' in m) {
        const taken = slugs.get(m.node);
        if (taken) problem(`${at}: node ${m.node} has the slug of ${taken.join(', ')}; name the entity instead (entity: ${taken[0]}), so one figure is never both a page and a name-only node`);
        return;
      }
      const e = entities.get(m.entity);
      if (!e) {
        problem(`${at}: unknown entity ${m.entity}`);
        return;
      }
      if (e.type !== 'person') problem(`${at}: ${m.entity} is a ${e.type}; the members of a lineage are persons`);
      const narrated = (e.bonds ?? []).filter((b) => b.bond === 'child-of' && b.telling === l.telling && b.speaker === undefined && holdsInTelling(b.status));
      const childOf = (parent: string, role?: string) => narrated.some((b) => b.target === parent && (role === undefined || b.role === role));
      if (mother !== undefined && !childOf(mother, 'mother')) problem(`${at}: the lineage names ${mother} as the mother of ${m.entity}, but ${m.entity} has no child-of bond to ${mother} as mother in telling ${l.telling}; a lineage never creates a bond, so author the bond on the entity`);
      if (begetter !== undefined && !narrated.some((b) => b.target === begetter && (b.parentage === 'begetter' || b.parentage === 'divine'))) {
        problem(`${at}: the lineage names ${begetter} as the begetter of ${m.entity}, but ${m.entity} has no child-of bond to ${begetter} of parentage begetter or divine in telling ${l.telling}; a lineage never creates a bond, so author the bond on the entity`);
      }
      const follows = parentKey(l, i);
      // An unknown predecessor is reported on its own line; the child link cannot be judged against it.
      if (!isChildLink(m.link) || follows === undefined || !entities.has(follows)) return;
      if (!childOf(follows)) {
        const said = narrated.filter((b) => b.role === 'father' && b.parentage === 'birth').map((b) => b.target);
        problem(
          `${at}: ${m.entity} follows ${follows} as its ${m.link}, but ${m.entity} has no child-of bond to ${follows} in telling ${l.telling}` +
            (said.length ? ` (its birth father there is ${said.join(', ')})` : '') +
            '; a lineage never creates a bond, so author the bond on the entity, or use link successor or descendant',
        );
      }
    });
    for (const d of catalogueDisagreements(l, entities)) problem(`${d.entity}: ${d.message}`);
  }
  // Across the recitations of a house, a figure is one row: an entity has one alignment key, and a key one entity.
  const byHouse = new Map<string, { keyOf: Map<string, { key: string; lineage: string }>; entityOf: Map<string, { entity: string; lineage: string }> }>();
  for (const l of lineages) {
    if (l.kind === 'catalogue') continue;
    let house = byHouse.get(l.house);
    if (!house) byHouse.set(l.house, (house = { keyOf: new Map(), entityOf: new Map() }));
    l.members.forEach((m, i) => {
      const entity = alignedEntity(m);
      if (entity === undefined) return;
      const key = alignmentKey(m);
      const at = `members[${i}]`;
      const keyed = house.keyOf.get(entity);
      if (keyed && keyed.key !== key) problems.push({ id: l.id, message: `${at}: ${entity} aligns as ${key} here and as ${keyed.key} in ${keyed.lineage}; an entity has one alignment key in every recitation of house ${l.house}` });
      else if (!keyed) house.keyOf.set(entity, { key, lineage: l.id });
      const held = house.entityOf.get(key);
      if (held && held.entity !== entity) problems.push({ id: l.id, message: `${at}: alignment key ${key} stands for ${entity} here and for ${held.entity} in ${held.lineage}; one alignment key stands for one entity in house ${l.house}` });
      else if (!held) house.entityOf.set(key, { entity, lineage: l.id });
    });
  }
  return problems;
}

/* ---------- Alignment ---------- */

/** One recitation's entry for an aligned figure. */
export interface AlignedCell {
  /** 1-based place in the recitation. */
  position: number;
  link?: LineageLink;
  /** The name as this recitation gives a name-only node. Absent for an entity, whose name is its own. */
  name?: LineageName;
  /** True when this recitation places the figure out of the aligned order: before a figure the row order puts it after. */
  displaced?: true;
}

export interface AlignedRow {
  /** Entity id, or node key. Members joined by an `alignKey` share one row, keyed by the entity among them when there is one. */
  key: string;
  entity: boolean;
  /** One cell per recitation, in the order of `lineages`; null where the recitation does not name the figure (a gap). */
  cells: (AlignedCell | null)[];
}

export interface LineageAlignment {
  house: string;
  /** The recitations compared, in column order. */
  lineages: string[];
  rows: AlignedRow[];
}

/** The longest common subsequence of two key lists, as index pairs. */
function commonOrder(a: readonly string[], b: readonly string[]): [number, number][] {
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Aligns the recitations of one house, in the order given (the caller puts the default telling first); catalogues
 * are left out, since a list of names has no order of descent. A figure is matched across recitations by its
 * `alignKey` where it has one, else by its entity id or node key, and gets one row (checkLineages keeps one row per
 * entity: one alignment key per entity, one entity per alignment key). Rows follow the first recitation; a
 * figure only a later recitation names is placed after the nearest figure before it that both share. Where two
 * recitations order shared figures differently, the row keeps the earlier recitation's order and the later one's
 * cell is marked `displaced`.
 */
export function alignLineages(house: string, all: readonly LineageLike[]): LineageAlignment {
  const lineages = all.filter((l) => l.kind !== 'catalogue');
  let order: string[] = [];
  for (const l of lineages) {
    const keys = l.members.map(alignmentKey);
    const matched = commonOrder(order, keys);
    const placed = new Set(order);
    const next: string[] = [];
    let from = 0;
    let taken = 0;
    // Walk the matched pairs: before each, the rows the earlier recitations hold alone, then this recitation's new figures.
    for (const [i, j] of [...matched, [order.length, keys.length] as [number, number]]) {
      next.push(...order.slice(from, i));
      for (const key of keys.slice(taken, j)) if (!placed.has(key)) next.push(key);
      if (i < order.length) next.push(order[i]);
      from = i + 1;
      taken = j + 1;
    }
    order = next;
  }
  const rowOf = new Map(order.map((key, i) => [key, i]));
  /** Alignment key -> the entity a recitation names under it, or a bare name's alignKey names, so a row that joins an entity and a bare name links the entity. */
  const entityOf = new Map<string, string>();
  for (const l of lineages) {
    for (const m of l.members) {
      const entity = alignedEntity(m);
      if (entity !== undefined && !entityOf.has(alignmentKey(m))) entityOf.set(alignmentKey(m), entity);
    }
  }
  const rows: AlignedRow[] = order.map((key) => ({ key: entityOf.get(key) ?? key, entity: entityOf.has(key), cells: lineages.map(() => null) }));
  lineages.forEach((l, column) => {
    let highest = -1;
    l.members.forEach((m, i) => {
      const row = rowOf.get(alignmentKey(m))!;
      const cell: AlignedCell = { position: i + 1 };
      if (m.link) cell.link = m.link;
      if ('node' in m) cell.name = m.name;
      if (row < highest) cell.displaced = true;
      highest = Math.max(highest, row);
      rows[row].cells[column] = cell;
    });
  });
  return { house, lineages: lineages.map((l) => l.id), rows };
}

/**
 * The recitations of each house, the default telling's first and the rest by registry order of their telling, then id.
 * `tellingOrder` lists the telling ids with the default first.
 */
export function lineagesByHouse<T extends LineageLike>(lineages: readonly T[], tellingOrder: readonly string[]): Map<string, T[]> {
  const rank = (l: T) => {
    const i = tellingOrder.indexOf(l.telling);
    return i < 0 ? tellingOrder.length : i;
  };
  const houses = new Map<string, T[]>();
  for (const l of [...lineages].sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) houses.set(l.house, [...(houses.get(l.house) ?? []), l]);
  return new Map([...houses].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
