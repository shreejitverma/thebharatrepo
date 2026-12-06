/** Page paths of archive records. A plain module with no dependencies, so the browser can import it. */

/** Page of an entity: event.slug -> /archive/event/slug. */
export function entityHref(id: string): string {
  const [type, slug] = id.split('.');
  return `/archive/${type}/${slug}`;
}

/** Page of a source and everything that cites it: src.<slug> -> /sources/<slug>. */
export function sourceHref(id: string): string {
  return `/sources/${id.replace(/^src\./, '')}`;
}
