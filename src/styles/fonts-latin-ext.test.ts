import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The latin-ext subsets of Noto Serif and Noto Sans (scripts/fonts-subset-latin-ext.py, public/fonts/README.md).
 * Each face is two @font-face rules: a small subset of the Google file holding the transliteration characters the site
 * uses, and the unmodified Google file for the rest of Google's latin-ext range. A page whose latin-ext characters all
 * fall in the subset downloads 11 to 15 KB instead of 160 to 230 KB; search results did so before their first result
 * painted. These tests fail when content uses a latin-ext character the subset does not hold, which would quietly
 * bring the large file back onto that page, and when the two ranges stop covering Google's range exactly.
 */

const root = path.resolve(__dirname, '../..');
const fontsCss = fs.readFileSync(path.join(root, 'src/styles/fonts.css'), 'utf8');
const REGENERATE = 'run `uv run scripts/fonts-subset-latin-ext.py` and commit the new subsets and src/styles/fonts.css';

/** Google's unicode-range for latin-ext and latin, as the script has them. */
const LATIN_EXT_RANGE =
  'U+100-2BA, U+2BD-2C5, U+2C7-2CC, U+2CE-2D7, U+2DD-2FF, U+304, U+308, U+329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF';
const LATIN_RANGE =
  'U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

/** The faces the script subsets, by file stem. */
const FACES = ['noto-serif-italic', 'noto-serif-normal', 'noto-sans-normal'];

/** The directories and files whose text the script scans; keep in step with SCAN_DIRS and TEXT_SUFFIXES there. */
const SCAN_DIRS = ['content', '_content', 'src'];
const TEXT_SUFFIXES = new Set(['.md', '.yaml', '.yml', '.json', '.ts', '.tsx', '.css', '.txt']);

function parseRanges(text: string): Set<number> {
  const points = new Set<number>();
  for (const part of text.split(',')) {
    const m = /^\s*U\+([0-9A-F]+)(?:-([0-9A-F]+))?\s*$/i.exec(part);
    if (!m) throw new Error(`not a unicode-range item: ${part}`);
    const lo = parseInt(m[1], 16);
    const hi = m[2] ? parseInt(m[2], 16) : lo;
    for (let cp = lo; cp <= hi; cp++) points.add(cp);
  }
  return points;
}

const hex = (points: Iterable<number>) => [...points].sort((a, b) => a - b).map((cp) => `U+${cp.toString(16).toUpperCase()} ${String.fromCodePoint(cp)}`);

interface Rule {
  file: string;
  range: Set<number>;
}

/** The two @font-face rules of a face's generated block: the subset first, then the unmodified file. */
function generatedRules(stem: string): Rule[] {
  const block = new RegExp(`/\\* BEGIN latin-ext ${stem}:[^*]*\\*/([\\s\\S]*?)/\\* END latin-ext ${stem} \\*/`).exec(fontsCss);
  if (!block) return [];
  return [...block[1].matchAll(/url\('\/fonts\/v1\/([\w.-]+\.woff2)'\)[\s\S]*?unicode-range:\s*([^;]+);/g)].map((m) => ({
    file: m[1],
    range: parseRanges(m[2]),
  }));
}

function usedCodePoints(): Set<number> {
  const points = new Set<number>();
  for (const dir of SCAN_DIRS) {
    for (const entry of fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !TEXT_SUFFIXES.has(path.extname(entry.name)) || entry.name.includes('.test.')) continue;
      for (const ch of fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf8')) points.add(ch.codePointAt(0)!);
    }
  }
  return points;
}

const latinExt = parseRanges(LATIN_EXT_RANGE);
const latin = parseRanges(LATIN_RANGE);

describe('latin-ext subsets', () => {
  it.each(FACES)('%s is a subset file and the unmodified Google file, whose ranges split Google range exactly', (stem) => {
    const rules = generatedRules(stem);
    expect(rules.map((r) => r.file.replace(/-iast-[0-9a-f]{8}\./, '-iast.'))).toEqual([`${stem}-latin-ext-iast.woff2`, `${stem}-latin-ext.woff2`]);
    for (const { file } of rules) expect(fs.existsSync(path.join(root, 'public/fonts/v1', file)), file).toBe(true);
    const [subset, rest] = rules.map((r) => r.range);
    expect(hex([...subset].filter((cp) => rest.has(cp))), 'code points in both rules').toEqual([]);
    expect(new Set([...subset, ...rest])).toEqual(latinExt);
  });

  it('only the current subset files are shipped', () => {
    const shipped = fs.readdirSync(path.join(root, 'public/fonts/v1')).filter((f) => f.includes('-latin-ext-iast-'));
    expect(shipped.sort()).toEqual(FACES.map((stem) => generatedRules(stem)[0]?.file).sort());
  });

  it('every latin-ext character in the content is in every subset', () => {
    // Characters latin also covers are set from the latin file, whose rule comes later in fonts.css.
    const needed = [...usedCodePoints()].filter((cp) => latinExt.has(cp) && !latin.has(cp));
    expect(needed.length).toBeGreaterThan(20);
    for (const stem of FACES) {
      const subset = generatedRules(stem)[0]?.range ?? new Set<number>();
      expect(hex(needed.filter((cp) => !subset.has(cp))), `${stem}: ${REGENERATE}`).toEqual([]);
    }
  });
});
