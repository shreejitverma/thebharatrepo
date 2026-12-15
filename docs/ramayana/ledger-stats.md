# Ramayana ledger v2: consolidated statistics

> Copied from the desk's working directory, where paths such as `ledger/`, `tools/` and `corpus/` are relative to it; none of them is in this repository.
> The repository's [`ledger.csv`](ledger.csv) and [`kinship.csv`](kinship.csv) are v3 (these v2 figures with the print corrections of [`print-checks.md`](print-checks.md) applied) with the later content-wave corrections, as [`ledger.md`](ledger.md) explains; the figures below are those of v2.
> The row count is unchanged since v2; `kinship.csv` has since grown to 1,032 statements, 627 of them with a speaker, as `ledger.md` gives.

v2 applies the four independent reviews in `ledger/review/` (r1 Bala and Ayodhya, r2 Aranya and Kishkindha, r3 Sundara and Yuddha 6.1-6.58, r4 Yuddha 6.59-6.116 and Uttara) to the v1 ledger.
Build: `python3 tools/apply-reviews.py` reads `ledger/ledger.csv` and `ledger/review/*.csv` and writes `ledger/ledger.v2.csv`, `ledger/kinship.csv` and `ledger/v2-report.json`; every judgement call is a table in that script, with the review it comes from.
`ledger/ledger.csv` (v1) is unchanged for audit; the v1 statistics are kept as `ledger/STATS.v1.md`.
Text basis: the Baroda critical text as indexed in `corpus/ce-index.json` (GRETIL e-text), a finding aid only; readings that need the printed edition are in `ledger/PRINT-CHECKS.md`.

## Files and formats

- `ledger.v2.csv`: same columns as v1. Row numbers are the v1 numbers (stable for audit); merged and removed rows are gone, and split or added rows take 1567 upward. The `kinship` column is now a count and the statement ids, e.g. `3: K0101 K0102 K0103`.
- `kinship.csv`: one row per statement: `stmt,subject_row,subject,bond,role,parentage,target_row,target,locator,speaker,verdict,notes`.
  `role` is father, mother or empty for child-of (empty only where the text does not show the parent's gender), the relation term for kin-of, and `half (...)` for two half-sibling statements.
  `parentage` is birth, adoptive, divine, boon, emanation or legal; `legal` is the parentage the shared design takes from the Mahabharata desk (used for kṣetraja and the like).
  `speaker` is empty for the narrator, else the speaking character as the reviewers recorded it; qualifiers (quoted by, within whose narration, simile, kila) are in `notes` as `speaker note:`.
  `verdict` is the review verdict of that statement after the correction was applied (see Verdict tallies).
- Two bonds are reviewer-introduced and not yet in the schema vocabulary: `kin-of` (a kin term that must not generate a parent or sibling edge; 3 statements) and `successor-of` (a lineage link, 1 statement). The schema desk should add them or map them to lineage links.
- Flags in row `notes`: `contradiction` (the text gives incompatible facts), `text-inconsistency` (a figure dies and reappears), `review:` (open identity or reading question).

## Row counts

v1: 1566 rows; v2: 1547 rows (21 merged away, 2 removed, 4 added: one split and three review add-rows).

| kind | v1 | v2 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| being | 758 | 741 | 57 | 303 | 381 |
| place | 312 | 310 | 21 | 106 | 183 |
| object | 143 | 143 | 5 | 33 | 105 |
| event | 353 | 353 | 152 | 188 | 13 |
| all | 1566 | 1547 | 235 | 630 | 682 |

Tier 1 fell from 268 to 235 rows; tier 1 beings from 82 to 57.
The reviewers trimmed tier 1 only where they met it; trimming to the planned ~60 principals, and the 152 tier 1 events, remain an editorial item.

### By kanda (v2)

"Present" counts rows recorded in that kanda; "first" counts rows whose first_locator falls in it.

| kanda | present | first | being | place | object | event |
|---|---|---|---|---|---|---|
| 1 | 465 | 432 | 222 | 52 | 103 | 55 |
| 2 | 301 | 200 | 73 | 65 | 3 | 59 |
| 3 | 224 | 145 | 91 | 20 | 4 | 30 |
| 4 | 313 | 220 | 77 | 100 | 5 | 38 |
| 5 | 227 | 117 | 67 | 13 | 4 | 33 |
| 6 | 403 | 198 | 86 | 30 | 16 | 66 |
| 7 | 439 | 235 | 125 | 30 | 8 | 72 |

## Row corrections applied

- first_locator: 18 review fixes (571 2.79.18 to 1.30.14, 209 1.30.14 to 1.34.12, 489 2.46.71 to 1.33.4, 440 2.9.46 to 1.16.6, 596 2.88.12 to 1.16.5, 473 2.31.21 to 1.5.1, 566 2.73.15 to 1.76.17, 350 1.67.15 to 1.67.13, 515 2.61.6 to 2.8.22, 279 1.44.21 to 1.35.24, 634 3.3.2 to 1.5.3, 743 3.30.13 to 2.93.20, 744 3.30.15 to 2.85.45, 782 4.3.14 to 1.45.18, 786 4.6.9 to 3.52.2, 795 4.11.41 to 3.69.22, 1376 7.7.7 to 6.105.14, 1389 7.14.12 to 6.59.85); merges moved a further 3 survivors to the absorbed row's earlier locator.
- tier: 49 changes (46 demotions, 3 promotions of tier 3 names with a role).
- name_iast: 7 (104 manthara to mantharā, 318 meccha to mleccha, 48 saurāṣṭhreya to saurāṣṭreya, 659 aindra to vaiṣṇava, 846 pulomā to puloman, 1249 oṣadhiparvata to auṣadhiparvata, 1532 mādhavī to dharaṇī).
- subkind: 7 (609 human to people, 610 human to people, 612 human to people, 634 human to house, 769 rakshasa to danava, 1386 danava to daitya, 78 rakshasa to asura).
- name_en: 5 (1251 Sauvarnakarani; 1398 Vedavati's austerity, her self-immolation and vow, and rebirth as Sita; 1343 Daughter of Bharadvaja (Devavarnini); 78 Sunda (husband of Tataka); 585 Malaya (southern range)); merge survivors renamed where the old name named only one of the merged rows.
- entity_or_node: rows 913-915 (Chola, Kerala, Pandya) mapped from the historical polity records to nodes (r2: a people in a search list; editorial decision recorded in the notes).
- Sunda (row 78) is not a rakshasa (r1): renamed Sunda (husband of Tataka), subkind asura (his father Jambha's kind; the text states none for him).
- Notes: every review note line was applied as a replacement of the wrong text or an appended note naming the reviewer (e.g. Indrajit's "second son" is order of dispatch at 5.56.107, not birth order; the chudamani provenance; Ketumala undecided).

### Merges

| absorbed (v1 row) | into | why |
|---|---|---|
| 513 Kashyapa (kingmaker) | 42 Kashyapa (priest of Dasharatha) | r1: same court priest (2.61.2 vs 1.11.6, 1.68.4) |
| 1321 Kashyapa (coronation priest) | 42 Kashyapa (priest of Dasharatha) | r4: the coronation list repeats 1.68.4 and 7.87.2 |
| 432 Yayati | 384 Yayati | r1: 2.5.9 pairs Nahusha and Yayati as father and son, the pair of 1.69.29-30; treated like Nahusha (row 380) |
| 795 Matanga's ashrama | 775 Matanga's ashrama and forest | r2: one site; 3.69.22 calls it both āśrama and kānana of Matanga |
| 919 Angaraka (rakshasi) | 1007 Simhika (shadow-seizer of the ocean) | r2: 5.1.171 identifies the shadow-seizer with the one Sugriva described at 4.40.26 (Angaraka) |
| 834 Dadhivaktra | 1120 Dadhimukha | r2, r3: 5.59.18 calls the Madhuvana guard dadhivaktranāma; he is Dadhimukha at 5.59.9 (r3: medium confidence) |
| 1013 Sushena (Sundara list) | 810 Sushena (father of Tara) | r3: suṣeṇasya mahākapeḥ named with Kumuda, Angada, Mainda and Dvivida is the prominent Sushena |
| 1012 Vasvokasara | 597 Vasvaukasara | r3: vasvokasārā / vasvaukasārā is one name, a spelling difference |
| 1073 Nikumbhila (deity) | 1240 Nikumbhila (shrine) | r3, r4: the text makes Nikumbhila a place (caityaṃ nikumbhilāṃ nāma 6.71.13); 5.22.41 is an accusative of place; the goddess reading is commentarial |
| 1320 Gautama (coronation priest) | 512 Gautama (court priest) | r4: same court brahmin list as 2.61.2 and 7.65.4; identity with Ahalya's husband stays open |
| 1322 Katyayana (coronation priest) | 351 Katyayana (court sage) | r4: same court list as 1.68.4 and 2.61.2 |
| 1494 Katyayana (sage at Rama's court) | 351 Katyayana (court sage) | r4: 7.65.4 repeats the list of 2.61.2 |
| 1446 Sumeru (Kesari's realm) | 1165 Golden Mountain (of Kesari) | r4: both are the golden mountain where Kesari rules (6.18.34-35, 7.35.19); identity with Meru stays open |
| 1440 Anjana (quarter-elephant) | 18 Anjana (elephant) | r4 (probable): the great elephants of the 7.31.33 simile are the stocks named at 1.6.22 |
| 1442 Vamana (quarter-elephant) | 19 Vamana (elephant) | r4 (probable): as for Anjana |
| 1188 Jambumali (killed in the first assault) | 1028 Jambumali | die-then-reappear (r3; brief): one row |
| 1224 Yupaksha (minister of Ravana) | 1101 Yupaksha | die-then-reappear (r3; brief): one row |
| 1192 Praghasa (killed by Sugriva) | 1100 Praghasa (rakshasa commander) | die-then-reappear (r3; brief): one row |
| 1149 Virupaksha (killed by Lakshmana) | 1024 Virupaksha (rakshasa commander) | die-then-reappear (r3; brief): one row |
| 1285 Virupaksha (minister killed by Sugriva) | 1024 Virupaksha (rakshasa commander) | die-then-reappear (r3; brief): one row; r4 merges the minister and the Uttara list name |
| 1337 Virupaksha (in the Uttara list of the slain) | 1024 Virupaksha (rakshasa commander) | r4: the list of the slain pairs Virupaksha with Mahodara as 6.111.6 does; merged with the minister (row 1285), hence here |

### Removals, split, added rows

- Removed row 611 Shuras: r1: śūrāś ca at 2.102.14 is almost certainly the adjective of the Shashabindus, not a fourth people (confirm against the printed apparatus, PRINT-CHECKS.md).
- Removed row 1528 Dirghatapas: r4: dīrghatapā is an epithet of Vishvamitra (row 73) in a list pairing each name with an epithet.
- Split: row 585 Malaya is two mountains (r2): row 585 Malaya (southern range) (2.85.21, Agastya's Malaya 4.40.16, the march) and new row 1567 Malaya (hill by Rishyamuka) (4.5.1, 4.45.3-4).
- Added (r3): 1568 Praghasa (vanara) (6.31.30); 1569 Rishabhaskandha (vanara) (6.35.3, uncertain, name or epithet); 1570 Son of Vasu (vanara) (6.21.28, with a child-of Vasus statement in Shardula's list).

## Kinship statements

v1: 1014 statements; v2: 1023 (10 dropped, 19 added).
Voice: 466 narrator (speaker empty), 557 spoken by a character.
Caveat: r1, r2 and r4 recorded a speaker for every statement in direct speech; r3 reserved `speaker-asserted` for report, surmise or hearsay and left statements inside speeches that repeat narrated facts as `correct` without a speaker, so some Sundara and early Yuddha statements counted as narrator here sit inside speeches.

| bond | role | parentage | statements | narrator | speaker |
|---|---|---|---|---|---|
| child-of | father | birth | 356 | 113 | 243 |
| child-of | mother | birth | 132 | 50 | 82 |
| slain-by |  |  | 127 | 88 | 39 |
| spouse-of |  |  | 115 | 63 | 52 |
| sibling-of |  |  | 86 | 46 | 40 |
| child-of | father | divine | 56 | 24 | 32 |
| minister-of |  |  | 42 | 36 | 6 |
| ally-of |  |  | 26 | 14 | 12 |
| cursed-by |  |  | 22 | 5 | 17 |
| child-of | father | adoptive | 16 | 6 | 10 |
| incarnation-of |  |  | 15 | 7 | 8 |
| servant-of |  |  | 9 | 8 | 1 |
| child-of | father | legal | 6 | 3 | 3 |
| kin-of | (term) |  | 3 | 1 | 2 |
| devotee-of |  |  | 3 | 1 | 2 |
| sibling-of | half |  | 2 | 1 | 1 |
| child-of | father | emanation | 2 | 0 | 2 |
| child-of | father | boon | 2 | 0 | 2 |
| child-of | mother | boon | 1 | 0 | 1 |
| successor-of |  |  | 1 | 0 | 1 |
| child-of |  | birth | 1 | 0 | 1 |
| all | | | 1023 | 466 | 557 |

Speakers with five or more statements:
Vasishtha 87, Vishvamitra 78, Jatayu 56, Rama 35, Janaka 33, Shatananda 21, Shardula 18, Hanuman 15, Sita 13, Lakshmana 12, Sugriva 11, Bharata 10, Brahma 9, Ravana 9, Narada 9, Vibhishana 8, Jambavan 8, Maya 8, Angada 7, Dasharatha 6, Kabandha 6, Sampati (vulture) 5, Valmiki 5, Vali 5.
The high counts are structural: both Ikshvaku genealogies are Vasishtha's (1.69, 2.102), the Videha list is Janaka's (1.70), most of Bala 1.31-65 is Vishvamitra's and Shatananda's narration, Jatayu recites the creation genealogy (3.13), and the list of the vanaras' divine fathers (6.21.20-28) is the spy Shardula's report, not Shuka's or Sarana's.

### By kanda of the locator

| kanda | statements | narrator | speaker |
|---|---|---|---|
| 1 | 239 | 37 | 202 |
| 2 | 101 | 17 | 84 |
| 3 | 104 | 15 | 89 |
| 4 | 64 | 19 | 45 |
| 5 | 98 | 90 | 8 |
| 6 | 189 | 120 | 69 |
| 7 | 228 | 168 | 60 |

## Verdict tallies

Statements in `kinship.csv`, by verdict:

| verdict | statements | meaning |
|---|---|---|
| speaker-asserted | 525 | confirmed, stated by a character; speaker recorded |
| correct | 420 | read in the verse and confirmed; no line in any review CSV (each reviewer's unlisted statements are correct) |
| parentage | 18 | bond right, parentage type corrected (r2, r3), or harmonised in v2 (Sita adoptive; Hanuman: Kesari legal, Vayu divine) |
| missing | 16 | added in v2 (review CSV `missing` lines, r3 add-row, and statements the r1 and r2 reports name as unrecorded) |
| wrong-locator | 15 | bond right, locator corrected to the verse that states it |
| tighten-locator | 12 | correct, locator narrowed to one verse of the cited range (r3) |
| wrong-bond | 10 | bond type corrected (kin-of, successor-of, boon, divine, adoptive, child-of for sibling-of) |
| ambiguous | 7 | the verse supports two readings, or the bond is an inference; kept and marked |
| (dropped) | 10 | not in kinship.csv; listed below |

Review CSV lines applied (kinship only), by reviewer and verdict as the reviewer wrote it:

| review | lines | verdicts |
|---|---|---|
| r1 | 290 | missing 1, not-stated 1, speaker-asserted 279, wrong-bond 3, wrong-locator 6 |
| r2 | 133 | parentage 2, speaker-asserted 123, wrong-bond 2, wrong-locator 6 |
| r3 | 57 | ambiguous 1, missing 7, not-stated 2, parentage 2, speaker-asserted 30, tighten-locator 12, wrong-bond 2, wrong-locator 1 |
| r4 | 110 | not-stated 2, speaker-asserted 96, wrong-bond 9, wrong-locator 2 (plus the advisory wrong-target on 1106 at 6.33.34, merged with r3's ambiguous line) |

The ambiguous statements: Kabandha child of Danu (3.67.7: danoḥ does not show gender; the mother is an inference); Nikumbha slain by Nila (6.33.34: r3 ambiguous, r4 reads the charioteer only); Surasa child of Daksha (5.1.153: patronymic only); Subahu child of Upasunda (1.19.24-25: respective-order reading of a dual); Kesari child of Brihaspati and Dhumra child of Gadgada (6.21.21: inferences from relative clauses, r3); Dushana sibling of Ravana (3.34.2: the construction allows it, r2).

### Dropped statements

- Row 29 `minister-of:Dasharatha@2.5.1`: wrong-bond (r1): purohita, a priestly office, not a minister; the vocabulary has no priest-of; kept as a title note on the row
- Row 55 `cursed-by:Vedavati@7.17.23-25`: wrong-bond (r4): not a curse; Vedavati withholds a curse at 7.17.26 and vows rebirth (7.17.25, 7.17.27); recorded as a vow on event row 1398
- Row 347 `devotee-of:Earth goddess@7.88.10`: not-stated (r4): An oath (śapantyāṃ 7.88.11) calling on Mādhavī devī to open; no devotion or kinship is stated. Remove.
- Row 412 `ally-of:Rama@7.90.4-9`: wrong-bond (r4): no alliance stated; Yudhajit is Rama's mātula (7.90.4, 7.90.7, 7.90.9); kin term kept in the row notes
- Row 463 `spouse-of:Surya@5.35.27`: not-stated (r3): Simile only: kathayantī ... sūryeṇeva suvarcalā. No kin term; the pairing is implied, not stated.
- Row 470 `servant-of:Rama@2.29.15`: not-stated (r1): The verse calls Chitraratha sūta, ārya saciva and long resident (suciroṣita) and orders gifts for him; it does not say whose charioteer or counsellor he is. Speaker: Rama to Lakshmana. Remove the bond or retarget only with printed-edition or commentary support.
- Row 620 `spouse-of:Soma (the Moon)@5.31.6`: not-stated (r3): candramasā hīnā ... rohiṇī: bereft of the Moon, said of the asterism; no kin term. 5.35.26 (yogam ... śaśāṅkeneva rohiṇī) is equally a simile of conjunction.
- Row 1403 `servant-of:Samvarta@7.81.14`: wrong-bond (r4): śiṣya, pupil of Samvarta, not servant; no bond in the vocabulary fits; moved to the row notes
- Row 1418 `child-of(father):Varuna@7.23.23`: not-stated (r4): Ambiguous: putrāḥ pautrāś ca ... gauś ca puṣkara eva ca coordinates Go and Pushkara with the sons and grandsons; the verse does not say which they are (or whether they are commanders). The row for Go carries no bond; treat both alike.
- Row 1511 `spouse-of:Budha@7.80.6-7`: wrong-bond (r4): no marriage stated; Ila offers herself and Budha consorts with her (reme); the parentage of Pururavas carries the relation

### Added statements

- K0036 row 35 child-of King of Anga (unnamed) @1.10.4 (r1 missing; verdict missing)
- K0722 row 799 child-of Vishvakarman @6.15.12 (r3 missing; verdict missing)
- K0723 row 799 child-of Vishvakarman @6.21.28 (r3 missing; verdict missing)
- K0745 row 810 child-of Dharma @6.33.14 (r3 missing; verdict missing)
- K0726 row 800 child-of Agni @6.47.76 (r3 missing; verdict missing)
- K0826 row 1079 slain-by Kesari @5.33.80 (r3 missing; verdict missing)
- K0766 row 848 child-of Brihaspati @6.21.21 (r3 missing; verdict ambiguous)
- K0767 row 849 child-of Gadgada @6.21.21 (r3 missing; verdict ambiguous)
- K0161 row 68 child-of Dasharatha @1.17.10 (report; verdict missing)
- K0181 row 70 child-of Dasharatha @1.17.10 (report; verdict missing)
- K0208 row 71 child-of Dasharatha @1.17.10 (report; verdict missing)
- K0218 row 72 child-of Dasharatha @1.17.10 (report; verdict missing)
- K0103 row 64 child-of Riksharajas @3.71.24 (report; verdict missing)
- K0740 row 805 child-of Vali @4.56.6 (report; verdict missing)
- K0068 row 55 sibling-of Kubera @3.64.16 (report; verdict missing)
- K0618 row 709 sibling-of Jatayu @4.57.2 (report; verdict missing)
- K0619 row 709 sibling-of Jatayu @4.59.20 (report; verdict missing)
- K0643 row 716 sibling-of Ravana @3.34.2 (report; verdict ambiguous)
- K1023 row 1570 child-of Vasus @6.21.28 (r3 add-row; verdict missing)

## Contradictions

Each attested variant is kept as its own statement with its own locator; the row carries a `contradiction` note.

- Mayavi (row 789): Kishkindha makes Mayavi the son of Dundubhi: 4.9.4 pūrvajo dundubheḥ sutaḥ is most likely "the first-born son of Dundubhi" (r2; v1 read "elder brother" and recorded sibling-of, now child-of) and 4.10.17 says dundubheḥ sutam outright. The Uttara makes the two brothers, sons of Maya and Hema, Mayavi the elder (7.12.12). A third version, at 4.45.3-9 (Sugriva), puts Dundubhi the buffalo, not Mayavi, in the cave on Malaya, while 4.11.38-39 has Vali kill Dundubhi at the gate of Kishkindha. The "elder brother" construction is how the commentarial tradition reconciles Kishkindha with 7.12.12; 4.9.4 is in PRINT-CHECKS.md.
- Kumbhinasi (row 1133): three-way parentage (r4): daughter of Sumali and Ketumati (7.5.34-36), of Malyavan's daughter Anala (7.25.24-25, Vibhishana), and of Vishvavasu by Anala (7.53.16). She is a classificatory sister of Ravana: 7.25.24-25 calls her sister dharmataḥ, so svasā at 7.25.39 and 7.25.43 is recorded as kin-of, not sibling-of. Lavana calls Ravana the brother of his mother's sister (7.60.14), which fits neither parentage exactly.
- Kabandha (row 769): son of Danu (3.67.7, Kabandha speaking) vs Danu by name, son of Shri (4.4.12, Lakshmana). danoḥ does not show gender, so Danu as mother is an inference (statement marked ambiguous, role empty); Kabandha is himself called Danu at 3.67.18, 3.67.24, 3.70.15, 4.4.12-13. 3.67.7 śriyā virājitaṃ and 4.4.12 śriyaḥ putraḥ look like one line in two states (vulgate diteḥ): PRINT-CHECKS.md.
- Shanta (row 37): daughter of Lomapada (1.10.19 tava sutā, Dasharatha to Lomapada; given by him 1.9.31); the tradition that she was Dasharatha's daughter is not in the critical text. r1 adds 1.8.22 (jāmātā with no possessor), 1.10.5 (Dasharatha anapatya), 1.10.17 (sakhyaṃ saṃbandhakaṃ ca); 1.10.3 kanyā cāsya stays ambiguous.
- Tara (queen) (row 793): father Sushena (4.22.13, 4.41.2, 6.32.19) vs the minister Tara called tārāpitā, father of Tara (7.34.4); r2: 7.34.4 has singular nominatives and a singular verb, so this is a fair reading of the e-text.
- Vikukshi (row 360): son of Ikshvaku (1.69.19) vs son of Kukshi (2.102.7); r1 confirmed both lists.
- Kalmashapada (row 374): son of Raghu (1.69.27, 2.102.23) vs son of Sudasa (7.57); r1: saudāsa stands in 2.102.23 itself, so the conflict is internal to that verse.
- Nabhaga (row 383): son of Yayati (1.69.30) vs son of Nahusha (2.102.27, Yayati absent from the Ayodhya list); r1 confirmed.
- Khara (row 624): Ravana's brother (2.108.11, 3.34.2, 6.99.11) vs son of Ravana's mother's sister (7.24.30, Ravana speaking, glossing bhrātā as mātṛṣvasuḥ putraḥ); v2 records 7.24.30 as kin-of cousin.
- Bow of Shiva (row 208): provenance: Rudra's bow deposited with Devarata (1.65.8-13) vs a bow given to Janaka by Varuna at his sacrifice (2.110.38).
- Jambavan (row 818): son of Gadgada (6.21.20, Shardula's report) vs pitāmahasuta / prajāpatisuta, son of Brahma (4.40.2, 6.61.14); recorded as birth father plus divine father.
- Surasa (row 702): new (r2): daughter of Krodhavasha (3.13.21-22), so a granddaughter of Daksha, vs dākṣāyaṇī (5.1.153), a patronymic only; the Daksha statement is marked ambiguous.
- Sumali (row 1030): new (r3): a house of Sumali stands in Lanka when Hanuman searches (5.5.20), whereas the Uttara has Sumali killed by Savitra long before (7.27.39-41); the identity rests on the name alone.
- Mandodari (row 1054): new (r4), pending the printed edition: 6.99.26 yātudhānasya dauhitrīṃ ... māṃ makes her a yātudhāna's daughter's daughter, against 7.12.16 (daughter of Maya by Hema); a vocative dauhitra addressed to Ravana would remove the conflict. r3 adds 6.7.6, where the courtiers say Maya gave Ravana his daughter. Hanuman's report gives her the intervention that 5.20.37-39 gives Dhanyamalini (5.56.66-67).
- Sushena (row 810 / 895): Tara's father leads the west (4.41.2, 4.44.6, 4.46.9) while a Sushena is listed for the south (4.40.3) and boasts on the southern shore (4.64.2, 4.64.9): two figures or an inconsistency in the text (r2); kept as two rows. The Sundara list Sushena (5.3.15) is merged into row 810 (r3).
- Sumukha and Vimukha (row 1166 / 1167): sons of Mrityu for Shuka (6.19.8) vs Death himself made in vanara form for Shardula (6.21.23, of Sumukha, Durmukha and Vegadarshin): two accounts (r3).
- Vishvamitra (row 73): his lapse is with Menaka in Bala and with Ghritachi for ten years at 4.34.7 (Tara speaking): two versions (r2).
- Bharata (row 70): Bharata is a quarter of Vishnu (1.17.8) while Kaikeyi receives an eighth of the payasa (1.15.25-26); the text does not reconcile them (r1); both recorded as stated.

### Parentage typing decisions

Not contradictions of fact; the parentage type follows the text's own terms.

- Sita (row 347): every child-of Janaka statement is parentage adoptive in v2 (born from the earth in the furrow, 1.65.14-15, 2.110.27-31, 6.104.15, 7.17.30); epithets such as janakātmajā are designations.
- Hanuman (row 781): two fathers typed by the text itself: kṣetraja son of Kesari and aurasa son of Maruta (4.65.27-28, Jambavan; also 5.33.74-75, 7.35.19-20). Recorded as Kesari role father parentage legal (note kṣetraja) and Vayu role father parentage divine (note aurasa) at every locus, so no validator sees two birth fathers. Kesari has other sons in this telling (jyeṣṭhaḥ, 6.19.11).
- Sugriva (row 64): son of Riksharajas and aurasa son of Surya at 3.68.16 (Kabandha): recorded there as Riksharajas parentage legal and Surya divine (aurasa); other Riksharajas loci keep birth, the text not typing them.

## Text inconsistencies (die-then-reappear)

Policy (r3, adopted in v2): where name, side and rank match and no patronymic separates them, one row with every locator of death and reappearance in a `text-inconsistency` note.
v1 split some of these into homonym rows and kept others as one row; v2 makes them one row each.

| figure | row | dies | reappears or dies again | v1 rows |
|---|---|---|---|---|
| Akampana | 1211 | 6.44.28-29 (Hanuman) | pointed out alive 6.47.14; listed among the slain 6.77.10, 6.111.7 | 1211 |
| Nikumbha | 1106 | 6.33.34 (Nila), ambiguous: r4 reads only his charioteer beheaded | alive 6.45.6, 6.47.21, 6.62.37; killed by Hanuman 6.64.23-24 | 1106 |
| Jambumali | 1028 | 5.42.15-17 (Hanuman) | fights and dies again 6.33.21-22 (Hanuman) | 1028, 1188 |
| Durdhara | 1099 | 5.44.24-26 (Hanuman) | counsellor at 5.47.11 | 1099 |
| Yupaksha | 1101 | 5.44.27-30 (Hanuman) | Ravana's minister speaking at 6.48.61-66 | 1101, 1224 |
| Virupaksha | 1024 | 5.44.27-30 (Hanuman) | present 6.9.3, 6.27.20, killed by Lakshmana 6.33.25; minister 6.83.5, killed by Sugriva 6.84.28-30; listed among the slain 7.1.16 | 1024, 1149, 1285, 1337 |
| Praghasa | 1100 | 5.44.31-35 (Hanuman) | duels and is killed by Sugriva 6.33.10, 6.33.24 | 1100, 1192 |

Kept apart on purpose: Malyavan's son Virupaksha (row 1363), the quarter-elephant Virupaksha (row 260), the rakshasi Praghasa (row 1070), Vibhishana's minister Praghasa (row 1183), Sumali's son Praghasa (row 1368), the vanara Praghasa (row 1568) and the Uttara counsellor Jambumali (row 1429), each separated by sex, side, patronymic, or an episode with no death to conflict with.
Related doublets kept as two rows because kinship or rank separates them: Mahodara and Mahaparshva, Ravana's brothers killed at 6.58 (rows 1143, 1142), and the ministers of the same names killed at 6.85-86 (rows 1284, 1283); r3 and r4 call the pairs a doublet inside the critical text, and the house-list and Uttara rows (1018, 1020, 1336, 1427) cannot be assigned from the text.

## Homonym and identity decisions (v2)

v1 decisions stand unless listed here (see `STATS.v1.md`).

- Sushena: Tara's father (row 810, now including the Sundara list name of 5.3.15) and the Sushena of the southern party (row 895), kept apart (r2 confirmed, r3 merged the Sundara name).
- Virupaksha: one rakshasa commander (row 1024, v1 rows 1024, 1149, 1285, 1337), Malyavan's son (row 1363) and the quarter-elephant (row 260).
- Jambumali: one row (1028, with v1 1188) and the Uttara counsellor (1429). Praghasa: the commander (1100, with v1 1192), the rakshasi (1070), Vibhishana's minister (1183), Sumali's son (1368) and the vanara (1568). Yupaksha: one row (1101, with v1 1224).
- Simhika the shadow-seizer is the Angaraka of 4.40.26 (r2, 5.1.171; row 1007); Simhika the mother of Rahu (row 1447) stays apart (r4).
- Dadhimukha is Dadhivaktra (r2, r3; row 1120, first at 4.32.11).
- Nikumbhila is one place (row 1240); the goddess reading is commentarial (r3, r4).
- Court priests: the Kashyapa, Gautama and Katyayana of the kingmaker and coronation lists are Dasharatha's court brahmins (rows 42, 512, 351; r1, r4); Gautama's identity with Ahalya's husband (row 301) stays open.
- Elephants: Anjana and Vamana of the 7.31.33 simile are the stocks of 1.6.22 (rows 18, 19; r4, probable).
- Yayati: the simile Yayati and the Ikshvaku-list Yayati are one row (384; r1), matching the treatment of Nahusha (row 380).
- Matanga's ashrama and forest are one place (row 775; r2). Vasvaukasara and Vasvokasara are one name (row 597; r3). Sumeru of Kesari is the Golden Mountain of Kesari (row 1165; r4); identity with Meru (row 428) stays open.
- Malaya is two mountains: the southern range (row 585) and the hill by Rishyamuka (row 1567; r2).
- Kept apart, confirmed by the reviews: Kaushika vs Vishvamitra (7.1.2 vs 7.1.5), Suparshva listed as slain vs the counsellor (6.77.10 vs 6.80.51), the Kalakeya Vidyujjihva vs the sorcerer, Sampati the vanara vs Vibhishana's minister (6.40.29), the two Sushenas, and the two Prasravana-Malyavat pairs (r2: rows 822 and 823 may be one mountain and its ridge; rows 756 and 757 stay apart, 3.60.14).
- Shyeni of 3.13.19 and of śyenīputra (3.13.33) is one (r2). The arrow that kills Khara is Agastya's Brahma-made arrow (r2, 3.29.24-25). Tumburu (row 581) and Viradha (row 633) are one being in two states (3.3.18): cross-referenced, not merged.
- Removed: Shuras (2.102.14, adjective, r1) and Dirghatapas (7.87.2, an epithet of Vishvamitra, r4).

## Open review items

- 61 rows carry a `review` note (open identity, merge-on-name or reading question).
- Tier: 235 tier 1 rows (57 beings) against a plan of ~60 principals.
- Name-only merges still open (v1 list, plus r2 and r4 additions): Nahusha, Kalakarmuka, Mahamalin, Bhasakarna, Matta, Vajramushti, Suptaghna, Yajnakopa, Samhradi, Vikata, Sampati (minister), Nikumbha (the Sundara and Uttara counsellors), Kandu, Soma, Sarama, Shailusha, Bahlika, Gokarna, Rohini, Lakshmi; Naraka (row 690, r2); Vishvavasu (row 578, r4); Ambarisha (row 334, r1).
- Pairs still kept apart pending review: Alambusha (579 vs 287), Arishtanemi (1514 vs 250; r2: 3.13.9 lists Arishtanemi and Kashyapa as two Prajapatis), the four messengers vs ministers of the same names (517/21, 518/23, 521/27, 520/25; r1: probably the same men, the text does not say), Gaya (1407 vs 604), Chaitraratha (542 vs 744), Durmukha (1361 vs 1139), Shatrunjaya (1319 vs 467; r1: one or two elephants open), Shri (783) vs Lakshmi (566), the Mahodara and Mahaparshva list rows (1018, 1020, 1336, 1427), Yajnashatru (1198 vs 727), Suparshva (1366 vs 1276), Vajra (118 vs 782), Bharadvaja (3 vs 493), Golden Mountain (1165) vs Meru (428), Avindhya (1086) vs Aviddha (1178; r3: probably one counsellor).
- Schema hygiene (r1), left for the build validator: rows 68 and 347 both author the Rama and Sita marriage (reverse authoring); rows 57 and 202 both carry child-of Aditi from 1.28.9; object rows 81, 88, 89 carry bonds although bond subjects must be persons.
- Unrecorded in the ledger (candidates, not errors): the hundred daughters of Kushanabha by Ghritachi (1.31.9, married to Brahmadatta 1.32.21-23; r1); a divine or emanation bond of Kartikeya to Shiva and Uma (1.35.17, 1.35.23; r1); the abducted women who curse Ravana (7.24.15-16; r4); Shukra and Proshthapada by Kubera (7.15.12; r4); Shveta and Suratha as half-brothers by unnamed mothers (7.69.4; r4).
- Simile-implied spouse bonds: r3 dropped two with no kin term (Suvarchala 5.35.27, Rohini 5.31.6) and left Rohini 5.35.26 and Shachi 5.57.9 standing as borderline; a ledger-wide rule for simile-implied bonds is needed.

## Not in the critical text

Popular episodes and names the sweeps looked for and did not find, with the reviewers' re-checks (r1 to r4 searched the e-text again within their ranges).

- Lakshmana Rekha: k3 sweep, 3.43: no protective line. Consolidation: rekhā occurs once, as candrarekhā (5.13.18). r2: 3.43.30-37, Lakshmana commends Sita to the forest deities and leaves; rekhā has 0 word-initial hits. r3: confirmed (5.13.18 only).
- Shabari's tasted berries: k1, k3 and k6b sweeps. r1: only śabaryā pūjitaḥ in the summaries (1.1.46-47, 1.3.14). r2: 3.70.13, she has gathered forest food (vividhaṃ vanyaṃ saṃcitam); no ucchiṣṭa, badara or tasting in 3.69-70.
- The squirrel at the bridge: k6a sweep, 6.2.9 and 6.15.20-31. r3: nothing in 6.15, and no name-inscribed stones.
- Ahalya turned to stone: k1 sweep, 1.47-48 (cursed to live unseen, on air, in ashes; it is Rambha who becomes a rock, 1.63.11-14); k7 sweep, 7.30.19-35. r1: no śilā, śailī, pāṣāṇa or upala in 1.47-48.
- Shanta as Dasharatha's daughter: k1 sweep, 1.8-1.10. r1: confirmed, with the evidence listed under Contradictions.
- Sunayana, mother of Sita and Urmila: k1 sweep, 1.70-1.72. Consolidation: one hit, the adjective sunayanam (5.34.37). r1, r3: confirmed.
- Urmila's sleep: k2 sweep, 2.28 and 2.110.51. r1: confirmed; the name occurs in 6 verses (v1 "7 hits" counted occurrences), one of them the gandharvi (1.32.12).
- Shravana as the ascetic boy's name: k2 sweep, 2.57-2.58. r1: 0 hits in both sargas.
- Kevat washing Rama's feet: k2 sweep, 2.44-2.46 and 2.78-83. r1: no kevaṭa; kaivarta only for the fishermen in Bharata's train (2.77.15) and Guha's boat crews (2.78.7); nāvika at 2.46.65.
- Aditya Hridaya: k6b sweep, 6.91-6.97; consolidation 0 hits. r4: 0 hits; Agastya in 6.59-6.116 only at 6.97.4, 6.103.14, 6.111.22.
- Ahiravana / Mahiravana: Consolidation: 0 hits. r4: 0 hits in the whole e-text.
- Makaradhvaja: Consolidation: 0 hits. r4: confirmed.
- Sulochana, Indrajit's wife: k6b sweep, 6.60-6.80 (his mother mentioned unnamed, 6.80.13). r4: 0 hits.
- Kalanemi: k6b sweep, 6.61 and 6.89. r4: 0 hits.
- Dronagiri as the herb mountain: k6a and k6b sweeps. r3: Drona is a mountain in the milk ocean (6.40.31). r4: droṇa has no hit in 6.59-6.116; the mountain is auṣadhiparvata.
- Hanuman opening his chest: k6b sweep. r4: 6.116.68-72 is the gift of the necklace only.
- Angada's foot challenge: k6a sweep. r3: 6.31.72-78 has the four rakshasas shaken off and the pinnacle broken, no foot.
- Vibhishana kicked by Ravana: k6a sweep. r3: 6.10.1-12 has insult only; he leaves with four rakshasas.
- Kakasura (or Jayanta) as the crow's name: k2 and k5 sweeps. r1: kāka and vāyasa have 0 hits in kanda 2. r3: none in 5.36 or 5.65; the bird is vāyasa, son of Shakra by hearsay (kila).
- Lava and Kusha's battle with Rama's army: Consolidation check of 7.82-7.88. r4: the horse is released at 7.83.1 and nothing in 7.82-88 mentions its capture or a battle.
- Vajradamshtra's sortie and death: k6a sweep. r3: he is among the six wounded survivors at 6.34.19 (the hit at 5.35.38 is an adjective of Hanuman).
- Jahnu drinking the Ganga: k1 sweep. r1: 0 hits; jāhnavī in 12 verses.
- Siradhvaja as Janaka's personal name: k1 and k3 sweeps; consolidation 0 hits. r1: confirmed.

Added by the reviewers:

- The sword Chandrahasa (r4): 0 hits; at 7.16.25-31 Shiva gives Ravana his name and leave to go, no weapon.
- A Shiva-linga at the bridge and a halt at Kishkindha on the return (r4): absent from 6.111.1-31; Kishkindha is only pointed out (6.111.14).
- Named deva fathers of the vanara hosts at 1.16 beyond Surya (Sugriva) and Indra (Vali) (r1): the vulgate list (Brihaspati, Kubera, Vishvakarman, Agni, the Ashvins, Varuna, Parjanya, Vayu) is not at 1.16; the critical text gives such fathers only later, mostly in Shardula's report (6.21.20-28).
- Hanuman in Bala after the frame (r1): hanumat, māruti, vāyuputra, pavanātmaja have 0 hits from 1.5 to 1.76.
- Birth asterisms of the four brothers (r1): punarvasu, puṣya, karkaṭa have 0 hits in 1.17.
- Shakuntala after the Menaka episode (r1): 0 hits. Shunahshepa's mother (r1): not named, and no word of Vishvamitra as his maternal uncle (1.60.11-21, 1.61.4).
- Lakshmana recognising only the anklets (r2): 4.6.9-19, Rama alone identifies the garment and ornaments; nūpura has 0 hits in kanda 4.
- Hanuman carrying the brothers on his shoulders (r2): 4.4.25 jagāmādāya tau; no pṛṣṭha or skandha in 4.4.
- Rikshabila as the cave's name (r2): 0 hits; the cave is mahābila (4.49.7).
- Ravana not touching Sita, or a shadow Sita (r2): 3.47.15-19, he seizes her by the hair and thighs; no māyāsītā or chāyāsītā in 3.40-54.
- Vali's boon of taking half his enemy's strength (r2): not in 4.8-24; his garland from Indra is at 4.11.37.
- A curse making Hanuman forget his strength, a Shiva portion, or a share of Dasharatha's payasa (r2): none in 4.65-66; Jambavan simply rouses him.
- Lankini, the guardian goddess of Lanka (r3): laṅkinī has 0 hits and 5.3 has no encounter at the gate.
- Mahaparshva's counsel to take Sita by force and Ravana's account of the curse over Punjikasthala (r3): puñjikasthalā occurs only at 4.65.8 (Anjana's former name); Mahaparshva has no speech between 6.9.1 and 6.27.17.
- Trijata as kin of Vibhishana (r3): only an aged rakshasi (5.25.4). Sarama's husband (r3): none named in 6.24-25 (the gandharva wife of Vibhishana is at 7.12.22). Drumakulya (r3): 0 hits.
- Present in the critical text and worth recording (r2): Indra's gift of food to Sita, as Nishakara's prophecy (4.61.8-10); Rama shoots Vali from cover (4.14.1, 4.16.25).

## E-text readings to check against the printed Baroda edition

Moved to `ledger/PRINT-CHECKS.md`: every item any reviewer or the consolidation says needs the printed edition, with locator, e-text reading, suspected reading and reason (each reading mechanically confirmed present at its verse).

## Verification

```sh
python3 tools/apply-reviews.py
node tools/check-locators.mjs ledger/ledger.v2.csv --locator-col first_locator --only-problems
node tools/check-locators.mjs ledger/kinship.csv --name-col subject --locator-col locator --only-problems
```

- first_locator: 1547 rows, 1547 exist, 0 missing (exit 0).
- kinship locators: 1023 statements, 1023 exist, 0 missing (exit 0).
- Name matching is informational; kinship.csv carries English subject names, so most of its rows report level none.
- apply-reviews.py fails loudly if a review line does not match a v1 statement or field value, if a merge would create a duplicate or self bond, or if any output cell contains an em dash.
