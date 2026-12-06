/**
 * "Related reading" under an article: the other articles a reader of this one is most likely to want next, from what
 * the archive already records, with no hand-kept lists.
 *
 * Score of another article: 3 for each archive record both articles are about, 1 for each record it is about that is
 * related (a relation either way) to a record this one is about, and 1 for the same category. Ties go to the article
 * nearest in time (primary datings), then by title. Only articles with a score are listed, so an article never shows
 * an unrelated one to fill the space.
 */

import { primaryDating } from './lens';
import type { Entity } from './schema';

interface ArticleLike {
  category: string;
  slug: string;
  title: string;
  entities: readonly string[];
  datings: readonly { method: Entity['datings'][number]['method']; grade: Entity['datings'][number]['grade']; range: { earliest: number; latest: number; best?: number } }[];
}

export const RELATED_LIMIT = 4;

function middle(a: ArticleLike): number {
  const r = primaryDating(a.datings).range;
  return r.best ?? (r.earliest + r.latest) / 2;
}

export function relatedArticles<A extends ArticleLike>(
  g: { articles: readonly A[]; entities: ReadonlyMap<string, Pick<Entity, 'relations'>>; inbound: ReadonlyMap<string, readonly { from: string }[]> },
  article: A,
  limit = RELATED_LIMIT,
): A[] {
  const own = new Set(article.entities);
  const near = new Set<string>();
  for (const id of own) {
    for (const r of g.entities.get(id)?.relations ?? []) near.add(r.target);
    for (const r of g.inbound.get(id) ?? []) near.add(r.from);
  }
  for (const id of own) near.delete(id);
  const at = middle(article);
  return g.articles
    .filter((b) => b.category !== article.category || b.slug !== article.slug)
    .map((b) => {
      const shared = b.entities.filter((id) => own.has(id)).length;
      const linked = b.entities.filter((id) => near.has(id)).length;
      return { b, score: 3 * shared + linked + (b.category === article.category ? 1 : 0), distance: Math.abs(middle(b) - at) };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.distance - y.distance || x.b.title.localeCompare(y.b.title))
    .slice(0, limit)
    .map((x) => x.b);
}
