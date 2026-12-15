# Telling sweep: valmiki-vulgate

This is the phase 3 sweep of the vulgate telling of the Valmiki Ramayana: the passages of the vulgate that the critical text does not have.
It follows the method of the critical-text ledger ([`../ledger.md`](../ledger.md)) and records what those passages add or name.
Like the ledger, it is a working document for editors and is not built into the site.

## Files

| File | What it holds |
|------|---------------|
| [`valmiki-vulgate.csv`](valmiki-vulgate.csv) | One row per named being, place, object or episode in the vulgate-only passages read (242 rows). |
| [`valmiki-vulgate-kinship.csv`](valmiki-vulgate-kinship.csv) | One row per kinship or bond statement those passages make (50 statements). |

Both files have the columns the phase 3 brief sets, and one more at the end, `etext_locator`, explained under "Locators".

## Edition

The telling is read in the edition registered as `src.pansikar-1930-ramayana-of-valmiki`: The Ramayana of Valmiki, with the Tilaka of Rama, edited by Wasudev Laxman Shastri Pansikar, fourth revised edition, Nirnaya Sagar Press, Bombay, 1930.
The scan used is archive.org `dli.ernet.536324`, one volume of 1,170 leaves with all seven kandas and a subject index (vishayasuci) on leaves 1164 to 1166.
Design decision 10 explains why this edition stands for the vulgate: no record of the Gita Press Gorakhpur edition could be verified.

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
| 800 (768) | 6.30.23-35, sarga ends at 35, and 6.31.1-13 | IITK | agrees; DharmicData's 6.31 is another sarga |
| 950 (918) | 6.107.2-8, the Aditya Hridaya, with the hymn's name at 4 | IITK | agrees |
| 1040 | 7.23.51-53, sarga ends at 53 | IITK | sarga agrees; the e-text has 54 verses |
| 1044 (1012) | third and fourth interpolated sargas after 7.23 | none | not in the e-text |
| 1050 | 7.25.34-52, sarga ends at 52 | IITK | agrees |
| 1100 (1058) | 7.57.7-21, sarga ends at 21, and 7.58.1-6 | IITK | sarga agrees; the e-text joins the closing verses into 20 |

The subject index was checked at 57 entries across all seven kandas (for example Ahalya 1.48, Dasharatha's death 2.63-64, Ayomukhi 3.69, Kandu 4.48, Jambumali 5.44, Lanka struck down 5.3, Anaranya 7.19, the sword given at Kailasa 7.16, the coronation of Kusha and Lava 7.107).
In every entry the e-text's sarga holds the episode the index names, except Indra's crow at 2.95, which is in the interpolated sarga printed after 2.95 and absent from the e-text.

Result: the sarga numbering of the e-text agrees with the edition at every place checked; its verse numbering agrees at most places but not all (5.15.53, 7.23 and 7.57 differ by one).
The verse differences are local (a verse split or joined differently), not a systematic offset that a mapping could correct.

## Locators

Because the sarga numbering is verified and the verse numbering only mostly, every `first_locator` and statement `locator` is written at the level the edition's scheme allows and the check supports: `kanda.sarga`, or `kanda.sarga-sarga` for an episode over two sargas.
The e-text's own verse is kept in the extra column `etext_locator` (kanda.sarga.verse, a verse range, or a range across sargas), so a reader can find the verse at once and check it against the scan.
An editor citing a verse of the edition must read the verse number on the scan; at the places checked it is the e-text's number or one away from it.

## How the sweep was done

1. Index: `tools/vulgate.mjs build` (desk) converts the two e-texts from Devanagari to IAST and keys them `K.S.V`; the IITK text is rebuilt verse by verse from its verse-number markers, because its records do not follow verse boundaries.
2. Alignment: `tools/vulgate.mjs align` compares every vulgate half-verse with the critical text (`corpus/ce-index.json`) by four-letter shingles on a sandhi-tolerant skeleton of the text, keeps only matches in order (a longest increasing chain of strong matches as anchors, and a window of 40 critical verses around them), and marks each vulgate verse `ce` (every half found), `partial` (some halves found) or `vulgate` (none found).
   Of 23,452 vulgate verses, 17,529 are in the critical text, 1,978 partly and 3,945 not at all; 22 whole sargas have no counterpart (2.35, 3.31, 3.62, 3.63, 4.24, 5.8, 6.10 to 6.13, 6.15, 6.20, 6.23, 6.40, 6.72, 6.107, 6.112, 7.54, 7.55, 7.57, 7.58 and 7.98).
   The output stays in the desk's corpus directory (`alignment.json`, `alignment.tsv`, `passages.tsv`).
3. Reading: the vulgate-only text (whole verses, and for partial verses only the halves the critical text lacks) was read in order, sarga by sarga, for kandas 1 to 5.
   Each named figure, place, object and added episode, and each kinship or bond statement, was recorded with the verse that names or states it; existing ledger figures are recorded at their first vulgate-only occurrence, after the verse was read to exclude homographs (a ledger name search, `ledger-scan.tsv`, proposed candidates, most of which were common words and were dropped).
4. Statements: `ce_stmt` and `relation_to_ce` come from `docs/ramayana/kinship.csv`: `same` when the critical text states the same tie of the same subject (with the same parentage), `differs` when it names another parent or parentage for the same role, `absent-in-ce` otherwise; a few were set by hand with the reason in `notes`.
5. Output: `tools/vulgate-emit.py` (desk) builds both CSVs from the working files and fails on an unknown ledger row, a duplicate row or a dash character.

Patronymics used as names of figures whose parentage the critical text already states (Dasharathi, Saumitri, Kaikeyisuta) and in-law terms (snusha, shvashura) were not recorded one by one; statements that say the tie in so many words were.
Similes that compare a figure with a god or a hero name that figure in passing and were not recorded as rows.

## What the sweep covers, and what it does not

- Read in full: the vulgate-only and partial passages of kandas 1 (Bala) to 5 (Sundara), with every row and statement those kandas yield.
- Not read in full: kandas 6 (Yuddha, 1,109 vulgate-only and 495 partial verses) and 7 (Uttara, 672 and 438).
  The sweep stopped at the boundary between Sundara and Yuddha because the remaining text was too large to read in the same pass.
  Their rows in the CSVs (12 rows and 2 statements) come only from the targeted reading of the motif check below; they are not a sweep of those kandas.
- Left out, with reason: the interpolated sargas the edition prints without a number and marks as found in some manuscripts, one after 2.95 (leaves 335 and 336: Rama and Sita at Chitrakuta, the red-arsenic mark on her brow, and Indra's crow, unnamed, whose eye the grass-blade weapon takes) and five after 7.23 (leaves 1040 to 1046: among them Ravana's fight with Mandhata and his journey through the paths of the wind to the moon).
  They are in neither e-text, so no locator in them can be checked mechanically, and the edition's scheme (`kanda.sarga.verse|kanda.sarga`) has no form for an unnumbered sarga.
  Other such sargas may exist in the edition beyond the places checked.
- DharmicData's 4.11 is malformed (verses merged and repeated); the alignment marks much of it vulgate-only, but on reading it adds nothing absent from the critical text.

## Counts

Rows by kind and tier:

| kind | tier 1 | tier 2 | tier 3 | total |
|---|---|---|---|---|
| being | 45 | 66 | 37 | 148 |
| place | 10 | 19 | 29 | 58 |
| object | 2 | 3 | 2 | 7 |
| event | 1 | 20 | 8 | 29 |
| total | 58 | 108 | 76 | 242 |

166 rows map to a ledger row (124 beings, 36 places, 5 objects, 1 event); 76 are figures, places, objects or episodes the critical text does not have.
By kanda of first occurrence: Bala 137, Ayodhya 48, Aranya 17, Kishkindha 19, Sundara 9, Yuddha 10 and Uttara 2 (the last two from the motif check).

Statements: 50, of which 34 are the same as a statement of the critical text, 1 differs (Jambavan born from Brahma's yawn, 1.17.7, where the critical text has a son of Brahma) and 15 are absent from it.
Among those absent: the divine fathers of Tara, Gandhamadana, Sushena and Sharabha (1.17.11-15), Kashyapa as Vamana's father (1.29.16), the Ganga as Jahnu's daughter (1.43.36-37), Vishvamitra as Shunahshepa's maternal uncle (1.62.3), Indra as Kashyapa's son (1.46.15), Kaikeyi's mother (2.35) and Angada as Vajradamshtra's slayer (6.54.35-36).

## Check results

`tools/vulgate.mjs check` (desk), run on 2026-12-15:

- `valmiki-vulgate.csv`: 242 rows, 242 with a valid edition locator whose sarga exists and an `etext_locator` that exists in the index and lies in the cited sarga; exit 0.
  In 31 rows the name is not in the cited verse in the form searched: episodes, unnamed figures (Kaikeyi's mother, the earth as Madhava's queen), epithets (Vainateya for Garuda, Dhanada for Kubera, Kalindi for the Yamuna) and e-text spellings (kashaypa, shashibindavah); each was read.
- `valmiki-vulgate-kinship.csv`: 50 statements, all valid and present; exit 0.

```sh
node tools/vulgate.mjs check <repo>/docs/ramayana/tellings/valmiki-vulgate.csv --locator-col first_locator --etext-col etext_locator --name-col name_telling
node tools/vulgate.mjs check <repo>/docs/ramayana/tellings/valmiki-vulgate-kinship.csv --locator-col locator --etext-col etext_locator
```

## Motifs listed as not in the critical text

For each motif in `ledger-stats.md`, section "Not in the critical text", whether the vulgate has it.
Every kanda of the e-text was searched (`tools/vulgate-motifs.mjs`), and every hit cited here was read; for kandas 6 and 7, which were not swept, a "no" means only that the search found nothing.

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
| Kalanemi | no | the name occurs only for an asura in a list in 7.6 (7.6.34) |
| Dronagiri | no | Drona only as in the critical text |
| Hanuman opening his chest | no | |
| Angada's foot challenge | no | |
| Vibhishana kicked by Ravana | no | |
| Kakasura or Jayanta as the crow's name | no | the crow is unnamed in 5.38 and in the interpolated sarga after 2.95 (leaf 336) |
| Lava and Kusha's battle with Rama's army | no | not found; the Uttara Kanda was not swept |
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
| A curse making Hanuman forget his strength | not in kanda 4 | as in the critical text, only in the Uttara Kanda |
| Lankini, guardian of Lanka | yes, as Lanka | 5.3 (5.3.20-51): the city in her own form, named Lanka, not Lankini |
| Mahaparshva's counsel and the curse over Punjikasthala | yes | 6.13 (6.13.1-21) |
| Trijata as kin of Vibhishana | no | |
| Sarama's husband | no | not named in 6.33 |
| Drumakulya | yes | 6.22 (6.22.29-37) |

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

The vulgate-only passages of the Yuddha and Uttara Kandas remain to be read in full, with the same tools; `passages.tsv` lists them sarga by sarga.
