# Later tellings of the Mahabharata: sweeps, sources and attributed motifs

This directory records how other works tell the epic, for the comparison layer of phase 7 of [`../design.md`](../design.md).
It follows the Ramayana desk's method ([`../../ramayana/ledger.md`](../../ramayana/ledger.md), "Telling sweeps").
It was written on 2026-12-23; the links to the archive were brought up to the records of 2027-01-01.
A telling is never described as a deviation from the epic: a sweep says only where the two state the same, something different, or where the critical text is silent.

## Sweeps

| Telling | Edition | Rows | With an archive record | Statements | Same | Differs | Not in the critical text |
|---|---|---|---|---|---|---|---|
| [`bhasa-plays`](bhasa-plays.md) | Devadhar, 1962 | 73 | 60 | 27 | 24 | 0 | 3 |
| [`venisamhara`](venisamhara.md) | Kale, 1936 | 76 | 61 | 17 | 16 | 0 | 1 |
| [`kiratarjuniya`](kiratarjuniya.md) | Cappeller, 1912 | 35 | 25 | 6 | 6 | 0 | 0 |
| [`shishupalavadha`](shishupalavadha.md) | Durgaprasad and Sivadatta, 1905 | 47 | 41 | 8 | 6 | 0 | 2 |
| [`abhijnanashakuntala`](abhijnanashakuntala.md) | Kale, 1969 | 39 | 19 | 10 | 9 | 0 | 1 |
| [`ghata-jataka`](ghata-jataka.md) | Fausboll, volume IV | 44 | 15 | 25 | 3 | 5 | 17 |
| [`jinasena-harivamshapurana`](jinasena-harivamshapurana.md) | Pannalal Jain, 1962 (partial) | 71 | 53 | 31 | 10 | 16 | 5 |

## Columns

`<telling>.csv`: `row, name_en, name_telling, kind, subkind, first_locator, ledger_row, entity_or_node, tier, status, notes`.
`<telling>-kinship.csv`: `stmt, subject_row, subject, bond, role, parentage, target_row, target, locator, speaker, ce_stmt, relation_to_ce, notes`.

- `ledger_row` is empty: the sweeps were made before [the ledger](../ledger.md) was committed, and have not been mapped to its keys.
  Where `entity_or_node` is a record, the ledger's own `entity_id` leads to the key.
- `ce_stmt` therefore holds the critical text's own locators for the same bond, as the archive's records cite them, and not a statement number.
- `entity_or_node` is an archive id, or `node:<slug>` for a figure, place or episode without a record.
- `speaker` is a person id, or a name where the character has no record.
- `relation_to_ce` is `same`, `differs` or `absent-in-ce`.
- A note that says "not in the epic" means that the parallel episode of the critical text does not have it; it does not claim a line-by-line search of all eighteen books.

## Motifs traced to a source

The design contract lists famous motifs to attribute.
Each was looked for in the critical text by machine and then in a text that has it.

| Motif | Where it was read | Record |
|---|---|---|
| Ganesha as scribe | Not in the critical text or in the edition's Appendix I as the electronic files give it; Sukthankar, Prolegomena, pages LXXI and LXXV, calls it a late insertion in some Devanagari manuscripts | `person.vyasa` |
| Abhimanyu in the womb | Kashiram Das, Bengali, page 606 of the 1925 edition; the critical text says only that his father taught him the way in (7.34.18-19) | `person.abhimanyu` |
| The name Bhanumati | Venisamhara, acts 1 and 2 | `person.duryodhana` |
| Shakuni's dice of bone and his motive | Sarala Das, Odia, Adi Parva, pages 468 to 471 of Mohanty's edition | `person.shakuni` |
| Barbarika | Skanda Purana 1.2.60 (his birth and name, verse 67), 1.2.61 and 1.2.66; the name does not occur in the critical text | `person.barbarika` |
| Iravan's sacrifice | Bharata Venba, Udyoga book, verses 423 to 431; Villiputturar, pages 307 and 308 | `person.iravat` |
| Vrishaketu | Jaimini's Ashvamedhika Parvan, chapters 1 (first named, 1.59), 2, 4, 37 and 40; the critical text has no son of Karna of this name | `person.vrishaketu` |
| Draupadi mocking Duryodhana | Duryodhana says it himself in the critical text (2.46.27-30), and the narrator does not; the Bhagavata Purana has the women laugh (10.75.38) | `event.duryodhana-in-maya-hall` |
| Radha | Venisamhara 1.2; absent from both critical texts; unnamed in the Bhagavata Purana (10.30.24-29) | `person.krishna` |

None of the regional passages rests on a translation or a secondary source.
The Odia passage was read on the page images of Mohanty's edition, because its OCR is unusable; the Bengali and Tamil passages were read in the OCR of the scans named in the source records.
A second reader checked the Odia pages 468 to 471 on the page images, Kashiram Das page 606 and the two Tamil passages in the OCR, and Jinasena 45.35-48, 45.134-146 and 46.26-37 on the page images, on 2026-12-23.

One saying was not found in any text opened: the taunt that a blind man's son is blind.
It is not in the critical text, its apparatus, the Bhagavata Purana, or, by a keyword search, the chapters on the hall in the Bengali and Hindi Bharatas.

## Works cited for a motif and not swept

- Jaimini's Ashvamedhika Parvan: the Gita Press text is open and could be swept from its OCR.
- Skanda Purana, Kaumarika Khanda, chapters 59 to 66: the story of Ghatotkacha and Barbarika could be swept from the 1909 printing and the Sanskrit Wikisource text, whose numbers agree at the five verses of chapter 66 compared.
- Bharata Venba and Villiputturar: open scans with usable OCR; a sweep needs a reader of Tamil.
- Sarala Das: page images are clear and the OCR is poor; a sweep needs a reader of Odia.
- Kashiram Das: a clear scan with usable OCR; a sweep needs a page index, since the edition numbers no verses.
- Sabal Singh Chauhan's Hindi Mahabharat (archive.org `in.ernet.dli.2015.349283`) also has Abhimanyu learn the array in the womb, in its Drona book; its title page could not be read, so it is not registered.
- Bhagavata Purana and Vishnu Purana: the Krishna books are the largest gap; both have electronic texts, and the Vishnu Purana's is made from Pathak's critical edition (Vadodara, 1997-1999), which is not yet registered.
- Shriharsha's Naishadhacharita: no electronic text was found in the GRETIL mirror.
- The Old Javanese Bharatayuddha and Arjunawiwaha are registered; a title search of archive.org found no open text of the first, and the second was not searched for.

## Reproducing the checks

The electronic texts came from the INDOLOGY mirror of GRETIL on GitHub, the archive.org scans named in the source records, and Sanskrit Wikisource.
None of them is in this repository, for their licences.
For the five tellings with an electronic text a script tested that every locator exists and that the name stands at its place; each method note lists the exceptions.
