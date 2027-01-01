/**
 * Weighs every HTML page of the static export in out/ against the budget of src/lib/hosting/page-weight.ts.
 *
 * scripts/build-cloudflare.ts runs checkPageWeight() before it stamps the build as deployable, so a page over the
 * budget fails the pull request's production-export job and cannot be deployed. A build with the end-to-end fixtures only
 * reports it. To run it again on a finished build:
 *
 *   npx tsx scripts/check-page-weight.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ROOT } from '../src/lib/content/load';
import { splitLocale } from '../src/i18n/locales';
import { PAGE_BUDGET, PAGE_CEILINGS, overWeight, weighPage, weightText, type PageWeight } from '../src/lib/hosting/page-weight';

const OUT_DIR = path.join(ROOT, 'out');
/** Heaviest pages named in the report. */
const NAMED = 5;

export interface PageWeightReport {
  lines: string[];
  /** Every page over its limit. */
  problems: string[];
}

export function checkPageWeight(outDir = OUT_DIR): PageWeightReport {
  const started = performance.now();
  const files = (fs.readdirSync(outDir, { recursive: true }) as string[]).filter((f) => f.endsWith('.html'));
  if (!files.length) throw new Error('out/ holds no pages: run `npm run build:cloudflare` first');
  const problems: string[] = [];
  const lines: string[] = [];
  const weighed: { page: string; weight: PageWeight }[] = [];
  const met = new Map<string, boolean>();
  for (const file of files) {
    const page = `/${file.slice(0, -'.html'.length).split(path.sep).join('/')}`.replace(/^\/index$/, '/');
    const weight = weighPage(fs.readFileSync(path.join(outDir, file)));
    weighed.push({ page, weight });
    const bare = splitLocale(page).path;
    const ceiling = Object.hasOwn(PAGE_CEILINGS, bare) ? PAGE_CEILINGS[bare] : null;
    if (ceiling) met.set(bare, (met.get(bare) ?? true) && !overWeight(weight, PAGE_BUDGET));
    const over = overWeight(weight, ceiling ?? PAGE_BUDGET);
    if (over) problems.push(`${page}: ${over}`);
  }
  weighed.sort((a, b) => b.weight.compressed - a.weight.compressed);
  lines.push(`check-page-weight: ${weighed.length} pages, budget ${weightText(PAGE_BUDGET)}; median ${(weighed[weighed.length >> 1].weight.compressed / 1000).toFixed(1)} KB compressed; ${((performance.now() - started) / 1000).toFixed(1)} s`);
  for (const { page, weight } of weighed.slice(0, NAMED)) lines.push(`  ${page}: ${weightText(weight)}`);
  for (const [page, within] of met) if (within) lines.push(`check-page-weight: ${page} is within the budget in every language: remove its line from PAGE_CEILINGS`);
  for (const p of problems) lines.push(`  over: ${p}`);
  return { lines, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const report = checkPageWeight();
    for (const line of report.lines) console.log(line);
    if (report.problems.length) {
      console.log(`error: check-page-weight: ${report.problems.length} page(s) over the weight budget`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.log(`error: check-page-weight: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
