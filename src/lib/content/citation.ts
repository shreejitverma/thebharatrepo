/**
 * Plain-text citation of a source record. A module with no runtime dependencies (the Source type is erased), so the
 * pages, the Markdown renditions and the Cloudflare Worker's MCP server (src/lib/mcp/) format a work the same way.
 */

import type { Source } from './schema';

/** The fields a citation is made from: a Source as the content loader or the open data export (archive.json) has it. */
export type CitableSource = Pick<Source, 'authors' | 'editors' | 'title'> & Partial<Pick<Source, 'corpus' | 'publisher' | 'year' | 'journal' | 'volume' | 'pages'>>;

/** Human-readable citation, plain text. */
export function formatSource(s: CitableSource): string {
  const people = s.authors.length ? s.authors : s.editors.map((e) => `${e} (ed.)`);
  const who = people.length > 3 ? `${people[0]} et al.` : people.join(', ');
  const parts = [who || s.corpus || s.publisher, s.year ? `(${s.year})` : undefined, s.title];
  const venue = [s.journal, s.volume, s.pages].filter(Boolean).join(', ');
  if (venue) parts.push(venue);
  if (s.publisher && who) parts.push(s.publisher);
  return parts.filter(Boolean).join('. ').replace(/\.\./g, '.');
}
