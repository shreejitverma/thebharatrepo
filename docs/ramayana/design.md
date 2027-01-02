# Ramayana desk: design

Status: approved by the owner on 2026-12-15, who delegated every open decision ("do what is best").
Phase 1 (schema, validator, export, tests, fixtures and documentation) is implemented; later phases are planned here.
The rules an author follows are in [`docs/editorial/STYLE.md`](../editorial/STYLE.md), sections 16 to 27, and the workflow is in [`CONTRIBUTING.md`](../../CONTRIBUTING.md), section 6.

The shared machinery (bonds, lineages, catalogues, houses, tellings, clusters, dating profiles) is one model for both epics.
The Mahabharata desk extended it, and those extensions are described in [`docs/mahabharata/design.md`](../mahabharata/design.md) and in STYLE.md.
Where this document and that one differ on shared machinery, that one and STYLE.md describe the model as built; the Schema section below records the Ramayana desk's first design and marks what changed.

## Mission

Make The Bharat Repo the most complete, best-sourced Ramayana reference on the open web.
The machinery is generic, so the Mahabharata and the Puranic Chandravamsha reuse it unchanged.

- Original prose only; never copy a translation.
- Never invent a source, an identifier, a file name or a locator.
- The critical edition of the Valmiki Ramayana comes first.
- Every other telling is named and shown with its own source, never as a "deviation".
- The hard episodes (Vali, the Agni Pariksha, the exile of Sita, Shambuka, Shurpanakha) are told as the text tells them, with the classical commentators and scholarship beside them, and no editorial verdict.
- Jain, Buddhist and Southeast Asian tellings are presented as their own traditions.

## Decisions

These are final.

1. Kinship lives in a new `bonds[]` field on entities, separate from `relations`, which stay structural.
2. The bond vocabulary is authored in one direction only: `child-of` with `role` (`father` or `mother`) and `parentage` (`birth`, `adoptive`, `foster`, `divine`, `boon` or `emanation`); `spouse-of` (symmetric in output); `incarnation-of`, with a `note` for partial portions; `ally-of` (symmetric); `devotee-of`; `minister-of`; `servant-of`; `slain-by`; `cursed-by`.
3. Bonds carry no grade.
   A bond states "text T says X" with a telling, a source and a locator, and the site words it "As told in <telling> <locator>".
4. Deities are `type: person`, as `person.krishna` already is, with the tag `deity`.
   There is no new kind, because kinds are the rings of the wheel.
5. `person.rama` loses its `related-to person.vaivasvata-manu` relation in favour of lineage membership and bonds.
   The change is recorded in `content/corrections.yaml` if it alters a published claim; removing a relation is not a claim change.
   This is done with the Ikshvaku house in phase 4, not in phase 1.
6. The 17 existing Ramayana story events join the Ramayana wheel cluster.
7. The tree layout is a hand-written, build-time layered layout with no runtime dependency.
   `elkjs` is allowed only as a build-time devDependency, and only if the hand layout proves inadequate for the combined view.
8. Tree deep links use the hash fragment, for example `/ramayana/tree#focus=person.sita`.
   State is never put in the query string: the SEO work disallows crawling Kaalchakra query URLs for this reason.
9. Person pages carry JSON-LD `parent`, `children`, `spouse` and `sibling` from the default telling (`valmiki-ce`) only.
10. The vulgate edition is the Gita Press Gorakhpur Valmiki Ramayana.
    Its bibliographic details are verified before it is registered; if they cannot be verified, the verifiable standard vulgate is chosen and the reason documented.
11. The GRETIL electronic text of the Baroda critical text (Tokunaga) is a finding aid and the basis of a mechanical locator check.
    Citations always name the Baroda edition's source records.
12. STYLE.md and CONTRIBUTING.md carry sections for bonds and kinship, lineages and name-only nodes, tellings and attestation, locator schemes, original prose only, deity typing, and the Ramayana corpus rules (Valmiki first, named tellings, hard episodes).
13. Bond notes are translatable in the i18n sidecars, and so are the labels of houses, tellings and clusters and the contexts of lineages; relation notes stay English.
14. One pull request ships per phase or house through `no-mistakes`, and is merged when its checks are green.
15. Added 2026-12-15 from the ledger sweeps: a `kin-of` bond records kinship the critical text states that the parent links cannot produce.
    Dadhimukha is Sugriva's maternal uncle (mātula, 5.59.9) while Sugriva's mother is unnamed, and Mainaka calls himself Hanuman's paternal uncle (pitṛvya, 5.56.13).
    `kin-of` carries a required `relation`: `maternal-uncle`, `paternal-uncle`, `maternal-aunt`, `paternal-aunt`, `grandparent`, `grandchild`, `nephew-niece`, `cousin`, `parent-in-law`, `child-in-law`, `sibling-in-law` or `sibling`.
    It is authored from the younger or junior side, so "X kin-of Y, relation maternal-uncle" means Y is X's maternal uncle, and it has inverse labels in English and Hindi.
    `relation: sibling` is for siblings the text calls siblings when their parents are not recorded.
    The usual telling and source rules apply, an exact duplicate is rejected, and a `kin-of` bond that repeats what the parent links already produce is a warning.
16. Added 2026-12-15: the text sometimes contradicts itself, and both statements are recorded.
    Mayavi is Dundubhi's elder brother at 4.9.4 and his son at 4.10.17.
    Two contradictory bonds in the same telling are allowed when each has its own locator.
    The duplicate key therefore includes the role or relation: only the same statement twice (entity, bond, role or relation, target and telling) is a duplicate.
    A second birth father or birth mother in one telling is a warning when the two bonds are cited to different places, and an error only when they are cited to the same place.

## Schema

This section is the Ramayana desk's own schema, all of which still validates unchanged.
The single model adds to it, and each subsection ends with what was added.

### Tellings registry: `content/tellings.yaml`

Each row is `{ id, label, text?, family, corpus?, editions, default? }`.
`text` is an entity id, `family` is one of `valmiki`, `epic-purana`, `sanskrit-later`, `regional`, `jain`, `buddhist`, `southeast-asian` and `folk`, and `editions` is a list of source ids.
Added: the families `critical`, `recension`, `vulgate`, `epic-supplement`, `purana`, `vedic`, `persian` and `modern`, and `corpus`, a row of `content/corpora.yaml`.
The registry has exactly one default of its own, listed first, and each corpus has at most one default telling (STYLE.md section 16).

The planned ids are `valmiki-ce` (the default), `valmiki-vulgate` (passages excised from the critical text), `valmiki-uttara` (the Uttara Kanda, treated by scholarship as later), `mbh-ramopakhyana`, `purana-<name>`, `adhyatma`, `ananda`, `adbhuta`, `raghuvamsha`, `bhavabhuti-uttararamacarita`, `kamban`, `krittivasa`, `tulsidas`, `ezhuthachan`, `molla`, further regional tellings, `paumacariya`, `ravishena-padmapurana`, `dasaratha-jataka`, `kakawin`, `ramakien`, `reamker`, `hikayat-seri-rama` and `folk-performance`.
A row is added only when its edition is registered or registrable.
Phase 1 seeds `valmiki-ce` alone, with the two Baroda source records the archive already holds.
Phase 3 adds a row for every telling whose edition could be verified: `valmiki-uttara`, `valmiki-vulgate`, `mbh-ramopakhyana`, `adhyatma`, `raghuvamsha`, `bhavabhuti-uttararamacarita`, `tulsidas`, `krittivasa`, `paumacariya`, `ravishena-padmapurana`, `dasaratha-jataka` and `reamker`.
The vulgate is read in the Nirnaya Sagar Press edition (Bombay, 1930), because no record of the Gita Press Gorakhpur edition could be verified when the vulgate was swept (decision 10).
A retry on 2026-12-17, when Open Library answered, registered the editions the catalogues had not returned: rows for `ananda`, `adbhuta`, `kamban`, `kakawin`, `ramakien` and `hikayat-seri-rama`; the Gita Press edition (2006) as a second edition of `valmiki-vulgate`, whose passages stay cited to the Nirnaya Sagar Press edition; Part II of the Paumacariya (1968) under `paumacariya`; and Brockington's *Righteous Rama* (1984) as scholarship.
Jacobi's first edition of the Paumacariya (Bhavnagar, 1914) is still not in a registry the source checker reads, so it is not registered.
The other planned ids wait for a verifiable edition.

### Source locator schemes

A source record may carry `locatorScheme`, for example `kanda.sarga.verse`, or `kanda.sarga.verse|App.I.n` for appendix passages.
The validator checks every locator citing that source against the scheme.
The grammar is in STYLE.md section 17 and `src/lib/content/locators.ts`.
Added: the named schemes `mbh-ce`, `harivamsha-ce` and `ramayana-ce` for critical editions, and `locatorShape`, which names a file of verse counts the locators are checked against.
A shape lists star passages and appendices only where the e-text has them.

### Attestation

- A claim may carry `telling`, a registry id.
- An entity may carry `attested: [{ telling, source, locator? }]`, and must when it belongs to a corpus.
- The interface filters by telling; the default view is `valmiki-ce`, and other tellings are labelled with their own name.

### Bonds

`bonds: [{ bond, target, role?, parentage?, relation?, telling, sources, note? }]`.
Added: the fields `speaker`, `status`, `event`, `portion`, `marriage` and `patronymic`; the kinds `reborn-as`, `pupil-of`, `charioteer-of`, `sworn-friend-of`, `boon-from`, `purohita-of` and `friend-of`; the parentages `legal`, `begetter`, `ritual` and `unstated`; the `kin-of` relation `twin`; and the entity field `origin`.
A bond with a `speaker` is a character's statement and enters no derived kinship; it is returned apart, as `asserted`, and a tree draws it on a line of its own class, with the teller (docs/mahabharata/design.md, "What characters tell, in the trees").
A bond whose `status` is `denied`, `conditional` or `foretold` is returned apart, as `qualified`, and a `contested` one is derived from and flagged.
The build also derives siblings through the legal father, siblings-in-law, cousins and the way up to the root of a recited line (STYLE.md section 18).

Derived when the site is built, and never authored: parents, children, full siblings (both birth parents shared within a telling), half-siblings (one shared birth parent, and a different one recorded for each on the other side), siblings (one shared, and the telling silent on the other parent), co-wives and in-laws.
Inverse labels come from the message catalogue, as `relationInbound` does for relations.

The validator rejects:

- a target that does not exist or is not a person;
- a telling that is not in the registry;
- a source that does not exist, or a locator that does not fit the source's scheme when it has one;
- a duplicate of the same entity, bond, target and telling;
- reverse authoring: a bond is written on one side only, and `spouse-of` and `ally-of` are authored once;
- a cycle of birth `child-of` bonds, within a telling or across all tellings;
- more than one birth father or birth mother in a telling, cited to the same place (divine, boon, adoptive and foster parents are separate), and the further parent-count rules of the two lines of parentage (STYLE.md section 18.2);
- a `taught` or `student-of` relation between two persons of a story corpus, which is a `pupil-of` bond;
- a `related-to` relation on a pair that a bond joins.

The validator warns, without failing the build, about:

- a second birth father or birth mother in a telling cited to a different place, which is a contradiction within the text (decision 16);
- a `kin-of` bond that repeats what the `child-of` and `spouse-of` bonds of the same telling already give (decision 15).

### Lineages: `content/lineages/<slug>.yaml`

`{ id: lineage.<slug>, kind?, house, telling, context, source: { id, locator }, sharedBonds?, members }`.
`house` is a row of `content/houses.yaml`, written `house.<slug>`; an entity id such as `polity.ikshvaku-dynasty` is still accepted.
A member is `{ entity: id }` or `{ node: key, name: { en, iast?, native? } }`, and every member of a recitation after the first has `link: child | son | successor | descendant`, where `son` is a synonym of `child`.
Added: `kind: catalogue` with `sharedBonds`, and on members `parent` (so a recitation can branch), `mother`, `begetter`, `locator` and `alignKey` (STYLE.md section 19).

The validator requires a source with a locator, a unique member order, and each entity at most once per lineage.
A node key may not equal the slug of an existing entity, which forces the use of the entity and prevents duplicates.
A `son` link between two entities must agree with a `child-of` bond in the same telling.
Lineages never create bonds for entities.
Name-only nodes are indexed in search, pointing at the lineage page, and have no page of their own (`src/lib/search/lineage-names.ts`).
The comparison view aligns the recitations of one house by node key and entity id; the alignment is computed at build time and shows the gaps.

### Clusters: `content/clusters.yaml`

`{ id, label, summary, hub, corpus, kind, rule? }`, where the rule for `ramayana` is: corpus `ramayana` and only traditional datings.
`rule: traditional-only` may be written, and is the only rule and the default.
`buildKaalchakraIndex` collapses the matching items into one synthetic group item, one Treta arc with a count.
Selecting it opens a member panel that links the hub; the List view shows a collapsible group; the River and the Map show one mark.
Members keep their pages.
Scholarly dated items (texts, the Ramlila, the Ayodhya dispute, retelling events) are never clustered.

## Surfaces

- Family panel on person pages, server-rendered: parents, spouses, siblings and children with telling badges, a three-generation mini SVG, and a link into the tree.
- Tree: a build-time layout (generations by birth depth, marriage junction nodes, barycentric ordering) emitted as a static SVG file per house, and a combined view.
  A client island of at most 15 KB gzipped handles pan and zoom (pointer, wheel, pinch), collapse (precomputed subtree classes), the telling filter (CSS attribute selectors on `data-tellings`), and a tap on an edge for a source and locator popover.
  The list is written as finished HTML (`src/components/StaticMarkup.tsx`), so React does not walk its elements when the page loads.
  In Firefox on slow cores that halved the time until the drawing answers, on the combined tree of 217 persons from 1.5 s to 0.75 s (2026-12-23, when the drawing was in the page too).
  Strokes are distinct for birth, adoption or fostering, and divine or boon parentage, and a variant (non-default telling) edge is dashed.
  A nested `<ul>` fallback is always server-rendered: it is the accessible form and the reduced-motion view.
  The tree must work at 360, 768 and 1440 pixels wide, in light and dark.
- Hub `/ramayana` (and `/hi/ramayana`): the story by kanda (narrative order, labelled as not historical time), characters by house, trees, lineage comparisons, the exile route map, tellings and their comparison, debates (linking the existing date-of-the-ramayana and ram-setu pages; never publishing or altering a debate), and learning paths.
  The route section links the record of each entity of the corpus that carries a `journey` route and the Map view with it selected (`/kaalchakra?id=<id>&view=map`), which draws the route; until one exists it says the route is being mapped.
- Reach: the home page has a card for each hub, with its count of characters and episodes, and the footer's Explore column links it, once its corpus has an entity and the hub page has content (`linkedHubs`, `src/lib/epics/summary.ts`), so no link leads to a page kept out of search engines.
- Machine reach: `archive.json` adds bonds, lineages, tellings and clusters with a schema version bump, and `schema.json` follows; Markdown pages gain a Family section; the MCP server gains `get_family(focus, telling, depth)` and `get_lineage`; A2A skills; `llms.txt`; the sitemap; search, including name-only nodes; and OG images.

## Phases

1. Schema, validator, export, tests, fixtures (`e2e/fixtures/content`), STYLE.md, CONTRIBUTING.md and this document.
2. Tree view, family panel and hub shell, against the fixtures (built; see "Phase 2 as built").
3. Sources and the ledger, `docs/ramayana/ledger.csv`.
   The ledger is swept kanda by kanda from the critical text, then the vulgate-only passages, then each retelling, and every locator is mechanically checked against the e-text index.
   The sweep of the critical text is done: [`ledger.md`](ledger.md) describes the method and the columns as built, and [`kinship.csv`](kinship.csv) holds the kinship statements.
   The vulgate-only passages and six retellings are swept too, each independently reviewed: [`ledger.md`](ledger.md), "Telling sweeps", lists them.
   The Ramcharitmanas, the Krittivasi Ramayana, Ravishena's Padmapurana, the Reamker and Part II of the Paumacariya are not swept yet; [`tellings/sources.md`](tellings/sources.md) says what each needs.
4. Houses, one pull request each: Ikshvaku and Videha; Pulastya and Lanka; vanaras, rikshas and birds; rishis and devas.
5. Events, places, the route, objects and ideas.
6. Tellings and their comparison.
7. Learning paths, Hindi for Tier 1, and an independent final audit recorded under `staging/`.

Tiers:

- Tier 1 is about 60 principals: a full entity, three summaries, three or four claims besides those on other tellings, full kinship, a verified image and Hindi.
- Tier 2 is every other named figure with a role: a summary, key claims and kinship.
- Tier 3 is the list-only names, which become lineage nodes.

Episodes to attribute correctly (check, never assume): the Lakshmana Rekha, Shabari's tasted berries, Ahalya as stone, the squirrel, Ahiravana and Mahiravana, Hanuman opening his chest, Makaradhvaja, Urmila's sleep, Shanta as Dasharatha's daughter, the name Sunayana, Ravana at the svayamvara, the Aditya Hridayam, and the Uttara Kanda.

Review: new records are `review.status: draft` with the model name as `author`, and every drafted batch is reviewed by a different model.

## Phase 1 as built

Where the code lives:

| Part | File |
|------|------|
| Schemas (bond, attestation, telling, lineage, cluster, `locatorScheme`, `telling` on claims) | `src/lib/content/schema.ts` |
| Vocabulary and English labels | `src/lib/content/labels.ts`, `src/i18n/messages/<locale>/labels.json` |
| Locator schemes | `src/lib/content/locators.ts` |
| Bond rules and derived kinship | `src/lib/content/kinship.ts` |
| Lineage rules and alignment | `src/lib/content/lineages.ts` |
| Cluster rule and registry checks | `src/lib/content/clusters.ts` |
| Loading and cross-reference checks | `src/lib/content/load.ts` |
| Synthetic group item of the Kaalchakra index | `src/lib/content/kaalchakra.ts`, `src/lib/content/kaalchakra-files.ts` |
| Bond notes in translations | `src/lib/content/translations.ts` |
| Open data export, schema version 8 (version 3 when this phase shipped) | `scripts/data-export.ts`, `src/lib/content/open-data.ts` |
| Corpora, houses, dating profiles and names (added by the single model) | `src/lib/content/corpus-rules.ts` |
| Family section of Markdown pages | `src/lib/agents/markdown.ts` |
| MCP tools and A2A skills | `src/lib/mcp/tools.ts`, `src/lib/mcp/archive.ts`, `src/lib/a2a/server.ts` |
| Tests | `src/lib/content/kinship.test.ts`, `src/lib/mcp/family.test.ts`, and for the extensions `src/lib/content/kinship-epics.test.ts`, `src/lib/mcp/family-epics.test.ts` |

Choices made while building, each within the decisions above:

- `corpus` is a field holding a list (`corpus: [ramayana]`), not a tag and not a single value.
  A figure can belong to more than one corpus, and reading the existing `ramayana` tag as the marker would have required `attested` on records phase 1 may not touch.
  A figure in more than one clustered corpus is gathered by the cluster of the corpus it lists first, so the order of the list chooses its mark on the wheel.
- A bond's `sources` are citations that must each carry a locator.
  Decision 3 makes the locator part of what a bond states, so a bare source id is rejected.
- A cluster row is `{ id, label, summary, hub, corpus, kind }`.
  The rule is fixed in code (the corpus, and only traditional datings), so a row names its `corpus` instead of spelling a rule; `summary` is the text of the cluster's panel and `kind` is the ring its mark is drawn on.
- The redundancy warning for `kin-of` cannot tell an uncle from an aunt, since entities carry no gender: a parent's sibling counts as both.
- A `kin-of` bond authored on both records of a pair is rejected as reverse authoring, like every directed bond.
- `slain-by` and `cursed-by` may be authored in both directions, because two figures can kill or curse each other in one story.
  Every other directed bond is rejected in reverse.
- Siblings by adoption or fostering are derived as a third degree beside full and half siblings, so a foundling and a daughter by birth of the same king are shown as sisters.
  A divine, boon or emanation parent beside a birth parent derives no siblings, and none of the three derives in-laws.
  In the single model a deity who is the only begetter named does make his children siblings (STYLE.md section 18.7).
- Co-spouses are labelled co-wife or co-husband from the bonds themselves: the shared spouse is a father or a mother in some `child-of` bond.
  Where the bonds do not say, the neutral "co-spouse" is used.
- A lineage record carries `review`, like every other record with a file of its own.
- A lineage `son` link between two entities requires the `child-of` bond to exist in that telling; its absence is an error, not only a contradicting bond.
- The Kaalchakra index keeps a cluster's members beside the synthetic item, each marked with `cluster`, and the item lists its `members`.
  The views draw the item and not its members (`drawnItems`); lists of entries hold the members and not the item (`entryItems`).
  The member panel, the collapsible list group and the single River and Map mark are phase 2.
- `content/clusters.yaml` was empty in phase 1.
  The `ramayana` row was added in content wave 1, whose deities and rishis, `person.rama` and the 17 story events are its first members; its hub is `/ramayana`.
  The Mahabharata desk added the `mahabharata` row with its hub page, `/mahabharata`.
- The manifest's record counts are unchanged, so the `/data` page reads as before.
- Source pages list the bonds, births and battle formations that cite a source, with every place (added by the Mahabharata desk after this phase).

## Phase 2 as built

Every surface is generic: a hub is a row of `src/lib/epics/hubs.ts` (path, corpus, books, texts, debates) and a static route directory whose files bind the shared route factories of `src/components/epics/routes.tsx`.
The Mahabharata adds a row and a directory.

| Part | File |
|------|------|
| Hub registry and paths | `src/lib/epics/hubs.ts` |
| The telling a corpus shows first | `src/lib/epics/corpus.ts` |
| Houses and families | `src/lib/epics/houses.ts` |
| Layered layout | `src/lib/epics/layout.ts` |
| Drawn tree: edges, styles, collapse | `src/lib/epics/tree.ts` |
| Where the lines run | `src/lib/epics/routing.ts` |
| Quotation marks and badges: their size and their places | `src/lib/epics/marks.ts` |
| What only characters tell, as the drawings pick it | `src/lib/epics/spoken.ts` |
| Per-hub data, derived once per graph | `src/lib/epics/hub-data.ts` |
| Family panel, three-generation drawing, citations, telling filter | `src/components/epics/FamilyPanel.tsx`, `FamilyMini.tsx`, `Cite.tsx`, `TellingFilter.tsx` |
| Tree page: frame, key, list, sources, island | `src/components/epics/TreeView.tsx`, `TreeIsland.tsx` |
| The drawing's file, its route and its own style | `src/components/epics/TreeDrawing.tsx`, `drawingRoute` in `routes.tsx`, `src/lib/epics/drawing-style.ts` |
| Hub, tree and lineage pages | `src/components/epics/routes.tsx`, `src/app/[lang]/ramayana/` |
| Styles | `src/styles/epics.css` |
| Strings | `src/i18n/messages/<locale>/epic.json` |
| Tests | `src/lib/epics/layout.test.ts`, `src/lib/epics/hub.test.ts`, `e2e/epics.spec.ts`, `e2e/cluster.spec.ts` |

Choices made while building:

- A corpus shows first the telling `content/tellings.yaml` marks `default: true` for that corpus, when its records cite it; otherwise the earliest telling in registry order that it cites, so no epic shows another's default.
  The registry's own default, `valmiki-ce`, names no corpus and leads the registry, so the Ramayana shows it first.
  The family panel, the trees, the hub filter and person JSON-LD all use this one rule (`primaryTelling`).
- A named house is a lineage's `house`, named by its row of `content/houses.yaml` (else the entity an older lineage names); its members are the entities its recitations name and everyone whose household father (else mother) is a member.
  Household parentage is `HOUSEHOLD_PARENTAGES` (STYLE.md section 18.2); divine, boon, emanation and begetter parents make nobody a member.
  A bond stated only in a telling the registry gives another hub's corpus groups nobody on this hub, into a house or a family, though the trees still draw it; so a Mahabharata parent never places a Ramayana figure in a Mahabharata house.
  A house whose lineages name no entity (a catalogue of names alone) has no members and no tree.
  Kin left without a house form a family named after its eldest root; a spouse or parent kin only to members of houses is drawn in their trees and has no family of their own.
  What a character tells makes nobody a member of a house or a family; it only adds persons and lines to the drawings.
- A hub shows a lineage whose house is a registry row of its corpus, or that names an entity of its corpus as a member or as the target of a catalogue's `sharedBonds`.
  A lineage whose house is a registry row of another hub's corpus is that hub's alone, even when it names a figure both corpora share.
  A name-only member in a family panel or a tree links to its line on that lineage's page, never to an archive page.
- The layout needs no dependency: generations by birth depth with spouses levelled, marriage units, barycentric sweeps and isotonic placement (pool adjacent violators) that keeps every row's order and gaps.
  `elkjs` was not needed.
- Edge styles come from a lookup table on parentage (`PARENTAGE_STYLE`): the main line (birth, legal, unstated) solid, adoption or fostering a double line, a begetter a long dash, divine, boon or emanation dots in the accent colour, a rite's child dash and dot in gold; an edge no bond of the first telling states is dashed and grey, with a badge numbering its tellings in the key.
  The Mahabharata desk added the begetter and ritual styles and the badges (docs/mahabharata/design.md, "Phase 2 as built").
  Main-line and adoptive edges of the first telling are drawn square on bus lines; secondary and variant edges are curves, which run clear of every box too (`src/lib/epics/routing.ts`).
  One descent line from a married couple's junction carries both parents' bonds.
  A person may have several parents of one role (a birth father and a divine father, or two birth fathers in two tellings); each is its own edge.
- The zoom and Fit buttons have a row above the frame at every width: a tree fills its frame to the corners, so buttons over the frame would cover somebody.
- The telling filter is CSS only: radio buttons read with `:has()`, and every item carries the tellings it is in (`data-t`).
  The `:has()` is on the filter, and the items are in elements that follow it: on the section, it had the browser style all 2,000 items again whenever anything was added, the drawing included.
- The drawing is a static file of its own, `/<hub>/drawings/<house>.svg` (`all.svg` for the combined tree), in each language.
  In the page it was most of the weight and said nothing the list does not: with 452 persons the Mahabharata's tree page was 288 KB compressed and 27,500 elements.
  The list alone has every person and every bond, linked and cited, so the page is whole for a reader without script and for a search engine.
  Without script the frame shows the file, which carries its own style, light and dark, taken from the site's style sheets when the site is built.
- The list is written once into the page (`src/components/StaticMarkup.tsx`, `PrintedMarkup.tsx`): React sends the browser a second copy of what a server component renders, and here that copy is a key.
  A reader who comes by a link inside the site has no page to take the list from, so it is then read from the page's address.
- A citation in the list is lines of text in a `<details>`, each with the number of its source, and the page gives each source in full once, below the list.
  The island adds the numbered sources to a citation when it is opened.
- The island reads the drawing into the frame, moves its `viewBox` (drag, wheel, pinch, keys), hides collapsed branches with one generated rule per person (`data-h`), opens a line's citation from the list, and follows `#focus=<id>`.
  Unless the address names a person to focus, it fits the drawing before putting it in the page, so its text is laid out once.
  The page preloads the font of the transliterated names in its sources (`IAST_FONT`), whose late arrival would lay out the whole list again.
  The names keep the widths the font gives them at every zoom (`text-rendering: geometricPrecision`), since the build breaks them for a box of a fixed width.
  It fetches nothing while the frame is hidden, and says so, with a button to try again, when the drawing cannot be read.
- Under reduced motion the list is the view and the drawing is a choice away.
- Routes use optional catch-all segments (`/ramayana/tree/[[...house]]`, `/ramayana/lineages/[[...path]]`), so a static export never meets an empty `generateStaticParams` before the houses are entered.
  A tree or lineage index with nothing to show is `noindex` and left out of `publicPages`.
  So is a hub whose corpus has nothing of its own to show (no episode, character, tree, lineage, war or telling; `hubHasContent`), added by the Mahabharata desk: the Ramayana hub lists the Valmiki tellings, so it stays listed.
  Like a `noindex` source page, it keeps its own canonical URL but names no other language (`unindexed` in `src/components/epics/routes.tsx`), since `seo-verify` rejects `hreflang` on or to a `noindex` page.
- The comparison view of a house is `/ramayana/lineages/compare/<house>`, for a house with two or more recitations; a catalogue is no column of it and is listed after the recitations on the lineage index.
  No lineage may take the slug `compare`.
- The story-by-kanda section lists the seven kandas in narrative order; an entry that is not a person and whose `sequence` names the corpus is listed under its book, in story order.
- A section with nothing to show is left out of the hub and of its menu, except the story, whose books are always listed.
- The hub, its trees and its lineages share one Open Graph image per language.

## Fixtures

`e2e/fixtures/content` holds a fictional two-house family that exercises every part of phases 1 and 2: an adoption, a divine parent beside the birth father, a variant edge in a second telling, a stated maternal uncle whose sister is unnamed, full and half siblings, co-wives, a marriage between the houses with its in-laws, a `slain-by` bond, two recitations of one house that disagree and use name-only nodes, two sources with locator schemes, two tellings and a cluster.
The fixture persons also belong to the `ramayana` corpus and the fixture cluster's hub is `/ramayana`, so the end-to-end build fills the hub, its trees and its lineages.
Every id begins `e2e-fixture-`, and every name, source and locator is invented.
The fixture root is loaded only by the end-to-end builds, is refused by a deployment build, and is never exported.
The same root holds a second fictional family, the Fixture epic, whose ids begin `fixture-`; it exercises the extensions and is described in [`docs/mahabharata/design.md`](../mahabharata/design.md).
