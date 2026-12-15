/**
 * Renders an Open Graph image (src/lib/seo/og.ts) to a PNG, offline, in the site's own fonts (public/fonts/v1).
 *
 * Text is shaped with HarfBuzz (harfbuzzjs) and drawn as glyph outlines; the SVG is then rasterised by resvg. Neither
 * resvg's own text layout nor satori shapes Devanagari correctly (both were tried: conjuncts, reordered vowel signs
 * and their spacing come out wrong), and HarfBuzz is the shaper browsers use, so the images read as the pages do.
 * The fonts are the site's WOFF2 subsets, decoded with wawoff2; each subset is one font in a fallback stack, and
 * each run of text is shaped with the first font that has its characters, as a browser does with unicode-range.
 *
 * Node only (it reads font files and loads WebAssembly). Used by scripts/build-og-images.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { decompress } from 'wawoff2';
import { Resvg } from '@resvg/resvg-js';
import { OG_HEIGHT, OG_WIDTH, type OgSpec } from './og';
import { encodePng } from './png';

type HarfBuzz = typeof import('harfbuzzjs');

/** The palette of the light theme (docs/design/palette.md). */
const COLOR = {
  bg: '#f6efe3',
  ink: '#1c1a2c',
  inkSoft: '#463f55',
  inkFaint: '#625a6b',
  line: '#dccdb3',
  watermark: '#ece2cf',
  accent: '#a3202b',
  gold: '#7f5200',
};

/** Font stacks, as src/app/globals.css sets them: headings in Tiro Devanagari Hindi, reading text in Noto Serif, the interface in Noto Sans. */
const STACKS = {
  display: ['tiro-devanagari-hindi-normal-latin', 'tiro-devanagari-hindi-normal-latin-ext', 'tiro-devanagari-hindi-normal-devanagari', 'noto-serif-normal-latin-ext', 'noto-serif-normal-greek', 'noto-serif-normal-cyrillic'],
  serif: ['noto-serif-normal-latin', 'noto-serif-normal-latin-ext', 'noto-serif-devanagari-normal-devanagari', 'noto-serif-normal-greek', 'noto-serif-normal-cyrillic'],
  sans: ['noto-sans-normal-latin', 'noto-sans-normal-latin-ext', 'noto-sans-normal-devanagari', 'noto-sans-normal-greek', 'noto-sans-normal-cyrillic'],
} as const;
type Stack = keyof typeof STACKS;

interface LoadedFont {
  index: number;
  name: string;
  upem: number;
  font: InstanceType<HarfBuzz['Font']>;
  /** Glyph id by code point, memoised; undefined when the font has no glyph for it. */
  glyph(cp: number): number | undefined;
}

interface PlacedGlyph {
  font: LoadedFont;
  gid: number;
  /** Pen position in pixels from the start of the line, and the offsets HarfBuzz applied. */
  x: number;
  dx: number;
  dy: number;
}

interface ShapedLine {
  glyphs: PlacedGlyph[];
  width: number;
}

const DEVANAGARI = /[ऀ-ॿ꣠-ꣿ᳐-᳿]/;
/** Characters that take the font of the text around them when it has them (spaces, punctuation, joiners, combining marks). */
const NEUTRAL = /[\s\p{P}\p{S}‌‍\p{M}]/u;

export interface OgRenderer {
  /** The PNG of one image. */
  render(spec: OgSpec): Buffer;
  /** Code points that no font in their stack could draw, over every render so far (they are left out of the image). */
  missing: Set<number>;
}

/** Loads HarfBuzz and the fonts once; the renderer then draws any number of images. */
export async function createOgRenderer(fontDir: string): Promise<OgRenderer> {
  // harfbuzzjs is an ES module that instantiates its WebAssembly with top-level await, so it is imported dynamically.
  const hb: HarfBuzz = await import('harfbuzzjs');
  const names = [...new Set(Object.values(STACKS).flat())];
  const fonts = new Map<string, LoadedFont>();
  for (const [index, name] of names.entries()) {
    const file = path.join(fontDir, `${name}.woff2`);
    const sfnt = await decompress(new Uint8Array(fs.readFileSync(file)));
    const face = new hb.Face(new hb.Blob(sfnt.buffer.slice(sfnt.byteOffset, sfnt.byteOffset + sfnt.byteLength) as ArrayBuffer));
    const font = new hb.Font(face);
    const cache = new Map<number, number | undefined>();
    fonts.set(name, {
      index,
      name,
      upem: face.upem,
      font,
      glyph(cp) {
        if (!cache.has(cp)) {
          const g = font.nominalGlyph(cp);
          cache.set(cp, g ? g : undefined);
        }
        return cache.get(cp);
      },
    });
  }
  const missing = new Set<number>();
  const stack = (s: Stack) => STACKS[s].map((n) => fonts.get(n)!);

  /** Splits text into runs of one font each: the first font of the stack with the character, neutral characters staying in the current run. */
  function itemize(text: string, s: Stack): { font: LoadedFont; text: string }[] {
    const list = stack(s);
    const runs: { font: LoadedFont; text: string }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const current = runs[runs.length - 1];
      let font = current && NEUTRAL.test(ch) && current.font.glyph(cp) !== undefined ? current.font : list.find((f) => f.glyph(cp) !== undefined);
      if (!font) {
        if (!/\s/.test(ch)) missing.add(cp);
        font = current?.font ?? list[0];
        if (!/\s/.test(ch)) continue;
      }
      if (current && current.font === font) current.text += ch;
      else runs.push({ font, text: ch });
    }
    return runs;
  }

  function shape(text: string, s: Stack, size: number, letterSpacing = 0): ShapedLine {
    const glyphs: PlacedGlyph[] = [];
    let pen = 0;
    // Spacing between letters would pull apart the parts of a Devanagari conjunct, so it applies to other scripts only.
    const spacing = DEVANAGARI.test(text) ? 0 : letterSpacing;
    for (const run of itemize(text, s)) {
      const buffer = new hb.Buffer();
      buffer.addText(run.text);
      buffer.guessSegmentProperties();
      hb.shape(run.font.font, buffer);
      const k = size / run.font.upem;
      for (const g of buffer.getGlyphInfosAndPositions()) {
        glyphs.push({ font: run.font, gid: g.codepoint, x: pen, dx: (g.xOffset ?? 0) * k, dy: (g.yOffset ?? 0) * k });
        pen += (g.xAdvance ?? 0) * k + spacing;
      }
    }
    return { glyphs, width: Math.max(0, pen - spacing) };
  }

  /**
   * Breaks text into at most `maxLines` lines of at most `maxWidth` pixels, at spaces. Text that does not fit ends its
   * last line with an ellipsis; `truncated` says so.
   */
  function wrap(text: string, s: Stack, size: number, maxWidth: number, maxLines: number): { lines: string[]; truncated: boolean } {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    let i = 0;
    for (; i < words.length; i++) {
      const candidate = line ? `${line} ${words[i]}` : words[i];
      if (!line || shape(candidate, s, size).width <= maxWidth) {
        line = candidate;
        continue;
      }
      lines.push(line);
      line = words[i];
      if (lines.length === maxLines) break;
    }
    if (lines.length < maxLines && line) {
      lines.push(line);
      line = '';
      i = words.length;
    }
    const truncated = i < words.length || shape(lines[lines.length - 1] ?? '', s, size).width > maxWidth;
    if (truncated) {
      let last = lines[lines.length - 1];
      while (last.includes(' ') && shape(`${last}…`, s, size).width > maxWidth) last = last.slice(0, last.lastIndexOf(' '));
      lines[lines.length - 1] = `${last.replace(/[\s,;:.।-]+$/u, '')}…`;
    }
    return { lines, truncated };
  }

  function render(spec: OgSpec): Buffer {
    const defs = new Map<string, string>();
    const body: string[] = [];
    const draw = (line: ShapedLine, x: number, baseline: number, size: number, color: string) => {
      const uses: string[] = [];
      for (const g of line.glyphs) {
        const id = `f${g.font.index}g${g.gid}`;
        if (!defs.has(id)) defs.set(id, g.font.font.glyphToPath(g.gid));
        if (!defs.get(id)) continue;
        const k = size / g.font.upem;
        uses.push(`<use xlink:href="#${id}" transform="translate(${(x + g.x + g.dx).toFixed(2)} ${(baseline - g.dy).toFixed(2)}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})"/>`);
      }
      body.push(`<g fill="${color}">${uses.join('')}</g>`);
    };
    const lineHeight = (text: string, size: number, latin: number) => size * (DEVANAGARI.test(text) ? latin + 0.14 : latin);

    const left = 96;
    const maxWidth = OG_WIDTH - left - 120;

    // The wordmark: the site's wheel and its name.
    draw(shape('The Bharat Repo', 'display', 36), left + 60, 102, 36, COLOR.ink);

    // What the page is.
    const eyebrow = spec.eyebrow.toLocaleUpperCase(spec.locale);
    draw(shape(eyebrow, 'sans', 24, 2.2), left, 196, 24, COLOR.gold);

    // The title: the largest size at which it fits in three lines, else the smallest, cut with an ellipsis.
    const sizes = [78, 70, 62, 56, 50];
    const bottom = 512;
    let chosen: { size: number; lines: string[]; height: number } | undefined;
    for (const size of sizes) {
      const { lines, truncated } = wrap(spec.title, 'display', size, maxWidth, 3);
      const height = lines.length * lineHeight(spec.title, size, 1.16);
      if (!truncated && 256 + height <= bottom) {
        chosen = { size, lines, height };
        break;
      }
    }
    if (!chosen) {
      const size = sizes[sizes.length - 1];
      const { lines } = wrap(spec.title, 'display', size, maxWidth, 3);
      chosen = { size, lines, height: lines.length * lineHeight(spec.title, size, 1.16) };
    }
    const step = lineHeight(spec.title, chosen.size, 1.16);
    let y = 236 + chosen.size * 0.92;
    for (const line of chosen.lines) {
      draw(shape(line, 'display', chosen.size), left, y, chosen.size, COLOR.ink);
      y += step;
    }

    // The subtitle, in the room left above the footer: two lines, one, or none.
    if (spec.subtitle) {
      const size = 30;
      const sub = lineHeight(spec.subtitle, size, 1.38);
      const top = y - step + 22 + sub;
      const room = Math.floor((bottom - top) / sub) + 1;
      if (room >= 1) {
        const { lines } = wrap(spec.subtitle, 'serif', size, maxWidth, Math.min(2, room));
        let sy = top;
        for (const line of lines) {
          draw(shape(line, 'serif', size), left, sy, size, COLOR.inkSoft);
          sy += sub;
        }
      }
    }

    // The footer: a rule and the address.
    draw(shape('thebharatrepo.com', 'sans', 24, 0.5), left, 588, 24, COLOR.inkFaint);

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">`,
      `<defs>${[...defs].filter(([, d]) => d).map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('')}</defs>`,
      `<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="${COLOR.bg}"/>`,
      wheel(1090, 330, 290, COLOR.watermark, 10, COLOR.watermark),
      `<rect width="16" height="${OG_HEIGHT}" fill="${COLOR.accent}"/>`,
      wheel(left + 22, 88, 21, COLOR.accent, 2.6, COLOR.gold),
      `<rect x="${left}" y="544" width="${OG_WIDTH - left * 2}" height="2" fill="${COLOR.line}"/>`,
      ...body,
      '</svg>',
    ].join('');
    const image = new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: 'original' } }).render();
    return encodePng(image.pixels, image.width, image.height);
  }

  return { render, missing };
}

/** The site's mark (src/app/icon.svg): a rim, twelve spokes and a hub, at any size. */
function wheel(cx: number, cy: number, r: number, stroke: string, width: number, hub: string): string {
  const spokes: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    spokes.push(`M${(cx + c * r * 0.375).toFixed(1)} ${(cy + s * r * 0.375).toFixed(1)}L${(cx + c * r * 0.82).toFixed(1)} ${(cy + s * r * 0.82).toFixed(1)}`);
  }
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.9}" fill="none" stroke="${stroke}" stroke-width="${width * 1.4}"/>` +
    `<path d="${spokes.join('')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.25}" fill="${hub}"/>`
  );
}
