# Dasaratha Jataka: telling sweep (phase 3)

The Buddhist telling of the Rama story in the Jataka, number 461, swept for the Ramayana desk's completeness work (phase 3 of [`../design.md`](../design.md)).
It is the telling `dasaratha-jataka` of `content/tellings.yaml`, presented as a story of the Buddhist tradition in its own right: a Jataka, a tale of a former birth of the Buddha, with its story of the present, its verses and the commentary that tells the story around them.
It is compared with the Valmiki critical text only to record where the two state the same thing, different things, or where the critical text is silent.
These files are working documents for editors and are not built into the site.

## Files

| File | What it holds |
|------|---------------|
| [`dasaratha-jataka.csv`](dasaratha-jataka.csv) | One row per named being, place, object and episode (30 rows), in narrative order. |
| [`dasaratha-jataka-kinship.csv`](dasaratha-jataka-kinship.csv) | One row per kinship or bond statement (18 statements; DJ018 was added in review). |

Columns are those of [`mbh-ramopakhyana.md`](mbh-ramopakhyana.md); `ledger_row` and `ce_stmt` point into [`../ledger.csv`](../ledger.csv) and [`../kinship.csv`](../kinship.csv).

## Edition

V. Fausbøll, The Jātaka, Together with Its Commentary, Volume IV (London: Trübner, 1887), registered as `src.fausboll-1887-jataka-volume-4`; the story is on pages 123 to 130.
The source record had no `locatorScheme`; this branch gives it `volume.page` in a commit of its own (`npm run content:validate` passes), so every locator here is a page of Fausbøll's volume IV, written `4.124`.
Pages, not verse numbers, are used because the e-text numbers the verses differently from Fausbøll (below).
The telling's second registered edition, W. H. D. Rouse's translation (`src.rouse-1901-jataka-volume-4`), was not used for locators.

## E-text basis and licence

The Vipassana Research Institute's Chattha Sangayana text in romanised XML, file `s0513a4.att.xml` (the Jataka commentary with its verses), from the institute's public repository VipassanaTech/tipitaka-xml, which serves tipitaka.org; retrieved 2026-12-15.
Its licence, from the repository's README, is free non-commercial use with attribution to the Vipassana Research Institute.
So the e-text and the index built from it stay in the desk's working directory, outside this repository, and nothing here quotes the Pali.
The file marks the page breaks of four editions; the `P` markers give the Pali Text Society pagination, which for the Jataka is Fausbøll's (the marker before the story's first full page reads 4.0124).
The text itself is the Burmese Sixth Council recension, not Fausbøll's: its wording differs in places (at 4.124 Fausbøll has dhūmakāle where the e-text has maraṇakāle; at 4.130 Fausbøll's Sucandaka palace is candaka in the e-text), and it writes out the stock formulas that Fausbøll abbreviates (S. J. v. for the Teacher at Jetavana, A. B. for "once, at Baranasi").
The desk tool `jataka461.mjs` builds an index from the story's heading to its closing line, one entry per Fausbøll page (4.123 to 4.130), and checks locators and names against it.

## Numbering verification

The comparison asks whether each `P` marker of the e-text falls where Fausbøll's page actually turns.
The eight pages of the story were read on the archive.org scan of the printed volume (item `in.ernet.dli.2015.283278`, leaves n134 to n141, printed pages read from the page heads), and six places elsewhere in the volume on the scan's OCR text.

| Place | Scan | Fausbøll's page begins with | E-text's P marker | Result |
|---|---|---|---|---|
| 4.123 | n134 | the end of Ja 460, then the story's heading in the lower half | the last marker before the heading is 4.0123 | agrees |
| 4.124 | n135 | the second half of pacchāsamaṇaṃ | after pacchāsamaṇaṃ | agrees |
| 4.125 | n136 | vassāni pavattissati | after dvādasa vassāni | agrees within one word |
| 4.126 | n137 | sahasā, pitā vo mato | after sahasā | agrees within one word |
| 4.127 | n138 | the verse Daharā ca hi vuddhā | after Daharā | agrees within one word |
| 4.128 | n139 | eva suvaṇṇarūpaka | between neva and suvaṇṇarūpaka | agrees |
| 4.129 | n140 | manañ cā 'ti idaṃ ubhayam | after manañcā ti | agrees within one word |
| 4.130 | n141 | the second half of aññamaññaṃ | inside aññamaññaṃ | agrees |
| 4.2 | OCR | ekasmiṃ padese nipajjitvā | after ekasmiṃ | agrees within one word |
| 4.100 | OCR | rañño anumodanaṃ | after rañño | agrees within one word |
| 4.250 | OCR | Tattha bahu tādiso | after Tattha | agrees within one word |
| 4.300 | OCR | Tattha kharājinā | after Tattha | agrees within one word |
| 4.450 | OCR | Tatoparā rañño | inside Tato parā | agrees within one word |
| 4.490 | OCR | adāsi. Ath' eko rājā | after adāsi | agrees within one word |

All fourteen agree; where a marker differs it is by at most one word at the page turn, and no row or statement cites a name that stands on a page-turn word.
So the e-text's `P` pages are taken as Fausbøll's pages, and no mapping was needed.
The verse numbers do not agree: the e-text numbers the story's verses 84 to 96, Fausbøll prints 81 to 93 (and 1 to 13 within the story, with the first verse in two halves, 1a and 1b), so verse numbers are not used as locators.
Scan files, URLs, times and hashes are kept with the desk's corpus (`corpus/dasaratha-jataka/SOURCE.md`).

## How the sweep was done

1. The eight pages of the story were read on the scan of Fausbøll's edition and, beside them, in the e-text index page by page: the story of the present, the story of the past, the thirteen verses, the commentary on them and the closing identification of the births.
2. Rows were written for every named being, place and object and for each episode.
   `first_locator` is the first page of the edition that names the figure; `name_telling` is the Pali form as Fausbøll prints it.
   Where Fausbøll abbreviates a name on its first page (Jetavana, Baranasi), the row cites that page and the note says so.
3. Each row was matched to the critical-text ledger by role.
   Rama, Lakkhana, Sita, Bharata and Dasaratha are the same figures under the telling's own account; the unnamed second queen who asks the kingdom for her son is matched to Kaikeyi by that role; the unnamed first queen, mother of Rama, Lakkhana and Sita alike, is not matched to Kausalya.
   Baranasi is not matched to Ayodhya, nor the Himalaya hermitage to the Dandaka forest: the telling places the story there.
4. Kinship statements were recorded with the page that states them.
   The commentary's narrator has an empty `speaker`; the identification of the births is the Teacher's own statement and names him as speaker, recorded as `reborn-as`, since each figure of the past is said to have been born again as a figure of the Buddha's time.
   Ties the parent links already give (Rama, Lakkhana and Sita as siblings, Bharata as their brother) are not recorded separately.
5. `ce_stmt` and `relation_to_ce` were filled by the same rule as for the Ramopakhyana (desk tool `telling_csv.py`).

## Counts

| Kind | Rows | Tier 1 | Tier 2 | Tier 3 | Matched to a ledger row | Archive entity exists |
|---|---|---|---|---|---|---|
| being | 14 | 6 | 7 | 1 | 6 | 7 |
| place | 5 | 1 | 1 | 3 | 1 | 3 |
| object | 1 | 1 | 0 | 0 | 1 | 1 |
| event | 10 | 7 | 3 | 0 | 7 | 7 |
| total | 30 | 15 | 11 | 4 | 15 | 18 |

18 statements: 8 child-of, 3 spouse-of, 6 reborn-as and 1 boon-from; 6 are the Teacher's.
Against the critical text: 6 `same`, 3 `differs`, 9 `absent-in-ce`.
The three that differ are the telling's account of the family: Rama and Lakkhana born of the same mother (DJ003, DJ005), and Sita born a daughter of Dasaratha, sister of the two (DJ006), who becomes Rama's chief queen at the end (DJ011, the same as the critical text's marriage).
Absent from the critical text are the first queen's marriage and motherhood of Sita, the second queen's boon (kinship.csv records no boon-from), and the six identifications of the births.

## Check results

Run on 2026-12-15 with `node tools/jataka461.mjs check` (desk tool; name column `name_telling`):

- `dasaratha-jataka.csv`: 30 of 30 locators are pages of the story, 0 missing or malformed (exit 0).
  Of the 20 named rows, 19 names are found on their page of the e-text; the Sucandaka palace is not, because the e-text reads candaka there, and its note says so.
- `dasaratha-jataka-kinship.csv`: 18 of 18 locators (17 at the sweep) are pages of the story, and a name of the subject, target or speaker is found on each page (exit 0).
- Because the e-text is another recension, each row's name was also read on the scan of Fausbøll's page it cites.

## What was left out, and why

- Unnamed figures: the grieving landowner of the story of the present, the sixteen thousand women, the ministers, the astrologers and the Buddha's attendant monk.
  The two queens are recorded although unnamed, because the telling's kinship runs through them.
- Rahula, who is present only in the name "Rahula's mother".
- The Buddha's assembly (buddhaparisā) of the identification, a group.
- Rouse's translation, which is not needed to read the Pali and has its own pagination; a later pass may add its pages beside Fausbøll's.

## Review

An independent review (2026-12-15) read every statement and every row on its page of the e-text and, for 4.124, 4.125 and 4.130, on the scan of Fausbøll's page, and compared each `ce_stmt` with `kinship.csv`.

Statements: all 17 of the sweep are correct (17 correct; 0 wrong-bond, wrong-target, wrong-locator, not-stated or speaker-asserted).
`relation_to_ce` and `ce_stmt`: all 17 agree with the rule and with `kinship.csv`.
DJ003 and DJ005 are `differs` only because the first queen is not identified with Kausalya; that refusal is argued in the method and kept.
Omission: the king's offer of a boon to the second queen (4.124), the hinge of the story, was not recorded; added as DJ018.

Rows: all 30 were read (15 tier 1, 11 tier 2, 4 tier 3), with their ledger mappings.
No locator, tier or mapping was wrong.
One note was: row 11 cited devī as the second queen's name on 4.124, but on that page devī is Sita's title (Sītā devī), and the queen is first called devī on 4.125; the note is corrected and the checker's match on 4.124 should be read as a false hit.

Numbering verification: three comparisons were reopened on the page images: n135 (p. 124 opens with the second half of pacchāsamaṇaṃ, and reads dhūmakāle where the e-text has maraṇakāle), n136 (p. 125 opens with vassāni pavattissati) and n141 (p. 130 opens with the second half of aññamaññaṃ, prints Sucandakapāsāda, the verse numbered 13 and 93, and the identification of the births). All three agree as recorded.

Mechanical check, rerun with `node tools/jataka461.mjs check`: rows 30 of 30 on the story's pages, the one name not found being Sucandaka as before; statements 18 of 18, a name found on each page; both exit 0.
