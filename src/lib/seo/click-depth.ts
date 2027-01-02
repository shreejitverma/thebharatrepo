/**
 * Click depth over built HTML, as a crawler that reads static links finds it: the fewest <a href> steps from the home
 * page to each page. scripts/check-click-depth.ts runs it over the static export and fails the build when an indexable
 * archive record is deeper than MAX_RECORD_DEPTH.
 *
 * Followed: same-site links with no query string, in a page whose robots meta does not say nofollow, on an <a> whose
 * rel does not say nofollow. A fragment is dropped (/archive#event is /archive). Not followed: other sites, links with a
 * query string (crawlers are kept off those by robots.txt, and no page of record is one), and anything that is not
 * an <a>, such as links a script adds after load.
 */

import { detach } from './detach';
import { decodeEntities } from './audit';

/** Home page, a type's A to Z listing (in the footer of every page), the listing's page, the record. */
export const MAX_RECORD_DEPTH = 3;

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? decodeEntities(m[1]) : null;
}

/** The site path a link leads to, or null when a crawler following static links would not follow it there. */
export function linkTarget(href: string, site: string): string | null {
  let target = href.trim();
  if (target.startsWith(site)) target = target.slice(site.length) || '/';
  if (!target.startsWith('/') || target.startsWith('//')) return null;
  target = target.replace(/#.*$/, '');
  if (target.includes('?')) return null;
  return target === '' ? null : target.length > 1 ? target.replace(/\/+$/, '') : target;
}

/** The site paths a page links to with static links a crawler follows, each once, in document order. */
export function followedLinks(html: string, site: string): string[] {
  const robots = [...html.matchAll(/<meta\s[^>]*>/gi)].map((m) => m[0]).find((m) => attr(m, 'name')?.toLowerCase() === 'robots');
  if (robots && /\b(?:nofollow|none)\b/i.test(attr(robots, 'content') ?? '')) return [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\s[^>]*>/gi)) {
    const tag = m[0];
    if (/\bnofollow\b/i.test(attr(tag, 'rel') ?? '')) continue;
    const href = attr(tag, 'href');
    const target = href === null ? null : linkTarget(href, site);
    if (target) seen.add(target);
  }
  return detach([...seen]);
}

/**
 * Breadth-first click depth from `start`: page path to the fewest clicks that reach it. `links` returns the paths a
 * page links to, or undefined when no such page was built (a dead end, left out of the result).
 */
export function clickDepths(start: string, links: (path: string) => readonly string[] | undefined): Map<string, number> {
  const depth = new Map<string, number>();
  if (links(start) === undefined) return depth;
  depth.set(start, 0);
  let frontier = [start];
  for (let d = 1; frontier.length; d++) {
    const next: string[] = [];
    for (const page of frontier) {
      for (const target of links(page) ?? []) {
        if (depth.has(target) || links(target) === undefined) continue;
        depth.set(target, d);
        next.push(target);
      }
    }
    frontier = next;
  }
  return depth;
}
