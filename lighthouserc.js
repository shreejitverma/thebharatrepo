/**
 * Lighthouse CI: performance budgets as hard gates, measured on a throttled mid-tier Android profile.
 *
 * Profile: Lighthouse mobile defaults made explicit, a Moto G Power class phone (412 x 823, DPR 1.75) with
 * simulated slow 4G (150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up) and a 4x CPU slowdown.
 *
 * Budgets (from section 12 of docs/prompts/kaalchakra-master-prompt.md where it sets one):
 *   LCP <= 2.0 s, TBT <= 200 ms (the lab stand-in for INP, which a page load cannot measure), CLS <= 0.1.
 *   JavaScript, compressed: Kaalchakra <= 250 KB before data; every other page <= 150 KB.
 *   The brief asks for article pages under 100 KB, but React 19 and the Next.js 16 App Router runtime alone
 *   are about 128 KB compressed, so 150 KB is the tightest budget this stack can meet; see README.
 *   Total transfer <= 1.2 MB per page, which catches font, image and data regressions.
 *
 * Two documented exceptions, both on the search page, where the search engine runs in the browser:
 *   JavaScript: /search carries Pagefind's runtime (pagefind.js, 13.4 KB compressed) and the search interface on top
 *   of what every page ships, 161.4 KB in all. Neither can be dropped without dropping search. It measured 158.4 KB
 *   before the site had languages; the language switcher and the per-language links add about 2 KB to every page,
 *   so /search is held to 164 KB; every other page stays at 150 KB.
 *   LCP: a hard load of search results (/search?q=...) paints its first result only after hydration and a chain
 *   of downloads (runtime, index entry, engine and metadata, index chunk, result fragments), so it cannot reach
 *   2.0 s with a static, client-searched index; that needs server-rendered results. It is held to a ratchet just
 *   above its measured 2.8 s (4.5 s before the page chrome stopped prefetching other routes ahead of the search
 *   requests, 3.6 to 3.8 s before the latin-ext fonts were subset to the IAST diacritics).
 *   The search page itself (/search) meets every other budget.
 *
 * Page types measured: the index pages (/archive, /sources, /corrections) and a full list, home, Kaalchakra (wheel
 * and Map view), entity, article, search and search results, a source record, the learning index and a learning path,
 * a debate (the longest, the Mahabharata war), the open data page, the epic hubs and their combined family trees
 * (/ramayana, /ramayana/tree, /mahabharata, /mahabharata/tree), and the Mahabharata's war view (/mahabharata/war). A deployment build
 * draws the Ramayana's tree from its bonds but has no battle days yet, so only its war view is the empty state; the
 * filled war view is measured on the end-to-end build (`npm run build:cloudflare:e2e`, then `E2E_TARGET=cloudflare
 * npm run test:lighthouse`), whose fixture epic fills it. The Hindi site (/hi, docs/i18n.md) is held to the same
 * budgets on its home page, Kaalchakra, a translated entity, a translated article, search and the archive's index: it
 * preloads other font subsets and renders Devanagari, so it is measured, not assumed.
 *
 * Lighthouse is 13.7.0 (an override in package.json; @lhci/cli 0.16.1 pins 13.6.0). 13.6.0 took a text LCP painted in the
 * first frame for a later one whenever Chrome wrote the FCP trace timestamp 1 us early, which it does in some runs
 * (crbug.com/583885865), and then simulated every script and font as on the LCP path: /learn/how-we-date-ashoka measured
 * 0.9 s or 1.8 to 4.1 s at random. 13.7.0 treats timestamps within 10 us as one frame.
 *
 * Warm-up: the first URL is the home page with ?lhci=warmup, measured and never asserted. The first runs against a freshly
 * started server and browser carry one-off start-up work: CI measured the home page's Total Blocking Time at 1163, 670
 * and 79 ms, then 1514, 233 and 37 ms, so the median of three failed the 200 ms budget on runs that were otherwise far
 * inside it. The warm-up absorbs that start-up cost before any asserted page is measured.
 *
 * Shards: LHCI_SHARD=1/2 measures the first of two halves of the pages, LHCI_SHARD=2/2 the second, each after a warm-up of
 * its own and with the same settings, runs and budgets. CI runs the two in parallel, since three runs of every page no
 * longer fit one job's time limit. Unset, as in a local run, every page is measured.
 *
 * Run locally after `npm run build`: `npm run test:lighthouse` (port 3118 unless LHCI_PORT is set).
 * The same budgets on the Cloudflare build (docs/deploy/cloudflare.md): after `npm run build:cloudflare`,
 * `E2E_TARGET=cloudflare npm run test:lighthouse` serves it through the Worker in workerd instead of `next start`.
 */
const PORT = Number(process.env.LHCI_PORT ?? 3118);
const CLOUDFLARE = process.env.E2E_TARGET === 'cloudflare';
const base = `http://localhost:${PORT}`;
const KB = 1024;

/** Measured first to absorb start-up work, and matched by no assertion (see WARMUP in assertMatrix). */
const warmup = `${base}/?lhci=warmup`;
/** Excludes the warm-up URL from an assertion pattern. */
const WARMUP = '(?!.*[?&]lhci=warmup)';

const pages = {
  home: `${base}/`,
  archive: `${base}/archive`,
  sources: `${base}/sources`,
  sourceList: `${base}/sources/by-letter/a`,
  corrections: `${base}/corrections`,
  kaalchakra: `${base}/kaalchakra`,
  entity: `${base}/archive/artifact/ashoka-major-rock-edict-xiii`,
  article: `${base}/music/the-72-melakartas`,
  search: `${base}/search`,
  searchResults: `${base}/search?q=Harappa`,
  kaalchakraMap: `${base}/kaalchakra?view=map`,
  source: `${base}/sources/thapar-2012-asoka-decline-mauryas`,
  learn: `${base}/learn`,
  learningPath: `${base}/learn/how-we-date-ashoka`,
  debate: `${base}/debates/date-of-the-mahabharata-war`,
  data: `${base}/data`,
  hub: `${base}/ramayana`,
  tree: `${base}/ramayana/tree`,
  mahabharata: `${base}/mahabharata`,
  mahabharataTree: `${base}/mahabharata/tree`,
  war: `${base}/mahabharata/war`,
  hindiHome: `${base}/hi`,
  hindiArchive: `${base}/hi/archive`,
  hindiKaalchakra: `${base}/hi/kaalchakra`,
  hindiEntity: `${base}/hi/archive/person/ashoka`,
  hindiArticle: `${base}/hi/science/plastic-surgery`,
  hindiSearch: `${base}/hi/search`,
};

/** The pages of the shard LHCI_SHARD names as <index>/<count>, dealt out in turn; every page when it is unset. */
function pagesToMeasure() {
  const urls = Object.values(pages);
  const shard = process.env.LHCI_SHARD;
  if (shard === undefined) return urls;
  const [, index, count] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? []).map(Number);
  if (!(index <= count)) throw new Error(`LHCI_SHARD must be <index>/<count>, such as 1/2, not "${shard}"`);
  return urls.filter((_, i) => i % count === index - 1);
}

/** A page's path may start with a language code; the budgets below apply to the page whatever its language. */
const LANG = '(?:hi/)?';

const everyPage = {
  'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median' }],
  'categories:accessibility': ['error', { minScore: 0.95, aggregationMethod: 'median' }],
  'largest-contentful-paint': ['error', { maxNumericValue: 2000, aggregationMethod: 'median' }],
  'total-blocking-time': ['error', { maxNumericValue: 200, aggregationMethod: 'median' }],
  'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
  'resource-summary:total:size': ['error', { maxNumericValue: 1200 * KB, aggregationMethod: 'median' }],
};

module.exports = {
  ci: {
    collect: {
      url: [warmup, ...pagesToMeasure()],
      numberOfRuns: 3,
      startServerCommand: CLOUDFLARE ? `npx tsx scripts/cloudflare-serve.ts --port ${PORT}` : `npx next start -p ${PORT}`,
      // Both print a line with "Ready" once they answer. The Cloudflare server first reads the routing files of every asset.
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: CLOUDFLARE ? 180000 : 10000,
      settings: {
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        formFactor: 'mobile',
        screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
        throttlingMethod: 'simulate',
        throttling: { rttMs: 150, throughputKbps: 1638.4, requestLatencyMs: 562.5, downloadThroughputKbps: 1474.56, uploadThroughputKbps: 675, cpuSlowdownMultiplier: 4 },
        // GitHub-hosted Ubuntu runners restrict the user namespaces Chrome's sandbox needs.
        chromeFlags: process.env.CI ? '--headless=new --no-sandbox' : '--headless=new',
      },
    },
    assert: {
      assertMatrix: [
        { matchingUrlPattern: `^${WARMUP}(?!.*[?&]q=)`, assertions: everyPage },
        {
          matchingUrlPattern: '[?&]q=',
          assertions: {
            ...everyPage,
            'categories:performance': ['error', { minScore: 0.85, aggregationMethod: 'median' }],
            'largest-contentful-paint': ['error', { maxNumericValue: 3400, aggregationMethod: 'median' }],
          },
        },
        {
          matchingUrlPattern: '/kaalchakra',
          assertions: { 'resource-summary:script:size': ['error', { maxNumericValue: 250 * KB, aggregationMethod: 'median' }] },
        },
        {
          matchingUrlPattern: `^${base}/${LANG}search`,
          assertions: { 'resource-summary:script:size': ['error', { maxNumericValue: 164 * KB, aggregationMethod: 'median' }] },
        },
        {
          matchingUrlPattern: `^${WARMUP}${base}/${LANG}(?!kaalchakra|search|hi/)`,
          assertions: { 'resource-summary:script:size': ['error', { maxNumericValue: 150 * KB, aggregationMethod: 'median' }] },
        },
      ],
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};
