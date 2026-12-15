/**
 * The message catalogue: every interface string, by language and namespace.
 *
 * English (src/i18n/messages/en/*.json) is the source of truth and gives the catalogue its type, so a
 * language that lacks a key fails `tsc`, and src/i18n/messages.test.ts fails on any missing or extra key,
 * unknown placeholder or missing plural form, including in a language added later.
 *
 * Server components read a namespace with getMessages(locale) and pass only the strings a client component
 * needs as props, so no page ships another language's strings or a namespace it does not use.
 * Three English files are imported by client code as defaults for the interface that is not translated yet (the
 * interactive Kaalchakra): labels.json and shared.json, and map.json in the Map view's own chunk. Keep them small:
 * every byte of them is in the browser bundle.
 *
 * To add a language: add it to LOCALES (locales.ts), copy messages/en/ to messages/<code>/, translate the
 * values, and register the directory below. See docs/i18n.md.
 */

import type { TimeFormat } from '../lib/time';
import { LOCALES, type Locale } from './locales';

import enArchive from './messages/en/archive.json';
import enArticle from './messages/en/article.json';
import enCommon from './messages/en/common.json';
import enComponents from './messages/en/components.json';
import enDebates from './messages/en/debates.json';
import enEntity from './messages/en/entity.json';
import enEpic from './messages/en/epic.json';
import enHome from './messages/en/home.json';
import enKaalchakra from './messages/en/kaalchakra.json';
import enLabels from './messages/en/labels.json';
import enMap from './messages/en/map.json';
import enLearn from './messages/en/learn.json';
import enPages from './messages/en/pages.json';
import enSearch from './messages/en/search.json';
import enShared from './messages/en/shared.json';
import enSources from './messages/en/sources.json';
import enTime from './messages/en/time.json';

import hiArchive from './messages/hi/archive.json';
import hiArticle from './messages/hi/article.json';
import hiCommon from './messages/hi/common.json';
import hiComponents from './messages/hi/components.json';
import hiDebates from './messages/hi/debates.json';
import hiEntity from './messages/hi/entity.json';
import hiEpic from './messages/hi/epic.json';
import hiHome from './messages/hi/home.json';
import hiKaalchakra from './messages/hi/kaalchakra.json';
import hiLabels from './messages/hi/labels.json';
import hiMap from './messages/hi/map.json';
import hiLearn from './messages/hi/learn.json';
import hiPages from './messages/hi/pages.json';
import hiSearch from './messages/hi/search.json';
import hiShared from './messages/hi/shared.json';
import hiSources from './messages/hi/sources.json';
import hiTime from './messages/hi/time.json';

const en = {
  archive: enArchive,
  article: enArticle,
  common: enCommon,
  components: enComponents,
  debates: enDebates,
  entity: enEntity,
  epic: enEpic,
  home: enHome,
  kaalchakra: enKaalchakra,
  labels: enLabels,
  learn: enLearn,
  map: enMap,
  pages: enPages,
  search: enSearch,
  shared: enShared,
  sources: enSources,
  time: enTime,
};

/** The catalogue's shape: every namespace and key of the English source. */
export type Messages = typeof en;

const hi: Messages = {
  archive: hiArchive,
  article: hiArticle,
  common: hiCommon,
  components: hiComponents,
  debates: hiDebates,
  entity: hiEntity,
  epic: hiEpic,
  home: hiHome,
  kaalchakra: hiKaalchakra,
  labels: hiLabels,
  learn: hiLearn,
  map: hiMap,
  pages: hiPages,
  search: hiSearch,
  shared: hiShared,
  sources: hiSources,
  // Languages differ in their ordinal plural categories; TimeTerms types `ordinal` separately.
  time: hiTime as Messages['time'],
};

export const MESSAGES: Record<Locale, Messages> = { en, hi };

export function getMessages(locale: Locale): Messages {
  return MESSAGES[locale];
}

/** How dates are written in a language, for the formatters in src/lib/time. */
export function timeFormat(locale: Locale): TimeFormat {
  return { locale: LOCALES[locale].htmlLang, terms: MESSAGES[locale].time };
}
