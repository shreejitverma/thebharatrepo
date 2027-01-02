import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fmt, plural, PLURAL_CATEGORIES } from './format';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, isLocale, localePath, splitLocale } from './locales';
import { MESSAGES, getMessages, timeFormat } from './messages';
import { DATA_FILES } from '../lib/content/open-data';
import { switches } from '../lib/hosting/switches';
import { formatRange, formatYear } from '../lib/time';

type Tree = string | { [key: string]: Tree };

const isPlural = (node: Tree): node is Record<string, string> =>
  typeof node === 'object' && 'other' in node && Object.keys(node).every((k) => (PLURAL_CATEGORIES as readonly string[]).includes(k)) && Object.values(node).every((v) => typeof v === 'string');

const placeholders = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/** Every leaf of a catalogue as "path" -> the placeholders it uses; a plural object is one leaf. */
function leaves(node: Tree, prefix = '', out = new Map<string, { vars: string[]; text: string[] }>()) {
  if (typeof node === 'string') out.set(prefix, { vars: placeholders(node), text: [node] });
  else if (isPlural(node)) out.set(prefix, { vars: placeholders(Object.values(node).join(' ')), text: Object.values(node) });
  else for (const [k, v] of Object.entries(node)) leaves(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

const source = leaves(MESSAGES[DEFAULT_LOCALE] as unknown as Tree);

describe('message catalogue', () => {
  it('has messages in the source language', () => {
    expect(source.size).toBeGreaterThan(100);
  });

  it.each(LOCALE_CODES)('%s has every key of the source language and no other', (locale) => {
    const mine = leaves(MESSAGES[locale] as unknown as Tree);
    const missing = [...source.keys()].filter((k) => !mine.has(k));
    const extra = [...mine.keys()].filter((k) => !source.has(k));
    expect({ locale, missing, extra }).toEqual({ locale, missing: [], extra: [] });
  });

  it.each(LOCALE_CODES)('%s uses the same placeholders as the source language in every message', (locale) => {
    const mine = leaves(MESSAGES[locale] as unknown as Tree);
    const wrong = [...source].flatMap(([key, { vars }]) => {
      const got = mine.get(key)?.vars;
      return got && got.join() !== vars.join() ? [`${key}: {${got.join('}, {')}} instead of {${vars.join('}, {')}}`] : [];
    });
    expect(wrong).toEqual([]);
  });

  it.each(LOCALE_CODES)('%s leaves no message empty', (locale) => {
    const empty = [...leaves(MESSAGES[locale] as unknown as Tree)].filter(([, { text }]) => text.some((s) => !s.trim())).map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it.each(LOCALE_CODES)('%s gives every plural message the forms its plural rules select', (locale) => {
    const tag = LOCALES[locale].htmlLang;
    const cardinal = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
    const ordinal = new Intl.PluralRules(tag, { type: 'ordinal' }).resolvedOptions().pluralCategories;
    const incomplete: string[] = [];
    const walk = (node: Tree, prefix: string) => {
      if (typeof node === 'string') return;
      if (isPlural(node)) {
        // time.ordinal is the one ordinal message; every other plural message counts things.
        const need = prefix === 'time.ordinal' ? ordinal : cardinal;
        const lacking = need.filter((c) => !(c in node));
        if (lacking.length) incomplete.push(`${prefix}: no form for ${lacking.join(', ')}`);
        return;
      }
      for (const [k, v] of Object.entries(node)) walk(v, prefix ? `${prefix}.${k}` : k);
    };
    walk(MESSAGES[locale] as unknown as Tree, '');
    expect(incomplete).toEqual([]);
  });

  it.each(LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE))('%s is translated, not copied from the source language', (locale) => {
    const mine = leaves(MESSAGES[locale] as unknown as Tree);
    // Short labels can legitimately coincide (brand names, "N", "{kind} ({count})"); a copied sentence cannot.
    const copied = [...source].filter(([key, { text }]) => text.some((s) => s.trim().split(/\s+/).length >= 4 && s.replace(/\{\w+\}/g, '').replace(/[^\p{L}]/gu, '').length >= 12) && mine.get(key)?.text.join('\n') === text.join('\n')).map(([key]) => key);
    expect(copied).toEqual([]);
  });

  it('every file in a language directory is registered, and every language has a directory', () => {
    const root = path.join(__dirname, 'messages');
    const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
    expect(dirs).toEqual([...LOCALE_CODES].sort());
    for (const locale of LOCALE_CODES) {
      const files = fs.readdirSync(path.join(root, locale)).map((f) => f.replace(/\.json$/, '')).sort();
      expect({ locale, files }).toEqual({ locale, files: Object.keys(getMessages(locale)).sort() });
    }
  });

  it('no message contains an em dash or an emoji', () => {
    for (const locale of LOCALE_CODES) {
      const bad = [...leaves(MESSAGES[locale] as unknown as Tree)].filter(([, { text }]) => text.some((s) => /[—\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s))).map(([key]) => `${locale}:${key}`);
      expect(bad).toEqual([]);
    }
  });
});

describe('messages that restate text kept elsewhere', () => {
  it('describes the open data files exactly as the export does', () => {
    // scripts and the export use DATA_FILES; the /data page reads the same text from the catalogue so it can be translated.
    // `archive` is archive.json with the entities in it and `archiveSplit` without; which one it is depends on a switch (src/lib/content/entity-files.ts).
    const { archive, archiveSplit, ...others } = getMessages(DEFAULT_LOCALE).pages.data.files;
    const files = [switches().entityFiles ? archiveSplit : archive, ...Object.values(others)].map((f) => [f.label, f.description]);
    expect(files.sort()).toEqual(Object.values(DATA_FILES).map((f) => [f.label, f.description]).sort());
  });
});

describe('formatting', () => {
  it('fills placeholders and rejects a missing value', () => {
    expect(fmt('{count} entries in {place}', { count: 3, place: 'time' })).toBe('3 entries in time');
    expect(() => fmt('{count} entries', {})).toThrow(/needs a value for \{count\}/);
  });

  it('chooses the plural form by the language rules', () => {
    const forms = { one: '{count} reference', other: '{count} references' };
    expect(plural('en', 1, forms)).toBe('1 reference');
    expect(plural('en', 2, forms)).toBe('2 references');
    // Hindi counts 0 and 1 as "one".
    expect(plural('hi', 0, { one: '{count} कृति', other: '{count} कृतियाँ' })).toBe('0 कृति');
    expect(plural('hi', 5, { one: '{count} कृति', other: '{count} कृतियाँ' })).toBe('5 कृतियाँ');
    // A language whose rules never select "one" still works with the forms it has.
    expect(plural('en', 2, { other: '{count} x' })).toBe('2 x');
  });

  it('writes dates in each language', () => {
    const hi = timeFormat('hi');
    expect(formatYear(-321, 'year', false, 0, hi)).toBe('322 ईसा पूर्व');
    expect(formatYear(1947, 'year', false, 0, hi)).toBe('1947 ईस्वी');
    expect(formatYear(-450, 'century', true, 0, hi)).toBe('लगभग 5वीं शताब्दी ईसा पूर्व');
    expect(formatYear(-150, 'century', false, 0, hi)).toBe('2री शताब्दी ईसा पूर्व');
    expect(formatRange({ earliest: -321, latest: -184, precision: 'year', circa: true }, hi)).toBe('लगभग 322 से 185 ईसा पूर्व');
    expect(formatRange({ earliest: -50, latest: 50, precision: 'year', circa: false }, hi)).toBe('51 ईसा पूर्व से 50 ईस्वी');
    // English is unchanged by the catalogue.
    const en = timeFormat('en');
    expect(formatRange({ earliest: -321, latest: -184, precision: 'year', circa: true }, en)).toBe('c. 322 to 185 BCE');
    expect(formatYear(-450, 'century', true, 0, en)).toBe('c. 5th century BCE');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map((n) => formatYear(n * 100 - 50, 'century', false, 0, en))).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st'].map((o) => `${o} century CE`),
    );
  });
});

describe('locale paths', () => {
  it('keeps English URLs unprefixed and prefixes every other language', () => {
    expect(localePath('en', '/archive/person/ashoka')).toBe('/archive/person/ashoka');
    expect(localePath('hi', '/archive/person/ashoka')).toBe('/hi/archive/person/ashoka');
    expect(localePath('hi', '/')).toBe('/hi');
    expect(localePath('hi', '/?q=x')).toBe('/hi?q=x');
    expect(localePath('hi', '/kaalchakra?id=person.ashoka&view=map')).toBe('/hi/kaalchakra?id=person.ashoka&view=map');
    expect(localePath('hi', '/methodology#grades')).toBe('/hi/methodology#grades');
    expect(localePath('hi', '#refs')).toBe('#refs');
    expect(localePath('hi', 'https://example.org/x')).toBe('https://example.org/x');
  });

  it('splits a pathname the same way for the public and the internal English form', () => {
    expect(splitLocale('/history')).toEqual({ locale: 'en', path: '/history' });
    expect(splitLocale('/en/history')).toEqual({ locale: 'en', path: '/history' });
    expect(splitLocale('/hi/history')).toEqual({ locale: 'hi', path: '/history' });
    expect(splitLocale('/hi')).toEqual({ locale: 'hi', path: '/' });
    expect(splitLocale('/')).toEqual({ locale: 'en', path: '/' });
    // A path that merely starts with the letters of a language code is not in that language.
    expect(splitLocale('/history/hindi')).toEqual({ locale: 'en', path: '/history/hindi' });
    expect(splitLocale('/hindi')).toEqual({ locale: 'en', path: '/hindi' });
  });

  it('round-trips every language', () => {
    for (const locale of LOCALE_CODES) {
      expect(splitLocale(localePath(locale, '/learn/x'))).toEqual({ locale, path: '/learn/x' });
      expect(isLocale(locale)).toBe(true);
    }
    expect(isLocale('toString')).toBe(false);
    expect(isLocale('xx')).toBe(false);
  });
});
