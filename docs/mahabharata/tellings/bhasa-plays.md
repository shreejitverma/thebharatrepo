# Six Mahabharata plays ascribed to Bhasa: telling sweep

The Urubhanga, Karnabhara, Dutavakya, Dutaghatotkacha, Madhyamavyayoga and Pancharatra are six works, and the archive has a telling row for each (`bhasa-urubhanga` and so on).
They contradict one another: in the Pancharatra Duryodhana gives the kingdom back, and in the Urubhanga he dies in the war.
One sweep covers them because one edition prints them.
These files are working documents for editors and are not built into the site.

| File | Holds |
|------|-------|
| [`bhasa-plays.csv`](bhasa-plays.csv) | 73 rows: figures, places, objects and episodes |
| [`bhasa-plays-kinship.csv`](bhasa-plays-kinship.csv) | 27 kinship and bond statements |

The columns and the rule for `relation_to_ce` are in [`sources.md`](sources.md).

## Edition

C. R. Devadhar, Plays Ascribed to Bhasa (Bhasanatakachakram), Poona Oriental Series 54, registered as `src.devadhar-1962-plays-ascribed-to-bhasa`.
Its locator scheme names the play, `Urubhanga.63`, and for the Pancharatra also the act, `Pancharatra.3.25`.
Prose has no number, so it is cited by the verses it stands between.

## Text read, and its licence

The Sanskrit was read in the OCR of the edition's own scan (archive.org `in.ernet.dli.2015.406449`), which is noisy but legible at the verses cited.
GRETIL's electronic Dutavakya (Creative Commons BY-NC-SA 4.0) was used beside it for that play.
A. C. Woolner and Lakshman Sarup's translation, Thirteen Trivandrum Plays (1930-1931), was read for the sense and is not copied or cited.

## Numbering

The numbers are Devadhar's.
They agree with Woolner and Sarup's in the Urubhanga, Karnabhara, Dutavakya and Dutaghatotkacha, and in acts 2 and 3 of the Pancharatra.
In act 1 of the Pancharatra Devadhar is two lower from about verse 18 (his 1.31 is Woolner's 1.33).
At the end of the Madhyamavyayoga he is one lower (his 1.49 is Woolner's 1.50).

## How it was read

All six plays were read through in translation, and every place cited in a record or in the rows of tier 1 was then found in the Sanskrit.
A play has no narrator, so `speaker` names the character; the soldiers who report the mace duel have neither a record nor a name, and the two statements taken from them (BH006 and BH007) have no speaker.

## Counts

| Kind | Tier 1 | Tier 2 | Tier 3 | Total |
|---|---|---|---|---|
| being | 21 | 12 | 17 | 50 |
| place | 1 | 1 | 1 | 3 |
| object | 2 | 3 | 2 | 7 |
| event | 12 | 1 | 0 | 13 |
| total | 36 | 17 | 20 | 73 |

59 rows name an archive entity that exists, and 14 are name-only.

Statements: 15 `child-of`, 5 `spouse-of`, 4 `pupil-of`, 1 `slain-by`, 1 `cursed-by`, 1 `boon-from`.
Against the critical text: 24 `same`, 0 `differs`, 3 `absent-in-ce`.

## Where it differs from the critical edition

- Urubhanga: Duryodhana forgives and repents, his parents, wives and a small son Durjaya come to the field, and he dies before the night raid.
  In the epic he abuses Krishna, his parents are at Hastinapura, and he dies after hearing of the raid (10.9.50-57).
- Karnabhara: the gift of the armour falls on the day of the last battle, and Karna is slow to take the spear.
  In the epic it falls in the forest years, and he asks for the spear (3.284-294).
- Dutavakya: Duryodhana holds court alone, looks at a painting of Draupadi's humiliation, and faces Krishna's weapons in person.
- Dutaghatotkacha: Ghatotkacha is an envoy on the evening of Abhimanyu's death.
- Madhyamavyayoga: Bhima meets his son in the forest and ransoms a brahmin boy.
- Pancharatra: Drona asks for half the kingdom as his fee, Abhimanyu fights on the Kuru side and is captured by Bhima, and the war never happens.

## In the records

Claims on Duryodhana, Karna, Ghatotkacha, Bhima, Abhimanyu, the eighteenth day, the peace mission, the gift of the armour and the cattle raid.
Bonds: Ghatotkacha's parents, spoken by him in the Madhyamavyayoga.

## Check results

Every locator is inside the verse range of its play (Urubhanga 66, Karnabhara 25, Dutavakya 56, Dutaghatotkacha 52, Madhyamavyayoga 52, Pancharatra acts 56, 72 and 26).
The names were not checked by machine, because the OCR garbles them; the places were checked by eye.

## Left out

- The Balacharita, on Krishna's childhood, which belongs with a sweep of the Krishna books.
- Unnamed servants, soldiers and cowherds, and the gods named only in similes.
- The question of authorship, which is on the text record.

## Review

Not yet reviewed by a second reader.
