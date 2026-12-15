# Ramopakhyana of the Mahabharata: telling sweep (phase 3)

The Mahabharata's own telling of the Rama story, swept for the Ramayana desk's completeness work (phase 3 of [`../design.md`](../design.md)).
It is the telling `mbh-ramopakhyana` of `content/tellings.yaml`, presented as a telling of its own and compared with the critical text only to record where the two state the same thing, different things, or where the critical text is silent.
Like the ledger ([`../ledger.md`](../ledger.md)), these files are working documents for editors and are not built into the site.

## Files

| File | What it holds |
|------|---------------|
| [`mbh-ramopakhyana.csv`](mbh-ramopakhyana.csv) | One row per named being, place, object and episode (232 rows), in narrative order. |
| [`mbh-ramopakhyana-kinship.csv`](mbh-ramopakhyana-kinship.csv) | One row per kinship or bond statement (122 statements). |

Columns are those of the phase 3 brief: `row,name_en,name_telling,kind,subkind,first_locator,ledger_row,entity_or_node,tier,status,notes` and `stmt,subject_row,subject,bond,role,parentage,target_row,target,locator,speaker,ce_stmt,relation_to_ce,notes`.
`subject_row` and `target_row` are rows of `mbh-ramopakhyana.csv`; `ledger_row` and `ce_stmt` point into [`../ledger.csv`](../ledger.csv) and [`../kinship.csv`](../kinship.csv).
For `kin-of`, `role` holds the relation (grandparent, twin, parent-in-law), as `kinship.csv` does.

## Edition

The Aranyakaparvan, Part 2, edited by V. S. Sukthankar (Poona: Bhandarkar Oriental Research Institute, 1942), volume 4 of the Pune critical edition, registered as `src.sukthankar-1942-aranyakaparvan-part-2`.
Every locator is a place in that edition in its scheme `parvan.adhyaya.verse` (with `P.A.V-V` ranges inside one adhyaya, and several places joined by `; `).
The telling is read at 3.257 to 3.276, 727 verses in 20 adhyayas.
The edition's running heads give the sub-parvan, Draupadiharana, on even pages and the episode title, Ramopakhyanam, on odd pages; 3.257 is the transition in which Janamejaya and Yudhishthira ask the questions that open the story, and it is swept with the rest because the registered range begins there.

## E-text basis and licence

The sweep and the check use the Mahabharata desk's index of the critical text (`mbh-ce-index.json`, "P.A.V" to IAST), built by that desk's `build-index.mjs` from John Smith's current files of the Pune critical text, with GRETIL's 2016 files as a cross-check.
Smith's files are copyright of the Bhandarkar Oriental Research Institute and are distributed only through his statement page; no further licence is given.
So the index and every verse in it stay in the desks' working directories, outside this repository; nothing here quotes a verse.
The index's numbering is the critical edition's own: the desk's build checks that every adhyaya numbers its verses continuously from 1, and its verse counts for 3.257-276 are 10, 16, 40, 15, 55, 41, 43, 73, 30, 68, 54, 40, 14, 29, 27, 26, 33, 31, 69 and 13.
Speaker headings (for example the line naming Markandeya before 3.258.1) are not verses; the index keeps them apart, and the checker reports a name found only there as `exact (speaker)`.

## Numbering verification

Eleven leaves of the archive.org scan of the printed volume (item `in.ernet.dli.2015.407872`) were downloaded and read, spread over the whole range; the printed page number was read from each page footer, since the leaf-to-page offset varies.
On each, the verse numbers printed at the verse ends and the words of named verses were compared with the index.

| Place checked | Leaf | Printed page | What the page shows | Result |
|---|---|---|---|---|
| 3.257.1-8 | n416 | 896 | adhyaya heading 257, the speaker lines of Janamejaya and Vaishampayana, Jayadratha at 2 and 7 | agrees |
| 3.258.12-16, 3.259.1 | n418 | 898 | Vaishravana born of a cow at 12, Nalakubara at 16, the colophon of 258 after verse 16, 259 opening with Markandeya's speaker line | agrees |
| 3.259.5-8 | n419 | 899 | the three attendants at 5, Pushpotkata's sons at 7, Malini and Raka at 8 | agrees |
| 3.261.40-44 | n425 | 907 | the Godavari at 40, Shurpanakha, Khara and Janasthana at 41, her cut nose and lips at 44 | agrees |
| 3.263.35-38 | n434 | 915 | Kabandha falls at 35, the gandharva Vishvavasu and Brahma's curse at 38 | agrees |
| 3.266.40-48 | n447 | 928 | Prabhavati at 40, Sampati the elder brother at 48 | agrees |
| 3.267.41-45 | n454 | 933 | Nala son of Tvashtr Vishvakarman at 41, Nalasetu at 45 | agrees |
| 3.271.5-14 | n466 | 943 | Tara's cry at 5-6, Lakshmana's arrow at 11, the four arms at 14 | agrees |
| 3.273.23-28 | n472 | 949 | Indrajit's head at 23, Avindhya at 28 | agrees |
| 3.275.60-69 | n481 | 958 | Nandigrama at 60, Vasishtha and Vamadeva at 65, the Gomati at 69, the colophon of 275 after 69 | agrees |
| 3.276.11-13 | n483 | 960 | Vaishampayana's speaker line before 13, the colophon of 276 after 13, 277 beginning | agrees |

All eleven agree, including the adhyaya ends of 258, 275 and 276, so the e-text's numbering is taken as the edition's and no mapping was needed.
The scan files, their URLs, times and hashes are kept with the desk's corpus (`corpus/mbh-ramopakhyana/SOURCE.md`); the scan carries no rights statement, so nothing from it is published.

## How the sweep was done

1. Every adhyaya from 3.257 to 3.276 was printed from the index with its speaker headings and read verse by verse, in order, with running notes of each name, epithet, episode and kinship statement and the verse where it stands.
2. Rows were written from those notes.
   `first_locator` is the first verse of the telling that names the figure, place or object, a simile included, as the ledger records it; the notes give the narrative first appearance where it is later.
   An episode carries the verse range it spans.
   `name_telling` is the name in the telling's own form (IAST, stem form); where the first verse names a figure only by an epithet, the notes say so.
3. Each row was matched to the critical-text ledger by name and role.
   Where the names agree and the role is the same figure's, the ledger row is given; where they differ but the role is plainly the same figure's (Prabhavati and Svayamprabha), the row is matched and the note gives the reason; where a namesake plays another part (the Kala mountain, Krathana, the rakshasa band of 3.269.2) it is not matched.
   An episode is matched to the ledger episode that tells the same action, and the notes name other ledger episodes it covers.
   `entity_or_node` is the ledger's id where matched, else a proposed id; `status` is `exists` when `content/entities` has that id.
4. Kinship statements were recorded with the verse that states them.
   The narrator of the telling is Markandeya (Vaishampayana in the frame verses), and a statement in his voice has an empty `speaker`; a character's statement names the character.
   A bond the narrator states is recorded at the first place he states it, and again where a later episode states it afresh (the summary of 3.258.1-3 and the genealogy of 3.258.6-10, then the narrative); each character's assertion is recorded once, at the first place that character makes it.
   A patronymic epithet is recorded only where it is the telling's sole statement of that parent (Hanuman and the Wind, Jatayu and Aruna, Angada and Vali).
   Ties the parent links already give (Rama and Lakshmana as brothers, Bharata and Rama) are not recorded as separate statements.
5. `ce_stmt` and `relation_to_ce` were filled by rule from `kinship.csv`, through the ledger rows of the two persons (desk tool `telling_csv.py`, rule in its docstring): `same` when the critical text states the same bond between the same two figures (and, for parentage, the same kind); `differs` when it gives the same figure another parent or another slayer, or the same pair another kind of parentage or relation; `absent-in-ce` otherwise.
   One statement was set by hand: Vali's father-in-law Sushena (MR087), which the critical text gives through Tara's father (K0715).

## Counts

| Kind | Rows | Tier 1 | Tier 2 | Tier 3 | Matched to a ledger row | Archive entity exists |
|---|---|---|---|---|---|---|
| being | 121 | 32 | 49 | 40 | 91 | 71 |
| place | 27 | 10 | 12 | 5 | 25 | 12 |
| object | 10 | 3 | 5 | 2 | 9 | 3 |
| event | 74 | 33 | 37 | 4 | 68 | 31 |
| total | 232 | 78 | 103 | 51 | 193 | 117 |

122 statements: 43 child-of, 19 slain-by, 14 sibling-of, 11 spouse-of, 9 minister-of, 6 friend-of, 6 boon-from, 4 cursed-by, 3 kin-of, 3 servant-of, 2 incarnation-of, 1 reborn-as and 1 charioteer-of; 37 are a character's assertion.
Against the critical text: 77 `same`, 12 `differs`, 33 `absent-in-ce`.

The statements that differ are the telling's own account of Ravana's house and of the war: Sita as Janaka's own daughter (MR013); Kubera as Pulastya's son by a cow (MR017); Nalakubara given to Kubera by Brahma (MR019); Ravana and Kumbhakarna born of Pushpotkata, Vibhishana of Malini, Shurpanakha of Raka (MR025, MR027, MR029, MR033); Khara and Shurpanakha as twins (MR034); Kabandha's death at Lakshmana's hand (MR059); Prahasta killed by Vibhishana (MR095), Kumbhakarna by Lakshmana (MR105) and Pramathin by Nila (MR107).
Among the statements absent from the critical text are the three attendants given to Vishravas, Brahma's boons and Kubera's curse on Ravana, Vibhishana as Rama's counsellor and Lakshmana's friend, Dundubhi born as Manthara, Vishvavasu reborn as Kabandha, and Dushana's brothers Vajravega and Pramathin.

## Check results

Run on 2026-12-15 with the Mahabharata desk's `check-locators.mjs` (name column `name_telling`):

- `mbh-ramopakhyana.csv`: 232 of 232 first locators exist, 0 missing or malformed (exit 0).
  Of the 158 named rows (the 74 episode rows carry no name), 152 match at the cited verse: 149 exactly or by declension stem, one by prefix only (Vishravas, nominative viśravā at 3.258.14), and two in the speaker heading printed before the verse (Janamejaya, Vaishampayana).
  The other six are explained in their notes: Sita is Janaki at 3.258.1, Aja stands as the nominative ajo, Brahma is prajāpati at 3.258.11, Agni is havyavāha at 3.260.1 and named in the next speaker heading, Vayu is only in anilātmaja at 3.264.23, and Nila stands inside a compound at 3.267.19.
- `mbh-ramopakhyana-kinship.csv`: 122 of 122 statement locators exist (exit 0), checked with the subject, target and speaker names as alternatives.
  At 18 places none of the three names stands in the cited verse because the verse uses an epithet or a pronoun (saumitri, dhaneśvara, anilātmaja, mārutātmaja, she, he); each note names the epithet or the verse that names the figure.

## What was left out, and why

- Unnamed beings: the cow who bears Vaishravana, Kubera's guhyaka, the water rakshasi Hanuman kills, the crow of the reed story, the four ministers of Sugriva and of Vibhishana, the four rakshasas Angada kills, the sons the gods beget.
  The ledger records named figures only.
- Groups that are not one figure (yakshas, gandharvas, kimpurushas, golangulas, the house of Pulastya), except the Pandavas and the Maruts, who are named as such.
- Asterisms used only for timing (Pushya at 3.261.15, the star of Vishnu at 3.275.65) and the star-deer of a simile (3.262.19).
- Eponyms present only inside patronymics or house names (Raghu, Kakutstha, Pulastya's house), since no verse speaks of them.
- Kinship words used by courtesy or without a named party: Jatayu's daughter-in-law for Sita (3.263.2), Rambha as a vadhū without saying whose (3.264.59), Sita's "your father" to Ravana (3.265.22), Lakshmana's "father" (3.263.28), Lakshmana as Sita's husband's brother (3.262.25, derivable), and Brahma calling Rama son (3.275.29).
- The apparatus: star passages and Appendix I of the Aranyakaparvan were not swept; the telling here is the constituted text only.
