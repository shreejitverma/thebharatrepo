# The Bharat Repo

The evidence-based archive of the history, knowledge and living traditions of Bharat and Sanatana Dharma, live at https://www.thebharatrepo.com.

Every entry is placed in time on the **Kaalchakra**, every claim carries an evidence grade, and every external identifier is machine-verified before it is published.

## Principles

- No claim without a source, and every source verified against its registry.
- Every entity and article has a structured place in time; the build fails without one.
- Datings are plural: scholarship and tradition are shown side by side in separate lenses, never collapsed.
- Evidence grades A to E (attested, consensus, debated, traditional, speculative) are explained at `/methodology`.

The full editorial contract is in [`docs/editorial/STYLE.md`](docs/editorial/STYLE.md).
The product brief is in [`docs/prompts/kaalchakra-master-prompt.md`](docs/prompts/kaalchakra-master-prompt.md).

## Stack

- Next.js 16 App Router, React 19, static generation for every page.
- Content as YAML and Markdown in git, validated by Zod schemas at build time.
- Kaalchakra views (Wheel, River, Map, List) are hand-written SVG with no charting or mapping dependency.
- The Map view draws an offline basemap derived from public-domain Natural Earth data (`src/data/basemap/`): no tiles, no API keys, no third-party requests.
- The wheel's motion is a hand-rolled `requestAnimationFrame` loop (`src/components/kaalchakra/spin.ts`) with no animation library: every selection spins to the fixed indicator at the top, the rotating layer is turned with a CSS transform so frames cost no repaint, and reduced motion jumps instead.
- Fonts are self-hosted: the woff2 subsets sit in `public/fonts/`, `src/styles/fonts.css` declares them with a `unicode-range` per subset and metric-adjusted fallbacks, and only three latin files are preloaded, so no build or page view contacts Google Fonts; licences and provenance are in [`public/fonts/README.md`](public/fonts/README.md).
- Colour tokens are drawn from Hindu iconography and Indian pigments; every token, its source and its use is in [`docs/design/palette.md`](docs/design/palette.md), and a unit test holds every documented pair to WCAG 2.2 AA.

## Content layout

| Path | What |
|---|---|
| `content/entities/<type>/<slug>.yaml` | One entity (event, person, text, site, polity, artifact, tradition, concept, cosmology); id `<type>.<slug>` |
| `content/sources/<slug>.yaml` | One source; id `src.<slug>` |
| `content/verification.json` | Committed cache of registry checks (DOI, ISBN, OCLC, URL, Wikidata, Commons) |
| `content/corrections.yaml` | Public corrections log |
| `content/debates/<slug>.yaml` | One debate page; id `debate.<slug>`; built only when `published: true` (owner approval required) |
| `content/learning/<slug>.yaml` | One learning path with its quiz; id `learn.<slug>` |
| `_content/<category>/<slug>.md` | Articles, with inline citations `[@src.id, locator]` |

## Commands

```sh
npm ci
npm run dev                     # local site at http://localhost:3000 (predev writes the open data, Kaalchakra data and agent files)
npm test                        # unit tests (time engine, scale, schemas, loader, citations, relations, map projection, clustering, route clipping, URL state, wheel motion, palette contrast)
npm run typecheck
npm run lint
npm run content:new -- <type> <slug>
npm run content:new-source -- <slug>
npm run content:check -- <file...> [--write-cache]
npm run content:review-queue    # draft entities, articles, debates and learning paths awaiting human review, and every unpublished debate
npm run content:validate        # schemas and cross-references; exit 1 on any problem
npm run content:report          # coverage: entities, grades, kinds, sources
npm run content:verify-sources  # resolve every DOI, ISBN, OCLC, QID and Commons file, and each URL that is a source's only identifier; exit 1 on any mismatch
npm run data:export             # generate JSON, CSV, JSON Schema and manifest
npm run data:verify-export      # check checksums, re-import through the validators, and compare byte for byte
npm run agents:build            # robots.txt, sitemap.xml, llms.txt and the Markdown page renditions (needs data:export first)
npm run build                   # validate, offline verification gate, open data export and its round trip, then next build and the Pagefind index
npm run build:e2e               # the same build plus the e2e fixture draft (e2e/fixtures/content), which the e2e suite proves never reaches the site
npm run search:build            # rebuild only the Pagefind index from an existing .next build
npm run test:e2e                # Playwright, axe and visual snapshots against a production build (Chromium, Firefox, WebKit, Pixel 7, iPhone 14)
npx vitest run src/lib/design/palette.test.ts  # contrast of every documented colour pair in light and dark; fails below AA
npm run test:lighthouse         # Lighthouse CI budgets against a production build (lighthouserc.js)
npm run dev:debates-preview     # local preview that renders unpublished debate drafts, for owner review
```

The e2e suite expects `npm run build:e2e` first and fails at once against a build without the fixture draft; Lighthouse expects `npm run build`.
Set `E2E_PORT` or `LHCI_PORT` to avoid a port another server holds.
After editing content during `npm run dev`, run `npm run content:build` to refresh the open data and the Kaalchakra data in `public/data/`.
The Map view has visual snapshots (`e2e/map-visual.spec.ts`) drawn from a fixed fixture (`e2e/fixtures/kaalchakra-map.json`), so they change only when rendering changes.
They are refreshed together with the Wheel and River snapshots; see [Quality gates](#quality-gates).

`npm run build` refuses to build when content is invalid or when any identifier lacks a matching verified record in `content/verification.json` (`content-verify-sources.ts --offline`).
Every cached verification is re-checked against the current title or name, so a reused or edited identifier cannot ride on an old success.

## Adding content

Follow the [contributor guide](CONTRIBUTING.md) to scaffold, cite, check, and submit a record for editor review.

Large batches are written to `staging/<batch>/` (gitignored), validated in isolation with
`CONTENT_ROOTS=content:staging/<batch> ARTICLES_ROOT= npm run content:validate -- --scope staging/<batch>`,
and merged with `npm run content:merge -- staging/<batch>`, which re-validates the combined content, aborts on any conflict before writing, and never copies the staging verification cache.
Run `npm run content:verify-sources` after every merge.
The loader rejects raw negative years in datings; write BCE years as `"N BCE"` strings.
`npx tsx scripts/content-fix-bce.ts <entities-root>` mechanically rewrites a raw `-N` endpoint to `"N BCE"` where the entity's own text says "N BCE".

## Quality gates

`.github/workflows/ci.yml` runs on every pull request and on `main`, as parallel jobs on GitHub-hosted Ubuntu runners:

| Job | What fails it |
|---|---|
| verify | ESLint, `tsc --noEmit`, Vitest, `content:validate`, the offline source verification gate |
| e2e | One job per Playwright project (desktop Chromium, Firefox and WebKit, Pixel 7, iPhone 14, and the two debates preview projects), each running the production build with the e2e fixture draft (`npm run build:e2e`) and then its project: every route type in light and dark with zero serious or critical axe violations and no horizontal scroll, navigation, Kaalchakra zoom, lenses, kind filters, URL state round trips, the wheel's spin (click, era tap, drag, touch swipe, keyboard, scroll with intent, Back and Forward, one announcement at rest, reduced motion), the List fallback (including reduced motion making List the default), the server-rendered placeholder keeping every block in place when the interactive Kaalchakra replaces it (at 360 and 1280 px), the never-ship-drafts rule (the fixture draft is in the build and unreachable) and visual snapshots of the Wheel, River and Map (Chromium projects) |
| lighthouse | The production build, then Lighthouse CI on a throttled mid-tier Android profile, with the budgets below as hard gates |

Performance budgets (`lighthouserc.js`, median of three runs, Moto G Power class phone, simulated slow 4G, 4x CPU):

| Metric | Budget |
|---|---|
| Largest Contentful Paint | 2.0 s |
| Total Blocking Time (lab stand-in for INP) | 200 ms |
| Cumulative Layout Shift | 0.1 |
| JavaScript, compressed | 250 KB on `/kaalchakra`, 160 KB on `/search`, 150 KB elsewhere |
| Total transfer | 1.2 MB |
| Lighthouse performance / accessibility score | 0.9 / 0.95 |

Three deliberate departures from the product brief, all measured:
the brief's 100 KB JavaScript budget for article pages is below the roughly 128 KB that React 19 and the Next.js 16 App Router runtime ship on every page, so the gate is 150 KB;
`/search` also carries Pagefind's runtime and the search interface, 153 KB in all, so it is held to 160 KB;
and a hard load of search results (`/search?q=...`) paints its first result only after hydration and the index downloads, so it is held to a 4.0 s LCP ratchet (measured 3.6 to 3.8 s) until search results are rendered on the server.
Lighthouse runs against the home page, the Kaalchakra wheel and Map view, an entity, an article, search and search results, a source record, the learning index, a learning path, a debate and the open data page.

Kaalchakra as measured on 2026-12-06 (`npm run build` at 2,116 entities, with 12 extents and 4 routes, then `npx lhci autorun` on the two Kaalchakra URLs, median of three runs on the profile above, on a heavily loaded laptop):

| Page | JavaScript, compressed | Total transfer | LCP | TBT | CLS | Performance / accessibility |
|---|---|---|---|---|---|---|
| `/kaalchakra` (wheel) | 171.1 KB of 250 | 414.3 KB of 1,200 | 0.78 s | 20 ms | 0 | 1.00 / 1.00 |
| `/kaalchakra?view=map` | 210.1 KB of 250 | 453.3 KB of 1,200 | 0.76 s | 17 ms | 0 | 1.00 / 1.00 |

The Map view adds one chunk, 39.0 KB compressed, holding the map code and its basemap.
The List view renders its first 60 rows at once and the rest in tasks of 200, marked `aria-busy` until complete, so opening it no longer holds the main thread for the whole archive (in Chromium the longest task fell from about 105 ms to about 30 ms); every row then stays in the document for find in page, Tab order, screen readers and print.
The page loads only the Kaalchakra core before its first paint (see [Kaalchakra data files](#kaalchakra-data-files)): 108.3 KB transferred at 2,116 entities, about 51 bytes per entry, so the 1.2 MB budget leaves room for several times the archive.
Before the core was split from the text, the single items file transferred 799.8 KB (2,860.5 KB raw) at the same 2,116 entities, and the two pages transferred 1,104.0 KB and 1,143.0 KB (one run each).
Byte counts are deterministic for a given build; the timings vary with the machine, so CI's runs are the reference.

The visual snapshots in `e2e/visual.spec.ts-snapshots/` and `e2e/map-visual.spec.ts-snapshots/` use fixed fixtures (`e2e/fixtures/`), so they change only when rendering changes.
They are kept for the two Chromium projects and are per platform; after an intended visual change, refresh both:

```sh
npx playwright test e2e/visual.spec.ts e2e/map-visual.spec.ts --project=desktop --project=mobile --update-snapshots=all      # macOS
# Linux, as CI; node_modules and .next stay inside the container so the host install is untouched
docker run --rm -v "$PWD":/work -v /work/node_modules -v /work/.next -w /work -e CI=1 -e HOME=/root mcr.microsoft.com/playwright:v1.65.1-noble \
  sh -c 'npm ci && npm run build && npx playwright test e2e/visual.spec.ts e2e/map-visual.spec.ts --project=desktop --project=mobile --update-snapshots=all'
```

From a git worktree, also mount the main repository's `.git` directory at its own path (`-v "$GIT_DIR":"$GIT_DIR":ro`), because the export reads the content commit date from git and a worktree's `.git` file points there.

Tests that run axe match labelled landmarks by their attributes, not by a named `getByRole` query, because in Playwright's Firefox that query and an axe scan crash the page; [`docs/testing/firefox-axe-crash.md`](docs/testing/firefox-axe-crash.md) has the reproduction.

## Search

Search is [Pagefind](https://pagefind.app), built inside `npm run build` itself, after content validation, the offline verification gate, the open data export and its round trip, and `next build`; none of these is a lifecycle script, so a package manager that ignores lifecycle scripts cannot skip them.
`scripts/build-search.ts` reads the prerendered HTML that `next build` writes, indexes every entity, article, source and learning path page, and every published debate, under its real route, and writes `public/pagefind/`.
A plain build writes each page to `.next/server/app/<route>.html`; with a deployment adapter, as on Vercel (`NEXT_ADAPTER_PATH`), Next 16.4 writes it to `.next/server/route-cache/APP_PAGE/<hash>/$/<route>.html` instead, and the script reads both layouts.
The build fails if any expected page is missing or unindexed.
On Vercel this is served because the Next.js builder collects `public/` only after the build command exits, and `vercel.json` pins that build command to `npm run build` so a dashboard override cannot drop the index; `vercel build` locally puts all of `public/pagefind/` in `.vercel/output/static/pagefind/`.
Content-hashed chunks (`/pagefind/{index,filter,fragment}/`) are served as immutable (`next.config.ts`); `pagefind.js` and `pagefind-entry.json` keep the default revalidation.
Pages declare what is indexed with `data-pagefind-body` and `data-pagefind-ignore`, and their filters (kind, article category, evidence grade, lens) through `src/components/SearchIndexMeta.tsx`.
`/search` keeps its `?q=` contract and adds repeatable `kind`, `category`, `grade` and `lens` parameters (`src/lib/search/facets.ts`).
Ranking lowers Pagefind's page-length penalty to 0.25 (`src/lib/search/pagefind.ts`), and a record whose title or alternate name is exactly the query goes first, so a name query finds its record before the shorter pages that mention the name in their own titles.
Each page carries a hidden `exact` Pagefind filter: a 32-bit hash of its normalised title and of each alternate name (an entity's `names.iast` and `names.alternates`, a debate's `alternates`), normalised by `exactKey` in `src/lib/search/normalise.ts` (lowercase, diacritics folded, punctuation stripped, whitespace collapsed, a leading "The" dropped), so "asoka" and "aśoka" both find Ashoka and "date of the buddha" finds the debate The date of the Buddha.
A debate's positions, common ground, what would change it and related records are indexed at Pagefind weight 0.5, so a debate that names a person in every line does not outrank that person's record for a name query.
Alternate names are stored with a `~` mark, so Search runs two filter-only lookups (title or alternate name, and title alone) and pins records titled with the query before records that only have it as an alternate name: "mahavira" puts the Jain teacher Mahavira before the mathematician whose IAST name is Mahāvīra.
Search looks the query's hash up in that filter alongside the main search and fetches the hits' fragments with the first batch; the filter is not a facet and never appears in the filter panel or its counts.
Hashes keep the `exact` filter file small (21.5 KB compressed for 2,833 names, against 50.7 KB as text), and `scripts/build-search.ts` fails the build if a page's hashes do not match its title and names or two names share a hash.
`npm run dev` serves the index from the last production build; run `npm run build` once before testing search locally.

## References

Each article's references are generated from its inline citations and its dating sources (`src/lib/content/references.ts`): one numbered entry per source in order of first use, locators deduplicated, with back-links to every use.
The evidence summary at the top of an article counts the graded datings and claims of the archive records it links in `entities`.
Every source has a record at `/sources/<slug>` listing each entity, article and correction that cites it.
Identifiers are linked only when verified: DOI, ISBN and OCLC always, a URL only when it is the source's sole identifier.

## Debates, learning paths and reading levels

- Debate pages (`/debates`) are validated whether or not they are published, but a debate is rendered, linked from entity pages, indexed for search or listed only when `published: true`, which the schema accepts only with an `approval { by, date }` record.
  `npm run dev:debates-preview`, or a local `DEBATES_PREVIEW=1 npm run build && npm start`, renders drafts with an "Unpublished draft" banner and `noindex`.
  `next.config.ts` refuses `DEBATES_PREVIEW=1` in a deployment build (on Vercel, where `VERCEL` or `VERCEL_ENV` is set, or a production build in CI), so drafts cannot be deployed.
  `next.config.ts` also keeps every debate file not marked `published: true`, in every content root, out of the traced server bundles, and `scripts/build-search.ts` fails a public build that has prerendered any unpublished debate.
  Until a debate is published the `/debates` index is `noindex` and absent from the main navigation and the footer; published debates are listed there, linked from their related entities, indexed for search under the Debates kind filter, and exported.
- No real draft is needed to keep that rule tested: `e2e/fixtures/content/debates/e2e-unpublished-fixture.yaml` is a fixture draft, outside `content/`, loaded only through `CONTENT_ROOTS=content:e2e/fixtures/content` (`npm run build:e2e` and the Playwright preview server).
  `e2e/debates.spec.ts` checks, from `.next/debates-build.json`, that the build under test loaded it, then that it has no page, link, search entry or export record; `e2e/debates.preview.spec.ts` checks that the preview renders it as a marked draft.
- Learning paths (`/learn`) have ordered steps, a quiz scored in the browser, per-viewer progress in `localStorage`, and a printable pack at `/learn/<slug>/print` with the answer key on its own page.
  Choices show in the order written; `content:validate` rejects a quiz of three or more questions whose correct answers all share one position.
- The reading level (Full, Teen, Kids) is chosen with the switcher on entity pages and in the Kaalchakra panel; it is read from `?level=` first, then `localStorage`, and applied before paint by an inline script in the root layout (`src/lib/reading-level.ts`).
- Native-script names carry `lang` tags derived from their script (`src/lib/content/script.ts`); `content:validate` prints a warning with the count of entities missing `names.iast` or `names.native`.

The content formats are specified in `docs/editorial/STYLE.md`, sections 12 to 14.

## Time model

All years are astronomical year numbers (1 BCE = 0).
Calendar conversion (CE/BCE, years ago, Vikram Samvat, Shaka Samvat, Kali Yuga era) lives only in `src/lib/time/index.ts`.
The Kaalchakra axis is piecewise: logarithmic for deep time, linear for history, with visible scale breaks (`src/lib/time/scale.ts`).

## Kaalchakra URL state

All four views share one URL, so any moment is a link.
Defaults are omitted; parsing and serialising live in `src/components/kaalchakra/urlState.ts`.

| Parameter | Meaning |
|---|---|
| `view` | `wheel` (default), `river`, `map` or `list` |
| `lens` | `both` (default), `scholarship` or `tradition` |
| `kinds` | Comma-separated kinds; absent means all |
| `q`, `id`, `cal`, `level` | Text filter, selected entity, calendar, reading level |
| `win` | River window on the unit axis, `start,end` |
| `t` | Map moment as an astronomical year (269 BCE is `-268`); absent means all time |
| `zoom` | Map time window around `t`: `era`, `millennium`, `century` (default) or `decade` |
| `region` | Map viewport: `subcontinent` (default), `wide`, `northwest`, `ganga`, `west`, `deccan`, `south`, `east`, or `lon,lat,span` after panning or zooming |

Example: `/kaalchakra?view=map&t=-268&zoom=century&lens=scholarship&kinds=site,event&region=ganga`.

## Map view

- Shows every entity that has a `location`, clustered when markers would overlap, with an accessible list of the same entries below the map.
- A deep link to an entry (`?view=map&id=`) with no `region` opens on the default region when it holds the place, else on the wide region, else (a place in the far west or east of the basemap, such as western Europe or China) on a view centred on the place and kept clear of the basemap's edge; that view is left out of the URL like a named one.
- A place beyond the basemap (`onBasemap` in `mapState.ts`: outside `MAP_LIMITS`, or within half a degree of its cut edge), such as London or Chicago, is never drawn, not even at the edge.
  Its entry stays in the list and in the counts, where it is counted apart from entries a pan would bring into view; selecting it keeps the region and says, under the status line, that the place lies beyond the map; and its entity page says so instead of offering "Show on the map".
- Every marker, numbered cluster, extent and route is a button with an accessible name and a focus ring: Tab reaches them in time order, Enter or Space opens one, and a cluster hands focus to its members as it splits.
- The first Tab stop on the map is a "Skip past the N markers on the map" button, shown only while focused, that moves focus to the list below; at the full archive (2,010 entities) the opening view has about 45 stops on a phone and 75 on a desktop.
- Escape on a focused marker hides its tooltip and clears the selection; in an open cluster list it closes the list and returns focus to the cluster.
- On a touch screen one finger always scrolls the page (`touch-action: pan-y`), so the map never traps a reader scrolling past it; two fingers move and pinch the map, and a one-finger drag shows a hint saying so.
  The e2e suite drives a real one-finger scroll on Pixel 7 (Chromium, through the DevTools protocol) and checks the same contract with dispatched touch and pointer events on Pixel 7 and iPhone 14 (WebKit).
- The map code and its basemap load only when the Map view opens (`next/dynamic`); the entries load from the Kaalchakra core, `public/data/kaalchakra.json`, not from the page.
- A moment shows entries whose dating overlaps the window; it does not claim that everything else had ceased to exist.
- The basemap is physical geography only (land, lakes, rivers) and draws no modern political boundary.
- A polity extent is drawn only where an entity carries sourced `extents` data (see `docs/editorial/STYLE.md`); none is inferred.
  When several extents are drawn, as at All time, they are dashed outlines that take the pointer only on the line; a lone extent, or the selected entry's, is tinted.
- A trade or pilgrimage route is drawn only where an entity carries sourced `routes` data, as a line in the entity's kind colour on a land-coloured casing (solid for trade, dotted for pilgrimage), with a key below the map; the time scrubber and the lens filter routes as they do extents, and a route is a tab stop only while part of it is in view (clipping in `src/lib/geo/polyline.ts`).
- Extents and routes are exported with their grades and sources in `archive.json` and described in `schema.json`.
- Projection, viewport, clustering and route clipping are pure functions in `src/lib/geo/`; scrubber and region state are in `src/components/kaalchakra/mapState.ts`.
- `src/data/basemap/README.md` records the source, licence and rebuild steps of the basemap.

## Relations

`npm run content:validate` fails on a relation whose target does not exist, and reports, without failing, pairs that contradict each other (two records each claiming to succeed the other), self relations and duplicates, with counts of how many inverse and symmetric relations are declared on one record or on both.
Every entity page draws its relations as a tree, merging both declarations of one fact into one edge and marking where each edge was stated (`src/lib/content/relations.ts`).

## Open data

`npm run data:export` writes the download bundle to `public/data/`, and the `/data` page (`src/app/data/page.tsx`) lists it with sizes and checksums.
`npm run build` regenerates it and then runs `npm run data:verify-export`, so no build ships a bundle that fails the round trip.
`npm run dev` regenerates it first as well.

- `archive.json` includes schema version 1, entities, sources, article frontmatter and inline citation metadata, corrections, learning paths and published debates.
  A debate with `published: false` is never exported: the archive schema rejects it, so neither the export nor a re-import can carry a draft.
  `npm run content:review-queue` still lists every unpublished debate, marked as awaiting owner approval.
- `entities.csv` covers core entity fields plus `primaryDate`, the entity's primary dating as the site writes it.
- `datings.csv` has one row per entity dating, with a 1-based ordinal, a `primary` flag set by the shared ranking rule (`primaryDating` in `src/lib/content/lens.ts`), and a JSON-encoded sources field.
- `schema.json` is generated from the archive's Zod schemas and describes the exported JSON structure.
- `manifest.json` records the version, counts, licence, content commit date and SHA-256 checksums for the other files.

Exported years use [astronomical year numbering](#time-model).
The verifier runs the Zod refinements and the loader's integrity checks and compares the re-imported bundle to the current archive.

The data files are a pure function of the validated content, so their bytes change only when content changes.
Only `manifest.json` depends on git: `contentCommitDate` is the UTC committer timestamp of the most recent first-parent commit that changed `content/` or `_content/`.
When the checkout cannot answer, because it has no `.git` or is a shallow clone (as on Vercel) whose history ends before that commit and its parent, the date is `null` and `contentCommitDateNote` says why; the build warns and continues rather than guess.

The bundle is generated and gitignored, along with the rest of `public/data/`, and must be kept out of pull requests.
Other build steps may write their own files there (for example the Kaalchakra data files below); the export replaces only its own files and removes only the retired `index.html`.

## Kaalchakra data files

The Kaalchakra fetches its entries from static files that `scripts/build-content.ts` writes into `public/data/` (encoding in `src/lib/content/kaalchakra-files.ts`), so the page HTML stays small as the archive grows.
They are internal to the site; the open data bundle above is the stable export.
Sizes at 2,116 entities, compressed as `next start` serves them (gzip), with brotli in brackets:

| File | Holds | Loaded | Raw | Compressed |
|---|---|---|---|---|
| `kaalchakra.json` (core) | per entry: id, kind, name, each dating's method, grade, range and precision, place, extents and routes | before the first paint | 581.1 KB | 107.8 KB (83.4 KB) |
| `kaalchakra/<id>.json` (one per entry) | summaries (full, teen, kids), native and romanised names with their language tags, each dating's label and note | when the panel opens the entry; its Earlier and Later neighbours are requested with it | median 900 B | median 539 B |
| `kaalchakra-search.json` | per entry, what the filter matches besides the name: romanised and native names, region, summary | when the filter is focused or used | 768.1 KB | 289.0 KB (227.5 KB) |

- The text is about two thirds of the archive's bytes and only the panel and the filter read it, so it stays out of the first paint.
- Fields the browser can derive are left out of the core: the lens of a dating (from its method) and of an extent or route (from its grade), the per-lens anchors and the entry's link.
- A link with `id=` or `q=` waits for that entry's text or the search text before its first paint, so nothing moves when it arrives; a selection made later shows the drawn part of the panel at once and its text when it arrives.
- Until the search text arrives, the filter matches names only.
- Every file carries the content version of the build that wrote it (a hash of the index); text from another build is not shown beside the core, and the panel asks for a reload instead.
- Only the entry and search files hold language-dependent text, so a translation adds its own copies of those and shares the core; a language whose names differ adds a small file of names by id, loaded with the core.
- Positional arrays and string dictionaries were measured on the core and saved 5 to 13% compressed (3 to 7% with brotli), not enough to give up a self-describing file.

## For agents and crawlers

Search engines and AI assistants fetching a page for a person may read the whole site.
AI training is governed by Cloudflare, not by this repository: training crawlers are blocked until Cloudflare Pay per crawl admits the site, and are then charged through it.
`scripts/build-agent-files.ts` (`npm run agents:build`, run by `content:build`) writes these as static files into `public/`, so no function serves them; the builders are pure functions in `src/lib/agents/`.

| URL | What |
|---|---|
| `/robots.txt` | One `User-agent: *` group that allows everything, with `Content-Signal: search=yes, ai-input=yes, ai-train=no` and the Content Signals Policy text, a comment that training access is governed by Cloudflare, and the `Sitemap` line. Nothing is disallowed: `/_next/` holds what a crawler needs to render pages. Cloudflare's Bot Preference Sync prepends its managed bot rules above this file, so the served robots.txt starts with them. |
| `/sitemap.xml` | Every public page (site pages, category pages, every entity, article, source, learning path and published debate), never a draft debate, `/search` or a printable pack. `lastmod` is the last first-parent commit that changed the page's content files (`contentFileDates` in `scripts/content-commit-date.ts`); a shallow clone, as on Vercel, dates only the files changed within its history and leaves the rest without `lastmod`. Past 50,000 URLs or 50 MB it becomes an index of `/sitemaps/<n>.xml`. `LOCALES` in `src/lib/agents/sitemap.ts` lists the languages; adding `{ hreflang: 'hi', prefix: '/hi' }` gives every URL its `xhtml:link` alternates and `x-default`. |
| `/llms.txt` | The [llmstxt.org](https://llmstxt.org) reading guide: what the archive is, the evidence grades and lenses, how to get Markdown, every article, learning path and debate (linked as Markdown), the open data files with their sizes, and licence and citation guidance. There is no `llms-full.txt`: the Markdown of every page together is about 15 MB, so llms.txt points to `archive.json` for bulk use. |
| `<page>.md` | A Markdown rendition of every entity, article, source, learning path and published debate, such as `/archive/person/ashoka.md`: YAML frontmatter, summary, datings with grades and lenses, claims with numbered citations, relations as links to other `.md` pages, the cited works with their verified identifiers, then review status, canonical URL, licence and how to cite. |

- The same Markdown is served for the page URL when the request's `Accept` header names `text/markdown`: a `beforeFiles` rewrite in `next.config.ts` with a header condition (`src/lib/agents/negotiation.ts`), which Vercel runs as a static route.
  Browsers never send `text/markdown`, so they always get HTML.
  Cloudflare's Markdown for Agents converts only HTML, so it leaves these responses alone.
- Each content page names its Markdown in `<link rel="alternate" type="text/markdown">` and in a `Link` response header; each Markdown response carries `Link: <page>; rel="canonical"`, `Content-Signal` and `Vary: Accept`.
  Next.js replaces any `Vary` added to the HTML pages with its own, and Cloudflare ignores `Vary`: a Cloudflare cache rule that caches HTML pages (by default Cloudflare does not) must bypass the cache when the `Accept` header contains `text/markdown`, or a browser could be served the Markdown stored under the page URL.
- Pages carry schema.org JSON-LD (`src/lib/agents/jsonld.ts`): the home page a `WebSite` with a `SearchAction` to `/search?q=`, an entity page a `WebPage` whose `mainEntity` is a `Person`, `Event`, `LandmarksOrHistoricalBuildings`, `CreativeWork`, `AdministrativeArea` or `Organization`, articles an `Article` with its citations, sources a `Book`, `Chapter` or `ScholarlyArticle` with only verified ISBN, DOI and OCLC identifiers, learning paths a `Course` with its `Quiz`, and `/data` a `Dataset` with one `DataDownload` per file.
- The generated files sit in public/ entries the script owns whole (`AGENT_FILE_ROOTS` in `src/lib/agents/pages.ts`, listed in `.gitignore`): `robots.txt`, `llms.txt`, `sitemap.xml`, `sitemaps/`, `archive/`, `sources/`, `learn/`, `debates/` and one directory per article category. Keep other files out of them.
- The same Content Signals (`ai-train=no`) go out as a `Content-Signal` header on every Markdown response; both come from `CONTENT_SIGNALS` in `src/lib/agents/robots.ts`, so one edit changes both.

Sizes at 2,116 entities (measured 2026-12-06): 4,321 Markdown files, 15.5 MB raw (about 3.6 KB each, 6.6 MB gzipped as one stream), `sitemap.xml` 633 KB for 4,337 URLs, `llms.txt` 45 KB and `robots.txt` 1.5 KB, together 16.2 MB more in `public/` (20.9 MB to 37.1 MB).
The step itself took 6 to 22 s on a heavily loaded laptop.
The JSON-LD adds about 1 KB compressed to an entity page and 1.5 KB to an article (it is in both the HTML and the RSC payload), well inside the Lighthouse transfer budget.

## Licence

Code: MIT (see `LICENSE`).
Archive content and open data are licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/).
When redistributing, attribute The Bharat Repo, link to the licence, and indicate changes.
Wikimedia images retain their individual licences and credits.
