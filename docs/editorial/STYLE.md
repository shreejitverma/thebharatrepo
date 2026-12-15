# Editorial Standard and Content Format

This is the contract every piece of content in The Bharat Repo must meet, whether written by a person or a model.
The build enforces the mechanical parts; reviewers enforce the rest.

## 1. The one rule

Never overstate.
Every claim carries its evidence and its evidence grade.
Where credible positions disagree, show all of them, each with its best evidence and named proponents.
Tradition is presented faithfully as tradition, and scholarship faithfully as scholarship.

## 2. Evidence grades

| Grade | Meaning | Typical basis |
|---|---|---|
| A | Directly attested | Dated inscription, coin legend, contemporary foreign record, calibrated radiocarbon series from a stratified excavation, contemporary documents for modern events |
| B | Strong scholarly consensus | Multiple independent lines converge; mainstream peer-reviewed position |
| C | Reasoned estimate, debated | Textual-internal, linguistic or stylistic dating with live scholarly disagreement |
| D | Traditional reckoning | Puranic, Siddhantic, Itihasa or sampradaya chronology |
| E | Speculative or fringe | Single-author reconstructions (for example astronomical datings of epic events) without wide acceptance |

Mechanical rules (the validator rejects violations):

- Methods `traditional-puranic`, `traditional-siddhantic` and `traditional-sampradaya` are always grade D, and grade D is only for those methods.
- `cosmological` precision is only for traditional methods.
- Entities of type `cosmology` carry only traditional datings.
- Every dating and every claim cites at least one source.

## 3. Years

**Write years as strings** and let the build convert them: `"7000 BCE"`, `"320 CE"`, `"1947"`, `"385 ka"`, `"1.5 Ma"`, `"1.97 Ga"`.
Every BCE year must be written as an `"N BCE"` string (or as `ka`, `Ma`, `Ga` for deep time), because BCE arithmetic is the most common authoring error.
The loader rejects any raw negative year in an entity or article dating (`earliest`, `latest` or `best`); raw non-negative numbers such as `1947` are still accepted.
Dates a source reports in years before present must be written `"385 ka"` or `"1.5 Ma"`, not `"385000 BCE"`, which would land about 2,025 years too early; the loader rejects a non-traditional `"N BCE"` endpoint with N above 10000.
CE years need no shift: a range that ends in the fifth century CE ends at `"500 CE"`, not `"499 CE"`.
The loader rejects a non-traditional `latest` of the form N99 CE when the entity's or article's own text names (N+1)00 CE or the century ending then, and never names the N99 year itself.

Internally all years are **astronomical year numbers**: 1 CE = `1`, 1 BCE = `0`, 2 BCE = `-1`, N BCE = `1 - N`.
The table shows that internal form for reference only; never write the right-hand column in content.

| Historical | Astronomical |
|---|---|
| 3102 BCE | -3101 |
| 2600 BCE | -2599 |
| 1500 BCE | -1499 |
| 563 BCE | -562 |
| 322 BCE | -321 |
| 1 BCE | 0 |
| 1 CE | 1 |
| 1947 CE | 1947 |
| 385,000 years ago | -382974 (2026 - 385000) |
| 1.5 million years ago | -1497974 |

A dating is a range: `{ earliest, latest, best?, precision, circa }`.
A single year is `earliest == latest`.
`precision` is one of `day`, `year`, `decade`, `century`, `millennium`, `ka`, `Ma`, `cosmological`.
Set `circa: true` for any estimate.
Use the widest range the evidence supports, not the narrowest one you have seen quoted.

## 4. Dating methods

`archaeological-radiocarbon`, `archaeological-stratigraphic`, `luminescence`, `epigraphic`, `numismatic`, `foreign-synchronism`, `textual-internal`, `linguistic`, `astronomical-reference`, `art-historical`, `genetic`, `geological`, `documentary`, `scholarly-consensus`, `traditional-puranic`, `traditional-siddhantic`, `traditional-sampradaya`.

A dating places the entity itself.
Never date a figure or event by the composition date of a text about it.
For a figure or event known only from tradition (Rama, Krishna, Manu, the churning of the ocean), scholarship dates the texts and inscriptions that tell of it, not the figure, so it carries only traditional datings and records those dates as graded claims; the texts carry their own datings.
The validator rejects a non-traditional dating on a non-text entity whose label or note calls it the date of the text.
UNESCO inscription years, publication, recognition and identification years, and manuscript or translation dates are claims, not datings.
A dating describes the entity's own existence: a person's lifespan or active period, a polity's span, a site's construction or occupation, a text's composition, a tradition's span.
A single dated event in its history is a claim, whether it falls inside or outside that span: a speech, a capture, a founding, an end or transfer, a revival, a recognition, a survey, an inscription or text that names it, or the completion of one work.
Keep the entity's span as its dating, even when the span is only graded B or C.
The validator rejects a scholarship dating that ranks first (see rankDatings) when another scholarship dating of the entity is at least five times longer, inside or outside it, because the shorter one would otherwise stand for the entity on cards and in sort order.
It rejects a shorter scholarship dating that ranks below the span in the same way, because the entity page would still list the event as a dating of the entity.
When the shorter dating does date the entity itself, give it a `primaryReason` that says so: a competing dating of the same deposit or composition, a person's active period beside the lifespan, or a building or occupation phase of a site.
The length rule cannot catch an event as long as the span (a 2016 Act beside a 2010 launch), so check every dating against the list above.
Give an entity several datings when methods disagree.
For example, a text can have a `linguistic` dating graded C and a `traditional-puranic` dating graded D.
Use the `label` field to name the position, for example `label: "Mainstream Indology"` or `label: "Kanchi and Dwaraka matha tradition"`, and the `note` field to explain the basis in one or two sentences.

## 5. Sources

### 5.1 Hierarchy

1. Primary: the text (critical edition, with verse or section), the inscription (with corpus reference), the excavation report, the coin catalogue, the genome paper.
2. Peer-reviewed scholarship: journal articles with DOI, academic books with ISBN.
3. Reference works: encyclopaedias and handbooks from academic publishers.
4. Government and institutional records: ASI, ISRO, UNESCO, Government of India gazettes, for modern events.

Wikipedia, blogs, news aggregators, social media and devotional websites are never sources.
UNESCO, ASI, ISRO and similar official pages are acceptable as `web` or `government-record` sources for modern events and site inscriptions.

### 5.2 Verification

Every DOI is resolved against Crossref and every ISBN against Open Library and Google Books, and the resolved title must match the cited title.
Every Wikidata QID must resolve to an item whose English label or alias matches the entity name.
Every Wikimedia Commons file must exist.
A source you cannot verify must not be used.
Never invent a DOI, ISBN, QID, file name, page number or locator.
A `locator` (page, chapter, verse, edict number, figure) is included only when you are confident it is correct; otherwise omit it.

### 5.3 Source file

One file per source at `sources/<slug>.yaml`, id `src.<slug>`, slug pattern `<firstauthorsurname>-<year>-<short-title>`.

```yaml
id: src.thapar-2002-early-india
type: book
title: "Early India: From the Origins to AD 1300"
authors: [Romila Thapar]
year: 2002
publisher: University of California Press
isbn: "9780520242258"
```

Types: `primary-text`, `translation`, `inscription`, `excavation-report`, `coin-catalogue`, `manuscript`, `foreign-account`, `journal-article`, `book`, `book-chapter`, `reference-work`, `museum-record`, `dataset`, `government-record`, `web`.
Journal articles need a `doi` (or a stable `url`, such as JSTOR, for pre-DOI articles).
Books need an `isbn` (digits only, no hyphens, quoted), `oclc`, `doi` or stable `url` such as archive.org for out-of-copyright editions.
Web sources need a `url`.
`aliases` (optional) lists former ids of a renamed source, for example an id that named the wrong author or year.
The build turns each into a permanent (308) redirect from `/sources/<old-slug>`, so published URLs keep working.
An alias must not be a live source id, and content cites the live id: citing an alias is an error.
When you rename a source, add its old id here and record the change in `corrections.yaml`.
`locatorScheme` (optional) declares the shape of the source's locators, such as `kanda.sarga.verse`; every locator that cites the source must then fit it (section 17).

## 6. Entities

One file per entity at `entities/<type>/<slug>.yaml`, id `<type>.<slug>`.

Types: `event`, `person`, `text`, `site`, `polity`, `artifact`, `tradition`, `concept`, `cosmology`.
Kinds (the ring on the Kaalchakra wheel): `cosmology`, `prehistory`, `civilisation`, `polity`, `text`, `person`, `science`, `art`, `dharma`, `site`, `event`.

```yaml
id: event.ashoka-major-rock-edict-xiii
type: event
kind: event
names:
  en: Major Rock Edict XIII of Ashoka
  iast: null
  native: null
summary: >-
  Ashoka records his remorse over the conquest of Kalinga and names five Hellenistic kings,
  which anchors Mauryan chronology to independently dated Greek reigns.
summaries:
  kids: >-
    After a terrible war in Kalinga, Emperor Ashoka carved a message in stone saying he was sorry
    and that he would now rule by dharma.
  teen: >-
    Edict XIII is one of the most important inscriptions in Indian history: it names Greek kings
    whose dates are known, so historians can date Ashoka himself.
region: Pan-Indian (copies at Kalsi, Shahbazgarhi, Mansehra, Girnar and elsewhere)
location: { name: Kalsi, lat: 30.52, lon: 77.85 }
datings:
  - method: foreign-synchronism
    range: { earliest: "262 BCE", latest: "255 BCE", precision: decade, circa: true }
    grade: A
    label: Synchronism with Hellenistic kings
    sources: [src.example-a]
    note: The five kings named reigned together only in the mid-3rd century BCE.
claims:
  - text: The edict names Antiochus, Ptolemy, Antigonus, Magas and Alexander.
    grade: A
    sources: [src.example-b]
relations:
  - { kind: issued-by, target: person.ashoka }
wikidata: null
image:
  commons: "File:Example.jpg"
  alt: Inscribed rock face of the Kalsi edicts
  credit: Photographer name
  license: CC BY-SA 4.0
tags: [inscription, maurya]
review: { status: draft, author: "<model or person>" }
```

Rules:

- `summary` is 1 to 3 sentences, at most 600 characters, factual, no superlatives without evidence.
- `summaries.kids` (ages 8 to 12, at most 400 characters) and `summaries.teen` (ages 13 to 17, at most 500 characters) follow the same evidence standard; simpler is never looser.
- `claims` are the 1 to 4 most important checkable statements, each graded and sourced.
- `relations` target only entity ids that exist.
  A relation always reads as a sentence with this entity as the subject: `<this entity> <kind> <target>`.
  For example, on `text.aitareya-brahmana` write `{ kind: commented-on, target: text.rigveda }` (the Brahmana comments on the Rigveda), and on `person.ashoka` write `{ kind: ruled, target: polity.maurya-empire }`.
  Never use a kind in the reverse sense; the site shows inbound relations automatically.
  Author each connection once, on one of the two entities: the validator rejects a second relation between the same pair, in either direction and of any kind, because the page would list the other entity twice.
  Keep the most specific kind and put any further detail in `note`.
  Relation kinds: `part-of`, `authored`, `authored-by`, `ruled`, `ruled-by`, `patronised`, `patronised-by`, `succeeded`, `preceded`, `commented-on`, `located-at`, `excavated-at`, `issued-by`, `founded`, `founded-by`, `taught`, `student-of`, `influenced`, `contemporary-of`, `related-to`.
- `aliases` (optional) lists former ids of entities merged into this one, for example `aliases: [concept.rigvedic-sarasvati]` on `concept.ghaggar-hakra-sarasvati-debate`.
  The build turns each alias into a permanent (308) redirect from `/archive/<type>/<slug>` and from the Kaalchakra deep link `/kaalchakra?id=<id>`, so published URLs keep working.
  An alias must not be a live entity id and may be claimed by only one entity; relations and articles link to the surviving id, never to an alias.
  When you merge or rename an entity, add its old id here and record the merge in `corrections.yaml`.
- `extents` (optional) gives approximate territorial extents for the Map view, usually for a polity.
  Each extent is a claim: it carries a `grade` and at least one source, and the map draws nothing where no extent is authored.
  `polygon` is one ring of `[longitude, latitude]` vertices (3 to 400; the last joins the first).
  `from` and `to` are optional years, given together, for an extent that held only part of the entity's span; `label` names it.
  Grade D marks an extent from traditional geography, shown in the Tradition lens.

  ```yaml
  extents:
    - label: Under Ashoka
      from: "260 BCE"
      to: "232 BCE"
      polygon: [[66.0, 34.5], [72.5, 36.0], [88.5, 26.5], [77.0, 14.0]]
      grade: C
      sources: [src.example-a]
      note: Outline follows the find-spots of the edicts; the frontier is not known precisely.
  ```

  The coordinates above are illustrative, not data.
- `routes` (optional) gives approximate routes for the Map view: a trade road a polity held, or the way pilgrims walk to a shrine.
  Each route is a claim like an extent: it carries a `grade` and at least one source, and the map draws nothing where no route is authored.
  `label` names the route and is how the map announces it; `kind` is `trade` (drawn solid) or `pilgrimage` (drawn dotted).
  `path` is an open line of `[longitude, latitude]` vertices (2 to 200) through the route's recorded stops in order of travel, with no vertex repeated in place.
  `from` and `to` are optional years, given together, for a route used only in part of the entity's span; the time scrubber filters routes as it does extents.
  Grade D marks a route from traditional geography, shown in the Tradition lens.

  ```yaml
  routes:
    - label: Uttarapatha
      kind: trade
      from: "320 BCE"
      to: "185 BCE"
      path: [[72.8, 33.7], [77.7, 27.5], [81.8, 25.4], [85.1, 25.6]]
      grade: C
      sources: [src.example-a]
      note: Drawn through the stops the source names; the road's exact course is not known.
  ```

  The coordinates above are illustrative, not data.
- `debate` (optional) is a short neutral paragraph, shown under "Where scholars disagree", summarising the positions for a contested entity.
- `wikidata` and `image` are optional; include them only when verified.
- `review.status` is `draft` for new content.

## 7. Articles

Articles live at `_content/<category>/<slug>.md`.

```markdown
---
title: "The Maurya Empire"
summary: "One to three sentences, at most 400 characters."
date: "2026-01-10"
updated: "2026-11-21"
tags: [ancient history, maurya]
datings:
  - method: scholarly-consensus
    range: { earliest: "322 BCE", latest: "185 BCE", precision: year, circa: true }
    grade: B
    sources: [src.thapar-2002-early-india]
entities: [polity.maurya-empire, person.ashoka]
readingLevel: adult
review: { status: draft, author: "<model or person>" }
---

Body in Markdown. Cite inline with [@src.thapar-2002-early-india, p. 175] or
[@src.a; @src.b, ch. 3] for several sources.
```

Rules:

- Every substantive paragraph cites at least one source inline.
- `datings` places the article on the Kaalchakra; `entities` links it to the archive.
- Headings use `##` and `###`; the title is not repeated in the body.
- No references section in the body: it is generated from the citations.

## 8. Contested topics

When a topic is contested, the entity carries one dating per serious position, each labelled and graded honestly, and the summary says plainly that it is contested.
Examples: the date of the Rigveda, the date of the Mahabharata war, the date of Adi Shankara, the Indo-Aryan migration, the identification of the Sarasvati.
Name the proponents in `label` or `note` (for example "B. N. Narahari Achar (astronomical reconstruction)").
Never dismiss a traditional position with mockery, and never present it as established history.

## 9. Language

- Dignified, warm, precise, and free of propaganda in either direction.
- Use IAST in `names.iast` and Devanagari (or the relevant native script) in `names.native` where useful; plain English spelling in prose (Ashoka, Shankara, Rigveda).
- List in `names.alternates` only other names a reader would search by that mean this entity and no other (`Buddha` for Gautama Buddha); search puts the entity first for a query that is exactly its title, IAST name or one of these.
- Avoid outdated or loaded vocabulary: write "Indo-Aryan speakers" or "Vedic people", not "Aryans" as a race; describe varna and jati with historical nuance and sources.
- "First", "oldest", "earliest" and "greatest" each need a citation and a qualifier ("earliest known", "among the earliest").
- No emojis, no em dashes.

## 10. Editorial review

New entities and articles use `review.status: draft`.
After reviewing the claims, citations, dating methods, and grades, the subject editor sets `reviewed` and records their name and the calendar date.
When releasing the approved revision, editors may change the status to `published` and keep the sign-off details.
Return a record to `draft` if substantive changes require a fresh sign-off.

```yaml
review:
  status: reviewed
  reviewer: Reviewer Name
  lastReviewed: "2026-11-22"
```

`npm run content:review-queue` groups entities and articles awaiting human review.
Legacy `machine-checked` records also appear in the queue.

## 11. Corrections

Every substantive change to an existing published claim is recorded in `content/corrections.yaml` with the date, the target, the text before and after, the reason, and sources.

## 12. Debates

Debate pages live at `content/debates/<slug>.yaml`, id `debate.<slug>`.
They present every serious position on a contested question at its strongest.

**Owner rule: no debate page is published without the owner's approval.**
Write `published: false` (the default).
Unpublished debates are validated by `content:validate` but are left out of the built site, the sitemap, search and every link.
Only the owner sets `published: true`, and the schema then requires an `approval` record.
Preview drafts locally with `npm run dev:debates-preview`.
Owner approval is not an editorial review: `review` keeps its truthful status (section 10), so a published debate that no human editor has reviewed stays `draft` and its page says so.
Record how the text was produced in `approval.note`, for example "Drafted by Codex; reviewed for fairness, accuracy and sources by Gemini (a machine review)."
Set `review.status` to `reviewed` or `published` only with a human editor's name and date.
The test suites prove the rule with their own fixture draft in `e2e/fixtures/content/debates/`, so no real draft needs to be kept for them; never add a test fixture to `content/debates/`.

```yaml
id: debate.date-of-the-buddha
title: The date of the Buddha
question: When did the Buddha live, and when did he die?   # ends with "?"
summary: >-                       # 20 to 1200 characters, neutral, says what the positions disagree about
  ...
published: false                  # owner rule; true requires approval
approval: { by: "<owner>", date: "2026-12-01", note: "optional" }   # only when published
commonGround:                     # optional: evidence every position accepts
  - text: ...                     # at least 20 characters
    grade: A                      # A to E
    sources:
      - { id: src.hultzsch-1925-inscriptions-of-asoka, locator: "Rock Edict XIII" }
positions:                        # at least two
  - id: short-chronology          # slug, unique within the debate (also the page anchor)
    label: "Short chronology: death about 400 BCE"
    lens: scholarship             # scholarship or tradition
    statement: >-                 # 40 to 1500 characters: the position as its proponents would state it
      ...
    grade: C                      # overall standing; tradition positions are D, and only they are D
    range: { earliest: "490 BCE", latest: "380 BCE", best: "400 BCE", precision: decade, circa: true }   # optional
    proponents:                   # at least one, each named
      - name: Heinz Bechert
        role: Indologist, organiser of the 1988 symposium   # optional
        work: { id: src.example, locator: "pp. 1-20" }      # optional: their own statement, if in the bibliography
    evidence:                     # at least one
      - text: ...
        grade: C
        sources:                  # at least one; every citation needs a locator
          - { id: src.cousins-1996-dating-historical-buddha, locator: "pp. 57-63" }
    objections:                   # optional: the strongest objections this position must answer
      - ...
whatWouldChangeThis:              # at least one: the evidence that would move the conclusion
  - ...
relatedEntities: [person.gautama-buddha]   # at least one; places the debate on the Kaalchakra and links it from those entity pages
relatedArticles: [philosophy/buddhism]     # optional, "<category>/<slug>"
tags: [buddhism]
review: { status: draft, author: "<model or person>" }
```

Rules:

- Steelman every position: state it as its best proponents would, with their strongest evidence, before any objection.
- Name real proponents. A tradition may be the proponent of a tradition position ("Theravada chronicle tradition").
- A `locator` is required on debate evidence; give the most precise one you are sure of (an article's page range, an edict number, a chapter), and never invent one.
- `range` is the span the position proposes; ranges are drawn on one shared scale, and the Kaalchakra placement is the span of the scholarship positions' ranges (or, without ranges, of the related entities' datings).
- The loader rejects unknown sources, entities and articles, duplicate position ids, and a file whose id does not match its filename.

## 13. Learning paths and quizzes

Learning paths live at `content/learning/<slug>.yaml`, id `learn.<slug>`.
A path tells a story across the archive, one step at a time, and ends with a quiz that rewards reasoning about evidence.

```yaml
id: learn.how-we-date-ashoka
title: How do we know when Ashoka lived?
level: teen                       # adult, teen (ages 13 to 17) or kids (ages 8 to 12)
audience: Ages 13 to 17, in class or at home
summary: >-                       # 20 to 600 characters
  ...
focus: { earliest: "324 BCE", latest: "232 BCE", precision: decade, circa: true }   # optional: Kaalchakra placement, in the scholarship lens, when steps span more than the subject
goals:                            # at least one: what the learner will be able to do
  - Explain why Rock Edict XIII lets historians date Ashoka using Greek records.
steps:                            # at least two, in order; each references exactly one entity or article
  - entity: artifact.ashoka-major-rock-edict-xiii
    title: The key clue, five Greek kings     # optional; defaults to the entity name or article title
    note: >-                      # 20 to 600 characters, at the path's level: what to look for in this step
      ...
  - article: history/maurya-empire
    note: ...
quiz:                             # optional
  - id: edict-xiii                # slug, unique within the path
    question: Which inscription names five Greek kings whose dates are known?
    choices:                      # 2 to 5, distinct; exactly one has correct: true
      - text: Major Rock Edict XIII
        correct: true
        explanation: Why this is right.     # every choice is explained
      - text: The Lumbini pillar inscription
        explanation: Why this is wrong.
    sources:                      # at least one source that supports the correct answer
      - { id: src.hultzsch-1925-inscriptions-of-asoka, locator: "Rock Edict XIII" }
      - src.thapar-2012-asoka-decline-mauryas
tags: [ashoka]
review: { status: draft, author: "<model or person>" }
```

Rules:

- Every entity step on a `teen` or `kids` path must have that level's summary (`summaries.teen` or `summaries.kids`); the loader rejects the path otherwise.
- Story first, then evidence: the step page shows the entity's summary at the path's level, then its first claim under "How do we know?".
- No trick questions: no "all of the above" or "none of the above", no emphasised NOT, EXCEPT or NEVER, and no choice that is partly true.
- Choices are shown in the order written, so vary where the correct answer sits; `content:validate` rejects a quiz of three or more questions whose correct answers all share one position.
  Ask what the evidence shows, not for a memorised date.
- Every correct answer cites a source that supports it; add a locator when you are sure of it.
- Progress and quiz answers stay in the viewer's browser; nothing is sent or tracked.
- Every path has a printable pack at `/learn/<slug>/print`: summary, goals, entity cards, the quiz, and the answer key on its own page.

## 14. Names in native script and IAST

- `names.native` is tagged by its script: Devanagari as Sanskrit (`sa-Deva`) for entities placed before 1200 CE and as Hindi (`hi`) after, Tamil as `ta`, Kannada as `kn`, Perso-Arabic as `fa` or `ar`, and so on.
- When the default is wrong, set `names.nativeLang` to a BCP 47 tag, for example `nativeLang: mr` for a Marathi name in Devanagari.
  Tag the language the name is written in, not the entity's era: a modern Hindi place name for an ancient site is `hi` (the default would call it Sanskrit), and a Sanskrit-form name of a later figure is `sa-Deva`.
  Others in use: `awa` (Awadhi), `pi` (Pali), `as` (Assamese in the Bengali-Assamese script), and for Perso-Arabic script `ur` (Urdu), `sd` (Sindhi) and `ks` (Kashmiri), where the default would be `fa` or `ar`.
- `names.iast` is tagged as the romanisation of the same language (`sa-Latn`, `ta-Latn`): IAST for Sanskrit, ISO 15919 conventions for Dravidian names (`Tirukkuṟaḷ`).
- `content:validate` prints a warning with the number of entities missing `names.iast` or `names.native`; it is not an error, but new entities should carry both where they exist.

## 15. Translations

A translation is a separate file under `content/i18n/<locale>/`, one per record and language; the formats and commands are in [`docs/i18n.md`](../i18n.md).
This standard applies to a translation exactly as to the original.

- A translation carries text only: it never states a grade, a source, a year range or a relation, and the validator rejects one that tries.
- Of a bond (section 18) only the `note` is translated, by position in the entity's `bonds` list; relation notes are not translated.
- Translate faithfully: keep every hedge ("about", "earliest known", "tradition holds"), every number and every named proponent, and add nothing.
- Tradition stays tradition and scholarship stays scholarship in every language.
- An article translation keeps every citation with its locator and every internal link; the validator rejects an added, dropped or changed one.
- Each translation records `basis`, the digest of the English text it was made from; when the English text changes the translation is stale, and it is updated before `basis` is.
- A translation has its own `review` record, `draft` until a reviewer who reads the language signs it off (section 10); a reviewed English record does not vouch for its translations.
- Debates are not translated until the owner approves a process for it (section 12).

## 16. Tellings and attestation

A story such as the Ramayana exists in many tellings, and the archive names the telling it reports instead of blending them.
No telling is ever described as a deviation, a corruption or a variant of another: each is shown under its own name with its own source.

- The registry of tellings is `content/tellings.yaml`, one row per telling: `id`, `label`, `family`, `editions` and, where the archive has the text as an entity, `text`.
- `family` is one of `valmiki`, `epic-purana`, `sanskrit-later`, `regional`, `jain`, `buddhist`, `southeast-asian`, `folk`.
- `editions` lists source ids, and every one must be a registered source: a telling is added only when the edition it is read in is in `content/sources/`.
  Never add a row for a telling whose edition you have not registered, and never invent an edition to register one.
- Exactly one row carries `default: true`.
  It is the telling a page shows first, not the telling that is right.
- Jain, Buddhist and Southeast Asian tellings are their own traditions, with their own families in the registry, and are presented as such.

A claim that holds in one telling and not in the others names it with `telling`:

```yaml
claims:
  - text: <what this telling says, in the archive's own words>
    grade: D
    sources:
      - { id: src.<a registered edition>, locator: "<the place in that edition>" }
    telling: <telling id>
```

An entity says where it is attested with `attested`, a list of `{ telling, source, locator }`.
`attested` is required for every entity that belongs to a story corpus (section 22), and each entry names a registered telling and an existing source.
A figure who appears in one telling only is attested in that telling only, and its page says so.

## 17. Locator schemes

A source may declare the shape of its locators with `locatorScheme`, and then every locator that cites the source must fit it.
The scheme is a mechanical guard against a mistyped or invented verse number; it does not prove the verse says what the citation claims.

- A scheme is one or more alternatives separated by `|`, each a dot-separated list of parts.
- A lower-case word is a number the citation supplies, named for the reader: `kanda.sarga.verse`.
- A capitalised word is written as it stands: `App.I.n` fits `App.I.8`.
- A lower-case word followed by `*` is a number followed by an asterisk, for the star passages of a critical edition: `kanda.n*` fits `2.1034*`.
- The last number may carry quarter-verse letters and a range: `2.16.4ab`, `2.16.4-9`, `2.16.4cd-5ab`.
- A locator may list several references separated by `,` or `;`.
- A source that should also accept a whole chapter says so with its own alternative: `kanda.sarga.verse|kanda.sarga`.

```yaml
id: src.<editor>-<year>-<short-title>
type: primary-text
locatorScheme: kanda.sarga.verse|App.I.n
```

Set a scheme only on a source whose every existing citation already fits it, since the check applies to all of them at once.
Never invent a locator.
A locator is written only from the edition named by the source record, and a finding aid such as an electronic text is used to find and check a place, never cited in place of the edition.

## 18. Bonds and kinship

Kinship and personal ties between persons live in `bonds`, a field of its own.
`relations` stay structural (part of, authored, ruled, located at); a pair joined by a bond must not also carry a `related-to` relation.

A bond states what one telling says, at one cited place.
It carries no evidence grade, because it does not claim the tie is historical: it claims that the named telling says so.

```yaml
bonds:
  - bond: child-of
    target: person.<the parent>
    role: father            # father or mother; child-of only
    parentage: birth        # birth, adoptive, foster, divine, boon or emanation; child-of only
    telling: valmiki-ce
    sources:
      - { id: src.<a registered edition>, locator: "<kanda.sarga.verse>" }
    note: <a qualification the text itself makes>
```

The vocabulary is `child-of`, `spouse-of`, `kin-of`, `incarnation-of`, `ally-of`, `devotee-of`, `minister-of`, `servant-of`, `slain-by` and `cursed-by`.
Each reads as a sentence with the entity that declares it as the subject.

- Author every bond in one direction only.
  There is no `parent-of`: write `child-of` on the child, and the build derives the parent's side.
- `spouse-of` and `ally-of` read the same both ways, so each is authored once, on one of the two records, for every telling.
- `slain-by` and `cursed-by` may be mutual, when the text has two figures kill or curse each other; no other bond may be authored in both directions.
- Every bond names its `telling` and cites at least one source with a locator.
- Both ends of a bond are persons.
- A person has at most one birth father and one birth mother in a telling.
  A divine father, a parent by boon, an adoptive parent or a foster parent stands beside the birth parents with its own `parentage`, and another telling may name different parents.
- Use `note` for a qualification the text makes, such as the portion of a deity an incarnation carries.
  A note is translatable (section 15); nothing else of a bond is.
- Birth descent may not loop, within a telling or across them.

`kin-of` records kinship that a text states outright and the parent links cannot produce, because a parent in between is unnamed.
It carries a required `relation`: `maternal-uncle`, `paternal-uncle`, `maternal-aunt`, `paternal-aunt`, `grandparent`, `grandchild`, `nephew-niece`, `cousin`, `parent-in-law`, `child-in-law`, `sibling-in-law` or `sibling`.

```yaml
bonds:
  - bond: kin-of
    target: person.<the uncle>
    relation: maternal-uncle   # the target is this entity's maternal uncle
    telling: valmiki-ce
    sources:
      - { id: src.<a registered edition>, locator: "<kanda.sarga.verse>" }
```

- The `relation` says what the target is to the entity that declares the bond: "X kin-of Y, relation maternal-uncle" means Y is X's maternal uncle.
- Author it from the younger or junior side, on one record only; the other side is derived and labelled from the catalogue.
- Use it only where the text names the kinship and the parents that would produce it are not recorded.
  `relation: sibling` is for siblings the text calls siblings without naming their parents.
- Where `child-of` and `spouse-of` bonds of the same telling already give the kinship, the validator warns that the `kin-of` bond is redundant; record the parents instead.

A text sometimes contradicts itself: one verse makes a figure another's elder brother, a later one his son.
Record both statements in the same telling, each as its own bond with its own locator, and resolve neither.
The validator accepts them: the same statement twice (same target, kind, role or relation, and telling) is the only duplicate, and two birth fathers or two birth mothers in one telling are a warning when they are cited to different places and an error only when cited to the same place.

Never author what the build derives.
From the bonds of one telling it derives the parents and children, full siblings (both birth parents shared), half-siblings (one shared, and a different one recorded for each on the other side), siblings (one shared, and the telling silent on the other parent of either), siblings by adoption or fostering, co-wives, and parents-in-law and children-in-law.
Divine, boon and emanation parentage is shown and derives nothing: two figures fathered by the same deity are not thereby siblings.
The site words a bond as "As told in <telling> <locator>".

## 19. Lineages and name-only nodes

A lineage is one recitation of a house's line: the line as one telling gives it, at one cited place.
It lives at `content/lineages/<slug>.yaml` with id `lineage.<slug>`.

```yaml
id: lineage.<house>-<telling>-<occasion>
house: polity.<the house>
telling: valmiki-ce
context: <who recites the line, to whom, on what occasion>
source: { id: src.<a registered edition>, locator: "<the place of the recitation>" }
members:
  - node: <key>
    name: { en: <Name>, iast: <Nāma> }
  - entity: person.<an entity of the archive>
    link: son
  - node: <another key>
    name: { en: <Name> }
    link: descendant
review: { status: draft, author: <model or person> }
```

- Members are in the order recited, eldest first, and every member after the first says how it follows the one before it: `son`, `successor` or `descendant`.
  Use `son` only where the text says son; `successor` where it gives the next ruler; `descendant` where it skips generations.
- A member is an `entity` of the archive, or a name-only `node` for a figure the texts only list.
  A node has a key and a name and no page of its own.
- A node key may not be the slug of an existing entity: name the entity instead, so one figure is never both a page and a node.
- Use the same node key for the same figure in every recitation of a house.
  The key is how recitations are aligned; the `name` is what this recitation calls the figure, and may differ between recitations.
- A figure appears once in a lineage.
- A lineage never creates a bond.
  A `son` link between two entities must already be a `child-of` bond in the same telling, or the validator rejects it.
- Texts disagree about a line, and each recitation is recorded as it stands.
  Never correct one recitation to match another, and never fill a gap from a different telling.
  The comparison view aligns the recitations of a house and shows the gaps.

## 20. Original prose only

Every summary, claim, note and article is written in the archive's own words.

- Never copy a translation, in whole or in part, and never paraphrase one sentence by sentence.
- Never quote a translated verse as content; cite the place and state what the text says there.
- A short quotation of a published scholar is marked as a quotation and cited with a page.
- Never invent a source, an identifier, a file name or a locator.
  If the place cannot be found in the edition, the statement is not made.

## 21. Deities

A deity is a `person` entity, like any figure who acts in a story, and carries the tag `deity`.
There is no deity type and no deity kind: kinds are the rings of the Kaalchakra, and a deity is drawn on the ring of persons.
A deity may be either end of a bond: a divine father is a `child-of` bond with `parentage: divine`, an incarnation is `incarnation-of`, a worshipper is `devotee-of`.
A deity's datings are traditional reckoning, grade D, unless a dating is of the worship of the deity and has its own scholarly evidence, which belongs on the tradition or the site.

## 22. Ramayana corpus rules

These rules hold for the Ramayana and, with the corpus name changed, for any story corpus the archive takes on.

- An entity of the corpus carries `corpus: [ramayana]` and an `attested` list (section 16).
- The critical edition of the Valmiki Ramayana (`valmiki-ce`) is read first, and is the default telling.
  A passage that the critical edition places in its apparatus or appendix is cited there, with the appendix locator, and described as outside the constituted text.
- Every other telling is named and shown with its own source.
  An episode that is known from a later telling and absent from the critical edition is attributed to the telling that has it; check before you attribute, and never assume.
- The hard episodes (the killing of Vali, the fire ordeal, the exile of Sita, Shambuka, Shurpanakha) are told as the text tells them, with the readings of the classical commentators and of scholarship beside them, each cited.
  The archive gives no editorial verdict on them.
- The date of the events is the subject of an existing debate page; a corpus entity carries the traditional reckoning as grade D and does not restate that debate.
- A wheel cluster (`content/clusters.yaml`) gathers the members of the corpus that carry only traditional datings into one mark on the Kaalchakra, with a count.
  An entity of the corpus that scholarship dates (a text, a festival, a modern dispute, a retelling) is never clustered and keeps its own mark at its scholarly date.
  An entity in more than one clustered corpus is gathered by the cluster of the corpus it lists first in `corpus`, so list its home corpus first.
  Members keep their pages and their datings.
- New records are `review.status: draft` with the drafting model or person as `author`, and every drafted batch is reviewed by a different model or person before it is merged.
