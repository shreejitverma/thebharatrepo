/**
 * Search records for the name-only members of lineages (content/lineages/): figures a recitation or catalogue names and
 * the archive has no record of. They have no page, so each record opens the member's line on the lineage's page. Built
 * into the Pagefind index by scripts/build-search.ts, one set per language.
 *
 * A figure several lineages of one house name is one record, which opens the first of them. Two members are the same
 * figure here when they share a house and a name as search compares names (exactKey), so namesakes within one house
 * share a record too.
 *
 * Only the names are searchable. Pagefind matches a record's metadata as well as its content, at any weight, so the
 * house is a filter value, which a result carries and no query matches: in the text or the metadata it would make a
 * search for "Kuru" return every member of the Kuru house.
 *
 * The names go in the `exact` filter under a mark of their own, so a search for exactly that name lists the figure
 * after every record that bears it and before pages that only mention it.
 */

import { localePath } from '../../i18n/locales';
import type { LocalizedGraph } from '../content/translations';
import { hubLineages } from '../epics/houses';
import { HUBS, lineageHref } from '../epics/hubs';
import { houseLabel, memberAnchor } from '../epics/view';
import { exactKey, nameOnlyValues } from './normalise';
import { HOUSE_FILTER } from './pagefind';

/** The `kind` of these records (a facet value; src/lib/search/facets.ts). */
export const LINEAGE_NAME_KIND = 'lineage-name';

export interface LineageNameRecord {
  /** Path of the member's line, in the page's language. */
  url: string;
  /** The figure's names. */
  content: string;
  meta: { title: string; kind: string };
  filters: Record<string, string[]>;
  sort: { title: string };
  /** Its values in the name index (./names.ts). */
  values: string[];
  /** The keys they hash, for the build's collision check. */
  keys: string[];
}

export function lineageNameRecords(g: LocalizedGraph): LineageNameRecord[] {
  const found = new Map<string, { url: string; house: string; names: Set<string> }>();
  const listed = new Set<string>();
  for (const hub of HUBS) {
    for (const l of hubLineages(g, hub)) {
      // A lineage two hubs show is indexed once, under the first, as its links elsewhere are.
      if (listed.has(l.id)) continue;
      listed.add(l.id);
      for (const m of l.members) {
        if (!('node' in m)) continue;
        const key = `${l.house} ${exactKey(m.name.en)}`;
        let r = found.get(key);
        if (!r) found.set(key, (r = { url: `${localePath(g.locale, lineageHref(hub, l.id))}#${memberAnchor(m.node)}`, house: houseLabel(g, l.house), names: new Set([m.name.en]) }));
        for (const n of [m.name.iast, m.name.native]) if (n) r.names.add(n);
      }
    }
  }
  return [...found.values()].map((r) => {
    const names = [...r.names];
    const [title] = names;
    return {
      url: r.url,
      content: names.join(' '),
      meta: { title, kind: LINEAGE_NAME_KIND },
      filters: { kind: [LINEAGE_NAME_KIND], [HOUSE_FILTER]: [r.house] },
      values: nameOnlyValues(names),
      sort: { title: title.toLowerCase() },
      keys: [...new Set(names.map(exactKey).filter(Boolean))],
    };
  });
}
