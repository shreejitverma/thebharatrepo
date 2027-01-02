# Mahabharata desk: design

Status: approved by the owner on 2026-12-15, who delegated every open decision.
Phase 1 (the shared schema, validator, loader, export, tests, fixtures and documentation) and Phase 2 (the trees, the family panel, the hubs and the war view) are implemented.
Phase 3 is complete for the critical edition and the Harivamsha: the ledger of every named being, statement and recitation is beside this file ([`ledger.md`](ledger.md)).
What the archive holds of the epic, counted on 2027-01-01 in the records whose `corpus` names it:

- 748 records: 548 persons, 133 events, 29 places, 15 objects, 12 texts and 11 concepts, every one with its Hindi; the persons include gods and seers the Ramayana shares.
  The sixth release adds 224 persons: gods, asuras and forms of Vishnu, seers and kings of the old lines, the people of the frame story and of the tales, Krishna's queens and the figures of the Harivamsha, and the last warriors with a part in the war.
- Phase 4, the houses: all twelve are entered, `house.lunar`, `house.kuru` (rooted at Shantanu), `house.bhrigu`, `house.nagas`, `house.panchala`, `house.matsya`, `house.gandhara`, `house.madra`, `house.sindhu`, `house.bharadvaja`, `house.sharadvata` and `house.yadava` (rooted at Yadu).
- Phases 5 and 6: the events of all eighteen books, the eighteen days of the war with their slain, the order of battle, the sub-tales, places, journeys and campaigns, weapons and objects, the Bhagavad Gita's concepts and the teaching books.
- Phase 7: the text and its reception (the critical edition and its editors, the two recensions, the commentators, the translations and the regional retellings).
  The comparison layer has seven sweeps of later tellings and the sources of the motifs the contract lists; see [`tellings/sources.md`](tellings/sources.md).
- Phase 8: three learning paths and their Hindi (who is who, whether the war can be dated, and how a critical edition is made).
- Summaries for children and for teenagers: 198 persons have both, all 57 principals of the ledger among them, 4 more have the one for teenagers only and 1 the one for children only.
  A story of a rape, of a parent killed by their own family or on its order, or of a child who is sacrificed has no text for children, on purpose.
- Images: 149 of the 748 records have a verified image, 97 of them persons, and of the 57 principals all but 8.
- The final audit is done: models of other vendors read the release in 37 packs and made 448 findings, of which 443 were applied in full and 5 in part.

Open are:

- persons: 586 named persons and deities and 195 named groups of the ledger have a role in the epic and no record of their own, and 380 of the 586 are named at three places or fewer.
  Counted in `ledger.csv`: the rows of `kind` `person` or `deity`, and those of `kind` `group`, with `tier` 1 or 2, `status` `none` and `unnamed` empty; the places are `mentions`;
- images for the other records;
- a sweep of the tellings [`tellings/sources.md`](tellings/sources.md) names as not yet read.

The rules an author follows are in [`docs/editorial/STYLE.md`](../editorial/STYLE.md), sections 16 to 28, and the workflow is in [`CONTRIBUTING.md`](../../CONTRIBUTING.md), section 6.

This design extends the Ramayana desk's, in [`docs/ramayana/design.md`](../ramayana/design.md).
The shared machinery (bonds, lineages, catalogues, houses, tellings, clusters, dating profiles) is one model, built once for both epics and the Puranic lines.
The Ramayana desk's Phase 1 shipped first, and this phase adds to it without renaming or removing anything it built: every record that validated before validates unchanged.

## Mission

Make The Bharat Repo the most complete, best-sourced Mahabharata reference on the open web.

- Every named being, lineage, major event, sub-tale, teaching, place, weapon and retelling enters the archive, and every statement says which text it comes from.
- Original prose only; never copy a translation.
- Never invent a source, an identifier, a file name or a locator.
  Every critical-edition locator is mechanically checked against the index of the e-text.
- The Pune critical edition comes first.
  Every other telling is named and shown with its own source, never as an error.
- The debated episodes are told as the text tells them, with the characters' own arguments, the classical commentators and scholarship beside them, and no editorial verdict.

## Decisions that Phase 1 implements

Each is named by its number in the approved contract.

- Decision 2: Houses live in a registry, `content/houses.yaml`, and are not polity entities.
  A house may point at a historical polity with a note; a historical polity is never rewritten as an epic one.
- Decision 3: Teacher and pupil between two figures of an epic corpus is a `pupil-of` bond, with a telling, a source and a locator.
  The validator rejects a `taught` or `student-of` relation between two persons that both belong to a story corpus.
  Historical teachers keep relations.
- Decision 4: There is no gender field.
  Derived kinship is labelled neutrally (parent, child, sibling, spouse), and a parent link carries the `role` its bond does.
- Decision 5: Two entities that share an exact pinning name (`names.en`, `names.iast` or an entry of `names.alternates`) are an error when either is in a story corpus, and a warning otherwise.
  Deliberately shared names go in `names.shared`, and `names.qualifier` tells namesakes apart.
- Decision 6: A Vedic mention of an epic figure is a graded claim with `telling: vedic`; the telling family `vedic` exists for it.
- Decision 8: A source record names its numbering with `locatorScheme` and the verse counts it is checked against with `locatorShape`, so the printed edition and its e-text share one shape.
- Decision 9: `journey` is a route kind, for a route a narrative gives one of its figures; it is traditional geography, grade D.
- Decision 10: An event that is one day of a war carries a `battle` block, and a death is a `slain-by` bond whose `event` names the day.
  The order of battle, in one validated file, came later ("The order of battle" below).
- Decision 11: A wheel cluster gathers the members of a corpus that carry only traditional datings; scholarly dated items are never clustered.
- Decision 13: The e-text of a critical edition is a finding aid and the basis of the mechanical locator check, through a shape file; it is never cited.

The profile `mbh-war` is seeded in `content/dating-profiles.yaml` with the three reckonings the archive already publishes for the war, and the corpora `mahabharata` and `ramayana` are registered in `content/corpora.yaml`.
No Mahabharata entity, house, telling, lineage, cluster or shape is added in Phase 1.
Decision 7 (moving the existing Mahabharata entities to the profile and to bonds) and the registration of editions (decision 8) are the work of later phases.

## The single model

The full rules are in STYLE.md; this is the map.

### Bonds

`bonds: [{ bond, target, role?, parentage?, relation?, portion?, patronymic?, status?, telling, sources, speaker?, event?, marriage?, note? }]`, on persons only.

- Kinds: `child-of`, `spouse-of`, `kin-of`, `incarnation-of`, `ally-of`, `devotee-of`, `minister-of`, `servant-of`, `slain-by`, `cursed-by`, `reborn-as`, `pupil-of`, `charioteer-of`, `sworn-friend-of`, `boon-from`, `purohita-of`, `friend-of`.
- Symmetric, authored once: `spouse-of`, `ally-of`, `sworn-friend-of`, `friend-of`.
- May be mutual: `slain-by`, `cursed-by`, `boon-from`, `pupil-of`.
  Every other directed bond is rejected when authored in both directions.
- `incarnation-of` is for a being that takes form as another while continuing to exist, and `reborn-as` for one that dies and is born again as another.
  `portion` (`full` or `partial`) is written only where the telling says it.
- `kin-of` carries a `relation`, which includes `sibling` and `twin` for siblings and twins the text names without naming their parents.
- Sources each carry a locator.

Parentage is `birth`, `legal`, `begetter`, `divine`, `adoptive`, `foster`, `ritual`, `boon`, `emanation` or `unstated`.
The birth line (`birth`, `begetter`, `divine`, `ritual`, `boon`, `emanation`, `unstated`) says whom a child comes from, and the legal line (`birth`, `legal`) whose child it is in law.
A son begotten for a husband by another is `child-of` the husband `legal` and of the begetter `begetter` or `divine`, in the same telling.
`unstated` is for a parent the text names without saying in what sense, and `patronymic: true` marks a bond read from a patronymic form.

`speaker` names the character who asserts a bond the narrator does not state.
`status` is `stated` (the default), `contested`, `denied`, `conditional` or `foretold`.
Kinship is derived from the narrator's stated and contested bonds only.
What a character says is drawn in the trees on lines of its own, always with the teller ("What characters tell, in the trees", below), and still enters no derived kinship.

The entity field `origin: { mode, telling, sources, note? }` records a birth outside a womb; `mode` is `womb`, `pot`, `reeds`, `fire-altar`, `joined-halves`, `earth` (born from the earth, not a womb) or `other`.

### Derived kinship

`deriveKinship` returns, per person, the groups `parents`, `children`, `spouses`, `siblings`, `coSpouses`, `inLaws`, `siblingsInLaw`, `cousins` and `ties`, with `asserted` (bonds a character asserts) and `qualified` (bonds denied, conditional or foretold) apart.
Every link names its telling, and a caller reads one telling with `familyInTelling`.

- Sibling terms are `full-sibling`, `half-sibling`, `sibling` (one parent shared, the telling silent on the other), `legal-sibling` (the same father in law only) and `adoptive-sibling`.
- A link from a contested bond carries `contested: true`, and so does a sibling reached through a contested parent.
- A name-only member of a catalogue is a person of the graph, under the reference `<lineage id>#<node key>`, and receives the catalogue's shared bonds.
- `ancestryPaths` walks the bonds of a telling up through the father in law, else the father on the birth line, else the mother likewise, to the first member of a recitation, then follows each recitation to its root.
  A begetter who is not the father in law stands alongside the step he belongs to.
- `catalogueDisagreements` reports an entity member of a catalogue whose own bonds do not say what the catalogue's shared bonds say.

### Validator

Beyond the Ramayana desk's rules the validator rejects:

- a `speaker` that is not an existing person, and an `event` that is not an existing event;
- a field on the wrong kind of bond (`portion`, `event`, `marriage`, `patronymic`);
- per child, telling and role, a second parent on the birth line or a second parent in law, cited to the same place; the one exemption is exactly two mothers on the birth line (a third is an error), in the telling an `origin` of `joined-halves` names (fathers, parents in law and other tellings are still counted);
- a loop of descent on the birth line, within a telling or across them;
- a `taught` or `student-of` relation between two persons of a story corpus;
- an unregistered corpus, house, dating profile or locator shape;
- a second default telling in one corpus;
- a lineage `mother` or `begetter` given as an entity without the matching `child-of` bond, and a catalogue member that disagrees with the shared bonds;
- a traditional dating written by hand on an entity whose corpus has a dating profile;
- a pinning name two entities share, when either is in a corpus;
- a locator that cites a chapter, verse, star passage or appendix line the edition's shape does not have.

It counts only what the narrator simply states: a spoken bond, a bond whose status is not `stated`, and a parent of `parentage: unstated` are never counted as a second parent.

### Registries

| File | Row |
|------|-----|
| `content/corpora.yaml` | `{ id, label }` |
| `content/tellings.yaml` | `{ id, label, family, text?, corpus?, editions, default? }` |
| `content/houses.yaml` | `{ id: house.<slug>, label, corpus, polity?, polityNote?, root? }` |
| `content/dating-profiles.yaml` | `{ id, label, corpus, anchor, reckonings, phases }` |
| `content/clusters.yaml` | `{ id, label, summary, hub, corpus, kind, rule? }` |
| `content/mahabharata/order-of-battle.yaml` | `{ war, unit?, sides: [{ side, name, strength, leaders }], apart }` |
| `content/lineages/<slug>.yaml` | `{ id, kind?, house, telling, context, source, sharedBonds?, members, review }` |
| `content/locator-shapes/<id>.json` | `{ id, scheme, basis, chapters, stars?, appendices? }` |

Every content root may add rows, and an id is defined once across all roots.

### Dating profiles

An entity writes `- { profile, phase }` among its datings.
The loader expands the line into one grade D dating per reckoning before the entity is validated, and records `datingProfile: { profile, phase }` on it.
The export carries the expanded datings and `datingProfile`, so a re-import proves the datings are the profile's.
`sequence: { corpus, book, order, epicYear? }` gives story order, which is the epic's own reckoning and never a date.

### Locators

A `locatorScheme` is a pattern, or one of the named schemes `mbh-ce`, `harivamsha-ce` and `ramayana-ce`.
The forms of the named schemes are in the [editorial standard](../editorial/STYLE.md), section 17.2.
A shape lists `stars` and `appendices` only where the e-text has them.
A star passage is checked against its book's highest star number and its anchor verse, so a passage printed at two anchors is accepted at either; the first is cited.

### Machine reach

- `archive.json` is schema version 8, described by the generated `schema.json`.
- The Family section of a Markdown page shows an origin, the derived groups, the other bonds, and the asserted and qualified bonds under headings of their own.
- `get_family` returns the same, with `ancestry` when a telling is asked for; `get_lineage` takes a house id and returns catalogues beside recitations.

## Where the code lives

| Part | File |
|------|------|
| Vocabulary and English labels | `src/lib/content/labels.ts`, `src/i18n/messages/<locale>/labels.json` |
| Schemas of bonds, origin, sequence, battle, tellings, lineages, clusters, corpora, houses, dating profiles and locator shapes | `src/lib/content/schema.ts` |
| Bond rules, derived kinship, catalogue members, ancestry | `src/lib/content/kinship.ts` |
| Lineage rules, branching, alignment | `src/lib/content/lineages.ts` |
| Pattern schemes, named schemes, shape check | `src/lib/content/locators.ts` |
| Rules of corpora, houses, dating profiles and names | `src/lib/content/corpus-rules.ts` |
| Cluster rule | `src/lib/content/clusters.ts` |
| Order of battle rules | `src/lib/content/order-of-battle.ts` |
| Reading the registries and shapes, expanding profile lines, cross-reference checks | `src/lib/content/load.ts` |
| Translatable text (qualifier, marriage, origin and battle notes, formations, notes of the order of battle, contexts of lineages, labels of the registries) | `src/lib/content/translations.ts` |
| Open data export, schema version 8 | `scripts/data-export.ts`, `src/lib/content/open-data.ts` |
| Staging merge of lineages, shapes and registry rows | `scripts/content-merge-staging.ts` |
| Family section of Markdown pages | `src/lib/agents/markdown.ts` |
| MCP tools and A2A skills | `src/lib/mcp/tools.ts`, `src/lib/mcp/archive.ts`, `src/lib/a2a/server.ts` |
| Tests | `src/lib/content/kinship-epics.test.ts`, `src/lib/mcp/family-epics.test.ts`, beside the Ramayana desk's `kinship.test.ts` and `family.test.ts` |

## Fixtures

`e2e/fixtures/content` holds a second fictional family beside the Ramayana desk's: the Fixture epic.
Every id begins `fixture-`, and every name, source and locator is invented.

- Two houses, `house.fixture-lunar` and `house.fixture-rival`, in the corpus `fixture-epic`, with the tellings `fixture-main` (the corpus default) and `fixture-variant`.
- One source, `src.fixture-epic-edition`, cited in the form of a named locator scheme and checked against the shape `locator-shapes/fixture-epic.json`, which lists no star passages and no appendices.
- Persons that between them hold every parentage, every origin mode and every bond kind: a father in law beside a human begetter and beside a divine one, a foster father, an adoption, twins born of a rite, a child of a boon, a mind-born son, a child born as two halves to two mothers, a queen found in a furrow, a wife of three brothers, a rebirth, a bond a character asserts, a contested, a denied, a conditional and a foretold bond, a patronymic and a stated twin, and a daughter a character gives two fathers who stand in different rows.
- Two recitations of one house that disagree, one of which branches, names mothers, a begetter and a member's own locator, and joins the other through an `alignKey`; and one catalogue of sons with shared bonds.
- The dating profile `fixture-war` with two reckonings and three phases, a war event and one battle day with commanders and formations.
- A wheel cluster for the corpus.
- An order of battle of the war: two sides, a total that two tellings count differently, a name-only king and someone who joins neither side.

`src/lib/content/__fixtures__/fixture-epic.ts` loads the Fixture epic as a graph of its own for unit tests, and `__fixtures__/family.ts` loads the first family without it.
The fixture root is loaded only by the end-to-end builds, is refused by a deployment build, and is never exported.

## Where the build differs from the contract

Each of these keeps a record of the Ramayana desk valid, or follows a rule that desk had already shipped.

- Siblings-in-law and cousins are groups of their own (`siblingsInLaw`, `cousins`), beside `inLaws`, which keeps parents-in-law and children-in-law.
- The telling family `folk` is kept; the contract's `folk-performance` is not a separate family.
- The lineage link `son` is kept as a synonym of `child`.
- A lineage's `house` accepts an entity id as well as `house.<slug>`.
- A second parent on a line is an error only when the two bonds are cited to the same place, and a warning when they are cited to different places, because a text may contradict itself.
- A `divine`, `boon` or `emanation` parent beside a `birth` parent of the same role is allowed, as a share in the birth, and derives no siblings.
- A cluster row keeps `summary` and `kind`, and `rule` is optional.
- A bond's sources, an origin's and a formation's must each carry a locator.
- JSON-LD's schema.org `parent` and `children` now take every household parentage (HOUSEHOLD_PARENTAGES), so a father in law (`legal`), a `ritual` parent or an `unstated` parent is a schema.org parent.
- The sitemap lists a house's comparison page only when the house has two or more recitations; a catalogue is no column of it.

## Phase 2 as built

The Mahabharata's surfaces are the Ramayana desk's generic epic pages with one more row and route directory, and what they lacked was added to the shared code, so the Ramayana has it too.

| Part | File |
|------|------|
| Hub row (the eighteen parvans, the texts `text.mahabharata`, `text.harivamsha` and `text.bhagavad-gita`, the two debates, `war`) | `src/lib/epics/hubs.ts` |
| Story by book, listed tellings, whether a hub has anything to show | `src/lib/epics/hub-data.ts` |
| Days of each war, deaths, the fate of each warrior | `src/lib/epics/war.ts` |
| War view | `src/components/epics/WarView.tsx`, `src/components/epics/OrderOfBattle.tsx`, `warRoute` in `src/components/epics/routes.tsx` |
| Line of descent | `src/components/epics/AncestryLadder.tsx`, in the family panel and the tree's focus view (`TreeIsland.tsx`) |
| What only characters tell | `src/lib/epics/spoken.ts`, `hubHears` in `src/lib/epics/houses.ts`, `src/components/epics/SpokenMark.tsx` |
| Edge styles of the two fathers | `PARENTAGE_STYLE` in `src/lib/epics/tree.ts`, `src/styles/epics.css` |
| Routes | `src/app/[lang]/mahabharata/` (hub, `tree`, `drawings`, `lineages`, `war`) |
| Tests | `src/lib/epics/war.test.ts`, `src/lib/epics/layout.test.ts`, `src/lib/epics/spoken.test.ts`, `src/lib/epics/two-fathers.test.ts`, `src/lib/epics/marks.test.ts`, `src/components/epics/TreeView.test.ts`, `src/components/epics/FamilyPanel.test.ts`, `e2e/mahabharata.spec.ts` |

Choices made while building:

- The legal line draws as the main line: a father in law (`legal`) and a birth mother share one line from their marriage, and `unstated` draws there too.
  A begetter (long dash), a deity, a boon or an emanation (dots in the accent colour) and a parent of whose rite the child is born (dash and dot in gold) draw as secondary curves, each ending at its own place on the child's box, so two never meet.
  The lookup table `PARENTAGE_STYLE` names a style for every parentage; an unknown one draws as a secondary curve.
- Two parents who are no couple, such as Mitra and Varuna, both fathers of one child, have a line each.
  Lines of one style would meet the child at one point, so they end side by side there, in the order they come in, and each has its own mark or badge (`src/lib/epics/two-fathers.test.ts`, over every tree of the archive).
- No quotation mark or badge lies on a box, on another mark, on a junction or on the button of a branch, whatever the tree holds (`src/lib/epics/marks.ts`).
  A mark's width follows from what it shows, and room is made for it: a couple stands as far apart as the mark of their marriage needs, a marriage lane is as deep as its mark, and a space between two rows is made deeper until every mark on its lines has a clear place.
  A marriage only another telling states has its badge in the place of the junction's dot.
  `src/lib/epics/marks.test.ts` proves it on generated families with up to twelve parents, six spouses and six tellings.
- Spouses in different rows, such as Mayavati and Pradyumna, are joined by a line that passes the rows between by free columns and ends under the lower one.
  Where tellings or characters contradict each other about who stands above whom, the narrator's word places the persons (`generations` in `src/lib/epics/houses.ts`).
- A line of a telling other than the one shown first is dashed and grey, and carries a badge with the number of every telling that tells it ("2,3"); the key lists each number beside its telling.
  The badge is hidden from assistive technology: each line's accessible name says the telling, and names every parent with how the bond holds ("child of Fixture Hesh, as begetter").
  A parent or spouse whose bond is contested reads "contested in the telling" there and in the tree's list when every bond to them on the line is contested, and "contested in <telling>" when only some of the line's tellings contest it; the line's stroke does not change.
- The line of descent is `ancestryPaths` for each telling the family is told in; tellings that give the same paths share one set, so a member of a recitation has one.
  Each recitation is a column from the person down to its root, side by side, and on a narrow screen the columns scroll sideways inside the panel.
  A begetter or mother that a recitation names beside a member, and the other parents the bonds give where the line runs through a father in law, stand beside the step they belong to.
- The tree's focus view (`#focus=<id>`) reads the focused person's ladders from their own page when they are focused, instead of carrying a ladder for every person in the tree page, which would grow with every generation of every house.
- The tree of all houses, `/mahabharata/tree`, lets the browser skip the layout of its drawing and its list while they are off the screen (`content-visibility: auto`, `.tree-page--all-houses` in `src/styles/epics.css`), because laying them out whole put the page over its Total Blocking Time budget in CI.
  No other tree does, since no other is over its budget.
  The whole list stays in the HTML, and print lays everything out (`e2e/mahabharata.spec.ts`).
  The height kept for the list until it is laid out is the number of persons times a measured height per person (`--tree-row`), so a change to how a list item looks means measuring that again, or the scroll bar jumps.
- The war view groups the days of a corpus by the event each is `part-of`, orders them by `battle.day`, and reads a day's dead from the narrator's `slain-by` bonds that name it; a bond a character only asserts, or one denied or foretold, is no death.
  A warrior is everyone the days name as a commander, a slayer or one who falls, and where no day records a death none is assumed.
  A warrior whose own record gives a death on none of these days, such as one killed in the night raid, is said to be slain by that hand, with the event when the bond names one.
  A death or a kill that a telling other than the one shown first tells is labelled with its telling on the day and on the warrior's card, and only a death the first telling tells marks the card as fallen.
  A side is named by the war's order of battle, else by the house `house.<side>` when the registry has it, else by its slug in words.
- A hub lists the tellings its records cite, the registry rows of its corpus, and the rows with no corpus whose text is one of its texts.
  The Ramopakhyana, a telling of the Ramayana inside the Mahabharata, now names the `ramayana` corpus, so the Ramayana hub lists it and the Mahabharata hub does not.
- A hub whose corpus has nothing of its own to show (no episode, character, tree, lineage, war or telling) is `noindex`, names no other language and is left out of the sitemap; so is a war view with neither a day nor an order of battle.
  A deployment build lists the registered Mahabharata tellings, its texts and its debates, so `/mahabharata` is indexed, names its other language and is in the sitemap.
  `/mahabharata/war` holds the order of battle and the eighteen days, so it is indexed too.
- A section of a hub with nothing to show is left out, with its place in the hub's menu; the story always lists its books.
  The hub links its texts and the learning paths that step on its texts or its corpus.
- The `mahabharata` wheel cluster is registered with the hub; it gathers the corpus's entities that carry only traditional datings (the first are the Lunar line's), so the Kaalchakra draws its mark and the hub links it.
- The Fixture epic's entities list the `mahabharata` corpus second, as the first fixture family lists `ramayana`, so the end-to-end build fills `/mahabharata`, and its cluster's hub is `/mahabharata`.
  The fixture orders its events in its own corpus, so none of them is an episode of a parvan and the hub's story lists the real events only; the story is tested with unit tests.
  The real records cite the corpus default `mbh-ce`, so on `/mahabharata` the fixture's tellings are other tellings: its statements are named "As told in" their telling and every fixture line in a tree is numbered.
  The fixture tree therefore draws no solid main-telling line end to end; `src/lib/epics/layout.test.ts` and `src/components/epics/TreeView.test.ts` cover that layout.
  The hub links the real `mahabharata` cluster, the first registered for it that gathers something.
  The end-to-end specs scope each assertion to the fixture's records (a house by name, a war by its heading, a cluster by its tooltip), so they hold however much real Mahabharata content exists.

## The order of battle

`content/mahabharata/order-of-battle.yaml` holds the rest of decision 10; STYLE.md section 28 has its format.

- It follows the critical edition: the coming of the kings (5.19), Sanjaya's count of the Pandava allies (5.56), the choice of commanders (5.149, 5.152-154), Bhishma's count of the warriors (5.162-169) and the first morning (6.16-17).
  It does not list every warrior the war names.
- A telling's total stands beside its parts and is never computed.
  The critical edition gives Duryodhana eleven akshauhinis, and the parts of 5.19 come to twelve when each king of Avanti brings one.
- The war view opens with it: each side's strength and commanders, everyone else named on the side behind a disclosure, and who joined neither side.
  It needs no script.
- With eighteen days the view reads days of command as spans ("Days 1 to 10"), names together the slain of one day and the several slayers of one warrior, and sets the fate cards in columns, so no card is stretched to the tallest beside it.
- `content:validate` rejects a battle day whose side the order of battle does not name, and warns when a name-only leader now has a record.

## Search and machine reach, completed

- A search result and an entity's page show `names.qualifier`; the page lists `names.shared`, and a search for exactly that name lists everyone who bears it before partial matches.
  The order is: records titled with the name, records that have it as a name of their own, records that share it, then figures only a lineage names.
- Each figure only a lineage names is a search record of the kind "Names in lineages" (`src/lib/search/lineage-names.ts`) that opens the figure's line on the lineage page.
  Only its names are searchable: its house is a Pagefind filter value, because Pagefind matches metadata too and a search for "Kuru" would otherwise return every member of the house.
- A source's page and its Markdown count bonds, births and battle formations among what cites the source.
  The page lists each citing record once (`src/components/CitingRecords.tsx`): in full for a source up to ten records cite, else in a line with its statements counted by kind, each bond named by its kind and the other person, and every place they cite, grouped by type with the long groups closed.
- The trees give every couple a marriage line and a drop of their own, and no line runs through a box (`src/lib/epics/routing.ts`), so a child's line leads to one couple only.
- `llms.txt` has a section on the epics, which links each hub with content and the pages under it that the sitemap lists.
- Every page of a hub, the war view included, already shares the hub's Open Graph image (`hubOg`), one per language.
- The cards of a hub, the boxes and the list of a tree, and the small drawing on a person's page show `names.qualifier`, in Hindi the sidecar's `qualifier`.
  A box of a tree holds three lines: the name, then as much of the qualifier as fits, cut after a whole word (`boxText` in `src/lib/epics/text.ts`).
  There the qualifier stands in for the parenthesis of a title such as "Lakshmana (son of Duryodhana)".
  The box's `<title>`, and so its accessible name, has the full title and the full qualifier.
  Every box is 64 units high, whether it has a qualifier or not, so the layout and the routing do not depend on the language.
  A unit test holds every two namesakes of a tree apart by what their boxes show, and an end-to-end test holds every line of text inside its box, both in both languages.
- The notes of the order of battle have a translation file of their own (`content/i18n/hi/orders-of-battle/kurukshetra-war.yaml`; `docs/i18n.md`, Order of battle).
  The war view reads its wars from the graph of the page's language, so the notes of the days and of the deaths are translated there too.
  The Markdown page of a war gives the order of battle, each note in English and under it in Hindi.
- On a Hindi page of either epic everything but the catalogued citations, the debates and the locators is in Hindi: the labels of houses, tellings and wheel clusters, the contexts of the lineages, the names only a lineage gives (`native` in the lineage), the names of the formations and the notes of the bonds in the tree's list (`docs/i18n.md`; `src/lib/content/label-translations.test.ts`).
- The search of the MCP server (`/mcp`, `search_archive`) holds the figures only a lineage names, as records of the type `lineage-name` whose `lineage` is the id to call `get_lineage` with.
  It ranks a name as the site's own search does (`src/lib/agents/agent-search.ts`), and its results carry the qualifier.
- Not done: the A2A agent and Search for Agents (`/.well-known/search`) search the open data export with a ranking of their own (`src/lib/mcp/archive.ts`), which does not hold name-only lineage members.

### What characters tell, in the trees

Much of both epics' kinship is spoken, and most persons with a spoken parent or spouse have no other: Nala, Damayanti and Savitri are known from the seers who tell their stories.
The trees therefore draw a bond with a `speaker`, and never as the narrator's.

- The derived kinship is unchanged: siblings, cousins, in-laws, ancestry, houses, families and the validators read the narrator only.
  The drawings pick the spoken parents, spouses and children from `asserted` (`spokenKin`).
- A spoken line is its own class, whatever its parentage: short dashes in a colour no other line has, with a quotation mark on every line, so it is told apart without colour.
  Its entry in the key says it is told by a character and not by the narrator.
  The teller is in the line's accessible name ("as Lomasha tells it"), in the list, and in the citation the line opens; the parentage is in words.
  Where a line's bonds give one parent two parentages, each is worded with its own tellers.
- Where the narrator of the same telling states a tie between the same two persons, or the narrator of the telling shown first does, the spoken bond adds nothing to the drawing, whatever parentage the character gives.
  Where only the narrator of another telling states it, both are drawn, each on its own line.
- A bond that is `denied`, `conditional` or `foretold` is not drawn, whoever says it; a `contested` one is drawn and reads as contested.
- The combined tree of a hub draws every person of its corpus to whom a character gives a parent, a spouse or a child, so a person known only from speech has a tree there, and the link on their page opens it at them.
  A house's tree adds the parents, spouses and children a character gives a member, one step from the member, and nobody unconnected.
  A person added so is a member of no house: they carry no house colour and stay among the hub's other characters.
- A hub draws the characters of its own tellings only (`hubHears`: the corpus of the registry row, else its text), so nobody the Valmiki Ramayana's characters name enters a tree of the Mahabharata.
- The small drawing on a person's page adds the same kin after the narrator's in each row, with the quotation mark, and its caption names the tellers of the lines it shows.
  It shows the first telling that gives the person a parent, a spouse or a child, and the link below it opens the first hub whose tree draws them, their own corpora's before the rest, so Savitri, whose record lists the Ramayana, leads to the Mahabharata's.
- The routing is the same for every line: a spoken main line is routed as the narrator's are, and a spoken begetter, deity or rite, or a line of another telling, is a curve.
  A curve bends only between the rows and passes each row by a free column, so it runs through nobody's box; before 2027-01-01 it ran straight from parent to child, and the line from a parent two rows up crossed whoever stood between.
  Spoken lines are drawn beneath the narrator's, so a stretch both share reads as the narrator's.
- A tree to which no spoken line is added keeps its geometry.

## Phases

1. Shared schema, validator, loader, export, tests, fixtures, STYLE.md, CONTRIBUTING.md and this document.
2. Tree view, family panel, hub shells for both epics and the war view, against the fixtures.
3. Sources and the ledger, `docs/mahabharata/ledger.csv`: the critical edition upaparvan by upaparvan, then the Harivamsha, then apparatus and vulgate passages, then each retelling.
   [`ledger.md`](ledger.md) describes the method, the columns and the state of the sweep; every chunk is reviewed and the files are committed.
   The files are written again when records or decisions change, so that `entity_id` names the record of every figure that has one.
   The vulgate is not swept.
   The sweeps of later tellings are separate files, described in [`tellings/sources.md`](tellings/sources.md), and not yet mapped to the ledger's keys.
4. Houses, one pull request each.
5. Events by parvan, the war by day, places, routes, objects and ideas; the existing events are rewired to the profile and to bonds.
6. Sub-tales and the teaching books.
7. The text, its recensions, manuscripts, commentators, translations and tellings, and the comparison layer.
8. Learning paths, Hindi for Tier 1, and an independent final audit recorded under `staging/`.

Tiers:

- Tier 1 is about 120 principals: a full entity, three summaries, three or four claims besides those on other tellings, complete kinship, a verified image and Hindi.
- Tier 2 is every other named figure with a role: a summary, key claims and kinship.
- Tier 3 is the list-only names, which become lineage or catalogue nodes.

Review: new records are `review.status: draft` with the model name as `author`, and every drafted batch is reviewed by a model other than its drafter.
