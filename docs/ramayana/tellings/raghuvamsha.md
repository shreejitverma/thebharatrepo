# Raghuvamsha telling sweep: method

This is the phase 3 sweep of the telling `raghuvamsha`, Kalidasa's Raghuvamsha, against the ledger of the Valmiki critical text ([`../ledger.md`](../ledger.md)).
It lists every named being, place, object and episode of the poem with the place it first appears, and every kinship or bond statement the poem makes, each mapped to the ledger where the critical text has the same figure or statement.
It is a working document for editors: nothing under `docs/` is built into the site.
The Raghuvamsha is presented as a telling of its own, a court epic on the line of the Raghus in which the Rama story fills cantos 10 to 15; where it and the critical text state different things, the files record that and nothing more.

## Files

| File | What it holds |
|------|---------------|
| [`raghuvamsha.csv`](raghuvamsha.csv) | 340 rows: beings, places, objects and episodes, in order of first appearance. |
| [`raghuvamsha-kinship.csv`](raghuvamsha-kinship.csv) | 219 kinship and bond statements, in order of locator. |

The columns are those of the phase 3 brief.
`name_telling` is the IAST name as the poem has it; where the poem never uses the archive's name, it is the form the poem does use (Kauśika for Vishvamitra, Gṛdhra for Jatayu, Gautamavadhū for Ahalya, Tāḍakāsuta for Maricha).
`kind`, `subkind` and `tier` follow the ledger; tier 3 is a name with no role beyond a list or a mention.
`entity_or_node` is the ledger's id where `ledger_row` is set, as the ledger stands after wave 3 and the Mahabharata records of 2026-12-23; otherwise it is the archive's id where a record exists, or else a proposed id, with `node:` for tier 3.
`status` is `exists` when the archive has the id (`content/entities`, `content/houses.yaml` or `content/lineages`).

## Edition and e-text

The registered edition is `src.johnstone-1902-raghuvanca`: P. de Lacy Johnstone, The Raghuvança (London: J. M. Dent, 1902), an English blank-verse translation, read on the archive.org scan `raghuvanca0000kali`.
Johnstone numbers his English lines and prints no verse numbers.
The source record now carries `locatorScheme: canto.verse` (its own commit), and its note says the translation is cited by canto.verse of the standard numbering of the poem.

The sweep read the Sanskrit in the GRETIL TEI file of the Raghuvamsha, keyed from A. Scharpé's text (Kalidasa Lexicon, vol. 1, Brugge 1964) with its variant notes.
GRETIL distributes it under the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 licence, so the file and the index built from it stay in the desk's working directory and are never committed, cited or quoted.
Scharpé follows the common recension and keeps Mallinatha's verse numbering; the verses he does not accept are kept beside it under starred and lettered ids (49 inside the cantos, 20 more after canto 19) and are not citable in canto.verse.
The e-text leaves out three verses of that numbering (4.52, 16.14, 16.15), repeats 9.65, and has typos in some names; Johnstone renders the three missing verses in place.
The desk's `corpus/raghuvamsha/SOURCE.md` records the URLs, retrieval times, hashes, licence text and every fault found.

## Numbering check against the edition

Because Johnstone prints no verse numbers, the check asks whether the verse a canto.verse locator names is rendered by Johnstone in the same canto and in the same order.
Twenty places, at least one in each of the nineteen cantos, were found in Johnstone's text and compared with the e-text verse; three were read on the page image, the rest in the scan's OCR, and the page image of each is kept with its hash.

| Locator | What the verse says | Johnstone page (scan image) | Read on | Result |
|---------|---------------------|------------------------------|---------|--------|
| 1.46 | the couple likened to Chitra and the Moon | p. 5 (n56) | image | agrees |
| 1.82 | Nandini comes from the forest as Vasishtha speaks | p. 8 (n59) | OCR | agrees |
| 2.35 | the lion names himself Kumbhodara, Nikumbha's friend | p. 14 (n65) | OCR | agrees |
| 3.21 | the child named Raghu | p. 21 (n72) | OCR | agrees |
| 4.52 | Raghu crosses the Sahya left by the ocean | p. 33 (n84) | OCR | in Johnstone, missing from the e-text |
| 5.36 | the child named Aja | p. 41 (n92) | OCR | agrees |
| 6.71 | Sunanda begins on Kakutstha | p. 55 (n106) | OCR | agrees |
| 7.61-62 | Aja puts the kings to sleep with Priyamvada's weapon | p. 64 (n115) | OCR | agrees |
| 8.29 | the son named Dasharatha, father of Ravana's foe | p. 69 (n120) | image | agrees |
| 9.72 | the king reaches the Tamasa | p. 87 (n138) | OCR | agrees |
| 10.72 | Sumitra bears the twins | p. 96 (n147) | OCR | agrees |
| 11.54 | Rama weds the earth-born princess, Lakshmana Urmila | p. 106 (n159) | OCR | agrees |
| 12.51 | Shurpanakha alone escapes to Ravana | p. 117 (n176) | OCR | agrees |
| 13.36 | the sage who toppled Nahusha | p. 129 (n188) | OCR | agrees |
| 14.31 | the spy asked for the people's talk | p. 140 (n201) | OCR | agrees |
| 15.50 | Shambuka names himself a shudra | p. 154 (n217) | OCR | agrees |
| 16.88 | Kumuda, fifth son of Takshaka | p. 173 (n236) | OCR | agrees |
| 17.5 | Kusha and Durjaya kill each other | p. 174 (n237) | OCR | agrees |
| 18.33 | Pushya gives himself to Jaimini | p. 188 (n251) | OCR | agrees |
| 19.1 | Agnivarna installed, Sudarshana to Naimisha | p. 192 (n255) | image | agrees |

The end of every canto was compared as well: the last lines of each of Johnstone's nineteen cantos render the last verse of the same canto in the e-text (1.95, 2.75, 3.70, 4.88, 5.76, 6.86, 7.71, 8.95, 9.82, 10.87, 11.93, 12.104, 13.79, 14.87, 15.103, 16.88, 17.81, 18.53, 19.57).
So no verse moves between cantos, and the order within each canto agrees at every place checked.
One place disagrees in content: at 18.18 Johnstone names Shila's young heir Kuça and has Unnabha follow Kuça (p. 186, n249, read on the image), while the e-text names no one there and makes Unnabha Shila's son (18.20).
Both are recorded (rows 323 and 324, statement on 18.20), and the point needs a printed Sanskrit edition with commentary.
Johnstone also condenses: canto 19, Agnivarna's pleasures, takes 57 verses into about 80 lines (pp. 192-195), so a locator inside such a passage points to the verse, not to a line of his.
Result: the canto.verse numbering of the e-text is the numbering of the edition's order and cantos; no mapping is needed, and the three missing verses are the only gap.

## How the sweep was done

1. The GRETIL file was indexed by a new tool, `tools/raghuvamsha.mjs` in the desk's working directory (Node, no dependencies, reusing the name matching of `tools/lib/ce.mjs`).
2. All nineteen cantos were read in order, verse by verse, in the main text.
   Each name, its first occurrence, its epithets and every bond statement were noted with the verse.
3. Johnstone's OCR was indexed by page, and each doubtful reading was looked up in his translation (Durjaya as a name at 17.5, the unnamed spy at 14.31, the Pandya city at 6.59, the spellings Agnivarma, Paushya and Dhushitaçva).
4. Each row was matched against the ledger by name and role, and each statement against `kinship.csv`.
5. The rows and statements are written by `tools/raghuvamsha_sweep.py`, which holds the sweep notes and numbers the rows in order of first locator.

Decisions:

- A first locator is the first verse that names the figure, by name or by a clear epithet; the epithet is given in the notes (Ravana first as Paulastya at 4.80, Dasharatha as daśapūrvaratha at 8.29, Sita as the daughter not born of a womb at 11.47).
- Episodes are verse ranges within one canto.
- Names that only serve as standards of comparison in similes (Meru, Airavata in a simile, Atri's eye, Bali and Trivikrama) are not rows.
  A simile is recorded only when it states a bond between figures that are rows here (Skanda as Uma and Shiva's son at 3.23, Jayanta at 3.23 and 6.78, Devasena at 7.1, Vishnu and Indra at 14.59), and its note says so.
- Patronymics and matronymics that name a parent (dāśarathi, saumitri, maithileya, kaumudvateya, māruti, aindri, prācetasa) are statements with parentage `unstated`; house names (rāghava, kākutstha, aikṣvāka, paulastya) are not.
- Four statements use `descendant-of`, which is not a STYLE bond: Dilipa of Manu (1.12) and of Kakutstha (6.74), Pratipa of Kartavirya (6.41), Janaka of Nimi (11.49).
  They correspond to the lineage member link `descendant`, and are kept so the line can be compared.
- Homonyms are kept apart where the poem gives no ground to identify them: the gana Nikumbha (not the rakshasa), Kumuda the naga (not the vanara), the western Trikuta, the eastern Pragjyotisha and the river Lauhitya, the king Kausalya (not the queen), and the later kings Shankhana, Dhruvasandhi, Sudarshana and Agnivarna (see the line below).
  The poem does not identify Nahusha who usurped Indra (row 239) with the Nahusha of Vasishtha's list (ledger row 380); the archive's one record, `person.nahusha`, covers both, so row 239 has that id and no ledger row.
  Two identifications rest on the name only and are marked for review: Matanga (5.53) and Trinabindu (8.79).
- Pracetas appears twice and is two rows: the sacrificer in Patala (1.80) and Valmiki's father through the patronymic (15.63).

## Counts

| Kind | Tier 1 | Tier 2 | Tier 3 | Total | Mapped to a ledger row |
|------|-------:|-------:|-------:|------:|-----------------------:|
| being | 32 | 62 | 75 | 169 | 111 |
| place | 10 | 22 | 50 | 82 | 62 |
| object | 3 | 13 | 6 | 22 | 16 |
| event | 43 | 19 | 5 | 67 | 37 |
| all | 88 | 116 | 136 | 340 | 226 |

216 rows name an entity that exists in the archive; 124 propose new ids.
Of the 114 rows with no ledger row, most are figures and places the critical text does not have: Dilipa's queen Sudakshina, Nandini and Kumbhodara, Kautsa, Indumati, her brother Bhoja and the svayamvara kings, Priyamvada, Harini, Atithi, Kumuda and Kumudvati, the twenty-two kings of cantos 18 and 19, and the peoples of Raghu's conquest.

Statements: 219, of which 34 are spoken by a character.

| Bond | Count | | Bond | Count |
|------|------:|-|------|------:|
| child-of | 112 | | pupil-of | 6 |
| sibling-of | 21 | | cursed-by | 5 |
| slain-by | 20 | | descendant-of | 4 |
| spouse-of | 13 | | purohita-of, boon-from, kin-of | 3 each |
| friend-of | 12 | | ally-of, devotee-of | 2 each |
| incarnation-of | 10 | | servant-of, charioteer-of, reborn-as | 1 each |

Against the critical text: 114 `same`, 19 `differs`, 86 `absent-in-ce`; 133 statements cite a `kinship.csv` id (after the review below).
The 19 that differ are the parentage of Raghu (Dilipa, not Kakutstha), Aja (Raghu, not Nabhaga) and Skanda (Shiva and Parvati, not Agni and Ganga), Dilipa's place below Kakutstha, Ganga as Jahnu's daughter (the critical text makes her Himavat's), and Lakshmana and Shatrughna as twins (the critical text calls Shatrughna the younger).

## The line of Raghu, and Vasishtha's recitations

The poem names its kings as it narrates them, and in canto 18 runs through twenty-one generations in a single passage.
The table gives each king, the verse that makes him his predecessor's child, and what Vasishtha's two recitations of the Ikshvaku line in the critical text (1.69.17-30 at Mithila, 2.102.4-29 at Chitrakuta; ledger rows 359 and 607, lineages `ikshvaku-valmiki-ce-vasishtha-at-mithila` and `-at-chitrakuta`) say of the same name.

| Row | King | Raghuvamsha: child of | Locator | In Vasishtha's recitations |
|----:|------|----------------------|---------|----------------------------|
| 6 | Manu | Vivasvat (patronymic) | 1.11 | named; son of Vivasvat, as here |
| 118 | Kakutstha | (a remote ancestor of Dilipa) | 6.71-74 | named; son of Bhagiratha and father of Raghu, so below Dilipa, not above him |
| 7 | Dilipa | (born in Manu's and Kakutstha's line) | 1.12, 6.74 | named; son of Amshuman, father of Bhagiratha |
| 33 | Raghu | Dilipa and Sudakshina | 3.18, 3.21, 3.67 | named; son of Kakutstha, father of Kalmashapada |
| 79 | Aja | Raghu | 5.36 | named; son of Nabhaga |
| 125 | Dasharatha | Aja and Indumati | 8.28-29 | named; son of Aja, as here; no mother named |
| 159 | Rama | Dasharatha (and the chief queen) | 10.67 | named; son of Dasharatha |
| 271 | Kusha | Rama and Sita | 15.13, 15.71 | not in the recitations; the Uttara Kanda has him as Rama's son (K0999) |
| 307 | Atithi | Kusha and Kumudvati | 17.1 | not named |
| 314 | Nishadha | Atithi and a Nishadha princess | 18.1 | not named |
| 315 | Nala | Nishadha | 18.5 | not named |
| 316 | Nabhas | Nala | 18.6 | not named |
| 317 | Pundarika | Nabhas | 18.8 | not named |
| 318 | Kshemadhanvan | Pundarika | 18.9 | not named |
| 319 | Devanika | Kshemadhanvan | 18.10 | not named |
| 320 | Ahinagu | Devanika | 18.13-14 | not named |
| 321 | Pariyatra | Ahinagu | 18.16 | not named |
| 322 | Shila | Pariyatra | 18.17 | not named |
| 323 | (Kuça, in Johnstone only) | Shila | 18.18 | not named |
| 324 | Unnabha | Shila | 18.20 | not named |
| 325 | Vajranabha | Unnabha | 18.21 | not named |
| 326 | Shankhana | Vajranabha | 18.22 | a Shankhana, son of Kalmashapada, stands two generations below Raghu |
| 327 | Vyushitashva | Shankhana | 18.23 | not named |
| 328 | Vishvasaha | Vyushitashva | 18.24 | not named |
| 329 | Hiranyanabha | Vishvasaha | 18.25 | not named |
| 330 | Kausalya | Hiranyanabha | 18.27 | not named |
| 331 | Brahmishtha | Kausalya | 18.28 | not named |
| 332 | Putra | Brahmishtha | 18.30 | not named |
| 333 | Pushya | Putra | 18.32 | not named |
| 335 | Dhruvasandhi | Pushya | 18.34 | a Dhruvasandhi, son of Susandhi, stands well above Sagara |
| 336 | Sudarshana | Dhruvasandhi | 18.35 | a Sudarshana, son of Shankhana, below Raghu |
| 338 | Agnivarna | Sudarshana | 19.1 | an Agnivarna, son of Sudarshana, below Raghu |

What the two lines share: Manu as the Sun's son, Kakutstha, Dilipa, Raghu, Aja, Dasharatha and Rama; and the order Aja, Dasharatha, Rama.
Where they differ:

- The poem makes Dilipa, Raghu and Aja three straight generations, father to son.
  In Vasishtha's recitations Dilipa's son is Bhagiratha, Raghu is Kakutstha's son and Kalmashapada's father, and Aja is Nabhaga's son, with eleven kings between Raghu and Aja.
- Kakutstha is an ancestor of Dilipa in the poem (6.74) and Dilipa's grandson in the recitations.
- The poem names no king between Manu and Kakutstha, or between Kakutstha and Dilipa; Ikshvaku appears only as the name of the house, and Sagara and Bhagiratha only in allusions (3.50, 4.32, 13.3, 16.34).
- The poem continues twenty-four generations past Rama, from Kusha to Agnivarna; the recitations end with Rama and his brothers.
- Four of these later kings bear names that the recitations give to kings before Raghu: Shankhana, Dhruvasandhi, Sudarshana and Agnivarna.
  Sudarshana is Agnivarna's father in both, but in the poem they are the twenty-third and twenty-fourth generations after Rama, and in the recitations they come three and four generations after Raghu.
  The files treat them as namesakes, with their own ids, and do not identify them with the ledger's rows 367, 375, 376 and 379.
- The poem gives mothers the critical text does not name: Sudakshina (Raghu's), Indumati (Dasharatha's), Kumudvati (Atithi's) and an unnamed Nishadha princess (Nishadha's).

### Would a lineage record be warranted?

Yes, for two passages, and not for the poem as a whole.
A lineage (STYLE.md section 19) is one passage's account of a house; the descent from Dilipa to Kusha is told across seventeen cantos and is better carried by `child-of` bonds of telling `raghuvamsha` on the entities (Raghu, Aja, Dasharatha, Kusha, Atithi), where the parent statements are the narrator's (3.18, 5.36, 8.28-29, 16.6, 17.1).

- Sunanda's presentation of Aja at the svayamvara (6.71-79) is a short recitation in one speech: Kakutstha, then Dilipa born in his house, Raghu his son, Aja Raghu's son.
  A recitation `lineage.ikshvaku-raghuvamsha-sunanda` of house `house.ikshvaku`, source `src.johnstone-1902-raghuvanca` at 6.71-79, would show the reversed place of Kakutstha beside Vasishtha's lists; Dilipa follows Kakutstha with link `descendant`, and the `child` links need the narrator's bonds above.
- Canto 18 is a continuous recitation from Atithi's son Nishadha to Sudarshana (18.1-36), to which 19.1 adds Agnivarna as a member with its own locator.
  A recitation `lineage.ikshvaku-raghuvamsha-later-kings` would be almost all name-only nodes, with Atithi at its head.
  Its later Shankhana, Dhruvasandhi, Sudarshana and Agnivarna should take node keys of their own, not the keys of Vasishtha's lists, since they are not the same members of the line; and the Kuça of Johnstone's 18.18 should wait for a check against a printed Sanskrit edition.

No content records were created.

## Check results

Run on 2026-12-15 against the GRETIL index (`node tools/raghuvamsha.mjs check ... --hints`, and with `--rows` for the statements):

- `raghuvamsha.csv`: all 340 first locators exist; two event ranges (4.1-85 and 16.1-24) span the e-text's missing verses and pass as known gaps.
  Name match for the 273 non-event rows: 159 exact, 77 by declension stem, 28 through the epithet in the notes, 7 by prefix (e-text spellings such as kapiṣām and śūrasenda), 2 none: Uragapura at 6.59, where the e-text's name is corrupt (athorākhyasya), and Johnstone's Kuça at 18.18, which the e-text does not have.
- `raghuvamsha-kinship.csv`: all 219 locators exist.
  The subject or target, or the word the note gives, is found in the verse for 161 statements (94 exact, 34 stem, 30 through the note, 3 prefix); in the other 58 the verse names one party by a pronoun or an epithet only, as at 1.57 (the guru's wife) or 15.96 (Rama's fourth part), and each was read again.
- The pattern `canto.verse` accepts every locator in both files.

## What was left out, and why

- The starred, lettered and kshepaka verses of Scharpé's apparatus: they are outside the canto.verse numbering and cannot be cited in the edition's scheme.
- Unnamed figures with no row of their own: Raghu's queen (Aja's mother), the kings of Anga, Avanti, Kalinga (4.40) and the Pandyas (their countries are rows), Bhoja's priest, Kushadhvaja's two daughters, the bards, Vasishtha's pupil (8.75), the brahmin and his son (15.42), Agnivarna's ministers.
  Their acts are in the episode rows, and Kushadhvaja's daughters in his row.
- Personifications of fortune and speech (Lakshmi as royal fortune, Sarasvati as speech), the seasons, and figures named only as standards of comparison.
- Bond statements about a tree, a place or a house: Shiva's adopted pine (2.36) is kept as a statement, with a note that a bond's target must be a person; Sudakshina's and Kaikeyi's natal houses are in the notes.
- The poem's descriptions of places seen from Pushpaka are rows only where a place is named.

## Review

An independent review (2026-12-15) read every statement and the tier 1 and 2 rows against the GRETIL verses, and corrected the files in three commits.

What was checked:

- All 219 statements: the cited verse and its neighbours were read, the bond, target, parentage and speaker checked, and `ce_stmt` and `relation_to_ce` compared with `kinship.csv`, including a search of `kinship.csv` for any statement between the same two ledger rows.
- Rows: all 88 tier 1 and all 116 tier 2 rows (identity, `name_telling`, first locator, ledger row); all 136 tier 3 rows were screened by searching the index for an earlier occurrence of the name and by their ledger mapping, and 45 of them were read against the verse (the 37 with an earlier hit, and the eight whose notes raise an identity question: Matanga, Trinabindu, Nahusha, Shatakarni, the spy, Kuça, Shankhana, Dhruvasandhi).

Statements, by verdict:

| Verdict | Count |
|---------|------:|
| correct (narrator) | 185 |
| speaker-asserted, speaker already recorded correctly | 34 |
| wrong-bond, wrong-target, wrong-locator, not-stated | 0 |

Corrections to fields of statements whose bond is right:

- Parentage, 5: Sita as Janaka's daughter by `birth` at 12.26, 13.77, 13.78 and 14.74 contradicted the poem's own ayonijā (11.47) and are now `unstated`, like RV095; Tataka as suketusutā (RV088) was `birth` and marked `same` against the critical text's `boon`, and is now `unstated`.
- `ce_stmt` or `relation_to_ce`, 7: the ascetic boy's parents and slayer (RV064-RV066, now K0521-K0523), the crow as Indra's son (RV105, K0828) and Rama and Bharata as brothers (RV134, K0145) were `same` with no id although `kinship.csv` has them; Kusha and Lava born together (RV151) was `absent-in-ce`, but the critical text has both born the same night (7.58.1) and records them as siblings (K1000), so it is now `same`; RV040 cited Dilipa's father (K0313) instead of Kakutstha's place in the line (K0441).

Rows: 5 `wrong-locator`, no wrong identity or ledger mapping found.
The sweep's own rule is the first verse that names the figure, an epithet or a simile included; five rows cited a later verse: Rama (daśakaṇṭhāri at 8.29, not 10.68), Lanka (laṅkeśvara at 6.40, not 12.61), Kaustubha (6.49, not 10.10), Atri (the simile of 2.75, not 13.50) and Yama (the simile of 12.95, not 15.45).
Row numbers were kept so that the statements' references hold; the five rows now stand out of locator order.

Judgements kept, not changed:

- `friend-of` against the critical text's `ally-of` (Jatayu, Sugriva, Vibhishana, Valmiki) and `charioteer-of` against `servant-of` (Matali) are kept as `same`: the critical-text rows were authored as friendships and Matali is Indra's charioteer there too, so the two texts do not state different things.
- RV082 (Lakshmana and Shatrughna as twins) stays `differs`, but the critical text has Sumitra bear the two sons together (1.17.9, a dual) and calls Shatrughna the younger (1.17.19), which a twin may be; `absent-in-ce` would be as defensible.
- `absent-in-ce` means absent from `kinship.csv`: Ravana's boon from Brahma (RV068) is told in the critical text, but `kinship.csv` records no `boon-from` statements.

Numbering, three comparisons reopened: 8.28-29 on the page image n120 (p. 69: Indumati bears one son, Dasharatha, "the Sire of Rama"), 18.18-20 on n249 (p. 186: Shila makes Kuça his young heir and "Unnabha followed Kuça", as the note says) and 15.49-52 in the OCR (pp. 154-155: Shambuka names himself a shudra and is beheaded). All three agree with the table.

Mechanical check, rerun after the corrections: `raghuvamsha.csv` 340 of 340 first locators exist (exit 0; name match exact 158, stem 78, hint 28, prefix 7, none 2, the same two as before); `raghuvamsha-kinship.csv` 219 of 219 (exit 0).

The locator scheme: Johnstone prints no verse numbers, only English line numbers per canto, so a `canto.verse` locator names a verse of Scharpé's (Mallinatha's) numbering and reaches Johnstone only through the order of the passage.
A reader of the registered edition cannot find 18.25 without a concordance, Johnstone condenses (canto 19), and at 18.18 his base text differs from the e-text.
A later pass should either give Johnstone's page beside each locator or register a numbered Sanskrit edition of the poem as the locator edition; until then the citations are verse numbers of a text the archive has not registered.

Unresolved: the Kuça of Johnstone's 18.18 against a printed Sanskrit edition with commentary; the identity of Matanga (5.53) and Trinabindu (8.79) with the ledger's namesakes; Shiva's adopted pine (RV014), whose target is not a person; and the four `descendant-of` statements, which are not a STYLE bond.
