# Hosting on Cloudflare Workers

The site is served from Cloudflare Workers static assets, and was served from Vercel before.
This document is the design, the differences from Vercel, and the runbook for setup, rollback and the open question of decommissioning Vercel.

Status: production is the Worker, deployed from `main` by the `deploy-cloudflare` job of `.github/workflows/ci.yml`; `www.thebharatrepo.com` has been served by it since the [cutover](#cutover) of 2026-12-06.
The apex redirects to `www` by a zone rule since 2026-12-23 ([Production checks](#production-checks)).
The Vercel project still exists and builds through its Git integration, but serves no production host.
It was paused for part of 2026-12-23.
Nothing in this repository changes DNS or the Cloudflare zone.

## Contents

- [Design](#design)
- [What a static export drops, and what replaces it](#what-a-static-export-drops-and-what-replaces-it)
- [Which requests run the Worker](#which-requests-run-the-worker)
- [Switches](#switches)
- [Every page a static asset](#every-page-a-static-asset)
- [Logs](#logs)
- [The agents' Worker](#the-agents-worker)
- [A Worker for each language](#a-worker-for-each-language)
- [What a deploy changes](#what-a-deploy-changes)
- [Capacity](#capacity)
- [Load test](#load-test)
- [Commands](#commands)
- [Differences from Vercel](#differences-from-vercel)
- [File count and limits](#file-count-and-limits)
- [Deploy guards](#deploy-guards)
- [CI and deploys](#ci-and-deploys)
- [One-time setup](#one-time-setup)
- [Cutover](#cutover)
- [Rollback](#rollback)
- [Production checks](#production-checks)
- [Decommissioning Vercel](#decommissioning-vercel)
- [Agent endpoints](#agent-endpoints)
- [Risks and open questions](#risks-and-open-questions)

## Design

Every page of the site is prerendered, so the whole site is files.
`next build` with `output: 'export'` writes them to `out/`, and `scripts/build-cloudflare.ts` lays `out/` out as the static assets of one Worker (`wrangler.jsonc`).
A small Worker script (`cloudflare/worker.ts`, logic in `src/lib/hosting/worker.ts`) answers the few requests a file host cannot decide from the path alone.

The export was chosen over collecting files from the normal build because the browser router depends on it.
In a normal build the router fetches a page's React Server Component payload from the page URL with request headers, which only a Next.js server can answer.
In an export Next.js compiles the router to fetch `<page>.txt` and the per-segment `__next.*.txt` files instead, and writes those files (`node_modules/next/dist/client/components/router-reducer/fetch-server-response.js`, `segment-cache/cache.js`).
Soft navigation therefore works on a plain file host, which was checked in a browser in both languages.
The trial export built all 8,714 pages with no error; the only warnings were that rewrites, redirects and headers do not apply.

One routing source feeds both hosts.
`next.config.ts` builds Vercel's redirects, rewrites and headers, and `src/lib/hosting/cloudflare.ts` builds Cloudflare's `_redirects`, `_headers` and Worker routes, from the same aliases, Markdown page patterns, language list and immutable directories.
`src/lib/hosting/cloudflare.test.ts` checks the two against each other on the real content.

## What a static export drops, and what replaces it

| Next.js feature the export drops | Used for | Replacement on Cloudflare |
|---|---|---|
| `rewrites` `afterFiles` (`/x` served from `/en/x`) | English at the unprefixed URLs | `build-cloudflare.ts` moves `out/en.html` to `out/index.html` and `out/en/**` to `out/**`, payload files included. No rewrite runs at request time. Hindi stays under `out/hi`. |
| `redirects` `/en` and `/en/:path*` | One URL per English page | `_redirects`: `/en / 308` and `/en/* /:splat 308`. The query string is kept. |
| `redirects` for aliases (merged entities, renamed sources), paths | Old URLs keep working | `_redirects`, one static rule per alias and language, 308. The Worker also holds the English ones, which are on its paths. |
| `redirects` for aliases, `?id=` on `/kaalchakra` | Old Kaalchakra deep links | The Worker: `_redirects` cannot match a query string. 308, every other parameter kept. |
| Trailing slash redirect (built into Next.js) | `/history/` to `/history` | `_redirects`: `/*/ /:splat 308`, for any path, as Next.js does. `html_handling: drop-trailing-slash` alone would answer 307, and only for pages that exist. |
| `rewrites` `beforeFiles` with a header condition | Markdown for `Accept: text/markdown` | The Worker, on English content page paths only. `/hi/...` is not on a Worker path and matches no pattern, so it is never Markdown. |
| `headers` for Markdown (`Content-Type`, canonical `Link`, `Content-Signal`, `Vary`) | Agent-ready responses | The Worker sets them on the `.md` files and on negotiated responses. |
| `rewrites` `beforeFiles` for `/` with `Accept: text/markdown`, and its headers | The home page as Markdown (`/home.md`) | The Worker, for the exact path `/`, from `homeMarkdownRewrite()` and `discoveryHeaders()`. `/hi` is never Markdown. |
| `headers` `Link` on the home page naming `home.md`, the API catalog, `llms.txt` and `auth.md` | Agent discovery | The Worker, on the home page it serves as HTML, with `Vary: Accept`. |
| `headers` for `/home.md`, `/auth.md` and `/.well-known/api-catalog` (content types, canonical `Link`, CORS) | Agent discovery files | `_headers`, one rule per file, generated from `discoveryHeaders()`. CORS comes from the `/*` rule every file gets. A rule of a shape the generator does not know fails the build. |
| `headers` `Link: <page.md>; rel="alternate"` on content pages | Markdown discovery | The Worker, on English content pages it serves, with `Vary: Accept`. |
| `headers` immutable caching for Pagefind chunks and fonts | Long caching | `_headers`, from the same `IMMUTABLE_DIRECTORIES` list. |
| Immutable caching of `/_next/static` (built into Next.js) | Long caching | `_headers`: `/_next/static/*`. |
| `experimental.globalNotFound` served with status 404 | The bilingual 404 page | The export still writes it, as `out/404.html`. The Worker serves it with status 404 for every path that matches no file, under `/hi` too. See below for why not `not_found_handling`. |
| Vercel's `Strict-Transport-Security` and `Access-Control-Allow-Origin: *` | HSTS, and cross-origin reads of the open data | `_headers` `/*`, and the Worker on its own responses. Measured on production on 2026-12-06: `strict-transport-security: max-age=63072000` on everything, `access-control-allow-origin: *` on files and pages. No other security header was set. |
| `outputFileTracingExcludes` for unpublished debates | Drafts never ship | Not needed: an export ships no content tree, only rendered pages, and drafts are not rendered. `build-cloudflare.ts` still refuses a deployable output that holds one. |
| Proxy or middleware | Not used | Nothing to replace. |
| Image optimization | Not used (`next/image` is not imported) | Nothing to replace. |
| Route handlers, server actions, cookies, ISR, draft mode | Not used | Nothing to replace. |
| `apex to www` | One host | Never in Next.js: a Cloudflare zone redirect rule, which runs before the Worker. It is not in `_redirects`, which cannot express a redirect between hosts. Leave the zone rule as it is. |

Two additions that Vercel does not have:

- `X-Robots-Tag: noindex` on the Worker's own `*.workers.dev` addresses, which serve a copy of the site (`_headers`, and the Worker for its responses).
- A `Content-Type` for Pagefind's index files (`.pf_meta`, `.pf_fragment`, `.pf_index`, `.pf_filter`, `.pagefind`), which Cloudflare would otherwise send with none.

### Why the Worker serves the 404 page

`not_found_handling: "404-page"` makes the asset layer serve `404.html` without running the Worker.
It then applies the `_headers` rules of the path that was asked for.
A missing file under `/_next/static`, which a browser asks for when a deployment replaced the script an open page still names, came back as a 404 with `Cache-Control: public, max-age=31536000, immutable` in `wrangler dev`.
A browser may keep that 404 for a year.
So `wrangler.jsonc` sets no `not_found_handling`: a path that matches no file falls through to the Worker, which returns the 404 page with `Cache-Control: public, max-age=0, must-revalidate`.
The cost is one Worker request per 404.

## Which requests run the Worker

Requests answered by the asset layer alone are free and unlimited.
The Worker runs, and is billed as a Worker request, only for:

| Request | Why |
|---|---|
| `/` | The home page as Markdown for a request that asks for it, and the discovery `Link` header on its HTML. |
| `/kaalchakra`, `/hi/kaalchakra` | The `?id=` redirect of merged entities. |
| `/archive/*`, `/sources/*`, `/learn/*`, `/debates/*` and each article category (`/history/*` and so on), except `*.txt` | Markdown negotiation, the Markdown headers, the `Link` header, and the English alias redirects. |
| `/404` | The asset layer would serve the 404 page there with status 200. |
| `/mcp`, `/a2a`, `/.well-known/search`, the OAuth paths and `/.well-known/http-message-signatures-directory` | The agent endpoints, answered in code ([Agent endpoints](#agent-endpoints)). The MCP SDK is loaded on the first `/mcp` request of an isolate, so other requests never run it, but it is part of the uploaded bundle (about 145 KiB gzipped). |
| Any path that matches no file | The 404 page. |

This is the present way; with the switch `staticPages` on, only the last three rows are left ([Every page a static asset](#every-page-a-static-asset)).
These are `assets.run_worker_first` in `wrangler.jsonc`, generated by `workerFirstPatterns()`; the unit test fails if the file and the function differ.
The `.txt` payloads under those paths are excluded (`!/*.txt`): the router fetches them on every soft navigation and prefetch, and they need nothing from the Worker.
English content pages are most of the site, so most page views of content run the Worker once, and so does the English home page; Hindi pages, indexes, search, data, fonts, scripts and payloads never do.
In an export the router also sends one `HEAD` request for a page before it prefetches its payload, and on an English content page that request reaches the Worker too.
No link to a record or a source is prefetched ([Which links prefetch](#which-links-prefetch)), so a page view adds a handful of these, not one per connected record.

The Worker has no state and makes one asset fetch per request, two for a 404.
If it throws, `cloudflare/worker.ts` logs the error and serves the plain asset, so a fault costs the extra headers, not the page.

## Switches

A change to how production is served that needs the owner first (a zone rule, a hostname, a second Worker) is merged switched off, in `src/lib/hosting/switches.ts`.
Turning it on is a change of one line there, in a pull request of its own, so CI tests exactly what will be deployed, and the way back is a revert.
`wrangler.jsonc` is the configuration with every switch off; each build writes the one it is served and deployed with to `build/cloudflare/wrangler.json`.
`SITE_SWITCHES=staticPages npm run build:cloudflare:e2e` turns a switch on for a local or test build; a build for deployment refuses it.
`scripts/build-cloudflare.ts` can also lay an export out again with other switches, in seconds: `BUILD_TARGET=cloudflare SITE_SWITCHES=staticPages npx tsx scripts/build-cloudflare.ts`.

| Switch | What it does | What must exist first |
|---|---|---|
| `staticPages` | No page runs the Worker | The two zone rules below |
| `agentsWorker` | MCP, A2A, search for agents and OAuth are a Worker of their own | Nothing: the deploy creates it |
| `languageWorkers` | Each language named is a Worker of its own, with its own file limit | Nothing to begin with; then its three routes |
| `monitorWorker` | A Worker checks the live site every five minutes | Its secrets ([`incident-guide.md`](incident-guide.md#the-monitor)) |
| `entityFiles` | The open data has its entities in a file for each type, schema version 10 | Nothing; before 6,500 records |
| `pictures` | Pictures come from the site's own host, in fixed sizes | The bucket connected to `media.thebharatrepo.com`, and a first sync ([`docs/media.md`](../media.md)) |

## Every page a static asset

Today each view of the home page, the Kaalchakra, an English record, source or article runs the Worker, which is billed above 10 million a month.
The Worker does four things there, and each can be done without it:

| The Worker's work | With `staticPages` on |
|---|---|
| The `Link` header of a page, `Vary: Accept`, and the headers of the `.md` files | `_headers` patterns (`pageHeaderRules`). The build checks them against every page: a page names its Markdown exactly where that file exists. |
| Redirects of old pages | `_redirects`, which already held them. |
| `/kaalchakra?id=<merged entity>` | The Kaalchakra's own code, which already resolves former ids in the browser; no page content is at that address without JavaScript either way. |
| Markdown for a request with `Accept: text/markdown` | Two URL rewrite rules in the zone, which change the address to the page's `.md` file before any cache or Worker sees it (`src/lib/hosting/zone-rules.ts`). |

The 404 page, `/404` and the agent endpoints still run the Worker.

**Why no cached answer can depend on a request header.**
The outage of 2026-12-06 came from one address with two bodies, chosen by `Accept`, behind a cache that looked only at the address.
Here the rule changes the address itself: `/archive/person/ashoka` has one body, the page, and `/archive/person/ashoka.md` has one body, the Markdown.
URL rewrite rules run before cache rules, caches and Workers (<https://developers.cloudflare.com/cache/how-to/cache-rules/order/>), so each body is stored under its own address.
A browser or another cache in between sees `Vary: Accept` on both answers, as today.
If the rule is deleted or wrong, an agent gets the page as HTML, with its `Link` to the Markdown: a fault for agents, and none for readers.

Before enabling static pages, deploy the Worker with the switches off so it can mark direct Markdown responses.
The deploy checks that each home and content probe carries the exact rewritten path in `X-Markdown-Asset`.
Negotiated responses are private and cannot satisfy this check.

The rules leave listings and printable lessons at their HTML addresses.
A missing `.md` address redirects for a known old page and returns 404 otherwise, regardless of Accept.

Options compared, at 375 million page views a month, of which 80% are of pages that run the Worker:

| Option | Billed Worker requests a month | Cost a month | Against it |
|---|---:|---:|---|
| The Worker on every page, as now | 300 million | 92 USD of requests and CPU, 110 USD of logs | Pages stop if the Worker does, or if a spending limit is reached |
| **Static pages and two zone rules** | 404s and agents only | 0 for pages | Two rules in the dashboard that the repository can only check, not hold |
| Static pages, Markdown only at `.md` addresses | the same | 0 for pages | Agents that send `Accept: text/markdown` get HTML; the site loses its Agent Readiness result |
| A Snippet instead of the rules | the same | needs the Pro plan | Code in the dashboard |
| Workers Caching in front of the Worker | 300 million, and static files become billed too | more than now | It would put a cache in front of the negotiation |

**To switch it on**, in this order:

1. Merge and deploy the code with the switch off. The Worker of that deploy is the first that can answer a rewritten request.
2. In the zone create the two rules that `npx tsx scripts/zone-rules.ts` prints. Nothing changes for anyone: the Worker serves the `.md` address with the same headers.
   Delete the disabled rule named TEMP if it is still there.
3. Run `bash scripts/verify-production.sh https://www.thebharatrepo.com`, which asks for Markdown first and then for the page as a browser.
4. Set `staticPages: true`, and merge. The deploy first asks the live site for Markdown, and refuses to go on if the Worker and not the zone answered.

**To go back**, revert step 4, or `npx wrangler rollback`. The rules can stay: they work with either.

## Logs

`observability.head_sampling_rate` in `wrangler.jsonc` is 0.1: one invocation in ten is logged, with its `console.error` lines.
Cloudflare's counts of requests, errors and CPU time do not depend on it.
At 300 million invocations a month and 1.5 KB each, logging all of them would cost about as much as running them.
To see every request for a while, run `npx wrangler tail thebharatrepo`.

## The agents' Worker

With `agentsWorker` on, the MCP server, the A2A agent, Search for Agents, the OAuth provider and the bot key directory run in `thebharatrepo-agents` (`wrangler.agents.jsonc`, `cloudflare/agents.ts`).
The site's Worker (`cloudflare/site.ts`) passes a request for one of their addresses on over a service binding, which stays inside Cloudflare, costs no second request, and needs no route or DNS record.
So the addresses are what they were, and the archive they hold in memory, and whatever goes wrong with them, is in other isolates than the ones that answer anything else.

- It is complete: the build gives it its own copy of the files it reads (`layOutAgentAssets` in `scripts/cloudflare-assets.ts`), so it can be deployed and rolled back alone.
- It has no workers.dev address. Nobody but the site's Worker can call it.
- `OAUTH_SIGNING_KEY`, `OAUTH_PREVIOUS_KEYS` and `WEB_BOT_AUTH_PRIVATE_KEY` stay on `thebharatrepo`, which passes them with each call, because a secret cannot be read back to be copied. Tokens already given out stay valid. One set on `thebharatrepo-agents` itself wins.
- The rate limits move with the endpoints and use the same namespaces.
- If it fails, its addresses answer 503 with `Retry-After` and say where the same records are as files.

To switch it on, set `agentsWorker: true`. The deploy creates the Worker before the site is deployed.

## A Worker for each language

Cloudflare allows 100,000 files in a deployment, and a record is files in every language.
With `languageWorkers: ['hi']` the pages under `/hi` are a Worker of their own, `thebharatrepo-hi` (`cloudflare/language.ts`), with its own 100,000, its own deploy, check and rollback.
Another language is one more entry in that list.

- **Who serves what.** Three routes send the language's addresses to its Worker: `/hi`, `/hi/*` and `/hi.txt*`. A route without a wildcard matches no query string, and `/hi*` would take `/history`, so `/hi?from=x` still reaches the site's Worker, which passes it on.
- **Before the routes exist** the site's Worker passes all of `/hi` on, so the switch can be turned on first and the routes added after; each such view is a billed request until they are.
- **What is under the language's prefix**: pages, payloads and its search index (`/hi/pagefind/`).
- **What stays on the site**: scripts, styles and fonts, the sitemaps of every language, the open data and all Kaalchakra files so the core, names, filters and fallback packs roll back together. The build that makes them is one build, so `hreflang` and the sitemaps are checked across both, as before.
- **Two versions at once.** A language's pages may be a build older or newer than the site, for the minutes of a deploy or after one was rolled back. Each Worker therefore carries the scripts and styles of its own build; when the site's Worker misses one, it asks the languages' Workers. The links between languages load the page in full when the two builds have different client code, as the router does after any deploy.
- **404 pages** are the same page, from either Worker.

To switch it on:

1. Set `languageWorkers: ['hi']` and merge. The deploy creates `thebharatrepo-hi`, checks it, then deploys the site.
2. Add the three routes that `npx tsx scripts/zone-rules.ts` prints: Workers & Pages, `thebharatrepo-hi`, Settings, Domains & Routes, Add, Route.
3. `bash scripts/verify-production.sh https://www.thebharatrepo.com hi`, and look at the Metrics of `thebharatrepo`: its requests fall.

To go back, delete the three routes, then revert the switch. In the other order `/hi` would be without pages in between.

One `next build` still makes every language, in about two minutes for 33,700 pages, so splitting the build as well would save little and could let the languages drift.

## What a deploy changes

Until 2027-01-01 about half of all files changed with every deploy (25,259 of 51,661 between two builds of the same content; 70% before the segment files were removed), so each one uploaded them again and emptied Cloudflare's cache.
The cause was one value: the random build id that Next.js writes into every page and payload.
Now the export is built with a placeholder, and the build replaces it with a hash of the client code (`src/lib/hosting/build-id.ts`).
The router compares that id to notice that a page is older than the code it is about to load, which a hash of the code does exactly.

Measured on the real content: two builds of the same content are the same, byte for byte, in all 40,320 files; editing the summary of one record changes 125 files (0.3%): its pages, its packs, the files of the whole archive, and about 100 chunks of the English search index.
Adding a record changes more: Pagefind bundles its fragments in page order, so a new page shifts the bundles after it and renames up to about 3,360 search files a language.
A change of the client code still changes every page, as it must.

**HTML has no `ETag`, and nothing in this repository can give it one.**
Cloudflare documents an `ETag` for static assets, sends one for every other type, and `wrangler dev` sends one for HTML too; the live site and the Worker's own workers.dev address, where no zone feature touches the page, send HTML without one and without a length.
Others report the same of every Workers and Pages site (<https://github.com/ikhattab/stale-deploy-check/pull/23>).
The Worker passes on the `ETag` the asset layer gives it, so setting one there is lost in the same way.
The cost is that a page opened again is downloaded again: 17 KB for the median page.
Payloads, data and search files do answer 304.
It is a question for Cloudflare support.

## Capacity

This change prepares for about 15,000 records (four times today's 3,669), which was built and measured.
Ten times needs one more partition of the English files, which is later work.

Measured with an invented archive (`scripts/synthetic-archive.ts`), copies of the real records under invented names, built with the switches `staticPages`, `agentsWorker`, `languageWorkers` and `entityFiles` on.
The archive is written outside the repository and never published.
All of it was measured before the Mahabharata release, which brought the site to 3,669 records, and the copies have no bonds, which that release added most of; so the figures for the data files and the agents' memory are a little low.

| | 3,445 records (real) | 10,000 | 15,000 |
|---|---:|---:|---:|
| Sources | 2,197 | 6,377 | 9,566 |
| Files of the site (English and everything shared) | 24,000 | 56,500 | 81,600 |
| Files of `thebharatrepo-hi` | 17,800 | 39,700 | 56,600 |
| Files of `thebharatrepo-agents` | 6,300 | 17,000 | 25,200 |
| Files in one deployment, as today | 41,900 | 96,200: over the budget | 138,200: impossible |
| Largest file | 10.7 MiB | 12.5 MiB (Hindi events) | 18.3 MiB |
| Memory of an agents' isolate, both languages and the page index | 25 MB | 59 MB | 86 MB |
| The whole build, on a Mac busy with other work | 110 s | 305 s | 10 to 20 min |
| First search result, `/search?q=Harappa`: LCP in Lighthouse's simulation | 2.8 to 3.0 s | 2.9 s | not measured |
| The same on a real line of 1.6 Mbit/s with a CPU four times slower | 4.5 s | 5.5 s | not measured |
| Pages over the weight budget | 0 | 1 in two languages | 1 in two languages |

These measurements predate moving the Hindi wheel files back to the site Worker, which shifts 514 files from Hindi to the site.

The budget is 90,000 files a deployment; the site passes 80%, where the build begins to warn, just under 15,000 records.

What needs attention as the archive grows, in order:

1. **`entityFiles` before 6,500 records.** `data/archive.json` passes 25 MiB at about 7,700, and the build then fails; it warns from about 6,100.
2. **`languageWorkers` before 9,000 records.** One deployment passes the budget of 90,000 files at about 9,200.
3. **The record of a text that everything cites**, such as `/archive/text/valmiki-ramayana`, shows each of its connections and passes 6,000 elements. The build for deployment stops there. Its connections need a page of their own, or the first of each kind with a link to the rest.
4. **The Kaalchakra's core file**, read before its first paint, grows with every record: 146 KB compressed now and 275 KB at 10,000, 0.6 s more on slow 4G. The filter's text in Hindi is 1.3 MB compressed there.
5. **Search** downloads more with every record: the list of pages and the filters of the facets. At 10,000 records the first result comes 1.0 s later on a slow phone. Sources could have an index of their own, read when asked for.
6. **The jobs that each build the site for themselves.** A build takes 5 to 6 minutes in CI now and would take about 16 at 10,000 records, in every browser shard. Their time limits leave room for that; after it they should share one build.
7. **English at about 16,500 records** reaches 90,000 files. Then give the sources, or the Markdown renditions, a Worker of their own in the same way.
8. **The agents at about 20,000 records** reach 115 MB. Then keep the page index of `search_archive` in an isolate apart.

## Load test

`scripts/load-test.ts` sends page views at a rising rate to a preview version or a local build.
A preview must report `X-Service-Bindings: none` on its sitemap, which excludes builds with agents or language bindings to live Workers.
The script refuses redirects and checks the resolved origin before each request.
It refuses every other host, production first of all, and it is run by nothing: the owner decides, and names who approved it on the command line.
`--dry-run` says how many requests it would send and what they could cost at most.

## Commands

```sh
npm run build:cloudflare        # the deployable build: validation and every gate of `npm run build`, the export, the search index, then the layout in out/
npm run build:cloudflare:e2e    # the same with the e2e fixture content, for the tests; scripts/cloudflare-deploy.ts refuses to upload it
npm run preview:cloudflare      # serve out/ through the Worker in workerd, as `wrangler dev` does, on http://localhost:8787
npm run deploy:cloudflare -- check                # the deploy checks and a Wrangler dry run; uploads nothing, needs no credentials
npm run deploy:cloudflare -- release              # each Worker deployed, checked on the live site, and rolled back if that fails (CI does this on main)
npm run deploy:cloudflare -- production           # the deploys alone, for a first deploy before a hostname is attached
npx tsx scripts/zone-rules.ts                     # the rules and routes to create in the zone for the switches; changes nothing
npm run deploy:cloudflare -- preview <alias>      # wrangler versions upload with a preview address; takes no traffic

E2E_TARGET=cloudflare npx playwright test --project=desktop    # the public suite against the Cloudflare build (after build:cloudflare:e2e)
E2E_TARGET=cloudflare npm run test:lighthouse                  # the Lighthouse budgets against it (after build:cloudflare)
npx tsx scripts/compare-hosts.ts <reference url> <candidate url>   # URL by URL comparison; see the header of the script
```

`out/` is the assets directory and is rewritten by each build.
`build/cloudflare/routes.json` (the Worker's data) and `build/cloudflare/build.json` (the build stamp) are generated beside it; all three are ignored by git.
Both hosts' builds write `.next`, so build the export first when both are needed at once: the Cloudflare output is complete in `out/`, and `next start` needs the second build.
The local server keeps its scratch files in `.wrangler/`, which git and ESLint both ignore.
A server that is killed rather than stopped can leave bundles in `.wrangler/tmp`; delete `.wrangler/` to clear them.

### Why `preview:cloudflare` is not `wrangler dev`

`wrangler dev` watches the assets directory for hot reloading, and the export has tens of thousands of files.
On macOS (Node 26, Wrangler 4.171.0) it then fails with repeated `spawn EBADF` errors and never answers a request; the same configuration with a one-file assets directory starts normally, and so does the full directory with the watcher off.
The cause inside Wrangler was not traced further.
Wrangler has no command-line flag to turn that watcher off; its API has (`dev.watch: false`).
`scripts/cloudflare-serve.ts` starts the same Wrangler, configuration, Worker bundle and asset router through that API with the watcher off.
An export does not change while it is served, so nothing is lost.

## Differences from Vercel

`next start` routes by the rules in `next.config.ts` that Vercel built from, so it stands for Vercel here (Vercel itself differs where noted).
The largest exception is Markdown: `next start` and the Worker answer `Accept: text/markdown`, and Vercel does not.
When `VERCEL` is set, `next.config.ts` leaves out the Markdown rewrites and the header rules that depend on `Accept`, because Vercel's edge cache does not vary on that header.
On Vercel every page URL is HTML, and the Markdown is reachable only at `<page>.md` (`/home.md` for the home page).
Content pages there name it only in `<link rel="alternate">`, without the `Link` header; the home page keeps its `Link` header.
`scripts/compare-hosts.ts` asks `next start` and the Cloudflare build for the same URLs and compares status, redirect target, content type, `Link`, `Content-Signal`, immutable caching, and the body.
Run on 2026-12-06 over 1,304 URLs (every site page in both languages, the agent discovery files and Worker endpoints, every alias redirect of both kinds in both languages, samples of every content kind as page, `.md` and negotiated, trailing slashes, `/en/...`, unknown addresses, open data, the search index, fonts, build assets, `HEAD` requests, `robots.txt`, `sitemap.xml` and `llms.txt` byte for byte, every Atom feed and every Open Graph image), it found no difference outside this list.
A page is compared by its language, title, meta description, `og:image`, feed link, canonical and `hreflang` links, `<h1>`, Markdown link and robots meta, so the social and search metadata cannot drift between hosts.
The feeds, the images, `robots.txt` and the sitemap with its `lastmod` dates are files in `public/`, which the export copies, so the Cloudflare build serves the same bytes with no step of its own; both hosts send the feeds as `application/xml` and the images as `image/png`, so they add no documented difference.
The list:

| Difference | Reason | Visible to |
|---|---|---|
| `Vary` | Next.js sends its router `Vary` on pages. The Worker sends `Vary: Accept` on English content pages and their Markdown; other files send none. | Caches. Correct for both. |
| `Access-Control-Allow-Origin: *` everywhere | Vercel added it; `next start` does not. Cloudflare matches Vercel. | No one, against production. |
| Charset parameter, `text/javascript` for `application/javascript`, `image/vnd.microsoft.icon` for `image/x-icon` | Each host's own MIME table. Same media types; JSON goes out as `application/json` without `charset=utf-8`. | No one in practice. |
| No `Content-Type` on a redirect | Cloudflare sends no body; Next.js sends the target as text. | No one. |
| No `Link` to a Markdown rendition on a redirect or a 404 | Next.js adds it by path pattern, even where no rendition exists. | Agents get fewer dead links. |
| A discovery file the build did not write (the bot key directory, while no key is published) is an HTML 404 | Next.js applies the path's header rule to its 404 page, labelling the HTML with the file's media type. Both send status 404. | No one. |
| A missing rendition asked for as Markdown is an HTML 404 | Next.js sends the 404 page's HTML labelled `text/markdown` with the Markdown headers. Both send status 404. | Agents, who now get an honest type. |
| A request with an `RSC` header gets the page | A file host cannot read it; the router asks for `<page>.txt` instead. | No one: the export's own router never sends it. |
| The agent endpoints (`/mcp`, `/a2a`, `/.well-known/search`, the OAuth paths) answer; `next start` answers 404, as Vercel did | They are Worker code ([Agent endpoints](#agent-endpoints)); the static discovery files that list them are identical on both. | Agents, since the cutover. |
| `<page>.html` redirects (307) to `<page>` | The asset layer's HTML handling. Next.js answers 404. Nothing links to the `.html` form. | No one in practice. |

Not compared by the script, and worth knowing:

- `/index.html` and `/index` redirect to `/` for the same reason as `.html`.
- The `.txt` payload files are new public URLs (`/history.txt`). They are not linked from anywhere a crawler follows.
- `Cache-Control` on pages and files is `public, max-age=0, must-revalidate` from both Vercel and Cloudflare, except where the Worker's answer depends on `Accept` (the home page and English content pages, as HTML or negotiated Markdown).
  Those are sent `private, max-age=0, must-revalidate`, so no shared cache keeps them; not `no-store`, which would end the browser's instant Back.
  Production once sent `max-age=14400` on a few files (`robots.txt`, `pagefind.js`, the icons), which matched a Cloudflare zone Browser Cache TTL rather than anything in this repository.
  On 2026-12-23 those files answered `max-age=0` ([Production checks](#production-checks), zone settings).
- The Worker marks Markdown with `X-Markdown-Asset`: the path for a direct `.md` request, `negotiated` (with a `Content-Location`) for one chosen by `Accept`.
  The deploy check for [static pages](#every-page-a-static-asset) reads it.
- Vercel sent `Content-Disposition: inline; filename=...`; Cloudflare sends none.
- Range requests: Workers static assets answer a `Range` request with the whole file and status 200. The site serves no media that needs ranges.

## File count and limits

Measured by `build-cloudflare.ts`, which prints the file count on every build (in GitHub Actions also as an annotation on the run) and fails a build that exceeds a limit.
The file count has a budget below Cloudflare's limit: a build over 90% of it fails, and one over 80% passes with a warning (`fileCountCheck` in `src/lib/hosting/cloudflare.ts`).
The pull request's `production-export` job runs that build, so content that would take the site over the budget is stopped in review; the deploy job runs it again before anything is uploaded, so a failing build leaves production on its current version.
The figures below are `npm run build:cloudflare` on 2027-01-01, at 3,669 entities and 2,198 sources in 2 languages; every build prints the current ones.
Every file is also checked against Cloudflare's 25 MiB limit: one over it fails the build, and one over 80% of it (20 MiB) passes with a warning that names it (`fileSizeCheck`); `npm run data:export` prints the same warning for the files of the open data.
The data files are written without indentation, which takes a fifth off their size.
Until data schema version 7 the translations were in `data/archive.json`, which had reached 22.6 MiB; they are now in `data/translations/<language>/<type>.json`, one file per language and record type (`src/lib/content/translation-files.ts` says why by type).
The largest of those, the Hindi of the events, can grow 4.5 times before the limit; `data/archive.json` can grow 2.1 times, to about 7,700 entities if the sources grow with them, and warns at 1.7 times, about 6,100.
What is left in it is the English records, nine tenths of them entities. The switch `entityFiles` moves those to a file for each type (`src/lib/content/entity-files.ts`), another version of the data schema, which the agents' files are made from in either form.

| | Measured | Limit (Workers Paid) | Used |
|---|---|---|---|
| Files per Worker version | 43,294 | 100,000 (budget 90,000) | 43.3%, 46,706 below the budget |
| Largest file | 12.0 MiB (`data/archive.json`) | 25 MiB | 48% |
| Total size | 2,105 MiB | none stated | |
| `_redirects` static and dynamic rules | 43 | 2,000 and 100 | 2% |
| `_headers` rules | 31, or 75 with `staticPages` | 100 | 31% or 75% |
| `run_worker_first` entries | 29 | 100 | 29% |

`data/archive.json` is the nearest limit: it passes 25 MiB at about 7,700 entities, before which `entityFiles` must be on.

Workers Free allows 20,000 files, so the site needs Workers Paid.
The limits were read from <https://developers.cloudflare.com/workers/platform/limits/#static-assets> on 2026-12-15 ("Files per Worker version: 20,000 Free, 100,000 Paid"; Wrangler 4.34.0 or later is needed for the higher limit, and this repository pins 4.171.0).
Wrangler counts the paths in its asset manifest, so a file is counted once per path even where two paths hold the same bytes.

What the files are, by category, on 2027-01-01 (3,669 entities, 2,198 sources, every switch off):

| Files | What | Requested by |
|---|---|---|
| 12,439 | Pages, `.html`, half in each language | Browsers and crawlers |
| 12,444 | Page payloads, `<page>.txt` | The router, for a click on a link that was not prefetched |
| 6,720 | Search fragments, `/pagefind/fragment` and `/hi/pagefind/fragment`, at most 4,000 a language | Search, for the results shown |
| 5,985 | Markdown renditions, `.md` | Agents (`rel="alternate"` and requests for Markdown) |
| 1,302 | Per-segment payloads, three per page that links prefetch: `__next._tree.txt`, the layout's `__next.$d$lang.txt` and the page's `__next.….__PAGE__.txt` | The router, to prefetch a link in view (after a `HEAD` of the page) |
| 1,024 | Kaalchakra entry texts, 512 packs a language, `/data/kaalchakra` and `/data/hi/kaalchakra` | The Kaalchakra, when an entry is opened |
| 2,048 | Name index, 1,024 packs a language, `/pagefind/names` and `/hi/pagefind/names` | Search, one for a query |
| 527 | What the agent endpoints read, `/agents` | The Worker |
| 38 | The drawings of the epics' family trees, `/mahabharata/drawings` and `/ramayana/drawings`, in each language | A tree page, one each |
| about 770 | The rest of the search index, Open Graph images, open data, scripts, styles, fonts, feeds and sitemaps | Browsers, crawlers, link previews |

**A record costs 5 files**: in each of two languages a page and its payload, and one Markdown rendition. It was 9.
A source costs 5 as well; it was 7.
In a deployment of one language that is 3 in English and 2 in any other.

What was packed, and what it costs a reader on the phone profile of `lighthouserc.js` (1.6 Mbit/s, 150 ms round trip):

| Packed | Files saved at 10,000 records | Cost |
|---|---:|---|
| Kaalchakra entry texts, 512 packs a language by a hash of the id | 19,000 | An opened entry brings its pack, 9 KB compressed instead of 0.6: about 45 ms, and its neighbours come from packs already read |
| Search fragments, Pagefind's own `maxFragments` of 4,000 a language | 27,000 | Six results bring about 20 KB more: about 100 ms |

Two more were measured and left as they are:

- The page payloads, `<page>.txt`, one a page. Without one a click loads the whole page: on the phone profile the next heading comes after 570 ms instead of 290 ms from a record, and after 560 ms instead of 480 ms from a source, and the page's scripts run again. That is felt, and would save 16,500 files a language at 10,000 records, which the split by language makes unnecessary.
- The Hindi pages of sources, whose records are not translated (two files each). A link to the English page instead would take the reader out of the Hindi interface.

### Which links prefetch

A `<Link>` in view prefetches its page unless it says `prefetch={false}`.
Links to a record, a list, the archive, a source, the corrections log, an article category, the methodology and the open data page all say it, and so does every link in the header and the footer, which are on every page; links in a page's own content to an article, a learning path or a debate do not.
Until 2027-01-01 the header prefetched its category links and the footer the methodology and the open data page: 14 of about 35 requests a page view.
The links inside a family tree's drawing and list are plain anchors (`src/components/epics/TreeDrawing.tsx`, `src/components/StaticMarkup.tsx`): they prefetch nothing, and a click loads the page in full.
In an export a prefetch is four requests: a `HEAD` of the page (a billed Worker request on an English content page), its route tree, its page segment, and a 307 before that one, because the asset layer redirects the `$` in the file name to `%24`.
A record links to about 14 others, and the best connected to over 200.
Measured in Chromium on 2026-12-23 on the Cloudflare build, scrolling once through `/archive/person/rama`:

| | Record links prefetched | Not prefetched |
|---|---|---|
| Billed Worker requests (page view and `HEAD`s) | 233 | 4 |
| Requests for prefetching | 834 | 50 |
| Downloaded for prefetching | 1,703 KiB | 74 KiB |
| Files per page | 5 | 2 |

The archive index, which listed every record at the time, gained most: one scroll through `/archive` made 3,136 billed requests and downloaded 28 MiB of prefetches before, and none and 39 KiB after.

The price is one round trip on the click: the router then fetches `<page>.txt`, about 12 KB compressed for a record, and still navigates without a reload.
Median time from a click on a connected record to its heading, five runs each, against a local server with the network throttled in Chromium:

| Network (round trip, download) | Prefetched | Not prefetched |
|---|---|---|
| Cable (28 ms, 5 Mbit/s) | 18 ms | 71 ms |
| Fast 4G (60 ms, 9 Mbit/s) | 12 ms | 95 ms |
| Slow 4G (150 ms, 1.6 Mbit/s) | 24 ms | 245 ms |

The prefetched column is the best case, a link that had been in view for seconds.

### Files the build removes

No browser asks for the segment files of a page that no link prefetches, so `build-cloudflare.ts` removes them for every page under `/archive` and `/sources` and for the corrections log, the methodology and the open data page, in every language (`removeUnprefetchedSegments`, `UNPREFETCHED_SECTIONS`).
That was 33,504 files, 40% of the export, on 2026-12-23.
Pages, page payloads, Markdown, data and search files are not touched.
The build first reads the links in every page's payload and fails, removing nothing, if one would still prefetch such a page; the fix is `prefetch={false}` on that `<Link>`.
A link that a client component renders in the browser is not in a payload.
Today those to records are in the Kaalchakra's panel and the search results; the e2e test "soft navigation and link prefetching ask only for files the host serves" follows one from the panel.
A link missed by both would cost a 404 per prefetch, and its click would still work.
A page payload that is missing makes the router load the page in full, which the e2e test "a page payload the host does not have falls back to a full page load" checks.
A rollback restores the earlier version's own files with its pages, so nothing here depends on the direction of a deploy.

Next.js also writes each page's whole payload a second time, as `<page>/__next._full.txt`, a byte-for-byte copy of `<page>.txt` (the `/_full` segment of `next/dist/server/app-render/collect-segment-data.js`).
No browser asks for it: the router prefetches `_tree` and the segment files and navigates with `<page>.txt`, the shipped client code has no `_full` segment path in it, and the only code that names it is Next.js's instant-navigation test bootstrap, which sends it as a request header to a server.
`build-cloudflare.ts` removes those copies (9,510 files, 430 MiB, 12.6% of the export on 2026-12-15) and fails the build if the client code ever names the segment.
Checked in a browser on the Cloudflare build, desktop Chromium and iPhone WebKit, across soft navigations and prefetching in both languages: the same requests before and after, none for `_full`, no 404 and no console error.
The e2e test "soft navigation and link prefetching ask only for files the host serves" (`e2e/site.spec.ts`) repeats that check on every run against the Cloudflare build.

### If the count nears the budget

1. Turn on `languageWorkers` ([A Worker for each language](#a-worker-for-each-language)).
2. Move the alias redirects out of `_redirects` only if they pass 2,000: Bulk Redirects is the zone-level alternative.

Considered on 2026-12-23 and not chosen, for the segment files of records:

- `experimental.prefetchInlining` with a higher `maxSize` would, by its documentation, merge the layout segment into the page segment: one file fewer per page, not three, and every prefetch would download the layout again (12 KB before compression).
- One shared layout file behind a `_redirects` rule with status 200, which the asset layer serves without the Worker: one file fewer per page. The route trees cannot be shared the same way, because each holds its page's address. With this alone a record would cost 12 files.
- Bundles of segment files that the Worker slices: as many files saved as were removed, with prefetching kept, but two billed requests more per link in view (on a well connected record, hundreds a view), each reading a bundle of 40 KB payloads to return one.

## Deploy guards

The Vercel guards are unchanged and stay while the Vercel project exists.
The same two rules now cover Cloudflare (`src/lib/hosting/target.ts`):

- `assertFixturesNotDeployed` and `assertPreviewNotDeployed` (run by `next.config.ts` on every build) refuse the e2e fixture content and `DEBATES_PREVIEW=1` when the build is a deployment: `VERCEL` or `VERCEL_ENV` for Vercel, and `DEPLOY_TARGET=cloudflare` for Cloudflare, which `npm run build:cloudflare` sets. `WORKERS_CI` and `CF_PAGES` count too, in case the project is ever built by Cloudflare's own build service.
- `BUILD_TARGET=cloudflare` asks for the export without declaring a deployment; the end-to-end build uses it with the fixture content.
- `build-cloudflare.ts` writes `build/cloudflare/build.json`, which says whether the output may be deployed. Only a `DEPLOY_TARGET=cloudflare` build may, and only if `out/` holds no page of a fixture record or of an unpublished debate.
- `scripts/cloudflare-deploy.ts` is the only thing that runs `wrangler deploy` or `wrangler versions upload` (a unit test checks the workflow). It refuses a build without that stamp, a build from another commit than the one checked out, and an `out/` whose file count changed since the build.

## CI and deploys

`.github/workflows/ci.yml` has four jobs for Cloudflare:

| Job | Runs | Does |
|---|---|---|
| `cloudflare` | Every pull request and `main` | Builds the export with the fixture content and the `next start` build, runs `compare-hosts.ts` between them, and runs the Chromium Playwright project against the Cloudflare build. Then lays the same export out again with `staticPages`, `agentsWorker` and `languageWorkers` on, and repeats the comparison and the agents, site and language specs. |
| `production-export` | Every pull request and `main` | Builds with `npm run build:cloudflare`, as the deploy does, so the `seo-verify`, click-depth and page weight checks run on the production content (the fixture builds fill empty states and would hide a problem). It needs no secrets and uploads nothing. |
| `deploy-cloudflare` | `main` only, after `verify`, every `e2e` project, both `lighthouse` shards, `cloudflare` and `production-export` pass | Builds with `npm run build:cloudflare` and runs `npm run deploy:cloudflare -- release`. |
| `preview-cloudflare` | Pull requests from this repository, when the repository variable `CLOUDFLARE_PREVIEWS` is `true` | Builds and uploads a version with the alias `pr-<number>`, which takes no traffic; its address is in the job summary. |

Both deploy jobs skip with a notice when `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing, so a repository without them does not fail.
A deploy uploads only the files whose content changed since the last version.
Vercel's Git integration is independent of this workflow.
It builds commits but serves no production host.
It was paused for part of 2026-12-23; while a project is paused, its check on a pull request stays pending or fails, which says nothing about the code.
The deploy build checks out the whole history, so the sitemap dates every page by its last commit (Vercel's shallow clone dated only recent changes).
The sitemap index and its children (`/sitemap.xml`, `/sitemaps/<section>-<code>.xml`) are plain files of the export: the asset layer serves them as `application/xml` with no rule of their own in `_headers`, `_redirects` or `run_worker_first`, and they count as six files against the file limit.
Before the build is stamped as deployable, `scripts/build-cloudflare.ts` runs the indexing checks of `scripts/seo-verify.ts` on `out/` (sitemap URLs, canonical URLs and `hreflang`; `README.md`, "For agents and crawlers"), the click-depth check of `scripts/check-click-depth.ts` (every indexable record, source and correction within three static links of a home page; `README.md`, "Titles and descriptions"), and the page weight budget of `scripts/check-page-weight.ts` (`README.md`, "Quality gates"); any problem fails the build, so it cannot be deployed.
A build that is not for deployment, such as one with the e2e fixtures, only reports a page over the weight budget.

`wrangler.jsonc` names no route or custom domain.
A deploy therefore changes only what the Worker serves, never which hostnames reach it: Wrangler 4.171.0 publishes routes and custom domains only when the configuration lists some (`triggersDeploy` in its source), so the ones attached in the dashboard are left alone.
That is also what lets the deploy token stay at one permission.

## One-time setup

All of these are for the owner.
Steps 1 to 5 were done for production on 2026-12-06, and are needed again only for a new account, a new token or a deleted Worker.

1. Workers Paid.
   In the Cloudflare dashboard open Workers & Pages, then Plans, and subscribe the account to Workers Paid (it includes 10 million Worker requests a month; requests answered by static assets are free).
   Without it the first deploy fails at 20,000 files.
2. A workers.dev subdomain.
   Workers & Pages asks for one the first time; any name will do.
   The Worker will be at `https://thebharatrepo.<subdomain>.workers.dev`.
3. An API token for CI.
   Manage Account, Account API Tokens, Create Token, Create Custom Token.
   Permissions: Account, Workers Scripts, Edit. Nothing else.
   Account resources: this account only. No zone resources.
   This is narrower than Cloudflare's "Edit Cloudflare Workers" template, which also grants KV, R2, routes and more.
   If a deploy reports an authorization error on another endpoint, add only the permission that error names.
4. GitHub secrets.
   Repository, Settings, Secrets and variables, Actions, New repository secret: `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (the account ID from the Workers & Pages overview).
5. First deploy.
   While `www` does not reach the Worker (a new account or a deleted Worker), deploy from a laptop, from an up-to-date checkout of `main` with its whole history.
   The `deploy-cloudflare` job cannot do it: its last step checks `https://www.thebharatrepo.com`, so until the hostname is attached the check fails, the job runs `wrangler rollback`, and it ends red.
   The first upload is the whole site (1,872 MiB on 2026-12-23); later ones are the changed files.

   ```sh
   npm ci
   npm run build:cloudflare
   npm run deploy:cloudflare -- check
   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy:cloudflare -- production
   ```

   Then follow [Attaching the hostname again](#attaching-the-hostname-again).
   When only the token is new and `www` still reaches the Worker, merge to `main` or re-run the latest `main` workflow instead.
6. Pull request previews, optional, after the Worker exists.
   Repository, Settings, Secrets and variables, Actions, Variables: `CLOUDFLARE_PREVIEWS` = `true`.
   It was not set on 2026-12-23.

## Cutover

Done on 2026-12-06: the Worker route `www.thebharatrepo.com/*` was added on the zone, in front of the proxied DNS records, which were left pointing at Vercel.
A route was chosen over Custom Domains because it needs no DNS change and is removed in one click.
The Vercel project, which still redirected the apex to `www`, was paused for part of 2026-12-23 and the apex answered 503; the zone redirect rule has done that since ([Production checks](#production-checks)).
The project builds again but serves no production host.

### Attaching the hostname again

For a new Worker, account or zone, or after the route was removed.
Steps 1 to 3 change nothing for visitors.

1. Deploy the current `main` from a laptop, with the commands under step 5 of [One-time setup](#one-time-setup), and confirm that it is the active version: Workers & Pages, `thebharatrepo`, Deployments shows the commit in the version's message.
   Do not wait for a green `deploy-cloudflare` job: while `www` is not on the Worker, its production check fails and it rolls the Worker back to the previous version.
   A merge to `main` before step 4 is rolled back in the same way, so deploy from the laptop again after one.
   A new Worker also needs `OAUTH_SIGNING_KEY` ([Secrets and owner steps](#secrets-and-owner-steps)), or the OAuth metadata answers 503: even with the hostname attached, the production check fails on the OAuth files and `deploy-cloudflare` rolls the Worker back.
2. Verify on the workers.dev address against `next start`, from a checkout of the deployed commit, with no `CONTENT_ROOTS`:

   ```sh
   npm run build:cloudflare        # first: both builds write .next
   npm run build
   npx next start -p 4717 &
   npx tsx scripts/compare-hosts.ts http://localhost:4717 https://thebharatrepo.<subdomain>.workers.dev
   ```

   The script draws its URLs from the content and from the built search index.
   It sends about 1,800 requests to each host; if Cloudflare's bot protection challenges them, lower `--sample`.
   Expect the differences listed above.
   Also open the workers.dev address in a browser: home, a Hindi page, the Kaalchakra, search, a 404, and an old URL such as `/archive/concept/rigvedic-sarasvati`.
   Every response there carries `X-Robots-Tag: noindex`; that is intended and is absent on the public hostnames.
3. Check the zone settings that apply to Worker responses: the apex to `www` redirect rule; HSTS is sent by the Worker, so the zone's own HSTS setting can stay as it is; no cache rule should cache HTML (see `README.md`, For agents and crawlers), though a Worker runs before the cache in any case.
   The other settings that matter are under [Production checks](#production-checks).
4. Send production traffic to the Worker: in the dashboard, Workers & Pages, `thebharatrepo`, Settings, Domains & Routes, Add, Route.
   Add `www.thebharatrepo.com/*` on the zone `thebharatrepo.com`, and no route for the apex.
   The `www` record must exist and be proxied.

   The alternative is a Custom Domain, which is what Cloudflare recommends for a Worker that is the origin.
   Cloudflare refuses one on a hostname that already has a CNAME record, so that record must be deleted first, and the hostname does not resolve between the two steps.
   Do it in a quiet hour: note the current value of the `www` record, delete it, and immediately add `www.thebharatrepo.com` as a Custom Domain; Cloudflare creates the DNS record and certificate.
   Leave the apex record proxied for the redirect rule.
5. Verify production, within a minute:

   ```sh
   curl -sI https://www.thebharatrepo.com/ | grep -i -E '^(HTTP|server|x-vercel|strict-transport|cf-ray)'
   curl -sI https://www.thebharatrepo.com/archive/concept/rigvedic-sarasvati | grep -i -E '^(HTTP|location)'
   curl -sI -H 'Accept: text/markdown' https://www.thebharatrepo.com/archive/person/ashoka | grep -i -E '^(HTTP|content-type|vary)'
   curl -sI https://www.thebharatrepo.com/hi/no-such-page | grep -i '^HTTP'
   curl -sI https://thebharatrepo.com/ | grep -i -E '^(HTTP|location)'
   bash scripts/verify-production.sh https://www.thebharatrepo.com
   ```

   Expect: no `x-vercel-id` header on the first; `308` to `/archive/concept/ghaggar-hakra-sarasvati-debate`; `text/markdown; charset=utf-8` with `vary: Accept`; `404`; the apex redirecting to `www`; and `RESULT PASS`.
   Then load the site in a browser, search, and switch language.
   Watch Workers & Pages, `thebharatrepo`, Observability for errors for the next hour.
   Then re-run the latest `main` workflow: `deploy-cloudflare` can pass again, and CI deploys as before.

## Rollback

What to do when something is wrong, on one page: [`incident-guide.md`](incident-guide.md).

- A bad deploy, with the hostname staying on Cloudflare: Workers & Pages, `thebharatrepo`, Deployments, and roll back to the previous version, or `npx wrangler rollback` with the token.
  This is independent of DNS.
  The deploy job does this itself when production fails its check twice.
- Back to Vercel, with the Worker route: check that the Vercel project is not paused (unpause it first if it is) and serves the current `main`, then delete the route (Workers & Pages, `thebharatrepo`, Settings, Domains & Routes).
  Traffic returns to Vercel at once; no DNS change, nothing to propagate.
- Back to Vercel, with a Custom Domain: check the project as above, remove the Custom Domain, then recreate the `www` record, proxied (the CNAME to Vercel, or an A record `216.198.79.1`, Vercel's address at the cutover).
  The hostname does not resolve between the two steps.

Rollback to Vercel works only while the Vercel project exists, is not paused and can deploy `main`.
Vercel has no Markdown negotiation and no [agent endpoints](#agent-endpoints), so `scripts/verify-production.sh` fails against it, and with it the production monitor and the check after each deploy.
The `deploy-cloudflare` job then rolls the Worker back after every merge to `main` and ends red, so the Worker stays on an old version while Vercel serves the site.
To return to Cloudflare, start at step 1 of [Attaching the hostname again](#attaching-the-hostname-again), which deploys the current `main` before the hostname moves.

## Production checks

The apex is redirected to `www` by a zone redirect rule, "Apex to www (308)" (Rules, Redirect Rules), which keeps the path and the query and answers before any origin is asked.
It was added on 2026-12-23, when the Vercel project that did this until then was paused and the apex answered 503.
The Worker has no apex redirect of its own, so do not route the apex to it, and keep the apex DNS record proxied, or the rule sees no traffic.

- `scripts/verify-production.sh <base-url>` checks a deployed site as a browser and an agent use it: Markdown requests first, then every page type in both languages must come back to a browser as a styled HTML document; the Markdown negotiation, the agent discovery files, OAuth metadata, the MCP server and the entity count.
- The `deploy-cloudflare` CI job runs it after the deploy of each Worker (`release` in `scripts/cloudflare-deploy.ts`). If it fails twice, that Worker is rolled back, the ones after it are not deployed and the job fails, so a bad deploy is live for a few minutes at most.
- `.github/workflows/production-monitor.yml` runs it on a schedule of 30 minutes, which GitHub kept every 6.7 hours in December 2026; the switch `monitorWorker` starts it on time ([`incident-guide.md`](incident-guide.md#the-monitor)). It also checks that the apex redirects to `www` with its path and query. A failure there means something outside the code changed (a zone setting, DNS, the route, a cache rule).
- Runs on `main` are never cancelled by a newer push (they queue), so the latest green commit always reaches production.
- Zone settings that matter: Browser Cache TTL "Respect Existing Headers" (a fixed TTL made browsers keep the 6 Dec 2026 plain-text pages for hours); no cache rule that caches HTML; AI Crawl Control allowing every crawler.

## Decommissioning Vercel

Not decided: whether to decommission the Vercel project is the owner's decision.
Until then it is the only way back to a second host.
If it is decommissioned:

1. Remove the last dependency on Vercel's address, the DNS records left in place at the cutover.
   For `www`, either move it to a Custom Domain ([Attaching the hostname again](#attaching-the-hostname-again)), or keep the route and replace the record with one for the discard address (`AAAA 100::`), an older pattern Cloudflare's documentation still describes.
   For the apex, replace the record with `AAAA 100::` in both cases: a Custom Domain on `www` does not change it, and it would go on holding Vercel's address.
   Keep every `AAAA 100::` record proxied, so that the route and the apex redirect rule see the traffic.
2. Disconnect the Vercel project from the repository, then delete the project.
3. In a follow-up change: remove `vercel.json`, the `VERCEL` branches of `src/lib/hosting/target.ts` and their tests, the server configuration in `next.config.ts` if `next start` is no longer wanted as the test reference, and the Vercel notes in `README.md`; point the `e2e` and `lighthouse` CI jobs at the Cloudflare build (`E2E_TARGET=cloudflare`).
4. Optionally list the hostnames in `wrangler.jsonc` (`routes`), which makes the configuration the record of where the Worker is attached; the deploy token then also needs Zone, Workers Routes, Edit.

## Agent endpoints

The Worker also answers the site's interfaces for AI agents, which no file can be (`src/lib/agents/endpoints.ts`, `WORKER_ENDPOINTS`; all in `run_worker_first`).
Everything is read-only and nothing needs a token.

| Path | What | Code |
|---|---|---|
| `/mcp` | Remote MCP server on the official SDK (`@modelcontextprotocol/server` 2.3.1), stateless Streamable HTTP, loaded on the first `/mcp` request of an isolate. Tools `search_archive`, `read_page`, `browse_archive`, `get_overview`, `get_entity`, `get_article`, `get_source`, `list_debates`, `get_debate`, `timeline`, `cite`, all `readOnlyHint`. Protocol revisions are the SDK's (2025-11-25 back to 2024-10-07). Open CORS. | `src/lib/agents/mcp.ts`, `src/lib/mcp/tools.ts` |
| `/a2a` | A2A agent, JSON-RPC, versions 1.0 and 0.3, deterministic (no language model). Skills search, get_entry, cite, timeline, answered at once with a Message; no tasks are kept. | `src/lib/a2a/` |
| `/.well-known/search?q=` | Search for Agents: Markdown results starting `# Search results for: "<query>"`. | `src/lib/mcp/search.ts` |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/jwks.json`, `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/agent/identity`, `/agent/identity/claim` | OAuth 2.1 provider: RFC 8414 and RFC 9728 metadata, RFC 7591 registration of public clients, authorization code with PKCE (S256, approved at once: there are no accounts), refresh tokens, RFC 7523 exchange of auth.md identity assertions, auth.md anonymous registration. | `src/lib/oauth/` |
| `/.well-known/http-message-signatures-directory` | The bot's Web Bot Auth key directory, signed for the host asked for when `WEB_BOT_AUTH_PRIVATE_KEY` is set ([`docs/web-bot-auth.md`](../web-bot-auth.md)). | `src/lib/mcp/worker.ts` |

The static discovery files that describe them (Server Card, AI Catalog, Agent Card, Agent Skills index, API catalog, auth.md, llms.txt) are built for both hosts by `scripts/build-agent-files.ts`.

### Agent endpoints before the cutover

Until 2026-12-06 the discovery files listed the Worker endpoints while the site, on Vercel, answered them with 404; a Vercel deployment still would.
Listing them only in the Cloudflare build was rejected for three reasons: the two hosts then serve identical files (the parity comparison has nothing extra to explain), agents and the Agent Readiness scan cache discovery documents and the cutover was the next step, and every file that lists a Worker endpoint also says where the same records are when it does not answer (the Markdown pages and the open data).

### How the MCP server reads the archive

An isolate has 128 MB, and reading the open data whole, with its indexes, would have filled it at about 6,600 records.
So the build makes the endpoints their own files from the open data (`src/lib/mcp/agent-files.ts`), split by when they are needed:

| File | Holds | Read |
|---|---|---|
| `/agents/archive.json` | What any answer may need: each entity's names, summary, datings in short, relations and bonds, and every source, article, debate, learning path and lineage whole | Once an isolate, on the first request that needs it |
| `/agents/translations/hi/*.json` | The same of the Hindi text: of entities and articles, the labels of tellings and houses and the contexts of lineages (`answersWith` in `src/lib/mcp/archive.ts`); not of sources, learning paths, orders of battle or clusters, which the server answers with in English or not at all | Once an isolate, on the first request with `lang=hi` or with a word that is not plain Latin letters, such as a Devanagari name or a year (`searchLang` in `src/lib/mcp/archive.ts`) |
| `/agents/records/<pack>.json` | The whole record of each entity with its Hindi text, in 512 packs | For the one entity `get_entity` is asked for, and not kept |
| `/agents/index.json` | The page index of `search_archive`, `browse_archive` and `read_page` | Once an isolate, with the MCP server |
| `<page>.md` | The Markdown of a page | When a tool returns it |

Whether the Hindi text is read depends on the request alone, so a query has the same results whatever the isolate has read before; code that asks for Hindi text before it is read throws rather than answer in English.

A Worker and assets from different builds fail instead of answering from mixed data: each translation file is checked against the SHA-256 that `archive.json` lists, and each whole record against its digest there.
The request then fails (a tool error on `/mcp`, 500 on `/a2a`, 503 on `/.well-known/search`), the log says which file, and the next request reads everything again.

Measured in Node 26 with both languages and the page index read: 30 MB of heap at 3,669 records (25 MB at 3,445, where the earlier design held 67 MB); 59 MB at 10,000 and 86 MB at 15,000 invented ones, which have no bonds.
Reading and indexing takes about 75 ms in English and 45 ms more for Hindi.

The answers are the same: 4,200 queries gave the same results in the same order before and after, in both searches and both languages.
The one fact the open data lacks, which source identifiers passed the verification gate, is generated into `build/cloudflare/mcp.json` by `scripts/build-cloudflare.ts` and bundled into the Worker.

### Rate limits

Two Rate Limiting bindings in `wrangler.jsonc` (`src/lib/agents/rate-limit.ts`): `AGENT_RATE_LIMIT`, 120 requests a minute per client address for anonymous callers, and `AGENT_RATE_LIMIT_REGISTERED`, 1,200 a minute per registered agent for requests with a valid access token.
They apply to `/mcp`, `/a2a`, `/.well-known/search`, `/oauth/register` and `/agent/identity`; over the limit the answer is 429 with `Retry-After: 60`.
Cloudflare counts per location and approximately; a limiter that fails lets the request through.
The bindings need nothing created in the dashboard (the namespace ids are this account's choice).

### Secrets and owner steps

| Secret or binding | Needed for | Without it |
|---|---|---|
| `OAUTH_SIGNING_KEY` | Signing OAuth tokens, client ids and identity assertions (Ed25519 private JWK). | Every OAuth endpoint answers 503; MCP, A2A and search work anonymously. |
| `OAUTH_PREVIOUS_KEYS` (optional) | Keeping tokens of a rotated-out key valid until they expire (JSON array of public JWKs). | Rotation invalidates outstanding tokens; clients register again. |
| `OAUTH_KV` (optional KV namespace) | Making authorization codes single-use. | A code can be redeemed more than once within its 60 seconds by someone holding it and its PKCE verifier. Tokens grant nothing beyond anonymous access, so this only affects rate-limit attribution. |
| `WEB_BOT_AUTH_PRIVATE_KEY` | Signing the bot key directory response, and the bot's own requests in CI. | The directory is served unsigned. |

```sh
# OAuth signing key: generated and piped straight into the Worker secret, never written to disk.
npx tsx scripts/oauth-keygen.ts | npx wrangler secret put OAUTH_SIGNING_KEY

# Optional: single-use authorization codes.
npx wrangler kv namespace create OAUTH_KV
# then add to wrangler.jsonc: "kv_namespaces": [{ "binding": "OAUTH_KV", "id": "<the id it printed>" }]

# Rotation: keep the old public key valid, then replace the signing key.
npx wrangler secret put OAUTH_PREVIOUS_KEYS   # paste: [<output of `npx tsx scripts/oauth-keygen.ts --public < old.jwk`>]
npx tsx scripts/oauth-keygen.ts | npx wrangler secret put OAUTH_SIGNING_KEY
```

The deploy job does not set these secrets, but its production check needs `OAUTH_SIGNING_KEY` ([Attaching the hostname again](#attaching-the-hostname-again), step 1); a Worker deployed without them is fully functional except for OAuth.
On 2026-12-23 production had both signing keys set (`/.well-known/jwks.json` listed a key and the bot key directory was signed); `wrangler.jsonc` binds no `OAUTH_KV`.

### DNS-AID

`npx tsx scripts/dns-aid.ts` prints the records (`src/lib/agents/dns-aid.ts`): ServiceMode SVCB at `_index._agents`, `_mcp._agents` and `_a2a._agents`, TXT fallbacks at the same names, and an ARD TXT at `_catalog._agents`, all in the zone `thebharatrepo.com`, targeting `www.thebharatrepo.com`.
Unregistered DNS-AID keys use the private-use numbers of the reference implementation: `key65400` (descriptor URI), `key65402` (agent protocol), `key65409` (well-known suffix).
They are published: on 2026-12-23 the three SVCB names and the ARD TXT resolved with `"AD":true` (the TXT fallbacks were not queried).
To add or change them, use the Cloudflare dashboard (DNS, Records, Add record; type SVCB or TXT, the fields the script prints) with DNSSEC on, then check with the DoH commands it prints: the answers should carry `"AD":true`.
They point at the Worker endpoints and the discovery files, so they are only right while the Worker serves the site.

## Risks and open questions

- Parity is measured against `wrangler`'s local runtime (workerd with Cloudflare's own asset router), which is the same code but not the same deployment.
  This repository records no `compare-hosts.ts` run against the deployed Worker; production is checked by `scripts/verify-production.sh`, which covers far fewer URLs.
- The API token permission is the minimum by Cloudflare's permission model, not by a test: deploys succeed with the CI token, whose permissions were not read back.
- `_redirects` and `_headers` applying before or after the Worker on its own paths: the Worker does not depend on either answer, because it holds its own redirects and sets its own headers.
- Version skew: for a short time after a deploy, a page from the old version can ask for a script that only the old version had (<https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/>). The Worker answers 404 and the browser does not cache it, so a reload gets the new page; nothing here makes the old script available.
- File count: the build fails above 90% of the limit. See [File count and limits](#file-count-and-limits).
- Request cost: English content page views, their `HEAD` prefetch checks, and 404s are billed Worker requests: 10 million a month are included in Workers Paid and each further million costs 0.30 USD (<https://developers.cloudflare.com/workers/platform/pricing/>, read 2026-12-06). A crawler storm on unknown URLs counts against that.
