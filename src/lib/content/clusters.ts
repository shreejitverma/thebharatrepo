/**
 * Wheel clusters (content/clusters.yaml): which entities a cluster gathers, and the checks of the registry.
 *
 * A story corpus told in traditional reckoning puts dozens of entries at the same point of the Kaalchakra. A cluster
 * draws them as one mark with a count. Its rule is fixed and has two parts, both required:
 *
 *   the entity's `corpus` names the cluster's corpus, and
 *   every dating of the entity is a traditional reckoning.
 *
 * So an entity of the corpus that scholarship dates (a text, a festival, a modern dispute, a retelling) is never
 * clustered and keeps its own mark at its scholarly date. Members keep their pages and their datings unchanged.
 *
 * Client-safe: no zod, no Node modules.
 */

import { isTraditional, type DatingMethod, type Kind } from './labels';

export interface ClusterLike {
  id: string;
  label: string;
  summary: string;
  hub: string;
  corpus: string;
  kind: Kind;
}

interface ClusterEntity {
  id: string;
  corpus?: readonly string[];
  datings: readonly { method: DatingMethod }[];
}

/** The id of a cluster's synthetic item in the Kaalchakra index. No entity type is called "cluster", so it cannot collide with an entity id. */
export function clusterItemId(cluster: Pick<ClusterLike, 'id'>): string {
  return `cluster.${cluster.id}`;
}

export function isClusterMember(e: ClusterEntity, cluster: Pick<ClusterLike, 'corpus'>): boolean {
  return (e.corpus ?? []).includes(cluster.corpus) && e.datings.every((d) => isTraditional(d.method));
}

/** Entity id -> the cluster that gathers it. An entity is in at most one cluster (checkClusters). */
export function clusterMembership(entities: Iterable<ClusterEntity>, clusters: readonly ClusterLike[]): Map<string, ClusterLike> {
  const out = new Map<string, ClusterLike>();
  for (const e of entities) {
    const cluster = clusters.find((c) => isClusterMember(e, c));
    if (cluster) out.set(e.id, cluster);
  }
  return out;
}

/**
 * Registry rules: ids are unique and one corpus has one cluster, so no entity can fall into two. A cluster that
 * gathers nothing is a warning, not an error: the registry row may be merged before the corpus's entities are.
 */
export function checkClusters(clusters: readonly ClusterLike[], entities: Iterable<ClusterEntity>): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ids = new Set<string>();
  const corpora = new Map<string, string>();
  const list = [...entities];
  for (const c of clusters) {
    if (ids.has(c.id)) errors.push(`duplicate cluster id ${c.id}`);
    ids.add(c.id);
    const other = corpora.get(c.corpus);
    if (other && other !== c.id) errors.push(`cluster ${c.id} gathers the ${c.corpus} corpus, which cluster ${other} already gathers; one corpus has one cluster`);
    else corpora.set(c.corpus, c.id);
    if (!list.some((e) => isClusterMember(e, c))) {
      warnings.push(`cluster ${c.id} gathers no entity: none has corpus ${c.corpus} and only traditional datings`);
    }
  }
  return { errors, warnings };
}

/* ---------- The Kaalchakra index (kaalchakra.ts) ---------- */

/** What a view draws a mark for: every cluster, and every entry outside a cluster. */
export function drawnItems<T extends { cluster?: string }>(items: readonly T[]): T[] {
  return items.filter((i) => i.cluster === undefined);
}

/** The entities of the index, without the clusters' synthetic items: what a list of entries, or a neighbour in time, is taken from. */
export function entryItems<T extends { members?: readonly string[] }>(items: readonly T[]): T[] {
  return items.filter((i) => i.members === undefined);
}
