# Telling sweep: valmiki-vulgate

This is the phase 3 sweep of the vulgate telling of the Valmiki Ramayana: the passages of the vulgate that the critical text does not have.
It follows the method of the critical-text ledger ([`../ledger.md`](../ledger.md)) and records what those passages add or name.
Like the ledger, it is a working document for editors and is not built into the site.

## Files

| File | What it holds |
|------|---------------|
| [`valmiki-vulgate.csv`](valmiki-vulgate.csv) | One row per named being, place, object or episode in the vulgate-only passages (394 rows). |
| [`valmiki-vulgate-kinship.csv`](valmiki-vulgate-kinship.csv) | One row per kinship or bond statement those passages make (132 statements). |

Both files have the columns the phase 3 brief sets, and one more at the end, `etext_locator`, explained under "Locators".

## Edition

The telling is read in the edition registered as `src.pansikar-1930-ramayana-of-valmiki`: The Ramayana of Valmiki, with the Tilaka of Rama, edited by Wasudev Laxman Shastri Pansikar, fourth revised edition, Nirnaya Sagar Press, Bombay, 1930.
The scan used is archive.org `dli.ernet.536324`, one volume of 1,170 leaves with all seven kandas and a subject index (vishayasuci) on leaves 1164 to 1166.
Design decision 10 explains why this edition stands for the vulgate: no record of the Gita Press Gorakhpur edition could be verified when the sweep was made.
The Gita Press edition was registered later (`src.gitapress-2006-srimad-valmiki-ramayana`, 2026-12-17) as a second edition of the telling; the rows and statements of this sweep stay cited to the Nirnaya Sagar Press edition.

## E-text basis and licences

No electronic text of the 1930 edition exists.
Two vulgate e-texts share its sarga numbering (77, 119, 75, 67, 68, 131 and 111 sargas), and each follows its verse division in some kandas only, so the index is built from both:

- Kandas 1 to 5: DharmicData's Valmiki Ramayana (the valmikiramayan.net text as kept on Sanskrit Wikisource, with a few sargas from the IITK text), licensed under the Open Database License; the Wikisource text is under Creative Commons Attribution-ShareAlike.
  Its Yuddha Kanda does not follow the edition's 131 sargas and is not used.
- Kandas 6 and 7: the IIT Kanpur Gita Supersite text (now Heritage IITKanpur), taken from the Valmiki Ramayan Dataset (MIT licence); Heritage IITKanpur's licence claims no rights in the source text of ancient works.

The files, their URLs, retrieval times, hashes, licence texts and encoding notes are recorded in the desk's `corpus/valmiki-vulgate/SOURCE.md`.
Neither e-text, nor any index or alignment built from them, enters this repository.
The archive writes original prose about the text and quotes no verse.

## Numbering verification

The e-text was compared with page images of the scan at 15 leaves, and with the edition's subject index, which gives a kanda and sarga for each episode.

| Leaf (printed page) | Place in the edition | E-text | Result |
|---|---|---|---|
| 46 (14) | 1.2.31-40 | DharmicData | agrees verse by verse, including the three-line 38; the IITK text is half a verse out from 31 to 37 |
| 60 (28) | 1.10.15-33, sarga ends at 33 | DharmicData | agrees (33 verses); the IITK text has 31 |
| 200 (168) | 2.19.28-40 and 2.20.1-4 | DharmicData | agrees |
| 335 (303) | 2.95.11-19, sarga ends at 19 | DharmicData | agrees (19 verses); an unnumbered interpolated sarga follows (see "Left out") |
| 336 (304) | interpolated sarga after 2.95, verses 19-57 | none | not in either e-text |
| 341 (309) | 2.99.11-34 | DharmicData | agrees (checked at 27) |
| 350 (318) | 2.102.16-39 | DharmicData | agrees (checked at 16-18, 29, 37-39) |
| 500 (468) | 4.1.129-130, sarga ends at 130, and 4.2.1-18 | DharmicData | agrees |
| 650 (618) | 5.15.44-54, sarga ends at 54, and 5.16.1-3 | DharmicData | sarga and count agree; at 53 the e-text has another verse, at 54 it agrees |
| 800 (768) | 6.30.23-35, sarga ends at 35, and 6.31.1-13 | IITK | agrees; DharmicData's 6.31 is another sarga; at 6.31.10-11 the e-text carries the scan's 11a as a third line of 10 (review) |
| 950 (918) | 6.107.2-8, the Aditya Hridaya, with the hymn's name at 4 | IITK | agrees |
| 1040 | 7.23.51-53, sarga ends at 53 | IITK | sarga agrees; the e-text has 54 verses |
| 1044 (1012) | third and fourth interpolated sargas after 7.23 | none | not in the e-text |
| 1050 (1018) | 7.25.26-52, sarga ends at 52 | IITK | sarga and count agree; from 41 to 49 the e-text is half a verse out (its 45 is the scan's 45b-46a), at 50-52 it agrees again (review) |
| 1100 (1058) | 7.57.7-21, sarga ends at 21, and 7.58.1-6 | IITK | sarga agrees; the e-text joins the closing verses into 20 |

The subject index was checked at 57 entries across all seven kandas (for example Ahalya 1.48, Dasharatha's death 2.63-64, Ayomukhi 3.69, Kandu 4.48, Jambumali 5.44, Lanka struck down 5.3, Anaranya 7.19, the sword given at Kailasa 7.16, the coronation of Kusha and Lava 7.107).
In every entry the e-text's sarga holds the episode the index names, except Indra's crow at 2.95, which is in the interpolated sarga printed after 2.95 and absent from the e-text.

Result: the sarga numbering of the e-text agrees with the edition at every place checked; its verse numbering agrees at most places but not all (5.15.53, 7.23 and 7.57 differ by one).
The verse differences are local (a verse split or joined differently), not a systematic offset that a mapping could correct.

## Locators

Because the sarga numbering is verified and the verse numbering only mostly, every `first_locator` and statement `locator` is written at the level the edition's scheme allows and the check supports: `kanda.sarga`, or `kanda.sarga-sarga` for an episode over two sargas.
The e-text's own verse is kept in the extra column `etext_locator` (kanda.sarga.verse, a verse range, or a range across sargas), so a reader can find the verse at once and check it against the scan.
An editor citing a verse of the edition must read the verse number on the scan; at the places checked it is the e-text's number or one away from it.

The edition also prints unnumbered interpolated sargas, marked as found in some manuscripts: one after 2.95 and five after 7.23.
The scheme `kanda.sarga.verse|kanda.sarga` cannot express a place in an unnumbered sarga.
Rows and statements read in them carry as `first_locator` or `locator` the preceding numbered sarga (2.95 or 7.23), an empty `etext_locator` (neither e-text has them), and in `notes` the sarga's place (for example "after 7.23, interpolated sarga 2 of 5") and the scan leaf; an editor citing them must cite the leaf and page, not 7.23 alone.

## How the sweep was done

1. Index: `tools/vulgate.mjs build` (desk) converts the two e-texts from Devanagari to IAST and keys them `K.S.V`; the IITK text is rebuilt verse by verse from its verse-number markers, because its records do not follow verse boundaries.
2. Alignment: `tools/vulgate.mjs align` compares every vulgate half-verse with the critical text (`corpus/ce-index.json`) by four-letter shingles on a sandhi-tolerant skeleton of the text, keeps only matches in order (a longest increasing chain of strong matches as anchors, and a window of 40 critical verses around them), and marks each vulgate verse `ce` (every half found), `partial` (some halves found) or `vulgate` (none found).
   Of 23,452 vulgate verses, 17,529 are in the critical text, 1,978 partly and 3,945 not at all; 22 whole sargas have no counterpart (2.35, 3.31, 3.62, 3.63, 4.24, 5.8, 6.10 to 6.13, 6.15, 6.20, 6.23, 6.40, 6.72, 6.107, 6.112, 7.54, 7.55, 7.57, 7.58 and 7.98).
   The output stays in the desk's corpus directory (`alignment.json`, `alignment.tsv`, `passages.tsv`).
3. Reading: the vulgate-only text (whole verses, and for partial verses only the halves the critical text lacks) was read in order, sarga by sarga, for all seven kandas; the six unnumbered interpolated sargas were read on the scan (leaves 335-336 and 1040-1047).
   Each named figure, place, object and added episode, and each kinship or bond statement, was recorded with the verse that names or states it; existing ledger figures are recorded at their first vulgate-only occurrence, after the verse was read to exclude homographs (a ledger name search, `ledger-scan.tsv`, proposed candidates, most of which were common words and were dropped).
   The name search starts names at word boundaries, so in the unspaced IITK text of kandas 6 and 7 it misses some occurrences; the first occurrences recorded for those kandas come from the reading, and a figure first met there may have an earlier unrecorded vulgate-only mention in the same two kandas.
4. Statements: `ce_stmt` and `relation_to_ce` come from `docs/ramayana/kinship.csv`: `same` when the critical text states the same tie of the same subject (with the same parentage), `differs` when it names another parent or parentage for the same role, `absent-in-ce` otherwise; a few were set by hand with the reason in `notes`.
5. Output: `tools/vulgate-emit.py` (desk) builds both CSVs from the working files and fails on an unknown ledger row, a duplicate row or a dash character.

Patronymics used as names of figures whose parentage the critical text already states (Dasharathi, Saumitri, Kaikeyisuta) and in-law terms (snusha, shvashura) were not recorded one by one; statements that say the tie in so many words were.
Similes that compare a figure with a god or a hero name that figure in passing and were not recorded as rows.

## What the sweep covers, and what it does not

- Read in full: the vulgate-only and partial passages of all seven kandas (Bala to Uttara), in order.
- Read on the scan: the six unnumbered interpolated sargas, one after 2.95 (leaves 335-336: Indra's crow at Chitrakuta) and five after 7.23 (leaves 1040-1047: Ravana and Bali, Ravana at the Sun, Ravana and Mandhata, Ravana at the Moon, Ravana and Kapila); 18 rows and 3 statements come from them (see "Locators").
  Other such sargas may exist in the edition beyond the places checked (the scan was not paged through in full).
- DharmicData's 4.11 is malformed (verses merged and repeated); the alignment marks much of it vulgate-only, but on reading it adds nothing absent from the critical text.

## Counts

Rows by kind and tier:

| kind | tier 1 | tier 2 | tier 3 | total |
|---|---|---|---|---|
| being | 51 | 128 | 85 | 264 |
| place | 11 | 24 | 33 | 68 |
| object | 2 | 5 | 4 | 11 |
| event | 1 | 37 | 13 | 51 |
| total | 65 | 194 | 135 | 394 |

255 rows map to a ledger row (203 beings, 43 places, 8 objects, 1 event); 139 are figures, places, objects or episodes the critical text does not have.
By kanda of first occurrence: Bala 128, Ayodhya 54, Aranya 18, Kishkindha 18, Sundara 22, Yuddha 62 and Uttara 92.

Statements: 132, of which 78 are the same as a statement of the critical text, 7 differ and 47 are absent from it.
The seven that differ: the divine fathers of Gandhamadana (Kubera), Sushena (Varuna) and Sharabha (Parjanya) at 1.17.12-15, where the critical text has Yama, Dharma and Yama (6.21.22-26, 6.33.14), Jambavan born from Brahma's yawn (1.17.7, where the critical text has a son of Brahma), Vasishtha born of Mitra and Varuna (7.57.7, two statements, where the critical text has a son of Brahma), and Mithi churned from Nimi's body (7.57.18-19, where the critical text lists Mithi as Nimi's son by birth).
Among those absent: Brihaspati as Tara's father (1.17.11), Kashyapa as Vamana's father (1.29.16), the Ganga as Jahnu's daughter (1.43.36-37), Vishvamitra as Shunahshepa's maternal uncle (1.62.3), Kaikeyi's mother (2.35), Prajangha as Yupaksha's paternal uncle (6.76.27), Lakshmana as Shesha (6.131.121), Bhrigu's curse on Vishnu (7.51.14-15), and the Nimi, Pururavas and Yayati lines of the Uttara (7.55-7.59).

## Check results

`tools/vulgate.mjs check` (desk), run on 2026-12-15:

- `valmiki-vulgate.csv`: 394 rows, all with a valid edition locator whose sarga exists; the 376 with an `etext_locator` have it in the index and in the cited sarga, and the 18 read on the scan in the interpolated sargas have none and are counted apart; exit 0.
  In 49 rows the name is not in the cited verse in the form searched (after review; it adds Hanuman as hanumanta at 1.1.87, Diti as the unnamed speaker of 1.46.15 and Sagara unnamed at his birth, 1.70.36): episodes, unnamed figures (Kaikeyi's mother, the earth as Madhava's queen), epithets (Vainateya for Garuda, Dhanada for Kubera, Kalindi for the Yamuna) and e-text spellings (kashaypa, shashibindavah); each was read.
- `valmiki-vulgate-kinship.csv`: 132 statements, all valid and present (3 read on the scan only); exit 0.

```sh
node tools/vulgate.mjs check <repo>/docs/ramayana/tellings/valmiki-vulgate.csv --locator-col first_locator --etext-col etext_locator --name-col name_telling
node tools/vulgate.mjs check <repo>/docs/ramayana/tellings/valmiki-vulgate-kinship.csv --locator-col locator --etext-col etext_locator
```

## Motifs listed as not in the critical text

For each motif in `ledger-stats.md`, section "Not in the critical text", whether the vulgate has it.
Every kanda of the e-text was searched (`tools/vulgate-motifs.mjs`), every hit cited here was read, and all seven kandas were also read in the sweep.

| Motif | In the vulgate? | Where (edition sarga; e-text verse) |
|---|---|---|
| Lakshmana Rekha | no | rekha occurs only in other words (candrarekha, patrarekha) |
| Shabari's tasted berries | no | 3.74 has her offerings and her ascent, no tasting |
| The squirrel at the bridge | no | |
| Ahalya turned to stone | no | the stones of 1.26 are Tataka's |
| Shanta as Dasharatha's daughter | no | as in the critical text, Dasharatha calls her the king of Anga's daughter (1.11; 1.11.19) |
| Sunayana | no | |
| Urmila's sleep | no | Urmila only at the marriage (1.71, 1.73) |
| Shravana as the boy's name | no | the boy is unnamed; the vulgate adds his ascent with Indra (2.64; 2.64.48-58) |
| Kevat washing Rama's feet | no | |
| Aditya Hridaya | yes | 6.107 (6.107.1-30), a whole sarga, verified on the scan |
| Ahiravana and Mahiravana | no | the hits are Airavana, Indra's elephant |
| Makaradhvaja | no | |
| Sulochana | no | |
| Kalanemi | no | the name occurs only for an asura in lists of Vishnu's foes (7.6.34, and the interpolated sarga 1 of 5 after 7.23) |
| Dronagiri | no | Drona only as in the critical text |
| Hanuman opening his chest | no | |
| Angada's foot challenge | no | |
| Vibhishana kicked by Ravana | no | |
| Kakasura or Jayanta as the crow's name | no | the crow is unnamed in 5.38 and in the interpolated sarga after 2.95 (leaves 335-336), which the edition's index calls Indra's crow |
| Lava and Kusha's battle with Rama's army | no | the horse sacrifice (7.91-7.94) has no capture of the horse and no battle |
| Vajradamshtra's sortie and death | yes | 6.53-54 (6.53.1-6.54.36); Angada beheads him (6.54.35-36) |
| Jahnu drinking the Ganga | yes | 1.43 (1.43.33-37) |
| Siradhvaja | no | |
| The sword Chandrahasa | yes | 7.16 (7.16.45), given by Shiva |
| A Shiva-linga at the bridge | no | no linga; a vulgate-only half-verse says Mahadeva once showed his grace there (6.126; 6.126.20) |
| A halt at Kishkindha on the return | yes | 6.126 (6.126.23-33): Tara and the vanara women board the Pushpaka |
| Named deva fathers of the vanaras | yes | 1.17 (1.17.10-16): Indra, Surya, Brihaspati, Kubera, Vishvakarman, Agni, the Ashvins, Varuna, Parjanya, Vayu; Jambavan from Brahma's yawn (1.17.7) |
| Hanuman in Bala after the frame | yes | 1.17 (1.17.16), Maruta's son |
| Birth asterisms of the four brothers | yes | 1.18 (1.18.8-15) |
| Shakuntala | no | |
| Shunahshepa's mother; Vishvamitra as his maternal uncle | mother no; uncle yes | 1.62 (1.62.3) |
| Lakshmana recognising only the anklets | yes | 4.6 (4.6.22-23) |
| Hanuman carrying the brothers on his back | yes | 4.4 (4.4.34) |
| Rikshabila as the cave's name | yes | 4.50 (4.50.8) |
| Ravana not touching Sita, or a shadow Sita | no shadow Sita | Ravana says he does not force Sita because of Brahma's curse (6.13; 6.13.15) |
| Vali's boon of half his enemy's strength | no | |
| A curse making Hanuman forget his strength | not in kanda 4 | as in the critical text, only in the Uttara Kanda (7.36); the vulgate adds that Hanuman will become Brahma (7.36.47-48) |
| Lankini, guardian of Lanka | yes, as Lanka | 5.3 (5.3.20-51): the city in her own form, named Lanka, not Lankini |
| Mahaparshva's counsel and the curse over Punjikasthala | yes | 6.13 (6.13.1-21) |
| Trijata as kin of Vibhishana | no | |
| Sarama's husband | no | not named in 6.33 |
| Drumakulya | yes | 6.22 (6.22.29-37) |

## Review

An independent review (2026-12-15) read every statement, every tier 1 and tier 2 row and every fourth tier 3 row (34) against the e-text verse, and checked every row and statement mechanically: the alignment status of each cited half-verse, an earlier vulgate-only occurrence of each name, and a match of each cited half-verse against the whole critical text, not only the aligner's window.
It reopened five numbering comparisons on the scan (leaves 46, 500, 800, 950 and 1050), checked every motif answer above by search and reading, and reran both checks (results above).
The counts, the lists under "Counts" and the numbering table above are as corrected.

Statements, 136 checked:

| verdict | statements |
|---|---|
| correct as recorded | 115 |
| relation_to_ce wrong: `differs`, not absent (Gandhamadana, Sushena, Sharabha; the critical text has other divine fathers in Shardula's report) | 3 |
| relation_to_ce wrong: `same`, not absent (the critical text states the tie, mostly in verses kinship.csv does not record) | 9 |
| speaker wrong (Vasishtha, not Janaka, at 1.70; Rama, not Hanuman, at 4.26.13) | 4 |
| not from a vulgate-only passage, removed (1.77.17, 4.60.20, 7.28.20 twice) | 4 |
| ce_stmt missing (Jatayu, K0604) | 1 |

No statement had a wrong bond, target or parentage, and none was not stated by its verse; VK0057 (6.29.3) also had the wrong speaker (the narrator, not Shardula) and is counted once, under relation.

Rows, 302 read (66 tier 1, 202 tier 2, 34 tier 3) and all 404 audited:

| verdict | rows |
|---|---|
| correct as recorded | 366 |
| not named in any vulgate-only passage, removed (each cited verse is a reading of a critical-text verse at the same place) | 10 |
| first occurrence in another sarga: the cited verse is not vulgate-only | 14 |
| first occurrence in another sarga: an earlier vulgate-only occurrence was missed | 7 |
| e-text verse corrected inside the same sarga (one a homograph: sagaram at 1.70.30 is sa-gara, with poison) | 7 |
| identity, tier or subkind wrong | 0 |

Removed rows and statements leave gaps in the ids; nothing is renumbered, so a relocated row keeps its old place in the row order.

Most of these errors share one cause, a limit of the aligner: it looks for a critical-text match only within 40 verses of its anchors, and counts a half-verse as matched only above a score of 0.5.
It therefore marks as vulgate-only a critical-text passage the vulgate places across a kanda boundary (1.77.15b-23 is the critical text's 2.1.1-9) and the vulgate's reading of a critical-text half-verse when the wording differs (scores of 0.35 to 0.5, for example 1.42.16, 4.60.20, 7.27.42, 7.28.20, 7.90.22, 7.100.5, 7.109.6).
A later sweep of the vulgate should read every half-verse scoring above 0.3 against its critical-text neighbour, and search the whole critical text for each vulgate-only passage.

The scan confirms the corrected `differs` statements: the vulgate itself keeps Shardula's report (6.30.25-26 on leaf 800, with Angada as Indra's grandson and Sharabha and Gandhamadana as sons of Vaivasvata), and the Tilaka there notes its clash with 1.17.
The five reopened comparisons agree at the sarga and at the verses the sweep cited; two half-verse shifts not recorded before are now in the table (6.31.10-11 and 7.25.41-49).
The motif answers stand as written.

Left open: Sushena of 1.17.15 as Tara's father (row 810) rests on the name; Indra as Kashyapa's son (1.46.15) is marked absent although the critical text has Diti call the gods Kashyapa's sons (1.45.2); the 102 tier 3 rows outside the sample were audited mechanically but not read one by one.

## Reproducing

The tools are in the desk's working directory, `tools/vulgate.mjs`, `tools/lib/deva.mjs`, `tools/vulgate-motifs.mjs` and `tools/vulgate-emit.py`, with the working files of the sweep in `ledger/valmiki-vulgate/`:

```sh
node tools/vulgate.mjs build
node tools/vulgate.mjs align
node tools/vulgate.mjs vgonly 1          # the vulgate-only text of a kanda, as read
node tools/vulgate-motifs.mjs
python3 tools/vulgate-emit.py <repo>
```

## Next

- Page through the whole scan for further unnumbered interpolated sargas; only the places checked are known.
- An editor citing a verse must read its number on the scan (see "Locators").
