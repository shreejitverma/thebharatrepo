# Ramayana ledger: method

The ledger is the completeness list of the Ramayana desk (phase 3 of [`design.md`](design.md)).
It names every being, place, object and episode of the Valmiki critical text, with the place it first appears and every kinship statement the text makes, so the house pull requests of phase 4 can be checked against it.
It is a working document for editors, not content: nothing under `docs/` is built into the site, and no page, export or search index reads these files.

## Files

| File | What it holds |
|------|---------------|
| [`ledger.csv`](ledger.csv) | One row per named figure, place, object or episode (1,547 rows). |
| [`kinship.csv`](kinship.csv) | One row per kinship or bond statement (1,032 statements: the 1,023 of version 3 and 9 added by content wave 3). |
| [`ledger-stats.md`](ledger-stats.md) | Counts by kind, tier and kanda; every merge, removal, contradiction and identity decision of the reviews. |
| [`print-checks.md`](print-checks.md) | The 100 readings checked against the printed Baroda edition, with the verdict and the page of each. |

The files are version 3 of the ledger: version 2 (the swept ledger after the four independent reviews, described in `ledger-stats.md`) with the print corrections applied.
The content waves that author entities from the ledger then set `status` to `exists` and correct statements in place, each correction with a note naming its wave in the row's `notes` (for example `wave 2 fix:`), so the counts in `ledger-stats.md` are those of version 2.
A row whose figure, place or episode a wave records under another id takes that id, which may be a lineage (`lineage.<slug>`) for a recited genealogy or a house (`house.<slug>`); a row a wave leaves without a record keeps its proposed id and gets a `wave N:` note saying why.
The desk's `check-ledger-ids.mjs`, kept with the desk's other tools outside this repository (see [Reproducing the checks](#reproducing-the-checks)), checks that every id that is not a `node:` resolves to a record and that `status` agrees.

### `ledger.csv` columns

- `row`: a stable number, kept from the first sweep so reviews can cite it; merged and removed rows leave gaps, and added rows are numbered from 1567.
- `name_en`, `name_iast`: the archive's English spelling and the IAST form as the critical text has it.
- `kind` (`being`, `place`, `object`, `event`) and `subkind` (for example `rakshasa`, `river`, `weapon`, `episode`).
- `first_locator`: the first occurrence in the critical text, as kanda.sarga.verse; an episode has a sarga range such as `2.16-19`.
- `epithets_iast`: patronymics and epithets the text uses for the figure.
- `kinship`: the count of the figure's statements in `kinship.csv` and their ids.
- `tellings`: `valmiki-ce`, and `valmiki-ce;valmiki-uttara` for the Uttara Kanda.
- `tier`: 1 for the principals, 2 for every other named figure or place with a role, 3 for names that only appear in a list.
- `entity_or_node`: the existing or proposed archive id, or `node:<slug>` for a name-only lineage node.
- `status`: `exists` when the archive already has the entity, otherwise `new` (896 rows `exists` and 651 `new` on 2026-12-23, after the Mahabharata records were matched by identity; a shared name alone is not a match).
  Rows share an id where one record covers more than one figure or place (Madhu and Kaitabha) or where one figure has two rows (Namuci the asura, rows 736 and 1412), and a telling's single row for a pair with two records takes the first (Nara, with Narayana's id in the note).
- `notes`, `kandas`, `aliases_of`: the reviewers' notes and flags, the kandas the row occurs in, and the sweep rows merged into it.
- `print_reading`: where the printed edition corrects the electronic text at a verse the row cites or names, the printed reading and the electronic one.

### `kinship.csv` columns

`stmt`, `subject_row`, `subject`, `bond`, `role`, `parentage`, `target_row`, `target`, `locator`, `speaker`, `verdict`, `notes`, `print_reading`.
`bond`, `role` and `parentage` use the vocabulary of STYLE.md section 18; `locator` is the verse that states the bond.

## Telling sweeps

After the critical text, phase 3 swept the passages of the vulgate the critical edition excised and six retellings, with the same method: every named figure, place, object and episode, every kinship statement, each mapped to the ledger row of the same figure where there is one, and every locator checked mechanically against an index of an e-text whose numbering was compared with the registered edition's scan.
Each telling has two files and a method note under [`tellings/`](tellings/): `<telling>.csv` (columns `row, name_en, name_telling, kind, subkind, first_locator, ledger_row, entity_or_node, tier, status, notes`) and `<telling>-kinship.csv` (columns `stmt, subject_row, subject, bond, role, parentage, target_row, target, locator, speaker, ce_stmt, relation_to_ce, notes`).
The vulgate's two files add a trailing `etext_locator` column, which its method note describes.
Where `ledger_row` is set, `entity_or_node` is that row's id as the ledger stands after wave 3 and the Mahabharata records of 2026-12-23, so several rows of a telling can share an id where the ledger folds their episodes into one archive event; the Paumacariya's method note gives the matched rows that keep an id of their own.
`status` is `exists` when the archive has the id (`content/entities`, `content/houses.yaml` or `content/lineages`), otherwise `new`.
`relation_to_ce` says whether the critical text states the same, something different, or nothing on the point; a telling is never a deviation from Valmiki, and Jain, Buddhist and Southeast Asian tellings are their own traditions.
Every sweep was reviewed by an agent that had not built it, and each method note ends with that review.

| Telling | Edition | Rows | Mapped to the ledger | Statements | Same | Differs | Not in the critical text |
|---|---|---|---|---|---|---|---|
| [`valmiki-vulgate`](tellings/valmiki-vulgate.md), the vulgate-only passages | Nirnaya Sagar, 1930 | 394 | 257 | 132 | 78 | 7 | 47 |
| [`mbh-ramopakhyana`](tellings/mbh-ramopakhyana.md), Mahabharata 3.257-276 | Poona critical edition | 232 | 194 | 130 | 83 | 12 | 35 |
| [`raghuvamsha`](tellings/raghuvamsha.md), Kalidasa | Johnstone, 1902 | 340 | 224 | 219 | 114 | 19 | 86 |
| [`adhyatma`](tellings/adhyatma.md) | Baij Nath, 1913 | 603 | 503 | 472 | 365 | 11 | 96 |
| [`bhavabhuti-uttararamacarita`](tellings/bhavabhuti-uttararamacarita.md) | Belvalkar, 1915 | 138 | 110 | 56 | 31 | 1 | 24 |
| [`dasaratha-jataka`](tellings/dasaratha-jataka.md), Jataka 461 | Fausboll, vol. 4 | 30 | 17 | 18 | 6 | 3 | 9 |
| [`paumacariya`](tellings/paumacariya.md), Vimalasuri, uddesas 1-59 | Jacobi, Part I | 751 | 137 | 451 | 38 | 40 | 373 |

The vulgate's locators are at sarga level, because its verse numbers drift from the e-texts' by one in places; six unnumbered interpolated sargas are cited to the sarga before them.
The Raghuvamsha's verse numbers are those of the standard Sanskrit text, since Johnstone's translation prints none.
[`tellings/sources.md`](tellings/sources.md) records what was searched for the seven later tellings it covers (the Adhyatma, Bhavabhuti, the Paumacariya, Ravishena's Padmapurana, Tulsidas, Krittivasa and the Reamker), and what the unswept ones need; the search for the vulgate, the Ramopakhyana, the Raghuvamsha and the Dasaratha Jataka is in their own method notes.
The e-texts, indexes and tools stay in the desk's working directory, outside this repository, for their licences.

## Text basis

The ledger is read from the critical edition of the Valmiki Ramayana (Baroda: Oriental Institute, 1960-1975), registered as `src.bhatt-1960-valmiki-ramayana` and, for the Uttara Kanda, `src.shah-1975-uttarakanda`.
Every locator is a place in that edition, and any citation built from the ledger names those records.

The sweep and the checks used the GRETIL electronic text of the Baroda critical text, keyed by Muneo Tokunaga and revised by John Smith, as a finding aid.
GRETIL distributes it under the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 licence.
It is never cited, and neither it nor any index built from it is committed to this repository or shipped on the site.
The archive writes original prose about the text and quotes no verse from the electronic text (STYLE.md section 20).

## How the ledger was built

1. The sweep: one Sanskritist agent per kanda range read every sarga of the critical text in order, verse by verse, and recorded each name, its first occurrence, its epithets and every kinship statement it read, with the verse.
   The summary sargas 1.1 to 1.4 were recorded, but a figure's first narrative appearance was preferred.
   A consolidation pass merged the kanda files, kept homonyms apart and gave each row a tier and an archive id.
2. The independent review: four reviewers, none of whom had built the ledger, each took a range (Bala and Ayodhya; Aranya and Kishkindha; Sundara and Yuddha 6.1-6.58; Yuddha 6.59-6.116 and Uttara).
   They reopened every kinship statement and every first occurrence in their range at the cited verse, and recorded each correction with a verdict and a reason.
   A rerunnable script applied the reviews; every decision that was not a mechanical application of a review line is recorded in it, and in `ledger-stats.md`.
3. The print checks: the 100 readings that the reviews said needed the printed edition were read on scans of the seven printed volumes.
   54 were corrected and 46 confirmed; `print-checks.md` gives the page of each.
   A second script applied them to give version 3.

### Speakers

A statement made by a character is not the narrator's statement.
`speaker` names the character who makes it (627 of the 1,032 statements), and is empty when the narrator states it.
Qualifiers, such as a statement quoted inside another character's narration or made in a simile, are recorded in `notes` as `speaker note:`.

### Verdicts

Each statement carries the verdict of its review after any correction was applied:

| verdict | meaning |
|---------|---------|
| `correct` | read in the verse and confirmed |
| `speaker-asserted` | confirmed, and stated by a character, who is named in `speaker` |
| `parentage` | the bond is right and the type of parentage was corrected |
| `wrong-locator` | the bond is right and the locator was moved to the verse that states it |
| `tighten-locator` | correct, with the locator narrowed to one verse of the cited range |
| `wrong-bond` | the type of bond was corrected |
| `missing` | a statement the sweep had not recorded, added by a review |
| `ambiguous` | the verse supports two readings, or the bond is an inference; kept and marked |

Statements a review found not stated in the text were removed, and are listed in `ledger-stats.md`.
Flags in the row notes mark a `contradiction` (the text gives incompatible facts, and both are kept with their own locators), a `text-inconsistency` (a figure dies and reappears) and an open `review:` question.

### Where the print governs

The printed edition governs wherever it differs from the electronic text.
Version 3 applies the 11 corrections the print checks make to ledger cells (for example row 893, Sharari, not Sharira, at 4.40.3), and records the corrected readings in `print_reading` wherever a row or statement cites the verse as its locator or names it in its notes: 68 rows and 38 statements carry one.
Those cells hold 51 of the 56 corrected readings (50 of the 54 corrected items).
The other four (1.54.4, 6.78.23, 7.9.34 and 7.26.40) are at verses no row or statement cites or names, and are recorded only in `print-checks.md`.
The electronic text is not changed, so a mechanical check against it still sees the old reading at those verses: after the corrections, rows 893 (śarāri, 4.40.3) and 974 (sārvabhauma, 4.42.34) no longer match their verse by name, and that is expected.

## Reproducing the checks

The tools and the corpus live in the desk's working directory, outside this repository, because the electronic text's licence does not allow it to ship with the site.
To reproduce the checks:

1. Download the TEI file of the Ramayana from GRETIL (the entry "Valmiki (trad.): Ramayana (input by Muneo Tokunaga), 1st revised version by John Smith") and, optionally, John Smith's current per-kanda files from his Ramayana page at indology.info for cross-checking.
2. Build an index from kanda.sarga.verse to the verse text in IAST.
   The desk's `build-index.mjs` (Node, no dependencies) does this, and a self-test asserts ten facts read in the text (for example that Shabari is named at 3.69.19), with deliberate negative cases.
3. Check every locator: each `first_locator` of `ledger.csv` and each `locator` of `kinship.csv` must exist in the index, with any quarter-verse letters checked against the verse's lines.
   The desk's `check-locators.mjs` does this and reports, for information, whether the name occurs in the cited verse (exactly, as a declension stem, or not at all, which usually means an epithet or a pronoun).
   It exits non-zero on a missing or malformed locator.
   Star passages and Appendix I passages are not in the electronic text and need a check against the printed edition.
4. Version 3, checked on 2026-12-15: all 1,547 first locators and all 1,023 statement locators exist in the index.
5. Check the ids: every `entity_or_node` of `ledger.csv` that is not a `node:` must resolve to a record (`content/entities/<type>/<slug>.yaml`, a lineage under `content/lineages/`, or a house in `content/houses.yaml`), and `status` should agree with whether it does.
   The desk's `check-ledger-ids.mjs` does this against an archive checkout given with `--repo`; it exits non-zero when an id does not resolve, and reports rows whose `status` disagrees.
   Like the other tools it is not committed to this repository; it lives in the desk's working directory.

The ledger is rebuilt from its inputs by two scripts: one applies the review files to the swept ledger (version 2), and the other applies the print corrections (version 3).
Each fails loudly when a correction does not match the value it replaces, and rerunning either gives the same output.
