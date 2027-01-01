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
- `claims` are the most important checkable statements, each graded and sourced.
  A person, place or object has 1 to 4.
  A concept, a text or an event of several scenes may have more, up to 9, when each claim is a separate checkable statement.
  A few records of persons, places and objects already have more than 4; do not add to them.
  For a person, place or object of a story corpus, claims that say how another work tells it, or that attribute to its work a motif absent from the critical text, do not count towards the 1 to 4 and may be added to a record that already has more.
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
  `label` names the route and is how the map announces it; `kind` is `trade` (drawn solid), `pilgrimage` (drawn dotted) or `journey` (drawn dashed; section 25).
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
- Of a bond (section 18) only the `note` and the `marriage` text are translated, by position in the entity's `bonds` list; relation notes are not translated.
- An entity's `names.qualifier`, the note of its `origin` and the note of its `battle` block are translated as `qualifier`, `originNote` and `battleNote`, and the names of its battle's formations as `formations`.
- The labels of houses, tellings and wheel clusters and the context of a lineage are translated too (`docs/i18n.md`, Registry labels and Lineage).
- Of an order of battle (section 28) only the notes are translated, each under its side and its leader.
- Translate faithfully: keep every hedge ("about", "earliest known", "tradition holds"), every number and every named proponent, and add nothing.
- Tradition stays tradition and scholarship stays scholarship in every language.
- An article translation keeps every citation with its locator and every internal link; the validator rejects an added, dropped or changed one.
- Each translation records `basis`, the digest of the English text it was made from; when the English text changes the translation is stale, and it is updated before `basis` is.
- A translation has its own `review` record, `draft` until a reviewer who reads the language signs it off (section 10); a reviewed English record does not vouch for its translations.
- Debates are not translated until the owner approves a process for it (section 12).

## 16. Tellings and attestation

A story such as the Ramayana or the Mahabharata exists in many tellings, and the archive names the telling it reports instead of blending them.
No telling is ever described as a deviation, a corruption or a variant of another: each is shown under its own name with its own source.

- The registry of tellings is `content/tellings.yaml`, one row per telling: `id`, `label`, `family`, `editions` and, where they apply, `text`, `corpus` and `default`.
- `family` is one of `valmiki`, `epic-purana`, `sanskrit-later`, `regional`, `jain`, `buddhist`, `southeast-asian`, `folk`, `critical`, `recension`, `vulgate`, `epic-supplement`, `purana`, `vedic`, `persian`, `modern`.
  A family groups and filters tellings; a telling is never ranked by its family.
- `text` is the text entity the telling is a telling of, where the archive has one.
- `corpus` is the story corpus the telling belongs to, a row of `content/corpora.yaml` (section 23).
  A telling that serves several corpora, such as a Purana or the Vedic texts, has none.
- `editions` lists source ids, and every one must be a registered source: a telling is added only when the edition it is read in is in `content/sources/`.
  Never add a row for a telling whose edition you have not registered, and never invent an edition to register one.
- `default: true` marks the telling a page shows first, not the telling that is right.
  Each corpus has at most one default telling.
  The registry as a whole has exactly one default of its own, which is listed first: the default telling that names no corpus, or, where every default names a corpus, the first of them in file order.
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
`attested` is required for every entity that belongs to a story corpus (sections 22 and 23), and each entry names a registered telling and an existing source.
A figure who appears in one telling only is attested in that telling only, and its page says so.

## 17. Locator schemes

A source may declare the shape of its locators with `locatorScheme`, and then every locator that cites the source must fit it.
The scheme is a mechanical guard against a mistyped or invented verse number; it does not prove the verse says what the citation claims.
A scheme is either a pattern written on the source record, or the id of a named scheme.

### 17.1 Pattern schemes

- A pattern is one or more alternatives separated by `|`, each a dot-separated list of parts.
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

### 17.2 Named schemes

A critical edition with books, star passages and appendices is cited in a form a pattern cannot describe, so it has a named scheme.
The named schemes are `mbh-ce` (the Pune critical edition of the Mahabharata, 18 books), `harivamsha-ce` (the critical edition of the Harivamsha, cited with the prefix `HV`) and `ramayana-ce` (the Baroda critical edition of the Valmiki Ramayana, 7 books).
A `locatorScheme` that is one of these ids is that scheme; any other value is read as a pattern.

The forms below are written with letters, where P is the book (parvan or kanda), A the chapter (adhyaya or sarga), V a verse, N a passage number and L a line.

| Form | Cites |
|------|-------|
| `P.A.V` | one verse |
| `P.A.V-V` | a run of verses, which must run forwards |
| `P.A` or `P.A-A` | a whole chapter, or a run of chapters |
| `P.A.V*N` | star passage N of the apparatus, which the edition prints at verse `P.A.V` |
| `P App.I.N`, `P App.I.N.L`, `P App.I.N.L-L` | passage N of appendix I of book P, with a line or a run of lines; `App.II` likewise. A passage printed in several versions has a letter: `4 App.I.4D` |
| `HV A.V`, `HV A`, `HV A.V*N`, `HV App.I.N.L` | the same forms in the Harivamsha, which has no book number |

- The book number must be one the text has.
- A verse may carry quarter-verse letters, which are accepted and not checked.
- A verse may be numbered 0, since editions number an opening invocation so; a chapter, a passage and a line count from 1.
- A locator may list several references separated by `,` or `;`.

### 17.3 Shapes

A named scheme can be checked a second time against a shape: the number of verses in each chapter of the edition, counted from its electronic text.
A shape is a file `locator-shapes/<id>.json` of a content root, and a source names it with `locatorShape`.

```yaml
id: src.<editor>-<year>-<short-title>
type: primary-text
locatorScheme: mbh-ce
locatorShape: <shape id>
```

```json
{
  "id": "<shape id>",
  "scheme": "mbh-ce",
  "basis": "<the e-text, its version or download date, and how the counts were made>",
  "chapters": { "1.1": 210, "1.2": 243 },
  "stars": { "1": 2300 },
  "appendices": { "1.I.1": 60 }
}
```

- `chapters` maps `<book>.<chapter>` to the number of verses of that chapter, and lists every chapter of the edition, so a chapter that is not a key does not exist.
  For a text without books the book is the scheme's prefix, as in `HV.23`.
- `stars` is optional and maps a book to its highest star passage number.
- `appendices` is optional and maps `<book>.<I or II>.<passage>` to the number of lines of that passage.
  A lettered passage has its letter in the key, as in `4.I.4D`.
- An edition whose e-text has no star passages or appendices lists neither, and a citation of one is then checked by its form and its anchor verse only.
- A star passage belongs to its book, not to one verse.
  Where the edition prints the same star passage at two anchors, the check accepts either anchor; cite the first.
- The file is named after its `id`, and its `scheme` must be the `locatorScheme` of every source that names it.
- A shape belongs to a numbering, not to a source record: the printed edition and its e-text name the same shape, and a shape file never names a source, so renaming a source never edits a shape.
- A `locatorShape` needs a named `locatorScheme`; a pattern has no chapters to count.
- A shape no source names is reported as a warning.
- A shape is a finding aid for the check and is never exported or cited.

With a shape, a locator is rejected when it cites a chapter the edition does not have, a verse past the last verse of its chapter, a star passage past the last of its book, or an appendix passage or line the edition does not have.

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
    parentage: birth        # see 18.2; child-of only
    telling: valmiki-ce
    sources:
      - { id: src.<a registered edition>, locator: "<kanda.sarga.verse>" }
    note: <a qualification the text itself makes>
```

### 18.1 Kinds and fields

The vocabulary is `child-of`, `spouse-of`, `kin-of`, `incarnation-of`, `ally-of`, `devotee-of`, `minister-of`, `servant-of`, `slain-by`, `cursed-by`, `reborn-as`, `pupil-of`, `charioteer-of`, `sworn-friend-of`, `boon-from`, `purohita-of` and `friend-of`.
Each reads as a sentence with the entity that declares it as the subject.

- Author every bond in one direction only.
  There is no `parent-of`: write `child-of` on the child, and the build derives the parent's side.
- `spouse-of`, `ally-of`, `sworn-friend-of` and `friend-of` read the same both ways, so each is authored once, on one of the two records, for every telling.
- `slain-by`, `cursed-by`, `boon-from` and `pupil-of` may be mutual, when the text has two figures kill, curse, bless or teach each other; no other directed bond may be authored in both directions.
- Every bond names its `telling` and cites at least one source with a locator.
- Both ends of a bond are persons.
- Birth-line descent may not loop, within a telling or across them (18.2).

The optional fields each belong to one use:

| Field | On | Meaning |
|-------|----|---------|
| `role` | `child-of`, required | `father` or `mother`: which parent the target is |
| `parentage` | `child-of`, required | how the tie holds (18.2) |
| `patronymic` | `child-of` | `true` when the bond is read from a patronymic form and no passage states the tie outright |
| `relation` | `kin-of`, required | what the target is to this entity (18.5) |
| `portion` | `incarnation-of` | `full` or `partial`, only where the telling says it; leave it out when the telling does not say |
| `event` | `slain-by` | the event entity in which it happens, such as one day of a war |
| `marriage` | `spouse-of` | how the marriage is made, in a few words; translatable |
| `speaker` | any | the person who asserts the bond, when the narrator does not (18.3) |
| `status` | any | how the telling holds the bond, when it is not simply stated (18.4) |
| `note` | any | a qualification the text itself makes; translatable |

A field on the wrong kind of bond is an error.
A note and a marriage text are translatable (section 15); nothing else of a bond is.

Choose between `incarnation-of` and `reborn-as` by what the telling says happens to the earlier being.
Use `incarnation-of` when a deity or being takes form as another while continuing to exist.
Use `reborn-as` when a being dies and is born again as another.
Neither carries kinship across: the later figure does not gain the earlier one's parents.

Use `purohita-of` for the family priest of a king or a house, and `friend-of` for a friendship the text states without an oath; `sworn-friend-of` is for a friendship sworn before witnesses or fire.

Teaching between two persons who each belong to a story corpus is a `pupil-of` bond, authored on the pupil, with its telling and passage.
A `taught` or `student-of` relation between two such persons is an error.
Historical teachers and pupils keep those relations.

### 18.2 Parentage

`parentage` says how a `child-of` bond holds.

| Value | Meaning |
|-------|---------|
| `birth` | begetter and parent in law at once: the ordinary case |
| `legal` | parent in law only, where another begot the child |
| `begetter` | a human begetter who is not the parent in law |
| `divine` | a deity as begetter, or a deity's share in a birth beside the birth parent |
| `adoptive` | a parent by adoption |
| `foster` | a parent who raises the child |
| `ritual` | the parent of whose rite the child is born |
| `boon` | the child is granted to the parent as a boon |
| `emanation` | the child is produced from the parent's own body or mind |
| `unstated` | the text names the parent without saying in what sense, as a patronymic does |

Two lines of parentage run side by side.

- The birth line says whom a child comes from: `birth`, `begetter`, `divine`, `ritual`, `boon`, `emanation` and `unstated`.
  Full and half siblings and loops of descent are reckoned on it.
- The legal line says whose child a person is in law: `birth` and `legal`.
  A house descends on it.
- The household is `birth`, `legal`, `adoptive`, `foster`, `ritual` and `unstated`.
  In-laws and siblings by adoption are derived through it.
  A `begetter` who is not the parent in law, and a `divine`, `boon` or `emanation` parent, are shown and make no household.

The two lines coincide in `birth` and part where a telling says so.
A son born to a wife for her husband by another is `child-of` the husband with `parentage: legal`, and `child-of` the one who begot him with `parentage: begetter` for a human or `divine` for a deity, both in the same telling:

```yaml
bonds:
  - { bond: child-of, target: person.<the husband>, role: father, parentage: legal, telling: <telling id>, sources: [{ id: src.<edition>, locator: "<place>" }] }
  - { bond: child-of, target: person.<the begetter>, role: father, parentage: divine, telling: <telling id>, sources: [{ id: src.<edition>, locator: "<place>" }] }
  - { bond: child-of, target: person.<the mother>, role: mother, parentage: birth, telling: <telling id>, sources: [{ id: src.<edition>, locator: "<place>" }] }
```

The validator counts parents per child, telling and role (father, mother).
It counts only what the narrator simply states: a bond with a `speaker`, a bond whose `status` is not `stated`, and a bond of `parentage: unstated` are never counted.

- A person has at most one `birth` parent of a role.
- Beside a `birth` parent, a `divine`, `boon` or `emanation` parent of the same role is a share in the birth and is allowed.
- Beside a `birth` parent, a `begetter` or `ritual` parent of the same role is a conflict: `birth` already makes that parent the begetter.
- Beside a `birth` parent, a `legal` parent of the same role is a conflict: `birth` already makes that parent the parent in law.
- Without a `birth` parent, a person has at most one parent of a role on the birth line, and at most one `legal` parent of a role.
- `adoptive` and `foster` parents are never counted.
- A person whose `origin` is `joined-halves` (18.6) may have exactly two mothers on the birth line, in the telling the origin names; a third is an error.
  Fathers, the parents in law, and every other telling are counted as for anyone.

A conflict is an error when the two bonds are cited to the same place, and a warning when they are cited to different places.
A text sometimes contradicts itself: one verse makes a figure another's elder brother, a later one his son.
Record both statements in the same telling, each as its own bond with its own locator, and resolve neither.
The same statement twice is the only duplicate: the same target, kind, role or relation, parentage, telling, speaker and status.

### 18.3 What a character says

A bond the narrator states has no `speaker`.
A bond a character asserts names that character in `speaker`, a person id that must exist.
Much of the kinship in an epic is spoken, so use `speaker` wherever the place cited is a speech and the narrator does not say the same in his own voice.

- A spoken bond is that character's statement.
  It enters no derived kinship, no parent count and no loop check, and it is never anybody's reverse authoring.
- It is shown apart from the narrator's kinship, with its speaker, on both persons it joins.
- A spoken `child-of` or `spouse-of` bond is drawn in the family trees and in the small drawing of a person's page, on a line of its own class with a quotation mark, and the teller is named.
  It adds nothing to a drawing where the narrator of the same telling, or of the telling shown first, states a tie between the same two persons.
  It makes nobody a member of a house.
- The narrator and a character may state the same tie; write one bond for each.

### 18.4 Status

`status` says how the telling holds a bond.

| Value | Meaning |
|-------|---------|
| `stated` | the telling says so; this is the default and is never written |
| `contested` | the telling itself gives rival accounts, such as two claimants to one son; record each |
| `denied` | the telling has the tie denied, such as a king who denies his paternity |
| `conditional` | said under a condition the telling leaves open |
| `foretold` | prophesied, and not told as having come about |

- Kinship is derived from `stated` and `contested` bonds only.
- A `contested` bond stays in place and is flagged as contested wherever it shows, and so is a sibling reached through a contested parent.
- A `denied`, `conditional` or `foretold` bond is shown apart, with its status and its speaker if it has one, and nothing is derived from it and no tree draws it.
- Two `contested` fathers of one child are not a parent-count conflict.

### 18.5 Stated kinship: `kin-of`

`kin-of` records kinship that a text states outright and the parent links cannot produce, because a parent in between is unnamed.
It carries a required `relation`: `maternal-uncle`, `paternal-uncle`, `maternal-aunt`, `paternal-aunt`, `grandparent`, `grandchild`, `nephew-niece`, `cousin`, `parent-in-law`, `child-in-law`, `sibling-in-law`, `sibling` or `twin`.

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
- `relation: twin` is for twins.
  The parent links cannot say that two siblings are twins, so a `twin` bond is never redundant, and it may stand beside the parents of both.
- Where `child-of` and `spouse-of` bonds of the same telling already give the kinship, the validator warns that the `kin-of` bond is redundant; record the parents instead.

### 18.6 Origin

A person who comes into the world other than by an ordinary birth says so with `origin`:

```yaml
origin:
  mode: fire-altar          # womb, pot, reeds, fire-altar, joined-halves, earth or other
  telling: <telling id>
  sources:
    - { id: src.<a registered edition>, locator: "<place>" }
  note: <what the telling says of the birth, in a sentence>
```

- `mode` is `womb` (the ordinary case, rarely written), `pot`, `reeds`, `fire-altar`, `joined-halves`, `earth` or `other`.
- `earth` is a figure who comes from the earth, not from a womb, such as a child found in a furrow.
  Use `other` with a `note` for a birth the list does not name.
- An origin names its telling and cites at least one source with a locator, like a bond.
- An entity has one origin, and only a person has one.
- `joined-halves` is the account of a child born as two halves to two mothers; it is what allows exactly two mothers on the birth line, in the origin's own telling only; a third is an error (18.2).
- The note is translatable.

### 18.7 What the build derives

Never author what the build derives.
From the stated and contested bonds of one telling's narrator it derives, per telling:

| Group | Holds |
|-------|-------|
| `parents`, `children` | each `child-of` bond from both ends, with its parentage |
| `spouses` | each `spouse-of` bond from both ends, with its marriage text |
| `siblings` | full, half, plain, legal and adoptive siblings, as below |
| `coSpouses` | the other spouses of a spouse: co-wife, co-husband, or co-spouse where the bonds do not say |
| `inLaws` | parents-in-law and children-in-law, through the household parents of a spouse |
| `siblingsInLaw` | the siblings of a spouse and the spouses of a sibling |
| `cousins` | the children of a parent's sibling, on the birth line or the legal line |
| `ties` | every other bond, seen from either end |
| `asserted` | bonds a character asserts (18.3) |
| `qualified` | bonds the telling denies, states under a condition or only foretells (18.4) |

Siblings are reckoned through the parents a person comes from.
For each role that is the `birth` parent if there is one; otherwise whoever is on the birth line; a parent of `parentage: unstated` stands in only where the telling names no other.

- Full siblings have a father and a mother there, and both are the same.
- Half-siblings share one, and the telling gives each a different parent of the other role.
- Siblings, with no further word, share one, and the telling is silent on the other parent of either.
- Siblings through the legal father share only a father in law (shown as "sibling through the legal father", never as "sibling in law", which reads as a brother- or sister-in-law).
- Siblings by adoption or fostering share only a household parent.
- A half-sibling or sibling who also has the same father in law, where he is not the shared begetter, is marked so.

A deity beside a `birth` father is a share in the birth and derives nothing: two figures with birth fathers of their own are not siblings through a deity both are also ascribed to.
Where a deity is the only begetter named, his children are siblings through him.

The build also derives the way from a person up to the root of their house.
It follows the bonds of the telling upwards through the father in law, else the father on the birth line, else the mother likewise, until it reaches a member of a recitation (section 19), and then follows each recitation that names that member to its root.
There is one path per recitation, and where the line runs through a father in law the begetter is shown alongside.

The site words a bond as "As told in <telling> <locator>".

## 19. Lineages and name-only nodes

A lineage is one passage's account of a house, in one telling, at one cited place.
It lives at `content/lineages/<slug>.yaml` with id `lineage.<slug>`.
A lineage is a recitation, which is the default, or a catalogue.

### 19.1 Recitations

A recitation is a line of descent or succession as one passage recites it.

```yaml
id: lineage.<house>-<telling>-<occasion>
house: house.<the house>
telling: <telling id>
context: <who recites the line, to whom, on what occasion>
source: { id: src.<a registered edition>, locator: "<the place of the recitation>" }
members:
  - node: <key>
    name: { en: <Name>, iast: <Nāma> }
  - entity: person.<an entity of the archive>
    link: child
    mother: { entity: person.<her entity> }
  - entity: person.<a second child of the same parent>
    link: child
    parent: person.<the entity above>
    begetter: { name: { en: <Name of a seer> } }
    locator: "<where this member is named>"
  - node: <another key>
    name: { en: <Name> }
    link: descendant
    alignKey: <the entity id or node key another recitation uses for this figure>
review: { status: draft, author: <model or person> }
```

- `house` is a row of `content/houses.yaml`, written `house.<slug>` (section 23).
  An entity id, such as a polity, is still accepted for records written before houses had a registry.
- Members are in the order recited, eldest first, and every member after the first says how it follows: `child`, `successor` or `descendant`.
  Use `child` only where the text says child; `successor` where it gives the next ruler; `descendant` where it skips generations.
  `son` is an older synonym of `child` and is still accepted; both are checked the same way.
- A member follows the member listed before it, unless it names another with `parent`: the entity id or node key of an earlier member.
  This is how a recitation branches, as when several children each follow one parent.
- A member is an `entity` of the archive, or a name-only `node` for a figure the texts only list.
  A node has a key and a name and no page of its own.
  Give its name as `{ en, iast, native }`: a Hindi page shows `native`, in its Hindi spelling (`docs/i18n.md`, Rules), and the same holds for a mother or begetter given by name.
- A node key may not be the slug of an existing entity: name the entity instead, so one figure is never both a page and a node.
- Use the same node key for the same figure in every recitation of a house.
  Where one recitation names an entity and another only a name, give the name-only member `alignKey: <the entity id>`.
  Where two recitations spell a name differently, give one node an `alignKey` equal to the other's node key.
  An entity member's `alignKey`, if it has one, is a node key, and it must be the same in every recitation of the house.
  Across the recitations of a house an entity has one alignment key, and one alignment key stands for one entity, so each figure is one row of the comparison.
  No two members of a lineage share an alignment key: a member's `alignKey`, or its own key where it has none.
- `mother` names the mother the passage gives for the member, and `begetter` the begetter it gives when he is not the member that is followed.
  Each is `{ entity: person.<id> }`, `{ node: <key of a member of this lineage> }` or `{ name: { en: <Name> } }`.
  An `entity` given here must exist and be a person, on a node member as on an entity member.
- `locator` says where in the lineage's source the member is named, when that is not the lineage's own locator; it is checked against the source's scheme.
- A figure appears once in a lineage.
- A lineage never creates a bond.
  A `child` or `son` link between two entities must already be a `child-of` bond in the same telling.
  On an entity member, a `mother` given as an entity must already be a `child-of` bond with `role: mother` in that telling.
  On an entity member, a `begetter` given as an entity must already be a `child-of` bond of `parentage: begetter` or `divine` in that telling.
  Only a bond the narrator states or the telling contests counts.
- Texts disagree about a line, and each recitation is recorded as it stands.
  Never correct one recitation to match another, and never fill a gap from a different telling.
  The comparison view aligns the recitations of a house and shows the gaps.

### 19.2 Catalogues

A catalogue is a list of names a passage gives together, such as the many sons of one father.

```yaml
id: lineage.<house>-<what is listed>
kind: catalogue
house: house.<the house>
telling: <telling id>
context: <what the passage lists, and who speaks it>
source: { id: src.<a registered edition>, locator: "<the place of the list>" }
sharedBonds:
  - { bond: child-of, target: person.<the father>, role: father, parentage: birth }
members:
  - entity: person.<a listed figure who has a page>
  - node: <key>
    name: { en: <Name> }
review: { status: draft, author: <model or person> }
```

- `kind: catalogue` marks the file; a recitation needs no `kind`.
- The members of a catalogue stand side by side: they carry no `link`, no `parent` and no `begetter`.
- `sharedBonds` are the bonds every member has.
  Each is a bond without a telling, speaker, event or status; the telling is the catalogue's, and the sources are the catalogue's own source unless the bond names others.
  `sharedBonds` belong to a catalogue only.
- A name-only member receives the shared bonds, so a listed child is a child of the parent and a sibling of the others without a file of its own.
- An entity member carries its own bonds, and they must agree: for each shared bond it has a bond of the same kind to the same target in the catalogue's telling, stated by the narrator, with the same role, parentage, relation and portion.
  A missing or differing bond is an error.
- A catalogue has no order of descent, so it is no column of the comparison view and no path of ancestry runs through it.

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
A deity may be either end of a bond: a divine father is a `child-of` bond with `parentage: divine`, an incarnation is `incarnation-of`, a worshipper is `devotee-of`, the giver of a boon is the target of `boon-from`.
A deity's datings are traditional reckoning, grade D, unless a dating is of the worship of the deity and has its own scholarly evidence, which belongs on the tradition or the site.

## 22. Ramayana corpus rules

These rules hold for the Ramayana and, with the corpus name changed, for any story corpus the archive takes on.
The registries a corpus uses (corpora, houses, dating profiles) are in sections 23 and 24.

- An entity of the corpus carries `corpus: [ramayana]` and an `attested` list (section 16); the corpus is a row of `content/corpora.yaml` (section 23).
- The critical edition of the Valmiki Ramayana (`valmiki-ce`) is read first, and is the default telling.
  A passage that the critical edition places in its apparatus or appendix is cited there, with the appendix locator, and described as outside the constituted text.
- Every other telling is named and shown with its own source.
  An episode that is known from a later telling and absent from the critical edition is attributed to the telling that has it; check before you attribute, and never assume.
- The hard episodes (the killing of Vali, the fire ordeal, the exile of Sita, Shambuka, Shurpanakha) are told as the text tells them, with the readings of the classical commentators and of scholarship beside them, each cited.
  The archive gives no editorial verdict on them.
- The date of the events is the subject of an existing debate page; a corpus entity carries the traditional reckoning as grade D and does not restate that debate.
- A wheel cluster (`content/clusters.yaml`) gathers the members of the corpus that carry only traditional datings into one mark on the Kaalchakra, with a count.
  A row is `id`, `label`, `summary`, `hub`, `corpus`, `kind` and, optionally, `rule: traditional-only`, which is the only rule and the default.
  An entity of the corpus that scholarship dates (a text, a festival, a modern dispute, a retelling) is never clustered and keeps its own mark at its scholarly date.
  An entity in more than one clustered corpus is gathered by the cluster of the corpus it lists first in `corpus`, so list its home corpus first.
  Members keep their pages and their datings.
  The Map draws a member's routes and extents only while that member is selected, at its own datings, as the Ramayana hub's link to the exile route does.
- New records are `review.status: draft` with the drafting model or person as `author`, and every drafted batch is reviewed by a different model or person before it is merged.

## 23. Story corpora, houses and sequence

A story corpus is the body of tellings of one story.

- The registry of corpora is `content/corpora.yaml`, one row per corpus: `id` and `label`.
  It holds `ramayana` and `mahabharata`.
- An entity belongs to a corpus with `corpus: [<corpus id>]`, and every id must be a row of the registry.
  A figure of two stories lists both, its home corpus first.
- An entity with a `corpus` must carry `attested` (section 16).
- A telling, a house, a dating profile and a cluster each name a corpus, and that corpus must be registered too.

A house is a line of descent a corpus tells of.

- The registry of houses is `content/houses.yaml`, one row per house: `id` (written `house.<slug>`), `label`, `corpus` and, optionally, `polity`, `polityNote` and `root`.
- A house is not a polity entity.
  Where a historical polity bears the same name, the house may point at it with `polity`, an existing polity entity, and say in `polityNote` how the two stand to each other.
  `polityNote` needs `polity`.
  The polity's record is never rewritten as the story's house.
- A lineage names its house (section 19).
- `root` names the person a younger house begins with when the recitations of an older line run on through it, such as the Kuru house of Hastinapura from Shantanu within the Lunar line.
  It must be an existing person entity of the house's corpus, and a person is the root of one house at most.

```yaml
- id: house.<slug>
  label: <the name of the house>
  corpus: <corpus id>
  polity: polity.<a historical polity of the same name>
  polityNote: <how the house of the story and the polity of history stand to each other>
  root: person.<the person the house begins with>
```

The epic hubs group their characters by house, and each named house has a tree (`src/lib/epics/houses.ts`).

- A person a recitation names is of that recitation's house; a person several houses' recitations name is of the first house by id.
- Everyone else is of their household father's house (birth, legal, adoptive, foster, ritual or unstated parentage), or failing a household father with a house, their household mother's.
  Within a telling, a birth or legal father comes before an adoptive, foster, ritual or unstated one, so a child a king fosters stays of their birth father's house.
  A divine, boon, emanation or begetter parent makes nobody a member of a house.
  On one epic's hub, a bond stated only in a telling the registry gives another epic's corpus groups nobody into a house or a family; the trees still draw it.
- What a character says makes nobody a member of a house (18.3), but a house's tree also draws the parents, spouses and children a character gives a member, and the combined tree everyone of the corpus to whom a character gives such kin.
- A house's recitations are shown on the hub of the house's corpus only, even when they name a figure another epic shares.
- A rooted house holds its root and every person whose house the rule above traces to the root, even a person the recitation of an older house names.
  Persons above the root stay where the recitations put them, and the rooted house's own recitations still name members of it.
- Where one root descends from another, the trace stops at the first root it meets, so the nearer root's house holds the persons below it.
- A rooted house with members has a tree even before a recitation of its own is entered.

An entity may say where it stands in its story's own order with `sequence`:

```yaml
sequence: { corpus: <corpus id>, book: 2, order: 14, epicYear: -13 }
```

- `corpus` must be one of the entity's `corpus` values.
- `book` is the number of the book it belongs to, and `order` its place among that book's entries.
- `epicYear` is optional and counts years as the narrative itself does, from the event its dating profile is anchored on.
- This is the story's own reckoning and never a date: it places nothing on the Kaalchakra.

## 24. Dating profiles

A dating profile gives the entities of a corpus their traditional datings from one place, so the reckonings, their sources and their wording cannot drift from one entity to the next.
The registry is `content/dating-profiles.yaml`.

```yaml
- id: <profile id>
  label: <what the profile dates>
  corpus: <corpus id>
  anchor: <the event the reckonings date and the phases count from>
  reckonings:
    - id: <reckoning id>
      method: traditional-puranic      # a traditional method only
      year: "3000 BCE"                 # the year this reckoning gives the anchor event
      label: <the reckoning, as a dating label>
      sources:
        - src.<a registered source>
      note: <how the reckoning arrives at the year>
  phases:
    - id: <phase id>
      label: <the phase>
      from: -13                        # whole years relative to the anchor, negative before it
      to: -1
      precision: year                  # optional, year by default
      circa: false                     # optional, false by default
    - id: <the anchor phase>
      label: <the anchor event>
      from: 0
      to: 0
      anchor: true
```

- A profile has at least one reckoning and one phase, and ids are unique within each list.
- One phase at most is the anchor, and it runs from 0 to 0.
- An entity takes its traditional datings from a profile by writing one line among its `datings`:

```yaml
datings:
  - { profile: <profile id>, phase: <phase id> }
```

- The loader replaces the line with one dating per reckoning, in the profile's order.
  Each is grade D, with the reckoning's method, sources and note, and a range of the reckoning's year plus the phase's `from` and `to`.
  The label is the reckoning's label for the anchor phase, and "<phase label> (<reckoning label>)" for any other.
- An entity writes one profile line at most, and may carry scholarly datings beside it.
- The loader records the profile and phase in `datingProfile`.
  That field is never authored: a file that writes it is rejected.
- The profile's corpus must be one of the entity's `corpus` values.
- An entity of a corpus that has a profile may not carry a traditional dating written by hand: it writes the profile line instead.
  An entity whose traditional datings differ from what its recorded profile and phase give is rejected.
- A profile's reckonings must agree with the published debate on the same date, and are changed in both places or not at all.

`content/dating-profiles.yaml` holds the profile `mbh-war`, for the Mahabharata corpus, with three reckonings of the war and phases counted from it.

## 25. Battle days and journeys

An event that is one day of a battle may carry a `battle` block:

```yaml
battle:
  day: 1
  commanders:
    - { side: <side slug>, person: person.<the commander> }
  formations:
    - side: <side slug>
      name: <the formation's name as the telling gives it>
      concept: concept.<the entity that describes the formation>
      sources:
        - { id: src.<a registered edition>, locator: "<place>" }
  note: <a sentence on the day>
```

- Only an event carries `battle`.
- A commander is an existing person, listed once per side.
- A `side` is the slug of a side in the war's order of battle, when the war has one (section 28).
- A formation cites at least one source with a locator, and its optional `concept` is an existing entity.
- The note is translatable.
- A death on that day is a `slain-by` bond with `event` naming the day (section 18.1).

A route (section 6) may have `kind: journey`: a route a narrative gives one of its figures, such as an exile, a campaign or a last journey.
A journey is traditional geography, so it is graded D.
The Map view draws trade routes solid, pilgrimage routes dotted and journeys dashed.

## 26. Namesakes, shared names and qualifiers

Search pins an entity first when a query is exactly its English name, its IAST name or one of its `names.alternates`.
Two entities that hold the same such name cannot both be pinned.

- The names are compared as search compares them: case, Latin diacritics and punctuation are folded, hyphens and slashes separate words, and a leading "The" is dropped.
- The same name on two entities is an error when either belongs to a story corpus, and a warning otherwise.
- A name an entity bears and deliberately shares with others, such as an epithet several figures carry, goes in `names.shared`.
  A shared name never pins one entity above another, so it may repeat across entities.
  The entity's page lists it, and a search for exactly that name puts everyone who bears it before partial matches, after the entity the name means alone.
  It may not also be the entity's own English name, IAST name or an alternate.
- `names.qualifier` is a few words, 3 to 80 characters, that tell an entity from others of the same name, such as "son of X and Y".
  It shows on the entity's page, in search results, on the cards of an epic hub and under the name in its trees.
  A tree's box holds about 45 characters of it, so put what tells the entity apart first.
  There it also stands in for the parenthesis of a title such as "<Name> (son of X)".
  It is translatable.

```yaml
names:
  en: <Name>
  alternates:
    - <a name that means this entity alone>
  shared:
    - <an epithet several figures carry>
  qualifier: <son of X and Y>
```

## 27. Kinship on the machine surfaces

- The open data export `archive.json` is schema version 8.
  It carries each entity's `bonds`, `origin`, `corpus`, `attested`, `sequence`, `battle` and `datingProfile` as authored, with a profile line already expanded into datings, and the lists `tellings`, `lineages`, `clusters`, `corpora`, `houses`, `datingProfiles` and `ordersOfBattle`.
  It carries nothing derived, and no locator shape.
  Translations, a bond's notes included, are in `translations/<language>/<type>.json` beside it.
- The Markdown rendition of a person's page has a Family section: an Origin line, the derived groups, the other bonds, then "Said by a character" for asserted bonds and "Denied, conditional or foretold" for qualified ones.
- The MCP tool and A2A skill `get_family` return the same groups, with `asserted` and `qualified` apart from the family, a `contested` flag on a contested tie, and the `origin`.
  With a `telling` they also return `ancestry`: the paths up to the root of each recited line.
- `get_lineage` takes a lineage id, a house id or the entity id of an older house, and returns every recitation and catalogue of the house, with the alignment of its recitations.

## 28. The order of battle

`content/mahabharata/order-of-battle.yaml` holds one row per war: its sides, how many akshauhinis each has, who commands, who comes with troops, and who joins neither side.

```yaml
- war: event.<the war, which its days are part-of>
  unit:
    telling: mbh-ce
    note: <what the telling counts as one akshauhini>
    sources: [{ id: src.<a registered edition>, locator: "<place>" }]
  sides:
    - side: <side slug>
      name: { en: <Name>, iast: <IAST>, native: <Devanagari> }
      strength:
        - { telling: mbh-ce, akshauhinis: 7, sources: [...], note: <optional> }
      leaders:
        - person: person.<a person with a record>
          realm: { en: <Realm>, iast: <IAST>, native: <Devanagari> }
          telling: mbh-ce
          sources: [...]                                  # where the telling puts the leader on this side
          akshauhinis: { count: 1, sources: [...] }       # where it counts the troops
          command: { of: division, sources: [...] }       # host or division
          note: <a qualification the text itself makes>
        - name: { en: <Name>, iast: <IAST>, native: <Devanagari> }
          telling: mbh-ce
          sources: [...]
  apart:
    - { person: person.<someone who joins neither side>, telling: mbh-ce, sources: [...], note: <optional> }
```

- Every statement names its telling and cites at least one source with a locator.
  A leader's row needs at least one of `sources`, `akshauhinis` and `command`.
- A leader is a `person` with a record or, without one, a `name`; never both.
  A name-only leader has no page.
  When a record is entered, replace `name` with `person`: `content:validate` warns when a name-only leader's name is now a person's.
- What a telling says of one leader on one side goes in one row.
  A second telling's statement is a row of its own.
- `strength` is the telling's own total, at most one per telling.
  Never add the parts up: where they do not come to the total, say so in the note.
- Leave `akshauhinis` out where the telling describes a host without counting it.
- `realm` is a name only.
  It never links to a historical polity of the same name.
- The `side` slugs are the ones the `battle` blocks of the war's days use, and a day that names any other side is rejected.
- Notes are translatable, in a file of the war's own (`docs/i18n.md`, Order of battle).
  A `native` name is shown there in place of the English one, so it has the Hindi spelling (`docs/i18n.md`, Rules).
