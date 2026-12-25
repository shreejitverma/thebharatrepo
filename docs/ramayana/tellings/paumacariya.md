# Paumacariya of Vimalasuri: telling ledger, method

The telling `paumacariya` (content/tellings.yaml) swept for phase 3 of [`../design.md`](../design.md), as the critical text was swept for [`../ledger.md`](../ledger.md).
These files are working documents for editors and are not built into the site.

| File | Holds |
|------|-------|
| [`paumacariya.csv`](paumacariya.csv) | 751 rows: the named beings, places and objects of uddesas 1-59, and 162 episodes |
| [`paumacariya-kinship.csv`](paumacariya-kinship.csv) | 451 kinship and bond statements |

## The telling

The Paumacariya is a Jain telling in Prakrit, told by Gautama, Mahavira's disciple, to King Shrenika of Magadha, who doubts the stories other poets tell of Ravana (2.97-119, 3.1-16).
It is recorded here as its own tradition, in its own terms:

- Ravana, his house and the Vanaras are vidyadharas, men of the world who master vidyas, not demons or monkeys; the house names come from the islands the Rakshasas guard and the vanara on the Vanara banners (5.251-258, 6.86-90).
- Rama is called Pauma (Padma) and is the eighth Baladeva; Lakshmana is the eighth Vasudeva (Narayana) and Ravana the eighth Prativasudeva (5.154-156, 20.199-203); the table of contents names the discus arising for Lakshmana and his killing of Ravana (1.79), and Lakshmana lifts the Koti rock of which it was foretold that its lifter would kill Ravana (48.99-109); the killing itself falls in Part II.
- Kumbhakarna does not sleep six months (8.58-60), Ravana vows never to take a woman who does not consent (14.151-153), Vali renounces and is not killed by Rama (9.42-105), Sita has a twin brother, Bhamandala (26).

A row is matched to a row of `ledger.csv` only where the identity is clear, and the note says why; a figure who shares a name and nothing else is not matched (Shambuka, Riksharaja, Marici, the god Dhanada), nor one whose identity in the critical text runs through a figure the telling keeps apart (Jayanta, son of the vidyadhara Indra; Ahalya, Anandamali's wife; Nalakubara, the vidyadhara Indra's lokapala).
Events are matched where the telling's episode stands in the critical text's place (the Koti rock for the sala trees, the slaying of Sahasagati for the shooting of Vali), and the note says how they differ.
No note calls the telling a deviation; "differs" in the statements only records that the two texts state different things.

## Edition

The registered edition is `src.jacobi-1962-paumacariyam-part-1`: Jacobi's edition revised by Muni Punyavijaya, with a Hindi translation, Part I (Prakrit Text Society Series 6, Ahmedabad, 1962), locator scheme `uddesa.verse|uddesa`.
Every locator is a place in that edition: a verse (`7.96`), a run in one uddesa (`44.39-46`), or a whole uddesa (`1`).
Part I holds uddesas 1-59, from the invocation to the third day of the war (the binding of Sugriva and Bhamandala by Indrajit and Meghavahana).
Part I does not cover uddesas 60-118 (Part II, 1968, Prakrit Text Society Series 12): Lakshmana struck by Ravana's spear and Vishalya, the death of Ravana at Lakshmana's hand, the return to Saketa, the later life of Sita, Lavana and Ankusha, Lakshmana's death and Rama's release.
A second volume would need its own source record; none was registered.
The table of contents of uddesa 1 names some Part II events (1.84-88); those few figures are recorded at their place in uddesa 1 and no further.

## Text basis and licence

No independent e-text of Vimalasuri's Paumacariya was found (GRETIL has Svayambhu's Apabhramsha Paumacariu, a different text).
The text was read, and the mechanical check runs, on the OCR side files of the registered edition's own scan (archive.org `in.ernet.dli.2015.327807`, Digital Library of India), so the numbering is the edition's by construction.
The OCR of the Devanagari is noisy; readings were settled by the edition's Hindi translation of the same verse and, where it mattered, by the page image.
The item carries no licence, and the edition is presumably in copyright; the OCR, the index and the page images stay in the desk's working directory, and no gatha or translation is quoted here (STYLE.md section 20).
Provenance, hashes and encoding notes are in the desk's `corpus/paumacariya/SOURCE.md`; the tool is `tools/paumacariya.mjs`, and the rows are written by `tools/tellings/paumacariya.py` from one data module per run of uddesas.

## Numbering

The index takes each verse marker of the OCR (the number after each gatha) and fixes the numbering uddesa by uddesa: the 59 colophons are the boundaries, and within an uddesa the longest chain of markers whose numbers rise in step with their order anchors the count; a garbled number between two anchors is numbered by sequence (373 verses), and a verse whose marker the OCR lost shares the text of the next (679 verses).
The index has 5,415 verses.
Because the OCR is of the edition itself there is no second numbering to map; the risk is a wrong count where the OCR drops or misreads markers, so places across the volume were read on the scan:

| Place | Page | Leaf | Compared | Result |
|---|---|---|---|---|
| 2.119; 3.1-10 | 18 | 70 | end of uddesa 2; Shrenika's doubts naming Rama, Sugriva, Sutara, Vali | agrees |
| 7.93-106 | 80 | 132 | the necklace, the name Dahamuha (7.96), Bhanukarna, Candranakha, Vibhishana, Vaishravana | agrees |
| 9.69-82 | 110 | 162 | Vali presses Ashtapada (9.76), the name Ravana (9.78) | agrees |
| 17.110-123 | 174 | 226 | Hanuman's fall and names (17.120-121); uddesa ends at 123 | agrees |
| 22.95-109 | 210 | 262 | Anaranya, Dasharatha (22.101), Abhayasena (22.103), Aparajita, Sumitra | agrees; the index had Abhayasena at 22.104, corrected |
| 25.3-9 | 216 | 268 | Pauma's naming (25.8), Lakshmana's birth (25.9) | agrees; the index joined 25.9 to 25.10, and the birth statements were moved to 25.9 |
| 28.113-128 | 235 | 287 | Rama strings the bow (28.118-120), Lakshmana (28.124) | agrees |
| 33.18-32 | 263 | 315 | Shrigupta, Simhodara and Vajrakarna (33.24-25) | agrees; the printed spellings sihodara and vajjayanna were taken |
| 41.70-78; 42.1-4 | 307 | 359 | the name Jadai (41.75), end of uddesa 41 | agrees |
| 44.41-55 | 316 | 368 | Jatayu struck (44.41), Ravana's vow (44.45), Jatayu's death (44.55) | agrees |
| 47.43-57 | 330 | 382 | Vetali, Sahasagati slain (47.47), the thirteen daughters; uddesa ends at 57 | agrees |
| 57.22-36 | 369 | 421 | Hasta and Prahasta slain (57.34), a verse the index numbered by sequence; uddesa ends at 36 | agrees |

Every place agrees with the index's numbering; the two disagreements were places where the OCR had lost a marker, and the locators were corrected.
The page images and their hashes are in the desk's `corpus/paumacariya/print/`.

## How the sweep was done

Each uddesa was read in order, verse by verse, in a transliteration of the OCR (`node tools/paumacariya.mjs read U`), with the Hindi of the same verses where the Prakrit was unclear; every verse a lost marker merged into its neighbour was read with that neighbour.
Rows and statements were written after each uddesa or pair of uddesas.

- One row per named being, place and object, and one per episode at uddesa or multi-uddesa grain, as `SWEEP-BRIEF.md` defines them.
- `name_telling` is the Prakrit name in IAST as the edition spells it (normalised; paüma is written pauma), with alternatives joined by `|` where the telling uses two names for one figure (Rama: pauma, rama; Lakshmana: lakkhana, narayana).
- `first_locator` is the first occurrence outside the table of contents of uddesa 1 (as the ledger preferred narrative first appearances to the summary sargas 1.1-1.4); a figure named only there is located there. Frame mentions count: Ravana is first named in Shrenika's doubts (2.107), born at 7.89.
- `ledger_row` follows the ledger, and so does `entity_or_node` for a matched figure, place or object, and for a matched episode that is the same act by the same figures (as the ledger stands after wave 3 and the Mahabharata records of 2026-12-23).
  A matched row keeps an id of its own where the telling changes who acts or suffers, what is done, where, or the thing itself, and its note names the difference: the vidyadhara Yama and Indra (304, 385, 389), Ratnashravas for Vishrava (258, 260), the vidyas for Brahma's boons (263), Vali at Ashtapada for Shiva at Kailasa (333), Sahasrakirana for Kartavirya with the outcome reversed (345), Anaranya's renunciation (350), Madhu's marriage (369), Uparambha (379), Hanuman's birth (444), the Hari and Ikshvaku lines (473, 502), Sita's birth (543), the Vajravarta strung for Shiva's bow broken (555, 556), two weddings for four (557), Bharata ruling from Saketa (586), Dandaka (652), no mutilation (664), Lakshmana fighting Kharadushana (665), Ravana's own cry (667), Sahasagati (690, 692), the Koti rock (698), no burning of Lanka (723), the march for the muster (724) and Sugriva and Bhamandala bound (750).
- A figure of the Jain universal history or of the vidyadhara houses with no counterpart in the critical text has a proposed id or a `node:`.
- Statements use the vocabulary of STYLE.md section 18; `speaker` names the character when the place is a speech (63 statements), including the former births told by a muni or a kevalin.
- Homonyms are kept apart by a qualifier in `name_en` (the deity Indra and the vidyadhara king Indra; Varuna and Yama the gods and the vidyadhara lokapalas; three Meghavahanas; the deity Dhanada and Vaishravana).

## Counts

| Kind | Tier 1 | Tier 2 | Tier 3 | All |
|------|-------:|-------:|-------:|----:|
| being | 40 | 122 | 296 | 458 |
| place | 11 | 31 | 64 | 106 |
| object | 11 | 6 | 8 | 25 |
| event | 79 | 62 | 21 | 162 |
| all | 141 | 221 | 389 | 751 |

- 138 rows are matched to a ledger row (62 beings, 49 events, 21 places, 6 objects); 116 rows name an entity the archive already has.
- 451 statements: child-of 261, spouse-of 85, reborn-as 20, slain-by 18, pupil-of 16, kin-of 14, servant-of 13, boon-from 8, ally-of 7, friend-of 4, devotee-of 2, minister-of 2, charioteer-of 1.
- Against `kinship.csv`: 38 same, 40 differs, 373 absent-in-ce (most statements concern figures the critical text does not have).
- Counts after the review below.

## Check

`node tools/paumacariya.mjs check` resolves every locator in the index and fails on a missing or malformed one; it also reports, for information, whether a row's name (or a statement's subject or target) occurs in the cited verse, exactly, as a stem, by a fuzzy match on a folded skeleton that tolerates OCR errors, or in the Hindi of the same verse.

Run on 2026-12-15 against the index built that day, after the review below:

- `paumacariya.csv`: all 751 first locators exist (exit 0). Of the 585 rows with a name, 492 match in the cited verse or its Hindi (exact 86, stem 87, prefix 132, fuzzy 152, in the Hindi only 35) and 93 do not.
- `paumacariya-kinship.csv` (with `--rows paumacariya.csv`): all 451 statement locators exist (exit 0); for 388 the subject or target matches in the verse or its Hindi, for 63 neither does.
- `tools/telling-aids/pc_merged.mjs` lists the locators that fall in a group of verses the OCR joined (a lost marker): where the Hindi names the figure in an earlier verse of the group the sweep moved the locator there (18 locators, now at 2.22, 8.38, 8.106, 9.4, 17.47, 22.19, 22.103, 26.4, 33.4 and 39.4), and the two statements of Lakshmana's birth were moved to 25.9 after reading the page image.
  The 39 locators in such groups whose Hindi names no one were all read on the page images in the review: 21 stand, 18 were moved (see Review).

A name that does not match is usually garbled by the OCR, or the figure is present but not named at its first place (the vulture of 41.12 is named Jadagi only at 41.75); the rows were read on the OCR and the Hindi, not taken from the match.

## Left out, and why

- Catalogues of the Jain universal history: the 63 great men of 5.143-157 and 20.1-208 (Jinas with their cities, parents, trees and places of release; Chakravartins, Baladevas, Vasudevas, Prativasudevas, their mothers, cities and gurus) are one event row each; only the figures who act in the story have rows (Rishabha, Ajita, Munisuvrata, Mahavira, Bharata, Sagara, Harishena, Subhauma, Parashurama, Rama, Lakshmana, Ravana).
- Long king lists whose middle names the OCR garbles and that carry no story: the early Ikshvaku kings (5.4-7), the vidyadhara kings (5.15-18, 5.42-46), about fifty Rakshasa kings (5.261-266), the later Vanara kings (6.84-85), the Hari kings (21.8-10), the Ikshvaku kings from Brahmaratha to Kakutstha (22.96-99). The recitation is an event row; its first and last names and every name the narrative uses are rows, with child-of where the text says "son".
- Muster lists of warriors and allies: Ravana's allies (10.20-23), the vanara chiefs (54.20-24, 57.2-19), the vidyadhara cities that send Ravana warriors (55.52-55), the Rakshasa chiefs (56.27-39), the combatants of 59.2-15; Sugriva's thirteen daughters (47.53-55) are one row.
- Doctrinal passages (sermons on karma, the hells, the vows, fasting) have one episode row each and no rows for their terms.
- Some named figures of the former-birth stories that appear once and do nothing are not entered.

## Not done

Part II (uddesas 60-118) was not swept.
It was registered after this sweep as `src.jacobi-1968-paumacariyam-part-2` (2026-12-17), with the `uddesa.verse|uddesa` scheme; its scan is archive.org `dli.ernet.445115`, open, with an OCR side file.
The OCR's verse numbering is checked at the places above and on the 29 leaves read in the review, not verse by verse; a locator near a lost or misread marker should be read on the page image before a content wave cites it.
The rows and statements were written by `tools/tellings/paumacariya.py` from the desk's data modules; the review corrected the CSV files directly (its change log is the desk's `ledger/review/paumacariya-telling-review.tsv`), so a rerun of the generator would undo it unless the data modules are brought in line first.

## Review

An independent review (2026-12-15) read every statement and every row it checked against the OCR and the Hindi of the cited verse, and on the page image where the OCR was garbled or the verse fell in a group the OCR joined (29 leaves: 59, 92, 93, 108, 126, 128, 132, 146, 147, 148, 153, 175, 190, 192, 193, 206, 221, 222, 228, 250, 258, 262, 268, 270, 276, 333, 352, 357, 392).

Checked: all 448 statements (bond, role, parentage, target, locator, speaker, and `relation_to_ce` against `kinship.csv`); all 141 tier 1 rows; a sample of 23 tier 2 rows (every tenth) and 26 tier 3 rows (every fifteenth); all 128 `ledger_row` matches, and every unmatched row whose kin are matched; the 39 locators in joined groups that the sweep left unconfirmed; and every note, for its tone toward the telling.

Statements, by verdict (26 corrected, 3 added, 422 correct as written):

| Verdict | Count | Statements |
|---|---:|---|
| relation_to_ce | 12 | PC005, PC129, PC351 (same), PC168, PC182, PC433, PC446 (differs), PC060 (no statement named); PC111, PC113, PC271 (same, after the identity fixes), PC230 (absent-in-ce) |
| wrong-locator | 12 | PC025, PC171, PC208, PC276, PC297, PC346, PC399, PC401, PC402, PC406, PC409, PC411 |
| wrong-target | 1 | PC069: the page image of 5.260 makes the Rakshasa king Sugriva the son of Saparikirti, Jitabhanu's son |
| wrong-bond | 1 | PC231: Ravana calling the released Indra his brother is a declared bond, now friend-of |
| added | 3 | PC449 (Saparikirti son of Jitabhanu), PC450 and PC451 (the second rebirth of a pair whose statement named only one) |

Rows, by verdict (27 corrected, 1 added):

| Verdict | Count | Rows |
|---|---:|---|
| wrong ledger_row | 1 | 149: Bhagiratha pointed at ledger row 263, the quarter-elephant Bhadra; now 267 |
| identity | 7 | 203 Sukesha and 462 Jamadagni matched (their sons were matched as their sons); 388 Jayanta, 398 Ahalya and 380 Nalakubara kept apart (namesakes whose identity in the critical text runs through the god Indra, Gautama and Kubera); 26 the Ramayana of unnamed poets not matched to Valmiki's poem; 32 the golden deer, a being, not matched to an event row |
| wrong-locator | 17 | 3, 4, 5, 107, 241, 242, 247, 292, 299, 305, 364, 405, 406, 450, 471, 614, 704 |
| name | 1 | 412: the edition reads Kittimai (Kirtimati) at 15.6, 17.5-7, 18.25 and 18.28; Ketumati is Jacobi's earlier reading |
| wording | 1 | 27: the frame episode no longer calls one telling "the true story" |
| added | 1 | 751 Saparikirti (5.260) |

The 39 unconfirmed locators, read on the page images: 21 stand (5.50; 5.260; 7.97 twice; 13.8; 13.35 six times; 17.48; 21.17; 22.50 twice; 25.16 five times; 26.10) and 18 were moved (1.85 to 1.84 for Lava and Vajrajangha; 5.42 to 5.41 twice; 7.14 to 7.11 twice; 7.45 to 7.44; 8.140 to 8.139; 8.160 to 8.158; 8.240 to 8.239; 11.65 to 11.64; 14.5 to 14.4 twice; 18.22 to 18.20; 36.5 to 36.4; 39.120 to 39.119; 41.48 to 41.43-44; 49.22 to 49.21).

No note compares the telling unfavourably with Valmiki or calls it a deviation; notes that say what the critical text has instead do so as a plain record, and the telling's own polemic against other poets (2.116, 3.15) is reported as its own statement.
Bonds of service are recorded as the text names them (bhicca, servant); where the critical text has minister for the same pair the statement now says differs.

Residual doubts: Janamejaya of Champa (8.156-204), who gives his daughter to Harishena, has no row; Jambumali stays matched to the critical text's Jambumali on his name and his fight with Hanuman, though his father differs; Kanaka and Subhadra stay matched to Kushadhvaja and Mandavi by their place (Janaka's brother and his daughter, Bharata's bride), not by name.
