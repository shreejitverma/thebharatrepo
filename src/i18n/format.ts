/**
 * Message formatting. Client-safe and dependency-free.
 *
 * Messages are plain strings with {name} placeholders; a message that depends on a count is an object of
 * CLDR plural categories ({ "one": "...", "other": "..." }) chosen with Intl.PluralRules. That covers every
 * string the interface needs without an ICU message parser.
 */

import type { Locale } from './locales';

export type Vars = Record<string, string | number>;

/** A count-dependent message: one template per CLDR plural category the language uses, always with `other`. */
export type PluralForms = { other: string } & Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>>;

export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;

/** Replaces each {name} with its value. An unknown placeholder throws: a literal "{count}" on a page is worse. */
export function fmt(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (_all, name: string) => {
    if (!(name in vars)) throw new Error(`message "${template}" needs a value for {${name}}`);
    return String(vars[name]);
  });
}

const rules = new Map<string, Intl.PluralRules>();

function pluralRules(locale: Locale, type: Intl.PluralRuleType): Intl.PluralRules {
  const key = `${locale}:${type}`;
  let r = rules.get(key);
  if (!r) rules.set(key, (r = new Intl.PluralRules(locale, { type })));
  return r;
}

/** Picks the form for `count` in the locale's plural rules and fills it; {count} is always available. */
export function plural(locale: Locale, count: number, forms: PluralForms, vars: Vars = {}, type: Intl.PluralRuleType = 'cardinal'): string {
  const form = forms[pluralRules(locale, type).select(count) as keyof PluralForms] ?? forms.other;
  return fmt(form, { count, ...vars });
}

/** A calendar day written out, from its YYYY-MM-DD: "22 November 2026" in English, in the locale's own way otherwise. */
export function longDate(locale: Locale, day: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

const lists = new Map<Locale, Intl.ListFormat>();

/** Joins names as a sentence lists them: "A, B and C" in English (no serial comma, the archive's style), in the locale's own way otherwise. */
export function joinList(locale: Locale, items: readonly string[]): string {
  let f = lists.get(locale);
  if (!f) lists.set(locale, (f = new Intl.ListFormat(locale === 'en' ? 'en-GB' : locale, { type: 'conjunction' })));
  return f.format(items);
}
