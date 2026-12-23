# Adhyatma Ramayana: telling ledger, method

The telling `adhyatma` (content/tellings.yaml) swept for phase 3 of [`../design.md`](../design.md), as the critical text was swept for [`../ledger.md`](../ledger.md).
These files are working documents for editors and are not built into the site.

| File | Holds |
|------|-------|
| [`adhyatma.csv`](adhyatma.csv) | 603 rows: every named being, place and object of the text, and its 274 episodes |
| [`adhyatma-kinship.csv`](adhyatma-kinship.csv) | 472 kinship and bond statements |

## Edition

The registered edition is `src.baijnath-1913-adhyatma-ramayana`: Baij Nath's English translation (Allahabad: Panini Office, 1913), whose chapters are the sargas of the text and whose verses are numbered within each chapter.
Every locator is a place in that edition, written kanda.chapter.verse (`3.7.25`), a run in one chapter (`3.7.25-30`), a chapter or run of chapters for an episode (`6.6-7`), or several of these joined by `;`.
The source record has no `locatorScheme`; none was added, because the episode forms and lists would need a scheme of their own and no record cites the source with a locator yet.
The record's link is a lending-only reprint; the 1913 printing itself was read on the Digital Library of India scan (archive.org `in.gov.ignca.24134`).

## E-text and licence

The text was read, and the mechanical check runs, on the sanskritdocuments.org ITRANS files of the seven kandas (transliterated by Nagaraj Balijepalli and Vishwas Bhide, proofread by them and others), indexed by kanda, sarga and verse: 4,248 verses in 65 sargas.
Their header allows personal study and research and forbids reposting; the files and the index stay in the desk's working directory, and no verse or translation is quoted here (STYLE.md section 20).
Provenance, hashes, licence text and encoding notes are in the desk's `corpus/adhyatma/SOURCE.md`; the tool is `tools/adhyatma.mjs`.

## Numbering

Baij Nath's chapters are the e-text's sargas, and his verse numbers agree with the e-text's except where a half-verse or a long verse is counted differently.
Those places are mapped, and the CSVs carry Baij Nath's numbers:

| Baij Nath | e-text |
|---|---|
| 1.5.56; 1.5.57; 1.5.58-59; 1.5.60-64 | 1.5.57-58; 1.5.59; 1.5.60; 1.5.61-65 |
| 2.5.72 | 2.5.72-73 |
| 2.9.92 | 2.9.93 (the e-text has no 92) |
| 4.5.62 | 4.5.63 |
| 4.9.27; 4.9.28 | 4.9.27-28; 4.9.29 |
| 6.11.42 | the first of the e-text's two verses numbered 6.11.43 |
| 6.12.82; 6.12.83 | 6.12.82-83; 6.12.84 |

How it was established:

- the last verse number of each chapter in Baij Nath was compared with the e-text's count, and the chapters that differ or whose numbers the OCR garbles were marked;
- for every e-text verse naming one of 33 principal figures, Baij Nath's paragraph of the same number, and the two before and after, were tested for the figure's English name; the same number is the best fit in every chapter, with no run favouring another;
- every cited place in a marked chapter tail was read in Baij Nath (19 places; two needed the mapping, 4.5.62 and 6.12.83);
- these places were read side by side on the scan:

| Place | Page | Leaf | Result |
|---|---|---|---|
| 1.1.17 | 5 | 19 | agrees |
| 1.3.59-66 | 12 | 26 | agrees |
| 1.5.53-65 | 17 | 31 | differs from 1.5.57, mapped |
| 1.7.40 | 22 | 36 | agrees |
| 2.3.30 | 32 | 46 | agrees |
| 2.5.68-73 | 43 | 57 | differs at 73, mapped |
| 2.7.114 | 52 | 66 | agrees |
| 2.9.88-93 | 60 | 74 | e-text lacks 92, mapped |
| 3.4.30 | 70 | 84 | agrees |
| 3.8.20 | 76 | 90 | agrees |
| 4.3.40 | 96 | 110 | agrees |
| 4.5.58-63 | 103 | 117 | differs at 63, mapped |
| 4.6.83-84 | 107 | 121 | agrees |
| 4.9.20-29 | 113 | 127 | differs at 28-29, mapped |
| 5.3.50 | 123 | 137 | agrees |
| 6.5.40 | 143 | 157 | agrees |
| 6.11.41-44 | 166 | 180 | e-text misnumbers 42, mapped |
| 6.12.81-84 | 172 | 186 | differs at 83-84, mapped |
| 6.13.30 | 175 | 189 | agrees |
| 6.16.40 | 187 | 201 | agrees |
| 7.3.53-55 | 198 | 212 | agrees |
| 7.8.30 | 220 | 234 | agrees |

Pages are Baij Nath's printed pages and leaves those of the archive.org scan.
The limit of the check: a half-verse counted differently and made good a few verses later, inside a chapter whose end agrees, would only be seen where a cited verse falls in it; the uncited tails of 2.2, 3.5, 3.6, 3.9, 6.1, 6.15, 7.1 and 7.4 were not read verse by verse.

## How the sweep was done

Four Sanskritists each read one range of the e-text in order, verse by verse, a sarga at a time (Bala and Ayodhya; Aranya and Kishkindha; Sundara and Yuddha 1-10; Yuddha 11-16 and Uttara), following the desk's sweep brief for the critical text adapted to this telling, and recorded every name, place, object, episode and bond statement with the verse that states it.
Each range was checked with `tools/adhyatma.mjs check` before it was handed in.
The ranges were then merged on `entity_or_node`: a figure first named in an earlier range keeps that row, and later rows for it were dropped (227), with their statements redirected to the kept row.
Homonyms stay apart (the vanara Tara and Tara the queen, Madhu of Madhu and Kaitabha and Lavana's father Madhu, the Subahus and the Angadas).
Four figures that the merge left in two rows each, because the ranges gave them different ids, were joined in review (see Review): the illusory Sita, Sushena (the text has one), the milk ocean and the Ikshvaku house.
Three rows were added at the merge for figures that statements need but the text names only by a patronymic or leaves unnamed (Ashvapati, the ascetic boy of the Sarayu and his blind father).
Locators were converted from the e-text's numbering to Baij Nath's with the table above.
Row numbers are the ranges' own (1-195, 1001-1185, 2001-2207, 3001-3247) and keep their gaps; statement ids run A0001-A0472 in text order.

Rows link to [`../ledger.csv`](../ledger.csv) where the critical text has the same figure, place, object or episode (502 of 603), with the reason in notes where names or roles differ.
Statements link to [`../kinship.csv`](../kinship.csv) by `ce_stmt`; 32 statements are `same` without a `ce_stmt` because the critical text states the tie at a verse kinship.csv does not record (such as Brahma's boons), and the note gives that verse.
The frame narrator is Shiva telling Parvati, so a statement in his narration has no speaker, and a statement inside a character's speech names the character (341 statements).

## Counts

| Kind | Tier 1 | Tier 2 | Tier 3 | Total |
|---|---|---|---|---|
| being | 51 | 91 | 67 | 209 |
| place | 16 | 46 | 28 | 90 |
| object | 3 | 18 | 9 | 30 |
| event | 133 | 137 | 4 | 274 |
| total | 203 | 292 | 108 | 603 |

485 rows name an archive entity that exists, and 118 propose one; 56 episodes have no counterpart in the ledger.

Statements by bond: 136 `child-of`, 78 `incarnation-of`, 59 `kin-of`, 46 `spouse-of`, 45 `slain-by`, 21 `boon-from`, 16 `devotee-of`, 13 `pupil-of`, 13 `servant-of`, 10 `cursed-by`, 8 `ally-of`, 7 `minister-of`, 7 `friend-of`, 4 `sworn-friend-of`, 3 `reborn-as`, 3 `purohita-of`, 3 `charioteer-of`.
Against the critical text: 365 `same`, 11 `differs`, 96 `absent-in-ce`.
Among the differences: Viradha cursed by Durvasas and Kabandha by Ashtavakra (Kubera and Sthulashiras in the critical text), Vali becoming Indra at death, Hema's city given by Shiva, Riksharajas as the birth mother of Vali and Sugriva, and Kashyapa a son of Brahma.
A friendship that kinship.csv records as `ally-of` is not a difference when the critical text also calls it a friendship (Guha, the fire pact with Sugriva, Agni and Vayu); those are `same`.
The statements absent from the critical text are mostly this telling's own: Rama and his brothers as Vishnu and his emblems, the gods and their portions among the vanaras, the hymns' devotion, and the teachings given to Lakshmana, Guha, Tara and Kausalya.

Episodes of this telling that the critical text lacks include the Rama Hridaya and Parvati's question (1.1), the illusory Sita who is carried off while the real Sita waits in the fire (1.1.38, 3.7, 6.12-13), the boatman who washes Rama's feet (1.6), Narada's visit (2.1), Sarasvati entering Manthara (2.2), Valmiki's former life (2.6), Kaikeyi's repentance (2.9), Lankini (5.1), Kalanemi (6.6-7), the installing of Rameshvara (6.4), the four rakshasa chiefs and the nectar in Ravana's navel (6.11), the birth of Vali and Sugriva from Riksharajas (7.3) and the Rama Gita (7.5).
Episodes of the critical text this telling omits or folds into others include Vishvamitra's tales on the road, the genealogies, Jabali, the Prajapati genealogy, Sugriva's flight round the earth, the separate sorties of several rakshasa chiefs, Vedavati, Anaranya, Rambha and Nalakubara, and the Shveta, Danda, Ila and Saudasa stories.

## Check results

`node tools/adhyatma.mjs check`, run on 2026-12-15 on the merged files, in Baij Nath's numbering:

- rows: 603 locators, 603 exist, 0 missing; of the 329 rows with a verse locator and a name, 14 do not show the name in the cited verse because the verse names the figure by an epithet, a derivative or inside a compound (each explained in its notes); episodes cite sargas and are checked for existence only;
- statements: 472 locators, 472 exist, 0 missing; 21 name neither figure in the verse's own words (a pronoun, an epithet, or the name in the neighbouring verse), each explained in its notes.

## Left out

- Names used only as epithets of Rama or Vishnu in the hymns (recorded under the figure, not as rows), and gods named only in similes.
- Unnamed figures, except the three added for their statements.
- Kinship the parent links already give.

## Review

An independent review (2026-12-15) read the cited verse of every statement in the e-text, with its neighbours where the note pointed to them, and compared each `ce_stmt` with kinship.csv and, where kinship.csv is silent, with the critical text itself.
It checked the `ledger_row`, identity and `first_locator` of all 497 tier 1 and tier 2 rows (every earlier occurrence of each name was searched in the e-text and the homographs set aside), and of the tier 3 rows it ran the same first-occurrence search over all 110 and read the ledger link of every third (37).
Fixes are in the commits that follow the sweep; the counts above are the corrected ones.

Statements (472 read):

| Verdict | Count | Statements |
|---|---|---|
| correct | 458 | |
| wrong-target | 1 | A0230: Sita as the Lord's maya pointed at Maya the danava; now Yogamaya |
| wrong-bond | 1 | A0225: dasi is `servant-of`, as for the other dasa statements |
| wrong-locator | 1 | A0027: 1.3.62 names Shatrughna and Bharata; now 1.3.61-62 |
| wrong relation_to_ce | 11 | friendships marked `differs` where the critical text also says friend (A0108, A0110, A0268, A0273, A0286, A0343); ties the critical text states outside kinship.csv marked `absent-in-ce` (A0078, A0450, A0314, A0323); A0196 has no counterpart, so `absent-in-ce` |

No statement was found not stated, and no speaker was wrong.
Left as they are, with notes that already say so: the pairing of Mandavi and Shrutakirti with Bharata and Shatrughna (A0064, A0065), which the verse leaves open; Arundhati as Vasishtha's wife from their being named together (A0117); the sage who fathers Kaikasi's sons, unnamed in 7.1.49-57 (A0391).

Rows:

| Error | Count | Rows |
|---|---|---|
| one figure in two rows | 4 | the illusory Sita (22, 3038, whose id was that of Indrajit's illusion), Sushena (1151, 2096), the milk ocean (35, 1038), the Ikshvaku house (115 as a person, 2040); the later rows dropped |
| missing ledger link | 1 | 35, the milk ocean (ledger row 275) |
| wrong first_locator | 4 | 1 Rama (1.1.5), 5 Sita (1.1.2), 2073 Vishravas (1.2.23, tier 3), 3016 Svarga (1.6.26) |
| status `new` with an existing record | 88 | from the ledger's stale statuses |

Mechanical checks rerun after the fixes: rows 603 of 603 locators exist, statements 472 of 472.
The note's figure of 21 statements naming neither figure was not reproduced: a test of the subject's and target's `name_telling` against the cited verses finds 76, most of them epithets, pronouns and names in a neighbouring verse.
Numbering comparisons reopened on the scan and the Baij Nath OCR: 2.9.88-93 (page 60, leaf 74), 4.5.58-63 (page 103, leaf 117) and 6.12.81-84 (page 172, leaf 186); all three agree with the mapping.
