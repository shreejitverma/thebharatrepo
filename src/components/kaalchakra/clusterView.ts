/**
 * How the Kaalchakra views treat wheel clusters (src/lib/content/clusters.ts): a cluster is one mark, one list group
 * and one panel, and its members stay reachable through the group and the panel.
 *
 * Pure functions over the core items, so the views and their tests share one rule. Without clusters every function
 * returns its input unchanged in content and order, so an archive with no cluster draws exactly as before.
 */

import type { KcCoreItem } from '@/lib/content/kaalchakra';

type Clustered = Pick<KcCoreItem, 'id' | 'cluster' | 'members'>;

/**
 * The marks the wheel, the River and the Map draw from the matching entries: every match outside a cluster, and a
 * cluster when it matches itself or any of its members does (the cluster stands for them). `all` is the whole index
 * and fixes the order; `matched` is the set of ids that pass the filters (a cluster in it passed them itself), and
 * `eligible` says whether a cluster brought in by its members can be drawn (its ring is shown).
 */
export function drawnMarks<T extends Clustered>(all: readonly T[], matched: ReadonlySet<string>, eligible: (cluster: T) => boolean): T[] {
  const hit = new Set<string>();
  for (const i of all) if (i.cluster !== undefined && matched.has(i.id)) hit.add(i.cluster);
  return all.filter((i) => i.cluster === undefined && (matched.has(i.id) || (i.members !== undefined && hit.has(i.id) && eligible(i))));
}

/**
 * The entries the drawn marks stand for, never a cluster itself: an entry outside a cluster stands for itself, and a
 * cluster for its members that match, or, when the cluster matches the filters itself, for every member `shown`
 * accepts (its kind is shown). `byId` resolves member ids.
 */
export function markedEntries<T extends Clustered>(drawn: readonly T[], byId: ReadonlyMap<string, T>, matched: ReadonlySet<string>, shown: (member: T) => boolean): T[] {
  return drawn.flatMap((i) => {
    if (i.members === undefined) return [i];
    return i.members.map((id) => byId.get(id)!).filter((m) => matched.has(m.id) || (matched.has(i.id) && shown(m)));
  });
}

/** One row of the List view: an entry, or a cluster with the members that pass the filters, in time order. */
export type ListRow<T> = { item: T; members?: undefined } | { item: T; members: T[] };

/**
 * The rows of the List view, in the order of `drawn` (the marks, which hold each cluster once): an entry outside a
 * cluster is a row of its own, and a cluster is one row grouping `entries` that name it. A cluster with no entry left
 * after the filters is left out, so the list never shows an empty group.
 */
export function listRows<T extends Clustered>(drawn: readonly T[], entries: readonly T[]): ListRow<T>[] {
  const byCluster = new Map<string, T[]>();
  for (const e of entries) if (e.cluster !== undefined) byCluster.set(e.cluster, [...(byCluster.get(e.cluster) ?? []), e]);
  return drawn.flatMap((item): ListRow<T>[] => {
    if (item.members === undefined) return [{ item }];
    const members = byCluster.get(item.id);
    return members?.length ? [{ item, members }] : [];
  });
}

/** The List view's rows as the arrow keys step through them: each cluster, then its members. */
export function listOrder<T>(rows: readonly ListRow<T>[]): T[] {
  return rows.flatMap((r) => (r.members ? [r.item, ...r.members] : [r.item]));
}

/**
 * The mark that stands for a selection in a view that draws marks: the selection's cluster when it is a member, so
 * selecting a member from the cluster's panel still points the wheel at the cluster. Otherwise the selection itself.
 */
export function markFor(selected: Pick<KcCoreItem, 'id' | 'cluster'> | undefined): string | null {
  return selected ? (selected.cluster ?? selected.id) : null;
}
