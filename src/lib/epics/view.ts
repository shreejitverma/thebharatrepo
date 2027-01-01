/**
 * Small helpers the epic pages share: names and telling labels in the page's language.
 * Server only (it reads the content graph).
 */

import { joinList, plural } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales';
import type { LocalizedGraph } from '../content/translations';
import { labelKey, langAttr } from '../content/translations';
import { entityHref } from '../content/hrefs';
import { parseNodeRef } from '../content/kinship';
import type { TellingLabel } from '@/components/epics/Cite';
import { hubLineages } from './houses';
import { HUBS, lineageHref } from './hubs';

type Graph = Pick<LocalizedGraph, 'entities' | 'tellings' | 'lineages' | 'houses' | 'lang' | 'locale'>;

/** The names of tellings in the page's language; one without a translation is English and carries lang="en". */
export function tellingLabeller(g: Graph): (id: string) => TellingLabel {
  return (id) => ({ label: g.tellings.get(id)?.label ?? id, lang: langAttr(g, labelKey('telling', id)) });
}

export interface PersonRef {
  id: string;
  name: string;
  /** The few words that tell them from a namesake (names.qualifier), in the same language as the name. */
  qualifier?: string;
  /** Path of the person's page in the page's language; for a name-only member of a lineage, its place on the lineage's page, if a hub shows that lineage. */
  href?: string;
  lang?: string;
}

/** "as Lomasha tells it", for one teller or several. */
export function saidBy(tellers: readonly string[], person: (id: string) => { name: string }, i18n: PageI18n): string {
  return plural(i18n.locale, tellers.length, i18n.t.epic.telling.tells, { names: joinList(i18n.locale, tellers.map((x) => person(x).name)) });
}

/** The id of a name-only lineage member's line on the lineage's page. */
export function memberAnchor(node: string): string {
  return `member-${node}`;
}

/** A person of a family or a tree: an entity, or a name-only member of a lineage (a node reference, kinship.ts nodeRef), which has no page of its own. */
export function personRef(g: Graph, id: string, href: (path: string) => string): PersonRef {
  const node = parseNodeRef(id);
  if (node) {
    const lineage = g.lineages.find((l) => l.id === node.lineage);
    const member = lineage?.members.find((m) => 'node' in m && m.node === node.node);
    const page = lineagePageHref(g, node.lineage, href);
    return {
      ...namedRef(g, member && 'node' in member ? member.name : { en: node.node }),
      id,
      href: page ? `${page}#${memberAnchor(node.node)}` : undefined,
    };
  }
  const e = g.entities.get(id);
  return { id, name: e?.names.en ?? id, ...(e?.names.qualifier ? { qualifier: e.names.qualifier } : {}), href: href(entityHref(id)), lang: e ? langAttr(g, id) : undefined };
}

/** A person in full, as an accessible name gives them: "Bahlika (son of Pratipa), elder brother of Shantanu". */
export function fullName(p: Pick<PersonRef, 'name' | 'qualifier'>): string {
  return p.qualifier ? `${p.name}, ${p.qualifier}` : p.name;
}

/**
 * A name an author wrote for someone or something without a record (a name-only king or member of a lineage, a realm, a side): the Devanagari
 * name on a page in Hindi where there is one, else the English name, tagged as English there. It links nowhere.
 */
export function namedRef(g: Pick<LocalizedGraph, 'locale'>, name: { en: string; native?: string }): PersonRef {
  if (g.locale === DEFAULT_LOCALE) return { id: name.en, name: name.en };
  return name.native ? { id: name.en, name: name.native } : { id: name.en, name: name.en, lang: LOCALES[DEFAULT_LOCALE].htmlLang };
}

/** The page of a lineage in the page's language, under the first hub that shows it; undefined when no hub does. */
export function lineagePageHref(g: Pick<LocalizedGraph, 'entities' | 'lineages' | 'houses'>, lineageId: string, href: (path: string) => string): string | undefined {
  const lineage = g.lineages.find((l) => l.id === lineageId);
  const hub = lineage && HUBS.find((h) => hubLineages({ entities: g.entities, houses: g.houses, lineages: [lineage] }, h).length);
  return hub ? href(lineageHref(hub, lineageId)) : undefined;
}

/** The name of a house a lineage names, in the page's language: its row of the houses registry, else the entity an older lineage names, else its id. `langAttr(g, house)` is its language. */
export function houseLabel(g: Pick<LocalizedGraph, 'houses' | 'entities'>, house: string): string {
  return g.houses.get(house)?.label ?? g.entities.get(house)?.names.en ?? house;
}
