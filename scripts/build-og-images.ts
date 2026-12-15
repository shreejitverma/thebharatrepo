/**
 * Writes the Open Graph and Twitter card images (src/lib/seo/og.ts) to public/og/ as PNG files, rendered offline in
 * the site's own fonts (src/lib/seo/og-render.ts). Runs in `npm run content:build`, so `npm run build`, `npm run dev`
 * and the Cloudflare export (which copies public/) all have them.
 *
 * It owns public/og/ whole: the images are rendered into a staging directory that then replaces it, so no image of a
 * deleted or renamed page survives. A PNG over OG_MAX_BYTES fails the build, as does a page image the plan names twice.
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT, loadContentUncached } from '../src/lib/content/load';
import { localizeGraph, type LocalizedGraph } from '../src/lib/content/translations';
import { OG_DIR, ogImages } from '../src/lib/seo/og';
import { createOgRenderer } from '../src/lib/seo/og-render';
import type { Locale } from '../src/i18n/locales';

/** Largest image the build accepts: social networks fetch these on every share, and the design is flat colour and text. */
export const OG_MAX_BYTES = 80 * 1024;

async function main() {
  const started = performance.now();
  const g = loadContentUncached();
  if (g.errors.length) throw new Error(`${g.errors.length} content problem(s); run npm run content:validate`);
  const graphs = new Map<Locale, LocalizedGraph>();
  const graph = (l: Locale) => {
    if (!graphs.has(l)) graphs.set(l, localizeGraph(g, l));
    return graphs.get(l)!;
  };
  const specs = ogImages(graph, g.debates);
  const renderer = await createOgRenderer(path.join(ROOT, 'public', 'fonts', 'v1'));

  const pub = path.join(ROOT, 'public');
  const target = path.join(pub, OG_DIR);
  const staging = fs.mkdtempSync(path.join(pub, '.og-'));
  let bytes = 0;
  let largest = { path: '', size: 0 };
  try {
    for (const spec of specs) {
      const png = renderer.render(spec);
      if (png.length > OG_MAX_BYTES) throw new Error(`${spec.path} is ${(png.length / 1024).toFixed(1)} KB, over the ${OG_MAX_BYTES / 1024} KB limit`);
      bytes += png.length;
      if (png.length > largest.size) largest = { path: spec.path, size: png.length };
      const file = path.join(staging, ...spec.path.split('/').slice(2));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, png);
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }

  const seconds = (performance.now() - started) / 1000;
  console.log(
    `build-og-images: ${specs.length} images in public/${OG_DIR}/, ${(bytes / 1024 / 1024).toFixed(1)} MB, ` +
      `mean ${(bytes / specs.length / 1024).toFixed(1)} KB, largest ${largest.path} ${(largest.size / 1024).toFixed(1)} KB, in ${seconds.toFixed(1)} s`,
  );
  if (renderer.missing.size) {
    const list = [...renderer.missing].map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
    console.log(`warning: build-og-images: no font in public/fonts draws ${list}; those characters are left out of the images.`);
  }
}

main().catch((error: Error) => {
  console.log(`error: build-og-images: ${error.message}`);
  process.exitCode = 1;
});
