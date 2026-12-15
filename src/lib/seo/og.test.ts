import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { localizeGraph, type LocalizedGraph } from '../content/translations';
import { CATEGORIES, KINDS } from '../content/labels';
import type { Locale } from '../../i18n/locales';
import { fixtureGraph, i18nFixtureGraph } from '../agents/__fixtures__/graph';
import { OG_HEIGHT, OG_SITE_PAGES, OG_WIDTH, articleOg, categoryOg, debateOg, entityKindOg, learningOg, ogImages, sitePageOg } from './og';
import { createOgRenderer } from './og-render';
import { encodePng, paletteOf } from './png';
import { socialMetadata } from './metadata';
import { HUBS } from '../epics/hubs';

function graphsOf(content: ReturnType<typeof i18nFixtureGraph>) {
  const cache = new Map<Locale, LocalizedGraph>();
  return (l: Locale) => {
    if (!cache.has(l)) cache.set(l, localizeGraph(content, l));
    return cache.get(l)!;
  };
}

/** Width, height, colour type and the decoded scanlines of a PNG written by encodePng. */
function readPng(png: Buffer) {
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let o = 8;
  const chunks: Record<string, Buffer[]> = {};
  while (o < png.length) {
    const len = png.readUInt32BE(o);
    const type = png.toString('latin1', o + 4, o + 8);
    (chunks[type] ??= []).push(png.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const ihdr = chunks.IHDR[0];
  return { width: ihdr.readUInt32BE(0), height: ihdr.readUInt32BE(4), colorType: ihdr[9], plte: chunks.PLTE?.[0], data: zlib.inflateSync(Buffer.concat(chunks.IDAT)) };
}

describe('Open Graph images', () => {
  const content = i18nFixtureGraph();
  const graphs = graphsOf(content);

  it('plans one image per site page, category and kind in every language, and one per article and learning path text', () => {
    const specs = ogImages(graphs, fixtureGraph().debates);
    const paths = specs.map((s) => s.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const s of specs) {
      expect(s.path).toMatch(/^\/og\/(en|hi)\/[a-z0-9/-]+\.png$/);
      expect(s.title.trim(), s.path).not.toBe('');
      expect(s.alt, s.path).toContain(s.title);
    }
    // Every epic hub (src/lib/epics/hubs.ts) has one image per language, shared by its trees and lineages.
    const perLanguage = OG_SITE_PAGES.length + CATEGORIES.length + KINDS.length + HUBS.length;
    // The fixture article and learning path are translated into Hindi, so each has two images; the published debate one.
    expect(specs.length).toBe(perLanguage * 2 + 2 + 2 + 1);
    expect(paths).toContain('/og/en/history/fixture.png');
    expect(paths).toContain('/og/hi/history/fixture.png');
    expect(paths).toContain('/og/en/archive/person.png');
    expect(paths).toContain('/og/hi/archive/person.png');
    expect(paths.filter((p) => p.startsWith('/og/en/debates/'))).toHaveLength(1);
  });

  it('names, on every page, an image the build renders, in the language of the text it shows', () => {
    const planned = new Set(ogImages(graphs, []).map((s) => s.path));
    for (const locale of ['en', 'hi'] as const) {
      for (const page of OG_SITE_PAGES) expect(planned).toContain(sitePageOg(locale, page).path);
      for (const c of CATEGORIES) expect(planned).toContain(categoryOg(locale, c).path);
      for (const k of KINDS) expect(planned).toContain(entityKindOg(locale, k).path);
      for (const a of content.articles) expect(planned).toContain(articleOg(graphs, locale, a).path);
      for (const p of content.learningPaths) expect(planned).toContain(learningOg(graphs, locale, p).path);
    }
    const hi = articleOg(graphs, 'hi', content.articles[0]);
    expect(hi).toMatchObject({ path: '/og/hi/history/fixture.png', locale: 'hi' });
    expect(hi.eyebrow).toMatch(/[ऀ-ॿ]/);

    // A page shown in the English fallback shows the English image: its text is English.
    const untranslated = graphsOf({ ...content, translations: new Map() });
    expect(articleOg(untranslated, 'hi', content.articles[0])).toMatchObject({ path: '/og/en/history/fixture.png', locale: 'en' });
    expect(learningOg(untranslated, 'hi', content.learningPaths[0]).path).toBe(`/og/en/learn/${content.learningPaths[0].slug}.png`);
  });

  it('gives a debate an English image only once it is published', () => {
    const [published, draft] = [fixtureGraph().debates.find((d) => d.published)!, fixtureGraph().debates.find((d) => !d.published)!];
    expect(debateOg('hi', published)).toMatchObject({ path: `/og/en/debates/${published.slug}.png`, locale: 'en', title: published.title });
    expect(debateOg('en', draft).path).toBe('/og/en/debates.png');
  });

  it('writes og: and twitter: metadata with the image, its size and alt text, and the site name and locale', () => {
    const image = articleOg(graphs, 'hi', content.articles[0]);
    const meta = socialMetadata({ locale: 'hi', title: 'T', description: 'D', image, canonical: '/hi/history/fixture', article: { publishedTime: '2026-01-01', tags: ['a'] } });
    expect(meta.openGraph).toMatchObject({
      type: 'article',
      title: 'T',
      url: '/hi/history/fixture',
      siteName: 'The Bharat Repo',
      locale: 'hi_IN',
      publishedTime: '2026-01-01',
      images: [{ url: image.path, width: OG_WIDTH, height: OG_HEIGHT, alt: image.alt, type: 'image/png' }],
    });
    expect(meta.twitter).toEqual({ card: 'summary_large_image', title: 'T', description: 'D', images: [{ url: image.path, alt: image.alt }] });
    expect(socialMetadata({ locale: 'en', title: 'T', description: 'D', image }).openGraph).toMatchObject({ type: 'website', locale: 'en_IN' });
  });
});

describe('PNG encoding', () => {
  it('writes a flat image of few colours as an 8-bit palette, exactly', () => {
    const w = 40;
    const h = 10;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set(i % 7 === 0 ? [28, 26, 44, 255] : [246, 239, 227, 255], i * 4);
    const png = readPng(encodePng(rgba, w, h));
    expect(png).toMatchObject({ width: w, height: h, colorType: 3 });
    const palette = png.plte!;
    for (let y = 0; y < h; y++) {
      expect(png.data[y * (w + 1)]).toBe(0);
      for (let x = 0; x < w; x++) {
        const i = png.data[y * (w + 1) + 1 + x];
        expect([...palette.subarray(i * 3, i * 3 + 3)]).toEqual([...rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]);
      }
    }
  });

  it('falls back to lossless RGB when the 256 most used colours cannot stand in for the rest', () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8Array(w * h * 4);
    // 4,096 pseudo-random colours spread over the whole cube: no palette of 256 is within a few levels of all of them.
    let seed = 1;
    const next = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) >> 16) & 0xff;
    for (let i = 0; i < w * h; i++) rgba.set([next(), next(), next(), 255], i * 4);
    expect(paletteOf(rgba)).toBeNull();
    const png = readPng(encodePng(rgba, w, h));
    expect(png.colorType).toBe(2);
    expect(png.data.length).toBe((w * 3 + 1) * h);
    expect(() => encodePng(rgba, w + 1, h)).toThrow();
  });
});

describe('Open Graph rendering', () => {
  it('draws English and Hindi images under the size limit, with every character in the site fonts', async () => {
    const renderer = await createOgRenderer(path.join(process.cwd(), 'public', 'fonts', 'v1'));
    for (const spec of [sitePageOg('en', 'home'), sitePageOg('hi', 'home'), entityKindOg('hi', 'person'), articleOg(graphsOf(i18nFixtureGraph()), 'hi', i18nFixtureGraph().articles[0])]) {
      const png = renderer.render(spec);
      const { width, height, colorType } = readPng(png);
      expect({ width, height }).toEqual({ width: OG_WIDTH, height: OG_HEIGHT });
      expect(colorType).toBe(3);
      expect(png.length, spec.path).toBeLessThan(80 * 1024);
    }
    // A very long title is cut at a word with an ellipsis rather than running off the image.
    const long = renderer.render({ ...sitePageOg('en', 'home'), title: 'word '.repeat(80).trim() });
    expect(readPng(long).width).toBe(OG_WIDTH);
    expect([...renderer.missing]).toEqual([]);
  });
});
