import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IAST_FONT, LOCALES, LOCALE_CODES, pageHasFontsFor } from './locales';

/**
 * Fonts per language. Every family a font stack names is a file the browser may fetch before the text it is for
 * has painted: a Latin page that names a Devanagari face fetches it for any stray Devanagari character. English
 * search results paid 50 KB of Noto Serif Devanagari that way before their first result painted, which pushed their
 * Lighthouse LCP past its budget. So a Latin page names and preloads Latin faces only, and a page in another script
 * adds its faces under html[data-script=...] (src/app/globals.css).
 */

const root = path.resolve(__dirname, '../..');
const fontsCss = fs.readFileSync(path.join(root, 'src/styles/fonts.css'), 'utf8');
const globalsCss = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The subsets that hold Latin text: the only ones a Latin-script page may preload. */
const LATIN_SUBSETS = ['latin', 'latin-ext'];

/** Every woff2 file fonts.css declares, by its name without the extension. */
const declaredFiles = new Set([...fontsCss.matchAll(/url\('\/fonts\/v1\/([\w-]+)\.woff2'\)/g)].map((m) => m[1]));

/** The custom properties a rule block sets, from the first block whose selector is exactly `selector`. */
function customProperties(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const block = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  if (!block) return {};
  return Object.fromEntries([...block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const fontVars = customProperties(fontsCss, ':root');

/** A font stack with its var() references expanded: the family names, unquoted, in order. */
function families(stack: string): string[] {
  const expanded = stack.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
    const value = fontVars[name];
    if (value === undefined) throw new Error(`${name} is not set in src/styles/fonts.css`);
    return value;
  });
  return expanded.split(',').map((f) => f.trim().replace(/^'|'$/g, ''));
}

describe('fonts per language', () => {
  it('reads the stylesheets it checks', () => {
    expect(declaredFiles.size).toBeGreaterThan(10);
    expect(fontVars['--font-deva']).toBeDefined();
    expect(customProperties(globalsCss, ':root')['--font-read']).toBeDefined();
  });

  it.each(LOCALE_CODES)('%s preloads only files that exist and that fonts.css declares', (locale) => {
    for (const name of [...LOCALES[locale].preloadFonts, IAST_FONT]) {
      expect(declaredFiles.has(name), name).toBe(true);
      expect(fs.existsSync(path.join(root, 'public/fonts/v1', `${name}.woff2`)), name).toBe(true);
    }
  });

  it.each(LOCALE_CODES.filter((l) => LOCALES[l].script === 'Latn'))('%s, a Latin-script language, preloads Latin subsets only', (locale) => {
    // A file is named <family>-<style>-<subset> (public/fonts/README.md), e.g. tiro-devanagari-hindi-normal-latin.
    const subset = (name: string) => name.split(/-(?:normal|italic)-/)[1];
    expect(LOCALES[locale].preloadFonts.filter((name) => !LATIN_SUBSETS.includes(subset(name)))).toEqual([]);
  });

  it('the reading stack of a Latin page names no Devanagari face', () => {
    // Noto Serif Devanagari is the Devanagari reading face (fonts.css): it belongs in --font-read on Devanagari pages only.
    const read = families(customProperties(globalsCss, ':root')['--font-read']);
    expect(read).toContain('Noto Serif');
    expect(read.filter((f) => /Devanagari/.test(f))).toEqual([]);
  });

  it.each(LOCALE_CODES.filter((l) => LOCALES[l].script !== 'Latn'))('%s sets its own reading stack for its script, with Latin first', (locale) => {
    const { script } = LOCALES[locale];
    const stack = customProperties(globalsCss, `html[data-script='${script}']`)['--font-read'];
    expect(stack, `html[data-script='${script}'] { --font-read } in src/app/globals.css`).toBeDefined();
    const read = families(stack);
    // Latin text on the page (digits, names in English) keeps the Latin face; the script's face follows it.
    expect(read[0]).toBe('Noto Serif');
    if (script === 'Deva') expect(read).toContain('Noto Serif Devanagari');
  });

  it('a page has web fonts for its own script and Latin only, so other scripts in the language switcher use system faces', () => {
    for (const page of LOCALE_CODES) {
      expect(pageHasFontsFor(page, 'Latn'), page).toBe(true);
      expect(pageHasFontsFor(page, LOCALES[page].script), page).toBe(true);
    }
    expect(pageHasFontsFor('en', LOCALES.hi.script)).toBe(false);
    expect(pageHasFontsFor('hi', LOCALES.en.script)).toBe(true);
  });
});
