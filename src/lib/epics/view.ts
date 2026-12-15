/**
 * Small helpers the epic pages share: names and telling labels in the page's language.
 * Server only (it reads the content graph).
 */

import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales';
import type { LocalizedGraph } from '../content/translations';
import { langAttr } from '../content/translations';
import { entityHref } from '../content/hrefs';
import type { TellingLabel } from '@/components/epics/Cite';

type Graph = Pick<LocalizedGraph, 'entities' | 'tellings' | 'lang' | 'locale'>;

/** The registry's labels are English: on a page in another language they carry lang="en". */
export function tellingLabeller(g: Graph): (id: string) => TellingLabel {
  const lang = g.locale === DEFAULT_LOCALE ? undefined : LOCALES[DEFAULT_LOCALE].htmlLang;
  return (id) => ({ label: g.tellings.get(id)?.label ?? id, lang });
}

export interface PersonRef {
  id: string;
  name: string;
  /** Path of the person's page in the page's language. */
  href: string;
  lang?: string;
}

export function personRef(g: Graph, id: string, href: (path: string) => string): PersonRef {
  const e = g.entities.get(id);
  return { id, name: e?.names.en ?? id, href: href(entityHref(id)), lang: e ? langAttr(g, id) : undefined };
}
