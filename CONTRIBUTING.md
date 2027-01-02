# Contribute to The Bharat Repo

A content contribution adds a dated, sourced record to the archive.
Read the [editorial standard](docs/editorial/STYLE.md) before preparing your entry.
To translate an existing record into Hindi instead, follow [Translating content](docs/i18n.md#3-translating-content): `npm run i18n:scaffold -- hi <id>` writes the file to fill in, and `npm run content:validate` checks it.

## 1. Fork and set up the repository

Fork [The Bharat Repo](https://github.com/shreejitverma/thebharatrepo) on GitHub.
Clone your fork and create a branch for one contribution.

```sh
git clone https://github.com/YOUR-USERNAME/thebharatrepo.git
cd thebharatrepo
git switch -c content/add-sanchi-world-heritage-inscription
npm ci
```

## 2. Scaffold the files

Create an entity using its type and a lowercase, hyphen-separated slug.
The worked example records the inscription of the Buddhist Monuments at Sanchi on the World Heritage List in 1989.

```sh
npm run content:new -- event sanchi-world-heritage-inscription
```

This creates `content/entities/event/sanchi-world-heritage-inscription.yaml` with ID `event.sanchi-world-heritage-inscription`.
The starting date, dating method, precision, grade, and kind are examples to replace or confirm.
Fill the TODO fields and cite real sources before checking the entry.

Search `content/sources/` for the work you used.
If it already has an ID, cite it directly.
The example uses [World Heritage Committee Decision 13 COM XV.A](https://whc.unesco.org/en/decisions/3636/), which has a separate record from the existing Sanchi property listing.

```sh
npm run content:new-source -- unesco-1989-sanchi-inscription
```

## 3. Research, cite, and grade the evidence

Open the source and check that it supports each claim and dating.
Record a DOI, ISBN, OCLC number, or stable URL, and copy the edition title as it appears in the registry or on the publisher's page.
Use a locator such as a page, section, or decision number when you can check it.

Replace the example source scaffold with the following record.

```yaml
id: src.unesco-1989-sanchi-inscription
type: government-record
title: UNESCO World Heritage Centre - Decision - 13 COM XV.A
publisher: UNESCO World Heritage Centre
year: 1989
url: https://whc.unesco.org/en/decisions/3636/
```

Replace the entity scaffold with the following record.

```yaml
id: event.sanchi-world-heritage-inscription
type: event
kind: event
names:
  en: World Heritage inscription of the Buddhist Monuments at Sanchi
summary: UNESCO's World Heritage Committee inscribed the Buddhist Monuments at Sanchi on the World Heritage List in 1989.
datings:
  - method: documentary
    range:
      earliest: "1989"
      latest: "1989"
      precision: year
      circa: false
    grade: A
    sources:
      - id: src.unesco-1989-sanchi-inscription
        locator: Decision 13 COM XV.A
claims:
  - text: The World Heritage Committee inscribed the Buddhist Monuments at Sanchi at its 13th session.
    grade: A
    sources:
      - id: src.unesco-1989-sanchi-inscription
        locator: Decision 13 COM XV.A
relations:
  - kind: related-to
    target: site.sanchi-stupa
review:
  status: draft
```

The committee decision directly attests the inscription and the session year, which supports the documentary method and grade A.
Use quoted years such as `"250 BCE"` for earlier entities.
For estimated dates, use `circa: true` and the range the evidence supports.
For an article, use inline citations such as `[@src.unesco-1989-sanchi-inscription, Decision 13 COM XV.A]`.

## 4. Validate and verify the evidence

Run the scoped check with all the files you changed.
It validates the selected files against the archive and verifies their identifiers and cited sources online.
With `--write-cache`, successful checks update `content/verification.json` for the offline build.

```sh
npm run content:check -- \
  content/entities/event/sanchi-world-heritage-inscription.yaml \
  content/sources/unesco-1989-sanchi-inscription.yaml \
  --write-cache
npm run content:validate
```

If the command reports an unknown source, check that the citation matches a source file's `id`.
If an identifier resolves to a different title, find the identifier for the edition you actually used.
If it resolves to one volume of a multi-volume work, name that volume in the title ("The Ain-i Akbari, Volume 1"), or, when your citations reach several volumes, use an identifier for the whole work, such as an Open Library edition record of the set.
An unnumbered title never matches a single-volume record.
If a registry is unavailable, retry when it is reachable or use a verifiable source that supports the same claim.

## 5. Open a pull request

Commit your entity, its new source files, and any verification cache changes produced by the check.
Push the branch to your fork and open a pull request against the upstream repository using the template.
List the main claims and datings, link the evidence with locators, and explain the grades.
Include the check results and identify any genuine uncertainty an editor should assess.

Keep `review.status: draft` for new submissions.
After human sign-off, the editor sets `reviewed` and records their name in `reviewer` and the review date in `lastReviewed` using `YYYY-MM-DD`.
Editors may set `published` once the approved version is released.
Run `npm run content:review-queue` to see entries still awaiting human review.

For a substantive change to a published claim, include an entry in [the corrections log](content/corrections.yaml) with the target, date, text before and after, reason, and sources.
If you are reporting an issue without submitting a change, choose the relevant [issue form](https://github.com/shreejitverma/thebharatrepo/issues/new/choose).

Contributions to the archive are published under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The repository's code is under the [MIT License](LICENSE).

## 6. Kinship, tellings and lineages

Epic and Puranic figures are related differently in different tellings, so kinship is authored per telling and cited to the verse.
The rules are in the editorial standard: tellings and attestation (section 16), locator schemes (17), bonds (18), lineages (19), original prose (20), deities (21), the corpus rules (22), corpora and houses (23), dating profiles (24), battle days and journeys (25) and namesakes (26).
The design behind them is in [`docs/ramayana/design.md`](docs/ramayana/design.md) and [`docs/mahabharata/design.md`](docs/mahabharata/design.md).
There is one model for both epics and the Puranic lines.

Work in this order, because each step is checked against the one before it.

1. Register the edition you read as a source (section 2 above), and verify it.
   If its locators have a fixed shape, declare it with `locatorScheme`: a pattern, or a named scheme (`mbh-ce`, `harivamsha-ce`, `ramayana-ce`) for a critical edition.
   Where the verse counts of the edition have been counted from its e-text, name the shape file with `locatorShape`; the printed edition and its e-text name the same shape.
2. Add the telling to `content/tellings.yaml` if it is not there, naming that source under `editions`.
   Never add a telling whose edition is not registered.
   Give the telling its `corpus`, a row of `content/corpora.yaml`, and mark one telling of the corpus `default: true`.
3. Write the entity as usual.
   A deity is `type: person` with the tag `deity`.
   For a member of a story corpus add `corpus` and `attested`:

   ```yaml
   corpus:
     - ramayana
   attested:
     - { telling: valmiki-ce, source: src.<edition>, locator: "<kanda.sarga.verse>" }
   ```

4. Add `bonds` on one record of each pair, in one direction only.
   Write `child-of` on the child; never write the parent's side.
   Write `spouse-of`, `ally-of`, `sworn-friend-of` and `friend-of` once, on either record.
   Where a parent in law and a begetter differ, write two `child-of` bonds: `parentage: legal` for the parent in law, and `begetter` or `divine` for the one who begot the child.
   Where the place cited is a character's speech and the narrator does not say the same, name the character in `speaker`.
   Where the telling contests, denies, conditions or only foretells the tie, say so with `status`.
   Teaching between two figures of a corpus is a `pupil-of` bond, never a `taught` or `student-of` relation.
   A birth outside a womb goes in the entity's `origin`.
   Give each bond its `telling` and at least one source with a locator, read from the edition itself.
   Where the text names a kinship that the recorded parents cannot produce (an uncle whose sister is unnamed), use `kin-of` with its `relation`, on the junior side.
   Where the text contradicts itself, author both statements, each with its own locator.
5. Add a lineage under `content/lineages/` for a line a text recites, one file per recitation.
   Name its house, a row of `content/houses.yaml`, as `house.<slug>`.
   Use an `entity` member for a figure that has a page and a name-only `node` for one the text only lists, with the same node key in every recitation of the house.
   Where another recitation names the figure as an entity, give the node `alignKey: <the entity id>`; where it spells a node's name differently, `alignKey: <that node key>` (STYLE.md section 19).
   Give a member `parent` where it does not follow the member before it, and `mother` or `begetter` where the passage names one.
   For a list of names a passage gives together, write a catalogue (`kind: catalogue`) with the `sharedBonds` its members have.
6. Validate:

   ```sh
   npm run content:validate
   ```

   The validator names the record and the rule for each problem.
   The common ones are a locator that does not fit the source's scheme, a bond authored on both records, a second birth father or mother in one telling, a `related-to` relation left on a bonded pair, a lineage `child` or `son` link with no matching `child-of` bond in that telling, a node key that is the slug of an existing entity, an unregistered corpus or house, a traditional dating written by hand where the corpus has a dating profile, and a name that two entities both pin.
7. To translate a bond note or marriage text, a qualifier, the note of an origin or a battle, or the names of a battle's formations, run `npm run i18n:scaffold -- <locale> <entity id>`; the scaffold lists one entry per bond.
   Lineages, orders of battle and the labels of houses, tellings and clusters have translation files of their own ([`docs/i18n.md`](docs/i18n.md#3-translating-content)).

An entity of a corpus that has a dating profile takes its traditional datings from it: write `- { profile: <id>, phase: <id> }` among its `datings`, and never the datings themselves (section 24).

A staging batch may carry the same records.
`npm run content:merge` copies `lineages/<slug>.yaml` and `locator-shapes/<id>.json` like entities, and refuses a file that already exists.
It appends the rows of a batch's `corpora.yaml`, `tellings.yaml`, `houses.yaml`, `dating-profiles.yaml`, `clusters.yaml` and `mahabharata/order-of-battle.yaml` to the published files, and those of its translated labels (`i18n/<locale>/houses.yaml`, `tellings.yaml`, `clusters.yaml`) to theirs, keeping their comments; a row whose id, or war, is already published fails validation before anything is written.

Write every summary, claim and note in your own words.
Never copy or closely paraphrase a translation, and never state a verse number you have not read in the cited edition.
Where tellings disagree, author each under its own telling and leave both in place.
