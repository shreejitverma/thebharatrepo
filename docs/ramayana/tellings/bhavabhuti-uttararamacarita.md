# Uttararamacarita of Bhavabhuti: telling ledger, method

The telling `bhavabhuti-uttararamacarita` (content/tellings.yaml) swept for phase 3 of [`../design.md`](../design.md), as the critical text was swept for [`../ledger.md`](../ledger.md).
Like the ledger, these files are working documents for editors and are not built into the site.

| File | Holds |
|------|-------|
| [`bhavabhuti-uttararamacarita.csv`](bhavabhuti-uttararamacarita.csv) | 138 rows: every named being, place and object of the play, and its 14 episodes |
| [`bhavabhuti-uttararamacarita-kinship.csv`](bhavabhuti-uttararamacarita-kinship.csv) | 56 kinship and bond statements |

## Edition

The registered edition is `src.belvalkar-1915-ramas-later-history`: Belvalkar's English translation, Harvard Oriental Series 21 (1915), of his own constituted text of the play.
Every locator is a place in that edition.
Belvalkar numbers the stanzas afresh in each act and, after the canon of citation printed in his introduction, cites prose by the number of the stanza before it.
The files follow him without his line numbers:

- `act.stanza`, for example `1.4`, is a stanza;
- `act.stanzap`, for example `1.4p`, is the prose after that stanza and before the next; `3.0p` is prose before an act's first stanza;
- `act.from-to`, for example `1.13-37`, is a run of stanzas (episodes).

The source record has no `locatorScheme`, and none was added: the `p` form is not a pattern scheme, and no record cites the source yet.

## E-text and licence

The mechanical check runs against the Sanskrit Wikisource text of the play (seven act pages, revisions of 2016 and 2018), fetched on 2026-12-15 and indexed by act and stanza.
Wikisource offers it under CC BY-SA 4.0; it names no source edition, and its commentator's closing stanza and page references show it was typed from a printed edition with a Sanskrit commentary.
It is a finding aid only: neither it nor its index is in this repository, and no verse or translation is quoted here (STYLE.md section 20).
Its provenance, hashes and the comparison table are recorded in the desk's `corpus/bhavabhuti-uttararamacarita/SOURCE.md`, and the tool is `tools/uttararamacarita.mjs`.

## Numbering

The two numberings were compared act by act, every stanza of the e-text read beside Belvalkar's stanza of the same number on the scan of HOS 21 (archive.org `ramaslaterhistor00bhav`).
Acts 1, 2, 4 and 6 agree.
Three acts differ by one from a known point, and the tool maps Belvalkar's numbers to the e-text's before it checks:

- act 3: Belvalkar's 15, the elephant stanza repeated from behind the curtain, has no number in the e-text, so his 16-49 are its 15-48;
- act 5: Belvalkar's 27, Sumantra's blessing by the Boar, has no number in the e-text, so his 28-36 are its 27-35;
- act 7: the e-text's 14, the Ganga's reply, is prose in Belvalkar after his 13, so his 14-20 are its 15-21.

The e-text also prints Belvalkar's 1.33, 3.20, 3.29 and 4.17 without a number, and misprints two numbers (3.34 as 38, 4.5 as 6); the index reads the misprints as their neighbours require, and a locator of an unnumbered stanza resolves to the prose segment that holds it.

| Place (Belvalkar) | Scan leaf | e-text | Result |
|---|---|---|---|
| 1.4 | n108 | 1.4 | agrees |
| 1.9 | n109 | 1.9 | agrees |
| 1.23p | n114 | 1.23p | agrees |
| 1.30p | n116 | 1.30p | number agrees; readings differ (see below) |
| 1.33 | n117 | unnumbered | agrees once the unnumbered stanza is counted |
| 1.50p | n121 | 1.50p | agrees |
| 2.15 | n129 | 2.15 | agrees |
| 2.28p | n132 | 2.28p | number agrees; reading differs |
| 3.6 | n135 | 3.6 | agrees |
| 3.15, 3.15p | n139 | prose before 3.15 | Belvalkar's 15 unnumbered in the e-text |
| 3.46 | n149 | 3.45 | Belvalkar = e-text + 1 |
| 3.49 | n151 | 3.48 | Belvalkar = e-text + 1 |
| 4.1p | n152 | 4.1p | number agrees; reading differs |
| 4.9 | n155 | 4.9 | agrees |
| 5.27-28 | n170 | prose before 5.27; 5.27 | Belvalkar 28 = e-text 27 |
| 6.15p | n179 | prose before 6.16 | agrees |
| 7.14 | n190 | 7.15 | Belvalkar = e-text - 1 |
| 7.20 | n194 | 7.21 | Belvalkar = e-text - 1 |

Where Belvalkar's readings differ from the e-text's, the files give Belvalkar's and note the e-text's: Lomapada (romapāda), Chitrakunja (kuñjavat), Rishyamuka (absent from the e-text), Kraunchavata (krauñca), Bhandayana (daṇḍāyana), and the speaker of 1.4 (the stage-manager in Belvalkar, the actor in the e-text).
The e-text names the painter of the gallery Arjuna; Belvalkar's text leaves him unnamed, so he has no row.

## How the sweep was done

The play was read act by act in the e-text (IAST), prose and stanzas in order, and every name, place, object and kinship statement was noted with its place.
Each place was then found in Belvalkar's translation, its number fixed by the mapping above, and the name read there; where Belvalkar names a figure differently, his reading was kept.
Rows link to [`../ledger.csv`](../ledger.csv) where the same figure, place, object or episode is in the critical text (110 of 138 rows), with the reason in the notes where the identification rests on a role or an epithet (the Nishada chief as Guha, the middle mother as Kaikeyi, the headless Danu as Kabandha, the Shabara ascetic Shramana as Shabari).
Statements link to [`../kinship.csv`](../kinship.csv) by `ce_stmt`; `relation_to_ce` records only whether the two texts state the same thing.
A play has no narrator: every statement is a character's, and `speaker` names the character who makes it (Sutradhara for the stage-manager), except two announced from behind the curtain, which have no speaker.

## Counts

| Kind | Tier 1 | Tier 2 | Tier 3 | Total |
|---|---|---|---|---|
| being | 16 | 31 | 41 | 88 |
| place | 6 | 11 | 13 | 30 |
| object | 2 | 3 | 1 | 6 |
| event | 8 | 6 | 0 | 14 |
| total | 32 | 51 | 55 | 138 |

110 rows name an archive entity that exists, and 28 propose one.

Statements: 30 `child-of`, 6 `spouse-of`, 6 `friend-of`, 5 `pupil-of`, 5 `slain-by`, 3 `kin-of`, 1 `charioteer-of`.
Against the critical text: 31 `same`, 1 `differs`, 24 `absent-in-ce`.
The one difference is Shanta given to Lomapada as an adopted child (the critical text makes her his own daughter).
Janaka named Sita's father without saying how, Sugriva called Rama's friend, and the patronymics of Valmiki and Parashurama state what the critical text states, so they are `same`.
Most of the statements absent from the critical text belong to this telling's own story: the Earth as Sita's mother, Valmiki as foster father and teacher of the twins, Urmila as Chandraketu's mother, Sumantra as Chandraketu's charioteer, and the friendships of Janaka, Kausalya, Vasanti and Trijata.

## Check results

`node tools/uttararamacarita.mjs check`, run on 2026-12-15:

- rows: 138 locators, 138 exist, 0 missing; of the 124 rows that are not episodes, the name occurs in the cited place for 109, and the 15 others are named there by a derivative or inside a compound (paulastya, prācetasa, jāmadagnya, maitrāvaruṇi, kuśalavau, mahārājarāma, Ikshvaku with a joiner in the e-text), by an epithet (Sita as Janaki, Parashurama as Bhargava, Manu as Vaivasvata split across a line), by the e-text's spelling (romapāda, ṛṣyaśrṛṅga), or by Belvalkar's reading where the e-text differs (Chitrakunja, Rishyamuka, Bhandayana); each is noted in its row;
- statements: 56 locators, 56 exist, 0 missing; 10 name neither figure in the e-text's words at that place (a patronymic, a figure named by a relation such as "your father", or, for U0013 and U0015, prose that the e-text index files with the next stanza), each explained in its notes.

The same locators were checked a second time against Belvalkar's translation (its OCR, `tools/telling-aids/belcheck.py`): every row was found at its place; the 22 rows and 9 statements whose English name did not match there were read on the scan and are named by an epithet or a gloss (the Sun, the Fire, the son of the Wind, the Nether regions, the king of the Nishadas).

## Left out

- The frame of the prologue: the festival of Kalapriyanatha and the poet's own name and family, which are not figures of the story and are absent from the e-text.
- Unnamed figures: the chamberlain of act 1, the female warder, the brahmin whose son died, the Vidyadhara couple of act 6, the man from Chandraketu's army, the krauncha birds and the hunter.
- Names used only in similes or as abstractions (Indra's bow, the dawn, Narayana in a simile of act 6, the god of love), and the weapons named only by their deity in act 6 (the fire, water and wind weapons).
- Kin the parent links already give: the twins' grandfather Janaka and uncle Lakshmana named by Valmiki at 7.19p, and Shanta as Sita's sister-in-law (1.10p).
- Chandraketu's three other fathers (5.25), Rama, Bharata and Shatrughna, whom the text does not name there.

## Review

An independent review (2026-12-15) read every statement at its place in the e-text, compared each with kinship.csv and the critical text, checked the ledger link, identity and first place of every row (all 32 tier 1, 51 tier 2 and 55 tier 3 rows: each name was searched in the e-text and in Belvalkar's translation for an earlier occurrence), and reran both checks.
The counts above are the corrected ones.

Statements (56 read):

| Verdict | Count | Statements |
|---|---|---|
| correct | 45 | |
| wrong relation_to_ce | 5 | U0006, U0026 (Janaka as father, manner unstated), U0009 (Sugriva as friend), U0016, U0038 (patronymics): the critical text states the same, so `same`, not `differs` |
| wrong-locator | 4 | U0012-U0015: the fostering and teaching are in the prose before stanza 2.4, so 2.3p |
| wrong speaker | 2 | U0049, U0050: both goddesses speak |

Rows:

| Error | Count | Rows |
|---|---|---|
| missing ledger link | 3 | 20 Mitra (1239), 82 the Ramayana poem (1525), 124 Mathura (1491) |
| wrong ledger link | 1 | 96 the river goddess Tamasa was linked to the river's row |
| wrong first_locator | 1 | 33 Ayodhya: 1.2p, not 1.19 |
| status `new` with an existing record | 17 | from the ledger's stale statuses |

The check results printed in the note before review (129 rows and 7 statements) did not match the tool; they are restated above from a rerun.
A limit of the tool: for a stanza spread over several lines, the e-text index sometimes files the end of the preceding prose under the stanza, so a `p` locator can resolve to less than Belvalkar prints there.
Numbering comparisons reopened on the scan and the translation's OCR: 3.46 (leaf n149, e-text 3.45), 5.27-28 (leaf n170, the Boar blessing unnumbered in the e-text, Belvalkar 28 = e-text 27) and 7.14 (leaf n190, e-text 7.15); all three agree with the mapping.
