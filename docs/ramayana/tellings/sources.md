# Later tellings: e-texts and editions for the sweep

This file records, for seven tellings of `content/tellings.yaml`, the search for an electronic text whose numbering agrees with (or maps to) the registered edition, the check that could be made against a scan of that edition, and whether the telling could be swept.
It was written on 2026-12-15 for phase 3 of [`../design.md`](../design.md).
E-texts, scans and indexes are kept in the desk's working directory (`corpus/<telling-id>/`, each with a `SOURCE.md`), never in this repository.

| Telling | Registered edition | E-text | Verdict | Swept |
|---|---|---|---|---|
| `adhyatma` | Baij Nath 1913 (English) | sanskritdocuments.org, Sanskrit | sweepable with a mapping | yes: [`adhyatma.md`](adhyatma.md) |
| `bhavabhuti-uttararamacarita` | Belvalkar 1915 (English) | Sanskrit Wikisource | sweepable with a mapping | yes: [`bhavabhuti-uttararamacarita.md`](bhavabhuti-uttararamacarita.md) |
| `paumacariya` | Jacobi and Punyavijaya 1962, part I (part II, 1968, registered 2026-12-17) | the edition's own scan OCR | swept from the OCR; Part II registered, not swept | Part I, reviewed: [`paumacariya.md`](paumacariya.md) |
| `ravishena-padmapurana` | Pannalal Jain 1958, volume 1 | the edition's own scan OCR | sweepable now, from the OCR, with difficulty | no |
| `tulsidas` | Lutgendorf 2016 | sanskritdocuments.org (Gita Press numbering) | blocked: the edition's numbering cannot be checked | no |
| `krittivasa` | Chattopadhyay 1946 (Bengali) | the edition's own scan OCR | blocked: the edition numbers no verses; needs a page scheme | no |
| `reamker` | Jacob 1986 (English) | none found | blocked: no e-text, no scan | no |

## adhyatma

- Searched: GRETIL (its catalogue lists no Adhyatma Ramayana), Sanskrit Wikisource (only the Bala and Ayodhya kandas), sanskritdocuments.org, archive.org (editions with Hindi and Sanskrit commentaries, the 1913 translation, its 1974 reprint).
- Found: the sanskritdocuments.org ITRANS files of all seven kandas (`doc_raama/adhyaatmaRam*.itx`), 4,248 verses in 65 sargas; licence in the file header: personal study and research only, no reposting.
  The registered record's scan (archive.org `adhyatmaramayana0001unse`, the 1974 reprint) is lending-only, but the 1913 printing itself is open as `in.gov.ignca.24134`.
- Verification: Baij Nath numbers the verses of each chapter, and his chapters are the e-text's sargas. Twenty-two places compared on the scan, every chapter's last number compared, and a fuzzy name test over the whole text show the two numberings agree except at seven local places where a half-verse or long verse is counted differently; those are mapped (details in the method note).
- Verdict: sweepable with a mapping. Swept: 603 rows, 472 statements (607 before review merged four figures split in two rows).

## bhavabhuti-uttararamacarita

- Searched: GRETIL (no Uttararamacarita), sanskritdocuments.org, Sanskrit Wikisource, archive.org, GitHub mirrors of Sanskrit texts.
- Found: Sanskrit Wikisource, seven act pages (revisions of 2016 and 2018), with stanza numbers; it names no source edition (a commentator's closing verse and page references show it was typed from a printed commented edition); CC BY-SA 4.0. Wikisource also has a scan-backed edition with Viraraghava's commentary (177 unproofread pages), not used. The registered edition's scan is open (archive.org `ramaslaterhistor00bhav`).
- Verification: Belvalkar numbers stanzas afresh in each act. Every stanza of the e-text was read beside Belvalkar's stanza of the same number: acts 1, 2, 4 and 6 agree; acts 3, 5 and 7 differ by one from a fixed point, and those are mapped. Belvalkar's readings differ from the e-text's in a few names (Lomapada, Chitrakunja, Kraunchavata, Bhandayana), and his are kept.
- Verdict: sweepable with a mapping. Swept: 138 rows, 56 statements.

## paumacariya

- Searched: GRETIL (it has Svayambhu's Apabhramsha Paumacariu, a different text, but not Vimalasuri's Prakrit Paumacariya), the Indology list (a 2017 request for a searchable text went unanswered in what could be found), jainqq.org (page images of the same Prakrit Text Society volumes with page OCR), archive.org.
- Found: no independent e-text. The registered edition's own scan (archive.org `in.ernet.dli.2015.327807`, Part I, 1962) is open, and its OCR side file (`_djvu.txt`, 3.3 MB) carries the Prakrit gathas with their verse numbers and running heads (uddesa.verse) and the Hindi translation with its verse numbers. Part I runs to uddesa 59 (the index finds exactly 59 colophons, the last on leaf 428); Part II (1968) was not registered at the time of this search (see "Not swept" below).
- Verification: the OCR is of the registered edition, so its numbering is the edition's by construction; the readings are noisy (sample of uddesa 44: the gathas and their numbers are readable, many aksharas are wrong), so every reading would have to be confirmed on the page image or against the Hindi translation of the same page.
- Verdict: sweepable from the OCR, with the page images to settle readings; the mechanical check is built on uddesa.verse from the OCR's verse numbers.
- Swept and reviewed: Part I (uddesas 1-59), from the OCR index (`tools/paumacariya.mjs`) with the Hindi translation and the page images, then checked by an independent review; see [`paumacariya.md`](paumacariya.md).
- Not swept: Part II (uddesas 60-118, Prakrit Text Society Series 12, 1968). It was registered on 2026-12-17 as `src.jacobi-1968-paumacariyam-part-2`, with the `uddesa.verse|uddesa` locator scheme; its scan (archive.org `dli.ernet.445115`) is open and has an OCR side file (`_djvu.txt`, 2.8 MB), so it can be swept as Part I was.

## ravishena-padmapurana

- Searched: GRETIL, sanskritdocuments.org, archive.org, jainqq.org.
- Found: no independent e-text. The registered edition's scan (archive.org `in.ernet.dli.2015.344438`, volume 1, 1958) is open, with an OCR side file (4.5 MB) of the Sanskrit text and Hindi translation, verse numbers after each verse and colophons naming the parvan (legible through parvan 16 in a sample, garbled in places after that).
- Verification: as for the Paumacariya, the numbering is the edition's own; the Sanskrit OCR is noisier than the Hindi, and the volume's extent (which parvans) has to be read from the page images.
- Verdict: sweepable from the OCR, with more page-image reading than the Paumacariya. Not swept. Needs: an index builder for parvan.verse, the volume's parvan range confirmed, and volumes 2 and 3 registered if the sweep is to cover the whole text.

## tulsidas

- Searched: GRETIL (it points to the Sanskrit Documents input of the Ramacaritamanasa, "by a group of volunteers at Ratlam", one file per sopana), the Murty Classical Library pages, archive.org.
- Found: the e-text with the usual Gita Press numbering by kand, doha and chaupai; the registered edition's only scan on archive.org (`epicofram0000tula`) is lending-only, and its text files return HTTP 401.
  The publisher's pages say only that each volume prints "the most widely accepted edition" of the Awadhi text; the publisher lists seven volumes, while the source record describes four (2016-2018).
- Verification: none possible: Lutgendorf's numbering could not be seen, so no place could be compared. The Awadhi text itself is readable, so language is not the obstacle.
- Verdict: blocked. Needs: access to the printed volumes (or a non-lending scan) to compare ten places and confirm whether Lutgendorf follows the Gita Press numbering; and the source record corrected to the full set of volumes.

## krittivasa

- Searched: Bengali Wikisource (no Krittivasi Ramayana, only essays about the poet), archive.org.
- Found: the registered edition's scan (archive.org `in.ernet.dli.2015.352329`, Prabasi Press, 1946) is open and its Bengali OCR is good (sample read in the Adi Kanda: Ratnakar and Narada, clean payar couplets).
  The edition prints the poem in couplets under episode headings and numbers neither couplets nor sections, so no verse locator exists to check.
- Verdict: blocked for a verse-level sweep. Needs: a decision on a locator scheme for this edition (kanda and printed page, or kanda and episode heading), registered as a `locatorScheme` on the source record, and an index from the OCR keyed by page; the Bengali can then be read directly.

## reamker

- Searched: archive.org, the web (Khmer digital libraries, the Institut bouddhique), the Royal Asiatic Society.
- Found: no e-text of the Khmer Reamker, and no scan of Jacob's 1986 translation (it is in copyright; the source record has no URL).
- Verdict: blocked. Needs: the printed translation or the Khmer edition in hand, and a reader of Khmer for the text itself; a sweep from Jacob's English alone would not meet the rule that a telling in another language is swept only from its own text.

## Remaining

Three tellings are swept (Adhyatma, Uttararamacarita, and Part I of the Paumacariya; Part II of the Paumacariya is registered and waits for its sweep).
One can be swept now from the scan of its own edition, with an OCR-based index and page images to settle readings: Ravishena's Padmapurana.
Three are blocked: the Ramcharitmanas until Lutgendorf's numbering can be seen, the Krittivasi Ramayana until a page-based locator scheme is decided, and the Reamker until the text or the translation is available.

## Review

An independent review (2026-12-15) checked the verdicts on the five unswept tellings against archive.org's item metadata and GRETIL's catalogue, and found them accurate.
The four scans are as described: the Paumacariya part I (OCR 3.3 MB, its last colophon the 59th pavva), the Padmapurana volume 1 (OCR 4.5 MB, a colophon of parvan 16 legible), the Krittivasi Ramayana (open, OCR with no verse numbering found), and Lutgendorf's volume (lending-only).
GRETIL lists Svayambhu's Apabhramsha Paumacariu and the Ratlam input of the Ramacaritamanasa, and has no Paumacariya of Vimalasuri, Adhyatma Ramayana or Uttararamacarita.
The samples said to have been read in the OCR were not kept in the desk's corpus, so the readings themselves could not be rechecked.
