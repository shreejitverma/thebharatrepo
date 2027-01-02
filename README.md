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
- Hosted on Cloudflare Workers static assets as a static export, with a small Worker for redirects, Markdown negotiation and the 404 page ([Deployment](#deployment), [`docs/deploy/cloudflare.md`](docs/deploy/cloudflare.md)).
- Content as YAML and Markdown in git, validated by Zod schemas at build time.
- English at the unprefixed URLs and Hindi under `/hi`, both fully static, from one route tree (`src/app/[lang]/`), a typed message catalogue (`src/i18n/messages/`) and per-record translation files (`content/i18n/`); the design, how to add a language and how to translate are in [`docs/i18n.md`](docs/i18n.md).
- Kaalchakra views (Wheel, River, Map, List) are hand-written SVG with no charting or mapping dependency.
- The Map view draws an offline basemap derived from public-domain Natural Earth data (`src/data/basemap/`): no tiles, no API keys, no third-party requests.
- The wheel's motion is a hand-rolled `requestAnimationFrame` loop (`src/components/kaalchakra/spin.ts`) with no animation library: every selection spins to the fixed indicator at the top, the rotating layer is turned with a CSS transform so frames cost no repaint, and reduced motion jumps instead.
- Fonts are self-hosted: the woff2 subsets sit in `public/fonts/`, `src/styles/fonts.css` declares them with a `unicode-range` per subset and metric-adjusted fallbacks, and only three latin files are preloaded (a family tree adds the transliteration letters), so no build or page view contacts Google Fonts; licences and provenance are in [`public/fonts/README.md`](public/fonts/README.md).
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
| `content/tellings.yaml` | Registry of the named tellings of a story; bonds, attestations and lineages cite one by id |
| `content/corpora.yaml` | Registry of the story corpora an entity's `corpus` names |
| `content/houses.yaml` | Registry of the houses a lineage belongs to; id `house.<slug>` |
| `content/mahabharata/order-of-battle.yaml` | The order of battle of a war: sides, akshauhinis and allied kings, one row per war |
| `content/dating-profiles.yaml` | Traditional reckonings of one anchor event and phases relative to it; an entity's dating line `{ profile, phase }` is expanded from it |
| `content/locator-shapes/<id>.json` | Verse counts of an edition, for the locator check of a source that names it with `locatorShape`; never exported |
| `content/lineages/<slug>.yaml` | One recitation of a house's line, or one catalogue of names a passage lists together, with name-only nodes; id `lineage.<slug>` |
| `content/clusters.yaml` | Registry of the Kaalchakra's wheel clusters: a corpus's traditionally dated entries drawn as one mark |
| `_content/<category>/<slug>.md` | Articles, with inline citations `[@src.id, locator]` |
| `content/i18n/<locale>/...` | Translations, one file per record and language, and one per registry for its labels: text only, never facts (`docs/i18n.md`) |

## Commands

```sh
npm ci
npm run dev                     # local site at http://localhost:3000 (predev writes the open data, Kaalchakra data and agent files)
npm test                        # unit tests (time engine, scale, schemas, loader, citations, relations, map projection, clustering, route clipping, URL state, wheel motion, palette contrast, message catalogue, translations)
npm run typecheck
npm run lint
npm run content:new -- <type> <slug>
npm run content:new-source -- <slug>
npm run content:check -- <file...> [--write-cache]
npm run content:review-queue    # draft entities, articles, debates, learning paths and translations awaiting human review, and every unpublished debate
npm run content:validate        # schemas, cross-references and translations; exit 1 on any problem (a stale translation is a warning)
npm run i18n:status             # translation coverage per language, stale translations, what awaits review
npm run i18n:scaffold -- <locale> <id...>  # write translation files with the English text to replace and its digest
npm run content:report          # coverage: entities, grades, kinds, sources
npm run content:verify-sources  # resolve every DOI, ISBN, OCLC, QID and Commons file, and each URL that is a source's only identifier; exit 1 on any mismatch
npm run data:export             # generate JSON, CSV, JSON Schema and manifest
npm run data:verify-export      # check checksums, re-import through the validators, and compare byte for byte
npm run agents:build            # robots.txt, sitemap.xml, llms.txt and the Markdown page renditions (needs data:export first)
npm run og:build                # the Open Graph and Twitter card images in public/og/ (run by content:build)
npm run build                   # validate, offline verification gate, open data export and its round trip, then next build and the Pagefind index
npm run build:e2e               # the same build plus the e2e fixtures (e2e/fixtures/content): a debate draft the suite proves never reaches the site, and a never-translated entity and article
npm run search:build            # rebuild only the Pagefind index from an existing .next build
npm run test:e2e                # Playwright, axe and visual snapshots against a production build (Chromium, Firefox, WebKit, Pixel 7, iPhone 14)
npx vitest run src/lib/design/palette.test.ts  # contrast of every documented colour pair in light and dark; fails below AA
npm run test:lighthouse         # Lighthouse CI budgets against a production build (lighthouserc.js)
npm run dev:debates-preview     # local preview that renders unpublished debate drafts, for owner review
npm run build:cloudflare        # the same gates as build, then a static export laid out in out/ for Cloudflare Workers (docs/deploy/cloudflare.md)
npm run build:cloudflare:e2e    # that export with the e2e fixtures, for the tests; it cannot be deployed
npm run preview:cloudflare      # serve out/ through the Worker locally, as wrangler dev does, on http://localhost:8787
npm run deploy:cloudflare -- check  # the deploy checks and a Wrangler dry run; `production` and `preview <alias>` upload (CI does)
```

The e2e suite expects `npm run build:e2e` first and fails at once against a build without the fixture draft; Lighthouse expects `npm run build`.
Set `E2E_PORT` or `LHCI_PORT` to avoid a port another server holds.
`LHCI_SHARD=1/2 npm run test:lighthouse` measures the first half of the Lighthouse pages and `2/2` the second, as CI does; unset, every page is measured.
`E2E_TARGET=cloudflare` runs the same suite (`npm run test:e2e`) and the same budgets (`npm run test:lighthouse`) against the Cloudflare build (after `npm run build:cloudflare:e2e` or `npm run build:cloudflare`) instead of `next start`.
Both builds write `.next`, so when both hosts are tested in one checkout, build the Cloudflare one first: it is complete in `out/`.
After editing content during `npm run dev`, run `npm run content:build` to refresh the open data and the Kaalchakra data in `public/data/`.
The unit tests fail if any language lacks a message, uses another placeholder than English or leaves a sentence untranslated (`src/i18n/messages.test.ts`).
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
| e2e | One job per Playwright project (desktop Chromium, Firefox and WebKit, Pixel 7, iPhone 14, and the two debates preview projects), the four slowest (Firefox, WebKit, Pixel 7, iPhone 14) split into three shards each, every job running the production build with the e2e fixture draft (`npm run build:e2e`) and then its project: every route type in light and dark with zero serious or critical axe violations and no horizontal scroll, navigation, Kaalchakra zoom, lenses, kind filters, URL state round trips, the wheel's spin (click, era tap, drag, touch swipe, keyboard, scroll with intent, Back and Forward, one announcement at rest, reduced motion), the List fallback (including reduced motion making List the default), the server-rendered placeholder keeping every block in place when the interactive Kaalchakra replaces it (at 360 and 1280 px), the never-ship-drafts rule (the fixture draft is in the build and unreachable), hydration without a page or console error (React's #418 mismatch above all) for every entity with an image or a family link and the first of each type, in English and Hindi (`e2e/hydration.spec.ts`), visual snapshots of the Wheel, River and Map (Chromium projects), and the languages (`e2e/i18n.spec.ts`): every route type in Hindi with the same axe and overflow checks, unchanged English URLs, the language switcher, translated and fallback content with its `lang` tags, `hreflang` and canonical URLs, search in each language and the Kaalchakra under `/hi` |
| lighthouse | Two shards, each measuring half of the pages: the production build, then Lighthouse CI on a throttled mid-tier Android profile, with the budgets below as hard gates |
| cloudflare | The static export behind the Worker, served locally in workerd: any difference from `next start` over about 1,300 URLs (among them every Atom feed and Open Graph image) that `scripts/compare-hosts.ts` does not list as known (status, redirect target, content type, `Link`, `Content-Signal`, immutable caching, body), and the Chromium Playwright project run against it; then the comparison and the specs that depend on who answers once more, with the serving switches on ([`docs/deploy/cloudflare.md`](docs/deploy/cloudflare.md#ci-and-deploys)) |
| production-export | The deploy build itself (`npm run build:cloudflare`, production content, no fixtures, full history): any problem from the indexing checks of `scripts/seo-verify.ts`, the click-depth check of `scripts/check-click-depth.ts` or the page weight budget of `scripts/check-page-weight.ts` |

On `main`, after all of these pass, `deploy-cloudflare` builds with `npm run build:cloudflare` and deploys the Worker; `preview-cloudflare` uploads a preview version for a pull request when the repository variable `CLOUDFLARE_PREVIEWS` is `true`.
Both skip with a notice until the repository has the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets ([Deployment](#deployment)).

Performance budgets (`lighthouserc.js`, median of three runs, Moto G Power class phone, simulated slow 4G, 4x CPU):

| Metric | Budget |
|---|---|
| Largest Contentful Paint | 2.0 s |
| Total Blocking Time (lab stand-in for INP) | 200 ms |
| Cumulative Layout Shift | 0.1 |
| JavaScript, compressed | 250 KB on `/kaalchakra`, 164 KB on `/search`, 150 KB elsewhere |
| Total transfer | 1.2 MB |
| Lighthouse performance / accessibility score | 0.9 / 0.95 |

Page weight is a second budget, over every page of the export rather than a few measured ones: 100 KB of HTML compressed as Cloudflare sends it (zstd level 3), 1.5 MB unpacked and 6,000 elements (`src/lib/hosting/page-weight.ts`, run by `scripts/build-cloudflare.ts` before it stamps the build as deployable; `npx tsx scripts/check-page-weight.ts` runs it again on a finished `out/`).
Every page is within it; the pages of the epics that were over it when it was set have been made lighter.

Three deliberate departures from the product brief, all measured:
the brief's 100 KB JavaScript budget for article pages is below the roughly 128 KB that React 19 and the Next.js 16 App Router runtime ship on every page, so the gate is 150 KB;
`/search` also carries Pagefind's runtime and the search interface, 161.4 KB in all (158.4 KB before the language switcher and the per-language links, which add about 2 KB to every page), so it is held to 164 KB;
and a hard load of search results (`/search?q=...`) paints its first result only after hydration and the index downloads, so it is held to a 3.4 s LCP ratchet (measured 2.8 s, 3.6 to 3.8 s before the latin-ext fonts were subset, `public/fonts/README.md`) until search results are rendered on the server.
Lighthouse runs against one page of each type, including the index pages (`/archive`, `/sources`, `/corrections`), the epic hubs, the combined family tree of each epic and the Mahabharata's war view; the list is the header comment of `lighthouserc.js`.
The Hindi site is held to the same budgets on its home page, the archive's index, Kaalchakra, a translated entity, a translated article and search.
English pages fetch no Devanagari font for untagged Devanagari text or for the language switcher (`src/i18n/fonts.test.ts`, `e2e/i18n.spec.ts`): the 50 KB Noto Serif Devanagari file, fetched for names quoted in search excerpts, pushed `/search?q=Harappa` from 3.6 to 3.8 s to 3.9 to 4.1 s in CI, over its 4.0 s ratchet of the time.
`package.json` overrides Lighthouse to 13.7.0, which `@lhci/cli` 0.16.1 pins at 13.6.0.
Lighthouse 13.6.0 estimated a text LCP painted in the first frame from the small FCP graph only when Chrome's two trace timestamps matched exactly, and Chrome writes the FCP one 1 µs early in some runs (crbug.com/583885865), so the same page measured 0.9 s or 1.8 to 4.1 s at random (`/learn/how-we-date-ashoka`); 13.7.0 accepts timestamps within 10 µs as the same frame.
Its other override lifts `ws`, which miniflare (under Wrangler) pins at 8.23.1, to a release without the open security alert.

Kaalchakra as measured on 2026-12-06 (`npm run build` at 2,116 entities, with 12 extents and 4 routes, then `npx lhci autorun`, median of three runs on the profile above, on a heavily loaded laptop):

| Page | JavaScript, compressed | Total transfer | LCP | TBT | CLS | Performance / accessibility |
|---|---|---|---|---|---|---|
| `/kaalchakra` (wheel) | 175.7 KB of 250 | 471.4 KB of 1,200 | 0.92 s | 14 ms | 0 | 1.00 / 1.00 |
| `/kaalchakra?view=map` | 215.3 KB of 250 | 510.9 KB of 1,200 | 0.91 s | 15 ms | 0 | 1.00 / 1.00 |
| `/hi/kaalchakra` (wheel) | 175.7 KB of 250 | 641.1 KB of 1,200 | 0.91 s | 10 ms | 0 | 1.00 / 1.00 |

The Hindi page loads the same core and scripts as the English one and adds its names file and the Devanagari font subsets it preloads; the names file was a few hundred bytes when this row was measured and is now larger (sizes under Kaalchakra data files).
When each language had its own whole items file, `/hi/kaalchakra` transferred 1,332 KB, over the budget.

The Map view adds one chunk, 39.6 KB compressed, holding the map code and its basemap.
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
`scripts/build-search.ts` reads the prerendered HTML that `next build` writes, indexes every entity, article, source and learning path page, and every published debate, under its real route, and writes `public/pagefind/` and, for each other language, `public/<code>/pagefind/`.
Each language has an index of its own, which its search page loads (`pagefindDirectory` in `src/lib/search/pagefind.ts`), so `/search` returns English pages and `/hi/search` returns `/hi/...` pages, including those still shown in the English fallback; the build fails unless each language's index holds every page.
A plain build writes each page to `.next/server/app/<route>.html`; with a deployment adapter, as on Vercel (`NEXT_ADAPTER_PATH`), Next 16.4 writes it to `.next/server/route-cache/APP_PAGE/<hash>/$/<route>.html` instead, and the script reads both layouts.
The build fails if any expected page is missing or unindexed.
On Vercel this is served because the Next.js builder collects `public/` only after the build command exits, and `vercel.json` pins that build command to `npm run build` so a dashboard override cannot drop the index; `vercel build` locally puts every index in `.vercel/output/static/` under the same path.
On Cloudflare, `scripts/build-cloudflare.ts` copies the indexes into `out/` after they are built, because the export copies `public/` before it.
Content-hashed chunks (`{index,filter,fragment}/` in each) are served as immutable (`next.config.ts`, and `_headers` on Cloudflare, from one list in `src/lib/hosting/cloudflare.ts`); `pagefind.js`, `pagefind-entry.json` and the name index keep the default revalidation.
With more than 4,000 records in a language Pagefind puts several result fragments in one file (`maxFragments`), which keeps the file count down.
Pages declare what is indexed with `data-pagefind-body` and `data-pagefind-ignore`, and their filters (kind, article category, evidence grade, lens) through `src/components/SearchIndexMeta.tsx`.
Pagefind files a word under its letters without their marks, so "asoka" finds "Aśoka"; in an Indic script the vowel signs are marks too, so "कर्ण", "कारण" and "किरण" are one entry.
A query in an Indic script therefore asks only for the words of that entry spelled as it is typed (`prepareQuery` in `src/lib/search/pagefind.ts`), and the index keeps the virama its indexer would drop (`SPELLING_MARKS` in `src/lib/search/normalise.ts`); a nukta may be left out.
"गंगा" and "गङ्गा" are two correct spellings of one word, so `prepareQuery` searches for each word of a query in the spelling of its nasals, with its nuktas or without, that most pages of the index have, and exact names compare the two as equal (`foldWord`).
A word whose two spellings are two words (`NAMESAKES`, such as कुम्भ the rakshasa and कुंभ the fair) is searched as typed when the index has it, and as an exact name each spelling finds only its own records.
When nothing at all is spelled as such a query is, the page falls back to the whole entry (`similarSpellings`) and says so in its live status line, so a wrong vowel length still finds the word; the `search_archive` WebMCP tool adds a `note`.
For a word it does not hold, Pagefind returns the pages of the longest shorter word; `isGenuineResult` tells that fallback from a match on a stem, and the page then says there are no results.
`src/lib/search/spelling.test.ts` runs real queries against real indexes, one of them of every Hindi translation in the archive.
`/search` keeps its `?q=` contract and adds repeatable `kind`, `category`, `grade` and `lens` parameters (`src/lib/search/facets.ts`).
Ranking lowers Pagefind's page-length penalty to 0.25 (`src/lib/search/pagefind.ts`), and a record whose title or alternate name is exactly the query goes first, so a name query finds its record before the shorter pages that mention the name in their own titles.
Each page declares its exact values in a hidden `data-exact` attribute (`SearchIndexMeta`): a 64-bit hash of its normalised title and of each alternate name (an entity's `names.iast` and `names.alternates`, a debate's `alternates`), normalised by `exactKey` in `src/lib/search/normalise.ts` (lowercase, diacritics folded, punctuation stripped, whitespace collapsed, a leading "The" dropped), so "asoka" and "aśoka" both find Ashoka and "date of the buddha" finds the debate The date of the Buddha.
A result shows an entity's `names.qualifier`, and an entity's page lists its `names.shared`, and a search for exactly a shared name lists everyone who bears it after the records the name means alone and before partial matches; figures only a lineage names come after them.
The name-only members of lineages, which have no page, are records of their own (`src/lib/search/lineage-names.ts`) that open the member's line on the lineage page; only their names are searchable, and their house is a filter value because Pagefind matches metadata as well as text.
A debate's positions, common ground, what would change it and related records are indexed at Pagefind weight 0.5, so a debate that names a person in every line does not outrank that person's record for a name query.
The lookup values (`lookupValues` in `src/lib/search/normalise.ts`) store alternate names with a `~` mark, and shared and name-only names with `=` and `+`, so Search pins records titled with the query first, then those that have it as an alternate name, then those that share it, then figures only a lineage names.
A source page writes its own title as an alternate name (`titleIsAlias` on `SearchIndexMeta`), so a bibliography entry titled with a name pins after the archive record of that name: "mahabharata" finds the text record Mahabharata before Debroy's translation The Mahabharata.
The name index (`src/lib/search/names.ts`) says who bears a name: 1,024 small files a language, filed by a hash of the name, each with what a result shows of its records.
Search reads one pack per query and retries a failed read once before showing the search error.
If the pack names a record that the loaded index lacks, a deploy replaced the index while the page was open, and Search asks the reader to load the page again.
It was a Pagefind filter until 2027-01-01, which every search downloaded whole: 75 KB in English and 99 KB in Hindi, and growing with the names.
`scripts/build-search.ts` fails the build if a page's values do not match its title and names or two names share a hash.
`npm run dev` serves the index from the last production build; run `npm run build` once before testing search locally.

## References

Each article's references are generated from its inline citations and its dating sources (`src/lib/content/references.ts`): one numbered entry per source in order of first use, locators deduplicated, with back-links to every use.
The evidence summary at the top of an article counts the graded datings and claims of the archive records it links in `entities`.
Every source has a record at `/sources/<slug>` listing each entity, article and correction that cites it.
Identifiers are linked only when verified: DOI, ISBN and OCLC always, a URL only when it is the source's sole identifier.

## Debates, learning paths and reading levels

- Debate pages (`/debates`) are validated whether or not they are published, but a debate is rendered, linked from entity pages, indexed for search or listed only when `published: true`, which the schema accepts only with an `approval { by, date }` record.
  `npm run dev:debates-preview`, or a local `DEBATES_PREVIEW=1 npm run build && npm start`, renders drafts with an "Unpublished draft" banner and `noindex`.
  `next.config.ts` refuses `DEBATES_PREVIEW=1` in a deployment build (on Vercel, where `VERCEL` or `VERCEL_ENV` is set, for Cloudflare, where `npm run build:cloudflare` sets `DEPLOY_TARGET=cloudflare`, or a production build in CI), so drafts cannot be deployed.
  `next.config.ts` also keeps every debate file not marked `published: true`, in every content root, out of the traced server bundles, and `scripts/build-search.ts` fails a public build that has prerendered any unpublished debate.
  Until a debate is published the `/debates` index is `noindex` and absent from the main navigation and the footer; published debates are listed there, linked from their related entities, indexed for search under the Debates kind filter, and exported.
- No real draft is needed to keep that rule tested: `e2e/fixtures/content/debates/e2e-unpublished-fixture.yaml` is a fixture draft, outside `content/`, loaded only through `CONTENT_ROOTS=content:e2e/fixtures/content` (`npm run build:e2e` and the Playwright preview server).
  `e2e/debates.spec.ts` checks, from `.next/debates-build.json`, that the build under test loaded it, then that it has no page, link, search entry or export record; `e2e/debates.preview.spec.ts` checks that the preview renders it as a marked draft.
- The same fixture root holds `e2e/fixtures/content/entities/event/e2e-untranslated-fixture.yaml`, a published entity that no language translates, the English-fallback subject of `e2e/i18n.spec.ts` once every real entity is translated (docs/i18n.md, Tests and a growing translation).
  It also holds `e2e/fixtures/content/_content/science/e2e-untranslated-fixture.md`, a published article that no language translates, the subject of every article fallback test: the loader reads the fixture root's `_content/` beside the articles root whenever `CONTENT_ROOTS` names that root, and never otherwise.
  Both are published in the e2e build only: `npm run build` names no content root, the open data export reads `content/` and `_content/` alone, and `next.config.ts` refuses `CONTENT_ROOTS` with the fixture root in a Vercel or Cloudflare deployment build; `src/lib/content/phase3.test.ts` checks all three.
  On Cloudflare a second guard stands behind that one: `scripts/cloudflare-deploy.ts` uploads only a build stamped as made for deployment, and never the e2e export ([Deployment](#deployment)).
- Learning paths (`/learn`) have ordered steps, a quiz scored in the browser, per-viewer progress in `localStorage`, and a printable pack at `/learn/<slug>/print` with the answer key on its own page.
  A pack is `noindex, follow` and names no canonical URL or `hreflang` alternates, and every link to one is `rel="nofollow"` (`linkRel` in `src/lib/content/hrefs.ts`), so crawlers spend nothing on pages kept out of the index.
  Choices show in the order written; `content:validate` rejects a quiz of three or more questions whose correct answers all share one position.
- The reading level (Full, Teen, Kids) is chosen with the switcher on entity pages and in the Kaalchakra panel; it is read from `?level=` first, then `localStorage`, and applied before paint by an inline script in the root layout (`src/lib/reading-level.ts`).
- Native-script names carry `lang` tags derived from their script (`src/lib/content/script.ts`); `content:validate` prints a warning with the count of entities missing `names.iast` or `names.native`.

The content formats are specified in `docs/editorial/STYLE.md`, sections 12 to 14.

## Languages

English is served at the unprefixed URLs and Hindi under `/hi`; both are prerendered from the same routes, and a further language is one entry in `src/i18n/locales.ts`, one directory of messages and one directory of translations.
A page in Hindi whose content has no translation yet shows the English original, says so, tags it `lang="en"`, and points its canonical URL at the English page.
[`docs/i18n.md`](docs/i18n.md) has the design and its trade-offs, the steps to add a language, and the translation file formats.

## Time model

All years are astronomical year numbers (1 BCE = 0).
Calendar conversion (CE/BCE, years ago, Vikram Samvat, Shaka Samvat, Kali Yuga era) lives only in `src/lib/time/index.ts`.
The Kaalchakra axis is piecewise: logarithmic for deep time, linear for history, with visible scale breaks (`src/lib/time/scale.ts`).

## Kaalchakra URL state

All four views share one URL, so any moment is a link.
Defaults are omitted; parsing and serialising live in `src/components/kaalchakra/urlState.ts`.
Every Kaalchakra URL, the client's own history writes and the server's deep links from archive, article, debate and learning pages alike, is written by one serializer, `kaalchakraQuery` in `src/lib/content/hrefs.ts`, so a state has exactly one URL.
Its canonical parameter order is `id`, `view`, `win`, `lens`, `cal`, `kinds`, `q`, `level`, `t`, `zoom`, `region`: `id`, `view`, `win` first, the order the server's links have always used, so links already indexed keep their URL.
Commas stay literal, and `win` always has five decimals (`WIN_DECIMALS`), rounded the same way on parse and on write.
The Kaalchakra therefore leaves a canonical link exactly as it is on load; a link in another order or encoding is still read, then rewritten in place to its canonical form.
`npm run seo:audit` reports any built page whose Kaalchakra link is not canonical, and robots.txt keeps these state URLs out of the crawl ([For agents and crawlers](#for-agents-and-crawlers)).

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

Example: `/kaalchakra?view=map&lens=scholarship&kinds=site,event&t=-268&zoom=decade&region=ganga`.

## Map view

- Shows every entity that has a `location`, clustered when markers would overlap, with an accessible list of the same entries below the map.
- A deep link to an entry (`?id=&view=map`) with no `region` opens on the default region when it holds the place and every stop of the routes the lens draws, else on the wide region, else (the far west or east of the basemap, such as western Europe or China) on a view of them alone: a lone place centred and kept clear of the basemap's edge, a route fitted to its stops (`regionFor` in `mapState.ts`); that view is left out of the URL like a named one.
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
- A trade, pilgrimage or journey route is drawn only where an entity carries sourced `routes` data, as a line in the entity's kind colour on a land-coloured casing (solid for trade, dotted for pilgrimage, dashed for a story's journey), with a key below the map; a wheel cluster's members draw no routes or extents, except the selected member (`docs/editorial/STYLE.md` section 22); the time scrubber and the lens filter routes as they do extents, and a route is a tab stop only while part of it is in view (clipping in `src/lib/geo/polyline.ts`).
- The selected entry's routes are drawn again on top, heavier and in the accent colour with their kind's dashes, and named in a note above the map, while every other route and extent outline drops to 35% opacity; Escape clears the selection.
- Extents and routes are exported with their grades and sources in `archive.json` and described in `schema.json`.
- Projection, viewport, clustering and route clipping are pure functions in `src/lib/geo/`; scrubber and region state are in `src/components/kaalchakra/mapState.ts`.
- `src/data/basemap/README.md` records the source, licence and rebuild steps of the basemap.

## Relations

`npm run content:validate` fails on a relation whose target does not exist, and reports, without failing, pairs that contradict each other (two records each claiming to succeed the other), self relations and duplicates, with counts of how many inverse and symmetric relations are declared on one record or on both.
Every entity page draws its relations as a tree, merging both declarations of one fact into one edge and marking where each edge was stated (`src/lib/content/relations.ts`).

## Open data

`npm run data:export` writes the download bundle to `public/data/`, and the `/data` page (`src/app/[lang]/data/page.tsx`) lists it with sizes and checksums.
`npm run build` regenerates it and then runs `npm run data:verify-export`, so no build ships a bundle that fails the round trip.
`npm run dev` regenerates it first as well.

- `archive.json` includes schema version 8, tellings, lineages, wheel clusters, story corpora, houses, dating profiles, orders of battle, the kinship `bonds` of each entity, entities, sources, article frontmatter and inline citation metadata, corrections, learning paths, published debates, and under `translationFiles` where the translations are.
  A debate with `published: false` is never exported: the archive schema rejects it, so neither the export nor a re-import can carry a draft.
  `npm run content:review-queue` still lists every unpublished debate, marked as awaiting owner approval.
- `translations/<locale>/<type>.json` holds every usable translation of one type of record: an entity type (`event`, `person` and so on), `source`, `learning-path`, `article`, `order-of-battle`, `lineage`, `house`, `telling` or `cluster`.
  Entities, source notes and learning paths are in full; articles are title and summary, without the body, as for English.
  A language and type with no translation has no file.
  `translationFiles` gives each file's path, record count, size and SHA-256, so a reader that checks the digest cannot mix two versions of the export.
  What each schema version added is recorded at `DATA_SCHEMA_VERSION` in `src/lib/content/open-data.ts`; versions 2 to 6 only added fields.
  Version 7 moved `translations` out of `archive.json`, which was at 90% of the 25 MiB Cloudflare allows a file, into the files above; `manifest.json` lists them and gained `bytes`, the size of every file.
  To read version 7 as version 6: `translations.<locale>.entities` is the `translations` of every entity type's file together, sorted by `id`, and `sources`, `learningPaths` and `articles` are those of `source.json`, `learning-path.json` and `article.json`.
  Every other field of version 6 is unchanged.
  Version 8 added the record types `order-of-battle`, `lineage`, `house`, `telling` and `cluster` to the translation files, and `formations` to an entity's translation, and changed nothing else.
  Version 10, which is written only with the switch `entityFiles` on (`src/lib/hosting/switches.ts`), moves `entities` in the same way into `entities/<type>.json`, listed in `entityFiles`: `archive.json` passes the limit at about 7,700 records.
  Version 9 is kept for the schema of deities and weapons, which is not released yet.
- `entities.csv` covers core entity fields plus `primaryDate`, the entity's primary dating as the site writes it.
- `datings.csv` has one row per entity dating, with a 1-based ordinal, a `primary` flag set by the shared ranking rule (`primaryDating` in `src/lib/content/lens.ts`), and a JSON-encoded sources field.
- `schema.json` is generated from the archive's Zod schemas and describes the exported JSON structure, with that of a translation file under `$defs.translationFile`.
- `manifest.json` records the version, counts, licence, content commit date, and the size and SHA-256 checksum of every other file.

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
| `kaalchakra/<pack>.json` (512 packs, filed by a hash of the entry's id) | per entry: summaries (full, teen, kids), native and romanised names with their language tags, each dating's label and note | when the panel opens an entry; the packs of its Earlier and Later neighbours are requested with it | about 1 KB an entry | about 0.5 KB an entry |
| `kaalchakra-search.json` | per entry, what the filter matches besides the name: romanised and native names, region, summary | when the filter is focused or used | 768.1 KB | 289.0 KB (227.5 KB) |
| `kaalchakra-wheel.svg` | the home page wheel's marks as an SVG document (`src/components/kaalchakra/wheelMarks.ts`), drawn there with `<use>` | by the home page, in every language, after its HTML | 360.9 KB | 33.4 KB (25.8 KB) |

- The text is about two thirds of the archive's bytes and only the panel and the filter read it, so it stays out of the first paint.
- Fields the browser can derive are left out of the core: the lens of a dating (from its method) and of an extent or route (from its grade), the per-lens anchors and the entry's link.
- A link with `id=` or `q=` waits for that entry's text or the search text before its first paint, so nothing moves when it arrives; a selection made later shows the drawn part of the panel at once and its text when it arrives.
- Until the search text arrives, the filter matches names only.
- The core, the names and the search text carry the content version of the build that wrote them (a hash of the index), and an entry's text a stamp of its datings; text that does not fit the core is not shown beside it, and the panel asks for a reload instead.
  The stamp is the entry's own, so editing one record changes one pack.
- Only text depends on the language, so every language shares the core, and a translation adds its own files under `public/data/<code>/` (below).
- Positional arrays and string dictionaries were measured on the core and saved 5 to 13% compressed (3 to 7% with brotli), not enough to give up a self-describing file.
- The home page's wheel is static, so its marks are a file too: inline, every mark was in the HTML and again in the RSC payload, 2.0 MB raw and 208 KB gzip of a 2.0 MB page; the page is now 65 KB raw and 13 KB gzip (measured 2026-12-14).
  Its colours are CSS variables that the shapes inherit from the `<use>` element, so the marks follow the page's theme; a unit test holds the file to the shapes `WheelSvg` draws inline.

Each other language (`src/i18n/locales.ts`) shares the core and adds three kinds of file under `public/data/<code>/`.
Sizes for Hindi with 824 of 2,116 entries translated (measured 2026-12-09, compressed as above):

| File | Holds | Loaded | Raw | Compressed |
|---|---|---|---|---|
| `kaalchakra-names.json` | for each translated entry, what the core carries in English: its name and, where they differ, its place name and its extent and route labels | with the core, before the first paint | 102.1 KB | 24.0 KB |
| `kaalchakra/<pack>.json` (512 packs) | the text of the translated entries in that language, in the format of the English packs | when the panel opens a translated entry | median 2.5 KB an entry | median 875 B an entry |
| `kaalchakra-search.json` | the filter's text for every entry: translated text and the English name for a translated entry, English text for the rest | when the filter is focused or used | 1,208.4 KB | 365.7 KB |

- The names file is laid over the core in the browser (`applyNames`), which also points every entry's link at that language's pages, so `/hi/kaalchakra` transfers what `/kaalchakra` does plus the names.
- An entry the names file does not list has no translation: the panel reads it from the English pack, and the text stays English, which is the language the interactive views are tagged with; translated names and text are tagged with their own language.
- A stale translation that still fits the English record is written like a current one; a translation that is set aside (see `docs/i18n.md`) is left out, so the entry is shown in English.
- The names file is the only per-language cost before the first paint, and grows with the number of translated entries: about 127 bytes raw for each, about 30 bytes compressed, at 824 translated entries.
- A translation's names and search text carry the version of the core they were built beside, and its entry texts the same stamp as the English ones; the English files do not depend on what is translated.

## For agents and crawlers

Search engines, AI assistants fetching a page for a person, and AI training crawlers may all read every page of the site; robots.txt blocks and discourages no crawler.
The only URLs it keeps out of the crawl are the Kaalchakra's state URLs, `/kaalchakra?...` and `/hi/kaalchakra?...`: the bare Kaalchakra and every entry's own page stay open.
Bot settings beyond that, such as Bot Preference Sync, are configured in Cloudflare, not in this repository.
`scripts/build-agent-files.ts` (`npm run agents:build`, run by `content:build`) writes these as static files into `public/`, so no function serves them; the builders are pure functions in `src/lib/agents/`.

| URL | What |
|---|---|
| `/robots.txt` | One `User-agent: *` group with `Content-Signal: search=yes, ai-input=yes, ai-train=yes` and the Content Signals Policy text, `Disallow: /kaalchakra?` and `Disallow: /hi/kaalchakra?` (one per language, `KAALCHAKRA_STATE_DISALLOW` in `src/lib/agents/robots.ts`), `Allow: /`, and the `Sitemap` line. The Kaalchakra's state parameters make a near-endless set of URLs that all canonicalize to the bare page, and crawling them spent the crawl budget the archive records need; `/kaalchakra` itself stays allowed. Nothing else is disallowed: `/_next/` holds what a crawler needs to render pages. Cloudflare's Bot Preference Sync prepends its managed bot rules above this file, so the served robots.txt starts with them. |
| `/sitemap.xml`, `/sitemaps/<section>-<code>.xml` | A sitemap index and its children, one per section and language: `archive-en.xml`, `archive-hi.xml` (the archive index, the lists of every record type and kind, and every record), `articles-en.xml`, `articles-hi.xml` (the home page, the Kaalchakra, the categories and their articles, learning paths, published debates and the other site pages, with the lists of the bibliography and the days of the corrections log) and `sources-en.xml` (the indexable source pages). They list every canonical, indexable page (below) and nothing else: never a `noindex` page, a draft debate, `/search`, a printable pack, a Markdown rendition, a redirect source or an address with a query string. `lastmod` is a content date, never the build time: an article's own `updated` (else `date`), as its page's `dateModified` says; a day of the corrections log is dated by that day; for every other page the last first-parent commit that changed its content files, and for a language version also its translation files (`contentFileDates` in `scripts/content-commit-date.ts`, one pass over the history). A shallow clone, as on Vercel, dates only the files changed within its history and leaves the rest without `lastmod`. A child past 50,000 URLs or 50 MB continues in `<section>-<code>-2.xml`. |
| `/llms.txt` | The [llmstxt.org](https://llmstxt.org) reading guide: what the archive is, the evidence grades and lenses, how to get Markdown, the other languages and how much is translated into each, every article, learning path and debate (linked as Markdown), each epic's hub with its trees, lineages and war view (HTML only), the open data files with their sizes, and licence and citation guidance. There is no `llms-full.txt`: the Markdown of every page together is about 26 MB, so llms.txt points to `archive.json` and the translation files for bulk use. |
| `/feed.xml`, `/hi/feed.xml`, `/<category>/feed.xml`, `/hi/<category>/feed.xml` | Atom feeds (RFC 4287, `src/lib/agents/feed.ts`) of the 100 newest added or changed entities and articles in each language, and of each article category's articles, dated by git exactly as the sitemap's `lastmod` (a page the build cannot date is left out). A Hindi feed lists only pages with a Hindi translation, in Hindi; a category feed is written, and named by its category page, only where the category has an article in that language. Every page names its language's feed in `<link rel="alternate" type="application/atom+xml">`; `llms.txt`, `auth.md` and the API catalog name the feeds too. |
| `/.well-known/agent-skills/index.json` | An [Agent Skills](https://agentskills.io) index with one skill, `research-the-bharat-repo`: how to find, weigh and cite the archive's evidence-graded pages. |
| `<page>.md` | A Markdown rendition of every entity, article, source, learning path and published debate, such as `/archive/person/ashoka.md`: YAML frontmatter, summary, datings with grades and lenses, claims with numbered citations, relations as links to other `.md` pages, the cited works with their verified identifiers, then review status, canonical URL, licence and how to cite. English only. |
| `/auth.md` | How agents register and authenticate ([auth.md](https://github.com/workos/auth.md)): they need not; registering is optional and only raises the rate limit. Documents the anonymous registration, the JWT-bearer exchange and the OAuth endpoints below. |
| `/.well-known/api-catalog` | The [RFC 9727](https://www.rfc-editor.org/rfc/rfc9727) API catalog: the open data, the Markdown pages, the MCP server, the A2A agent and Search for Agents. |
| `/.well-known/ai-catalog.json`, `/.well-known/ard.json` | The AI Catalog ([Agentic Resource Discovery](https://agenticresourcediscovery.org)): every interface with a `urn:air:` identifier, media type, URL and example queries. |
| `/mcp/server-card`, `/.well-known/mcp/server-card.json` | The MCP Server Card ([SEP-2127](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2127), with the SEP-1649 `serverInfo`, `transport` and `capabilities` fields). |
| `/.well-known/agent-card.json` | The [A2A](https://a2a-protocol.org) Agent Card: JSON-RPC at `/a2a`, versions 1.0 and 0.3, six skills. |
| `/.well-known/agent-skills/index.json` | The [Agent Skills Discovery](https://github.com/cloudflare/agent-skills-discovery-rfc) index (v0.2.0) with one skill, `research-the-bharat-repo/SKILL.md`, and the SHA-256 of its bytes. |
| `/.well-known/http-message-signatures-directory` | The Web Bot Auth key directory of the site's own bot, the source verifier (`npm run content:verify-sources`): a JWK Set of Ed25519 public keys, `application/http-message-signatures-directory+json`, written only while `src/lib/webbotauth/public-keys.json` holds an unexpired key. The bot signs every request with `Signature`, `Signature-Input` and `Signature-Agent` when `WEB_BOT_AUTH_PRIVATE_KEY` is set. Keys, secrets and rotation: [`docs/web-bot-auth.md`](docs/web-bot-auth.md). |

- The same Markdown is served for the page URL when the request's `Accept` header names `text/markdown`.
  In production the Cloudflare Worker does this (`src/lib/hosting/worker.ts`), because a static export has no rewrites: it runs for English content page paths and the home page, serves the `.md` file for a request that names `text/markdown`, and sets the headers below.
  `next start` does the same from the same patterns (`src/lib/agents/negotiation.ts`), with a `beforeFiles` rewrite in `next.config.ts` that has a header condition.
  A Vercel build does not negotiate: its edge cache does not vary on `Accept`, so `next.config.ts` leaves out those rewrites and the header rules that depend on `Accept`, and the Markdown is reachable there only at `<page>.md` (`/home.md` for the home page).
  Browsers never send `text/markdown`, so they always get HTML.
  In `next start` the order matters: `beforeFiles` runs before the filesystem and before the language rewrites (`afterFiles`, which serve an unprefixed URL from `/en/...`), so `/archive/person/ashoka` asked for as Markdown becomes the `.md` file and is served as one, never rendered.
  The patterns match unprefixed English paths only, so `/hi/...` pages always get HTML, and `/en/...` redirects (308) to the unprefixed URL before any rewrite.
  Cloudflare's Markdown for Agents converts only HTML, so it leaves these responses alone.
- Each content page names its Markdown in `<link rel="alternate" type="text/markdown">` and in a `Link` response header; each Markdown response carries `Link: <page>; rel="canonical"`, `Content-Signal` and `Vary: Accept`.
  Next.js replaces any `Vary` added to the HTML pages with its own, and Cloudflare ignores `Vary`: a Cloudflare cache rule that caches HTML pages (by default Cloudflare does not) must bypass the cache when the `Accept` header contains `text/markdown`, or a browser could be served the Markdown stored under the page URL.
- Pages carry schema.org JSON-LD (`src/lib/agents/jsonld.ts`): the home page a `WebSite` with a `SearchAction` to `/search?q=`, an entity page a `WebPage` whose `mainEntity` is a `Person`, `Event`, `LandmarksOrHistoricalBuildings`, `CreativeWork`, `AdministrativeArea` or `Organization`, articles an `Article` with its citations, sources a `Book`, `Chapter` or `ScholarlyArticle` with only verified ISBN, DOI and OCLC identifiers, learning paths a `Course` with its `Quiz`, and `/data` a `Dataset` with one `DataDownload` per file.
  A `Person` names its `parent`, `children`, `spouse` and `sibling` from the telling its corpus shows first only (`primaryTelling`, `docs/ramayana/design.md`); divine, boon and emanation parents are left out.
  Every entity, article, source, learning path, debate and category page also carries a `BreadcrumbList` matching its visible trail, with the home page in front and names in the page's language (`breadcrumbJsonLd`).
  A record with a Wikidata item names it in `sameAs`, on its own page and wherever another page refers to it (an article's `about`, a text's `author`); no Wikipedia URL is written, because the content records none.
  `author`, `publisher`, `creator` and `provider` name the Organization and its URL rather than only its `@id`, since the full Organization node is on the home page only.
- Languages: the structured data of a page is built from the graph the page renders, so it carries the page's text, and its URLs are the page's language's (`/hi/...`).
  `inLanguage` is the language the record's text is in: `hi` on a translated Hindi page, `en` on a Hindi page that shows the English fallback.
  Each language edition is its own `WebSite` (`https://www.thebharatrepo.com/#website`, `.../hi#website`) with its own `SearchAction`; the `Dataset` is one, and lists every language the export has translations in.
- The sitemaps list a page in a language only where it is a page of its own there and may be indexed (`PublicPage.indexable` in `src/lib/agents/pages.ts`), as its `hreflang` alternates say (`docs/i18n.md`): interface pages in every language; an entity, article or learning path in English and each language with a usable translation of it; a debate in English only; a source page in English only, and only when it is indexable.
- Source pages are thin by nature, so most are kept out of the index (`src/lib/seo/indexing.ts`): every `/hi/sources/*` page is `noindex, follow`, since it repeats the English bibliographic data under translated labels, and an English source page is `noindex, follow` when fewer than `MIN_SOURCE_CITATIONS` (2) articles, archive records and corrections cite the work.
  No source page carries `hreflang`, in its head or in the sitemap, because at most one language version is indexable.
  This is indexing only: every source page is still built and linked from the bibliography and from the records that cite it, and its Markdown rendition, the open data, the MCP and A2A endpoints, search and `llms.txt` are unchanged.
  A source page lists each record that cites the work once (`src/components/CitingRecords.tsx`): up to ten records with their datings and every citing statement, and on an indexable page their summaries; more than ten in one line each, grouped by type.
  `npm run agents:build` prints how many source pages fall on each side, and how many URLs each sitemap lists.
- `hreflang` in the sitemaps pairs only versions that are both indexable: every version of a page carries the same `xhtml:link` set, with `x-default` naming the English URL, each version in its own language's file.
- The Cloudflare build checks all of this on the export before it may be deployed (`scripts/seo-verify.ts`, rules in `src/lib/seo/verify.ts`, run by `scripts/build-cloudflare.ts`; `npm run seo:verify` runs it again on a finished `out/`).
  It fails the build when a sitemap URL is `noindex`, has a query string, is a printable pack or a redirect source, or is not a built page that is its own canonical URL; when a page has more than one canonical URL, an indexable page has none, or a canonical URL names another page that is `noindex`; and when `hreflang` is one-sided, names a `noindex` page, sits on a `noindex` page, or has an `x-default` that is not the English URL.
  A `noindex` page may have no canonical URL (a printable pack has none) or name itself (a thin source page).
  A Hindi URL that shows the English fallback is canonical to the English page, so it is never listed; a page in several languages lists each version with `xhtml:link` alternates for all of them and `x-default` (the English URL).
  The languages come from `src/i18n/locales.ts` (`LOCALES` in `src/lib/agents/sitemap.ts` is derived from it); `src/lib/agents/crawl.test.ts` checks every content page's listed languages against its own `generateMetadata` canonical URL.
- Markdown alternates are on English pages only: a rendition is English, so on a Hindi page a `type="text/markdown"` alternate would name another text as the same page in another format.
  A Hindi page names its English version through `hreflang`, and that page names the Markdown; Hindi pages send no Markdown `Link` header either.
- The generated files sit in public/ entries the script owns whole (`AGENT_FILE_ROOTS` in `src/lib/agents/pages.ts`, listed in `.gitignore`): `robots.txt`, `llms.txt`, `sitemap.xml`, `sitemaps/`, `archive/`, `sources/`, `learn/`, `debates/` and one directory per article category, plus `feed.xml` and, file by file, each other language's feeds (`hi/feed.xml`, `hi/<category>/feed.xml`), since `hi/` also holds that language's search index, which is not this script's. Keep other files out of them.
- The same Content Signals go out as a `Content-Signal` header on every Markdown response; both come from `CONTENT_SIGNALS` in `src/lib/agents/robots.ts`, so one edit changes both.

### Agent endpoints (Cloudflare Worker)

These answer only where the Cloudflare Worker serves the site (`src/lib/agents/endpoints.ts`, `WORKER_ENDPOINTS`); on Vercel they are 404, and the discovery files above list them on both hosts because they describe the site as it is served in production.
The design, cost, secrets and owner steps are in [`docs/deploy/cloudflare.md`](docs/deploy/cloudflare.md#agent-endpoints).

| Path | What |
|---|---|
| `/mcp` | A read-only MCP server on the official SDK (`@modelcontextprotocol/server`), stateless Streamable HTTP, loaded only when `/mcp` is asked for (`src/lib/agents/mcp.ts`): `search_archive`, `read_page`, `browse_archive`, `get_overview`, `get_entity`, `get_article`, `get_source`, `list_debates`, `get_debate`, `timeline`, `cite`, `get_family`, `get_lineage`. The page tools read `/agents/index.json` (`src/lib/agents/agent-index.ts`, one compact record per Markdown page, then one per figure only a lineage names, which gives the lineage for `get_lineage`) and the Markdown renditions; the record tools (`src/lib/mcp/tools.ts`) read `/agents/archive.json`, once per Worker isolate, its Hindi files the first time a request needs them, and the whole record of an entity when it is asked for (`src/lib/mcp/agent-files.ts`). |
| `/a2a` | A deterministic A2A agent, JSON-RPC (`src/lib/a2a/`): search, entries with citations, citing, timelines, families and recited lineages; no language model. |
| `/.well-known/search?q=` | Search for Agents: the best matches as Markdown. |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, `/oauth/*`, `/agent/identity`, `/.well-known/jwks.json` | An OAuth 2.1 provider (`src/lib/oauth/`) with dynamic registration, PKCE and auth.md anonymous registration. Tokens unlock nothing: they identify an agent for a higher rate limit. Answers 503 until the `OAUTH_SIGNING_KEY` secret is set. |

WebMCP: in a browser that exposes `document.modelContext`, every page registers three read-only tools on load (`src/lib/agents/webmcp.ts`: `search_archive`, `open_entry`, `get_page_citation`), and the header search form is a declarative tool (`toolname`). Other browsers never download the tools' module.

DNS-AID: `npx tsx scripts/dns-aid.ts` prints the SVCB and TXT records to publish under `_agents.thebharatrepo.com`; nothing in the repository changes DNS.

Sizes at 2,116 entities (measured 2026-12-15): 4,321 Markdown files, 15.5 MB raw (about 3.6 KB each, 6.6 MB gzipped file by file, 3.4 MB as one stream), the `sitemap.xml` index under 1 KB and its five children 1.5 MB together (94 KB gzipped, each file alone) for 4,450 URLs, 3,245 English and 1,205 Hindi (the largest, `archive-en.xml`, is 709 KB for 2,136 URLs; a record in both languages carries three `xhtml:link` alternates per version, a source page none), `llms.txt` 48 KB and `robots.txt` 1.7 KB, together 17.1 MB more in `public/`.
The step itself took 6 to 22 s on a heavily loaded laptop.
The JSON-LD adds about 1 KB compressed to an entity page and 1.5 KB to an article (it is in both the HTML and the RSC payload), well inside the Lighthouse transfer budget.

### Social cards

Every page names a 1200 x 630 PNG in `og:image` and `twitter:image` with its alt text, `twitter:card` `summary_large_image`, and a full Open Graph block (`og:url`, `og:site_name`, `og:locale`, and for an article `og:type` article with its dates, section and tags) from `socialMetadata` in `src/lib/seo/metadata.ts`.
A page that sets `openGraph` replaces the root layout's whole block, because Next.js merges metadata shallowly, so the helper writes every field.

`scripts/build-og-images.ts` (`npm run og:build`, run by `content:build`) renders the images offline into `public/og/`, which it owns whole and which is gitignored; the plan is `ogImages` in `src/lib/seo/og.ts`, and each page names its image through the same builders, so a page cannot name an image the build does not render (`src/lib/seo/og.test.ts`).

- Images of their own: the home page, every index page and article category, every article and learning path (and its translation into each language), and every published debate, at `/og/<language>/<page path>.png`.
  Every entity of one kind shares one image per language (`/og/en/archive/person.png`), and every source the bibliography's: 2,116 entities would otherwise need 4,232 images at two languages, about 6% of Cloudflare's 100,000-file limit for a picture that would only repeat the page title.
  An epic hub, its trees, its lineages and its war view share the hub's image per language (`/og/en/ramayana.png`).
  A Hindi page shown in the English fallback names the English image.
- Text is shaped with HarfBuzz (`harfbuzzjs`) in the site's own fonts (the WOFF2 subsets in `public/fonts/v1`, decoded with `wawoff2`) and drawn as outlines, then rasterised by `resvg`; resvg's own text layout and satori both draw Devanagari conjuncts and vowel signs wrongly, which is why neither lays out text here.
- The PNGs are written with an 8-bit palette of the 256 most used colours (`src/lib/seo/png.ts`; every other colour moves at most 12 levels, else the image is written as lossless RGB), which cut the mean from 61 KB to 24 KB.
  The build fails on an image over 80 KB.
- Measured on 2026-12-06 at 2,116 entities: 241 images, 5.8 MB, mean 24.4 KB, largest 36.4 KB, in 16 s on a heavily loaded laptop.
- Articles also name their image in their `Article` JSON-LD (`image`), which Google recommends.
  The images are not loaded by any page, so they add only the meta tags to page weight.

### Titles and descriptions

`npm run seo:audit` (`scripts/seo-audit.ts`, checks in `src/lib/seo/audit.ts`) reads every built page in `.next` (or the Cloudflare export with `--out`) and reports duplicate titles and descriptions, titles outside 50 to 65 characters and descriptions outside 120 to 160, and, as errors, a page without a title, description, canonical URL or og:image, with other than one `<h1>`, with the wrong `<html lang>`, with one-sided `hreflang`, a record or article page without a `BreadcrumbList`, an entity page without links to its type's A to Z listing, the Kaalchakra and another record, an article without a link to another article, or a Kaalchakra link not in the canonical form the Kaalchakra writes itself.
`--strict` exits 1 on any error, `--json <file>` writes the whole report.
Uniqueness counts only indexable pages that are their own canonical, since a Hindi page in the English fallback repeats the English page by design.
A printable pack is the exception to the canonical rule: it is an error for one to carry a canonical URL or to lack `noindex`.

The templates that make titles and descriptions (`src/lib/seo/text.ts`):

- Titles name what a page is, because names repeat across the archive (a person, a book about them and an article about both): an entity is `Name (type, dating)`, an article `Title (category, dating)`, a learning path `Title (level)`, a source `Title (type, year)` or, undated, `Title (type, publisher)`, all in the page's language.
  `fitTitle` takes the fullest of these that is 50 to 65 characters with the site name, or without it, then the first that is not over 65, and never cuts a title.
- Descriptions are the summary cut at a sentence boundary (the danda in Hindi, never at "c." before a year) to 160 characters, or at a word with an ellipsis when whole sentences would be under 120 (`metaDescription`); a source's citation is cut rather than the words in the page's language that follow it (`templateDescription`).
- Index pages have their own meta titles and descriptions in the message catalogue.

Measured on the full build of 2026-12-06 (8,708 pages, 6,857 indexable and their own canonical), before and after:

| | Before | After |
|---|---|---|
| Duplicate titles | 2,103 titles on 4,247 pages | 0 |
| Duplicate descriptions | 0 | 0 |
| Titles under 50 / over 65 characters | 2,365 / 3,157 | 427 / 2,499 |
| Descriptions under 120 / over 160 characters | 41 / 6,180 | 35 / 0 |
| Errors (missing fields, h1, lang, hreflang, breadcrumb, og:image, internal links) | 0 (160 articles without related reading, once that check existed) | 0 |

The titles still over 65 characters are names and bibliographic titles that are long in themselves (1,173 English source titles and 174 entity names), written whole without the site name; those under 50 are short names whose fuller forms would pass 65.
The descriptions under 120 are summaries that are short in themselves, which are not padded.

Internal links, checked by the same audit: every entity page links its type's A to Z listing (the breadcrumb), the Kaalchakra at its place ("Open in Kaalchakra" and, for a mapped place, "Show on the map"), its neighbours in time (the strip), its connections (the relation tree) and up to eight related records; every article lists up to four other articles under "Related reading" (`src/lib/content/related.ts`), ranked by the records both are about, then by records related to its records, then by its category, nearest in time first, and never an unrelated one.

Record type listings: `/archive/<type>` and `/archive/<type>/page/<n>` (and `/hi/...`) list every record of one type A to Z in the page's language, 150 to a page (`LISTING_PAGE_SIZE`, `src/lib/content/listing.ts`), as plain server-rendered links.
The footer of every page links each type's first page, in the page's language and, named in its own language, in every other, and every page of a type links every other, so from the home page `/` and from a language's home page every record is at most three static links away (footer, listing page, record) without the archive's index page `/archive`.
The listings are public, indexable pages in every language (`publicPages` in `src/lib/agents/pages.ts`), so `archive-en.xml` and `archive-hi.xml` list them with the records.
A leading English article does not decide where a name files ("The Battle of Plassey" is under B).
No record slug may be `page`, the listing's page directory (`src/lib/content/listing.test.ts`).

Index pages: `/archive`, `/sources` and `/corrections` each open with a search box, give every group with its count and a few entries, and link the full lists, which are paged, server-rendered and public in every language:

| Index | Lists | Order |
|---|---|---|
| `/archive` | `/archive/<type>`; `/archive/by-kind/<kind>` | A to Z; in time, what only tradition dates first |
| `/sources` | `/sources/by-letter/<a to z, or other>`; `/sources/by-type/<type>` (`src/lib/content/source-listing.ts`) | By the first word of the citation |
| `/corrections` | `/corrections/<YYYY-MM-DD>` (`src/lib/content/corrections.ts`) | By the record corrected |

Later pages of a list are at `<list>/page/<n>`.
The few entries of a kind are the best connected of each era (those only tradition dates count as one era), so the epics do not take every place; those of a source type are the most cited.
Each was one page with everything on it until 2027-01, so old fragment links are kept working: `/archive#<kind>` is still a section of `/archive`, and an inline script takes `/sources#src.<slug>` to the source's page and `/corrections#correction-...` to the page of the day that holds it (`src/lib/content/fragment-links.ts`).
Without JavaScript those two open the index at its top.
The site's own links to a correction name the day's page, so they need no script.

Related records (`src/lib/content/related-records.ts`): up to eight records the page does not already link as connections, ranked by a polity both are connected to, then any other record both are connected to, then shared sources weighted by how specific each source is, with an overlapping period and then the nearest date breaking ties; records of the same type and period fill a short list.
They are worked out from the English graph, so every language lists the same records.

`scripts/check-click-depth.ts`, run by `scripts/build-cloudflare.ts` before it stamps the build as deployable, reads the static export and fails the build when an indexable record (not noindex, its own canonical) is more than three clicks from the home page `/` or from its language's home page, over every page and again with `/archive` left out.
It also fails when a source page or a page of the corrections log is more than three clicks from its language's home page over the index pages and their lists alone.
On the build of 2026-12-15 (3,188 indexable records, English and Hindi, each measured from `/` and from its language's home page): at most three clicks over every page (3,014 at two, 174 at three) and without `/archive` (1,800 at two, 1,388 at three).

## Deployment

Production is on Cloudflare Workers static assets.
The Vercel project that served the site before still exists and builds with `npm run build` (`vercel.json`) through its Git integration, but serves no production host.
Whether to decommission it is the owner's decision.

[`docs/deploy/cloudflare.md`](docs/deploy/cloudflare.md) is the design and the runbook: what a static export drops and what replaces each piece, which requests run the Worker, the measured differences from Vercel, the file count against Cloudflare's limits, one-time setup, the record of the cutover, rollback, and what decommissioning Vercel would take.
In short:

- `npm run build:cloudflare` runs every gate of `npm run build`, then `next build` as a static export (`output: 'export'`, switched on by `DEPLOY_TARGET=cloudflare` in `next.config.ts`), the search index, and `scripts/build-cloudflare.ts`, which moves the English pages to the unprefixed URLs and writes `_redirects`, `_headers` and the Worker's routes.
- `wrangler.jsonc` serves `out/` as static assets. The Worker (`cloudflare/worker.ts`, logic and tests in `src/lib/hosting/`) runs only for the home page (Markdown negotiation and the agent discovery `Link` header), the Kaalchakra deep links of merged entities, English content pages (Markdown negotiation and its headers, old URLs), and paths that match no file (the 404 page).
- CI deploys `main` to the Worker after every other job passes, once the repository has the secrets `CLOUDFLARE_API_TOKEN` (a token with the single permission Account, Workers Scripts, Edit) and `CLOUDFLARE_ACCOUNT_ID`. Without them the job skips.
- Changes to how production is served that need the owner first are merged switched off in `src/lib/hosting/switches.ts`: every page a static asset, pictures from the site's own host ([`docs/media.md`](docs/media.md)), the agent endpoints and each language as Workers of their own, a monitor, and the open data split by entity type.
- When something is wrong with the live site: [`docs/deploy/incident-guide.md`](docs/deploy/incident-guide.md).
- The public hostname is attached to the Worker in the Cloudflare dashboard, so a deploy of `main` is live at once; the apex redirects to `www` by a rule of the Cloudflare zone.

## Licence

Code: MIT (see `LICENSE`).
Archive content and open data are licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/).
When redistributing, attribute The Bharat Repo, link to the licence, and indicate changes.
Wikimedia images retain their individual licences and credits.
