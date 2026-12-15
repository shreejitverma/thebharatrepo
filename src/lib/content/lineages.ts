/**
 * Lineages: the integrity checks of content/lineages/ and the alignment of the recitations of one house.
 *
 * A lineage is one recitation: the line of a house as one telling gives it at one place. Texts disagree about a
 * line (names dropped, added or in another order), so each recitation is its own record and none is corrected to
 * match another. A lineage never creates a bond: a `son` link between two entities must already be a child-of bond
 * in the same telling, which is checked here.
 *
 * Pure functions with type-only imports of the schema, so the Cloudflare Worker aligns recitations from the open
 * data export with the same code (src/lib/mcp/archive.ts).
 */

import type { AuthoredBond } from './kinship';
import type { LineageLink } from './labels';

export interface LineageName {
  en: string;
  iast?: string;
  native?: string;
}

export type LineageMemberLike = { entity: string; link?: LineageLink } | { node: string; name: LineageName; link?: LineageLink };

export interface LineageLike {
  id: string;
  house: string;
  telling: string;
  members: readonly LineageMemberLike[];
}

export function memberKey(m: LineageMemberLike): string {
  return 'entity' in m ? m.entity : m.node;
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
 * citation in load.ts.
 */
export function checkLineages(lineages: readonly LineageLike[], entities: ReadonlyMap<string, LineageEntity>, tellings: ReadonlySet<string>): { id: string; message: string }[] {
  const problems: { id: string; message: string }[] = [];
  /** Slug -> the entities that carry it, whatever their type. */
  const slugs = new Map<string, string[]>();
  for (const id of entities.keys()) {
    const slug = id.slice(id.indexOf('.') + 1);
    slugs.set(slug, [...(slugs.get(slug) ?? []), id]);
  }
  for (const l of lineages) {
    const problem = (message: string) => problems.push({ id: l.id, message });
    if (!entities.has(l.house)) problem(`house: unknown entity ${l.house}`);
    if (!tellings.has(l.telling)) problem(`unknown telling ${l.telling}; tellings are registered in content/tellings.yaml`);
    l.members.forEach((m, i) => {
      const at = `members[${i}]`;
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
      const before = l.members[i - 1];
      // An unknown predecessor is reported on its own line; the son link cannot be judged against it.
      if (m.link !== 'son' || !before || !('entity' in before) || !entities.has(before.entity)) return;
      const fathers = (e.bonds ?? []).filter((b) => b.bond === 'child-of' && b.telling === l.telling);
      if (!fathers.some((b) => b.target === before.entity)) {
        const said = fathers.filter((b) => b.role === 'father' && b.parentage === 'birth').map((b) => b.target);
        problem(
          `${at}: ${m.entity} follows ${before.entity} as its son, but ${m.entity} has no child-of bond to ${before.entity} in telling ${l.telling}` +
            (said.length ? ` (its birth father there is ${said.join(', ')})` : '') +
            '; a lineage never creates a bond, so author the bond on the entity, or use link successor or descendant',
        );
      }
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
  /** Entity id, or node key. */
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
 * Aligns the recitations of one house, in the order given (the caller puts the default telling first). A figure is
 * matched across recitations by its entity id or node key and gets one row. Rows follow the first recitation; a
 * figure only a later recitation names is placed after the nearest figure before it that both share. Where two
 * recitations order shared figures differently, the row keeps the earlier recitation's order and the later one's
 * cell is marked `displaced`.
 */
export function alignLineages(house: string, lineages: readonly LineageLike[]): LineageAlignment {
  let order: string[] = [];
  for (const l of lineages) {
    const keys = l.members.map(memberKey);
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
  const rows: AlignedRow[] = order.map((key) => ({ key, entity: key.includes('.'), cells: lineages.map(() => null) }));
  lineages.forEach((l, column) => {
    let highest = -1;
    l.members.forEach((m, i) => {
      const row = rowOf.get(memberKey(m))!;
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
