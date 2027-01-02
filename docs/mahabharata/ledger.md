# Mahabharata ledger: method

The ledger is the completeness list of the Mahabharata desk (phase 3 of [`design.md`](design.md)).
It names every being, group, place, object, tale and event of the Pune critical edition of the Mahabharata and of the critical edition of the Harivamsha, with the place it is first named, every kinship or bond statement the texts make, and every genealogy or list they recite.
It is a working document for editors, not content: nothing under `docs/` is built into the site, and no page, export or search index reads these files.

<!-- figures:state -->
Every chunk is drafted and reviewed.
<!-- /figures:state -->

## Files

<!-- figures:files -->
| File | What it holds | Rows | Size |
|---|---|---|---|
| `ledger.csv` | One row per named being, group, place, object, tale or event. | 16,230 | 3.18 MB |
| `kinship.csv` | One row per distinct kinship or bond statement, with every place that makes it. | 18,555 | 2.33 MB |
| `lineages.csv` | One row per recited genealogy or list, with its members in order. | 2,967 | 0.63 MB |
<!-- /figures:files -->

`ledger-stats.md` stands beside them: counts by kind, tier, book and bond, the state of every chunk, and the keys that may be wrong.
One script writes all four and the figures on this page; none of them is edited by hand.

### `ledger.csv` columns

- `key`: the stable name of the being in every file, a slug of the English name, with `~` and a qualifier when several beings share the name (`janamejaya~parikshit-son`).
  A party the text leaves unnamed has a key such as `unnamed~vidura-mother`, and `unnamed` is `true`; so it is for a thing or a group that only a description names, such as Vishnu's conch.
- `name_en`, `name_iast`, `other_names_iast`: the archive's English spelling, the IAST form as the text prints it, and the other names and epithets the chunks met.
- `kind`: `person`, `deity`, `group`, `place`, `polity`, `object`, `weapon`, `tale`, `event` or `other`.
- `qualifier`: what tells the being from its namesakes, where the key list says it.
- `first_locator`: the first place at which a chunk recorded the being by name, in the critical text where any row has one, otherwise in the apparatus or the Harivamsha.
  A statement of `kinship.csv` may refer to the being at an earlier place, by a patronymic, as one of a group or in a range.
  It may be a range, several places separated by `; `, or a whole chapter or passage (`6.42-43`, `1 App.I.28`).
- `role`: what the being does, from the first chunk that gives it more than a mention, cut to about 160 characters.
  It is empty for an event or a tale whose `name_en` already says what happens.
- `kinship`: how many statements of `kinship.csv` have the being as subject, or as either party where the bond reads the same both ways.
- `tellings`: every telling that names the being, recites it in a genealogy or list, makes a statement about it or has it speak: `mbh-ce` (the constituted text), `mbh-ce-apparatus` (its star passages and Appendix I), `harivamsha-ce` and `harivamsha-ce-apparatus` in the same way.
- `tier`: 1 for the 57 principals on the desk's list, 2 for every other being with a role, 3 for a being that is only listed or mentioned in passing.
- `entity_id`, `status`: the archive's record of the being, and how sure the match is: `exists` (a verse or a bond in common, or read by hand), `by name` (only the name agrees, or another being has a better claim to the record) or `none`.
  Several keys have one record where it tells of a pair or a group, or where it says that men of one name may be one.
  A being that a record only mentions, such as a namesake, has `none`.
  Each event, text and object of the archive's Mahabharata records was matched by hand to the key that stands for it; the smaller events a record tells on the way, such as the single fights of a day of the war, have `none`.
  A person or place that shares its name with others gets a record only when a cited verse or a bond fits, when the record states the kinship the key adds (`kausalya~rama-mother`), or when it was matched by hand; look the name up before you take `none` as a gap.
- `origin_mode`, `origin_locator`: a birth that is not an ordinary one, and where the text tells it.
- `mentions`: at how many different places the chunks name the being; not a count of its occurrences in the text.
- `chunks`, `review`: the chunks that name the being, and whether all (`reviewed`), some (`partly reviewed`) or none (`unreviewed`) of them were reviewed.

### `kinship.csv` columns

One row is one statement, however many verses make it.
A bond that reads the same both ways (`spouse-of`, `ally-of`, `friend-of`, `sworn-friend-of`, and `kin-of` for siblings, twins, cousins and siblings-in-law) is one row, whichever party a verse names first.
`kin_relation` says what the target is to the subject, as in STYLE.md section 18.5, and a tie between elder and younger is written from the younger: `abhimanyu kin-of krishna, maternal-uncle`.
Only where no verse says which kind of uncle or aunt is meant does the row run from the elder, with `nephew-niece`.
A statement is distinct by all of the columns from `subject` to `telling`, so what the constituted text and the apparatus both say, or what is said once outright and once by a patronymic, has a row for each.

- `stmt`: the id of the statement, which is the id of its first row in the chunks (`m050-K0002`).
- `subject`, `bond`, `target`, `role`, `parentage`, `patronymic`, `portion`, `kin_relation`, `status`, `telling`: who is what to whom, in the vocabulary of STYLE.md section 18.
  One bond is the ledger's own: `descended-from`, for a people, a house or a land and the forefather whose line it is.
  That one person descends from another, with the parents between left out, is no row here: it stands in `lineages.csv` as a member with `~`.
  `patronymic` is `true` when only a patronymic says so, and `status` separates what is stated from what is denied, contested, conditional or foretold.
- `event`: the event or tale in which it happens, mostly for `slain-by`, also for curses, boons and births; several are separated by `;`.
- `stated_at`: every place that makes the statement, separated by `; `.
  `@` and a key name the character who says it (`1.177.14@dhrishtadyumna`); a place without `@` is the narrator's.
  Places joined by a comma were recorded together for one reading of the statement, and a speaker after the last of them goes for all (`1.140.4-6,1.142.7@hidimba~rakshasi`).
  A star or Appendix number without a line (`1.48.6*435`) means the whole passage, and a letter belongs to the number (`4 App.I.4D`).
- `differs`: the statements it disagrees with, each of which names it in turn: those a chunk noted, and two fathers or two mothers by birth in one telling, unless one of them is a group, which may include the other.
  An empty cell does not prove agreement: other disagreements, and those between tellings, are listed only where a chunk saw them.
  Both are kept, each with its own places.
- `review`: as in `ledger.csv`.

### `lineages.csv` columns

One row is one recitation: a genealogy, or a list such as the hundred sons of Dhritarashtra.
Two recitations of one line are never merged, even where they agree.

- `recitation_id`, `recitation`: its id, and its kind where the chunks give one (`verse-genealogy`, `prose-genealogy`, `catalogue`, `incarnation-list` or `narrative`, several joined by `;` where its parts differ), otherwise `genealogy` or `list`.
- `locators`: its first and last place in the order of the text.
- `members`: `position=key` in the order recited.
  A key alone is the first member or a child, `~` before it marks a descendant and `+` the next in a list or a succession.
  `<` and a number give the position of the parent, and `mother:` and `begetter:` name them where the recitation does, several joined by `+` when it gives them together.
  A child with `mother:` and no number has no father among the members: the verse names none, or names one from outside the line as `begetter:`.
  After `~`, `<` and a number give the forebear the member descends from, with the generations between left out, who is a parent only where `kinship.csv` has a `child-of` statement for the two.
  A `~` without a number has no single forebear among the members, such as the houses that spring from all the sons of a line together.
  After `+`, `<` and a number give the member this one follows or belongs to, which is a parent only where `kinship.csv` has a `child-of` or `descended-from` statement whose subject is this member and whose target is that one.
- `review`: as in `ledger.csv`.

## Text basis

The ledger is read from the critical edition of the Mahabharata (Poona: Bhandarkar Oriental Research Institute, 1933-1966), registered as `src.sukthankar-1933-mahabharata-critical-edition`, and from the critical edition of the Harivamsha (Poona, 1969), registered as `src.vaidya-1969-harivamsa-critical-edition`.
A locator is `parvan.adhyaya.verse`; `1.50.19*42.1` is line 1 of star passage 42 after verse 1.50.19, `1 App.I.41.8` is line 8 of passage 41 of the first book's Appendix I, and `HV` before a locator means the Harivamsha.

The sweep used electronic texts of the two editions as finding aids, John D. Smith's for the Mahabharata.
They are never cited, and neither they nor any index built from them is committed to this repository or shipped on the site.
The chunks' notes quote words of the electronic texts, so they stay in the desk's working directory and only the columns above are committed.

## How the ledger was built

1. The pilot swept 1.57-1.123 and settled the columns and the rules (`ledger/SPEC.md` in the desk's working directory).
2. The rest of the critical edition was cut into 184 chunks of about 380 verses, and the Harivamsha into 16.
   For each chunk one model read every verse, star passage and Appendix passage of the range in Sanskrit, and recorded the beings, the statements and the recitations.
   A validator checked the columns, the vocabulary and the keys, and that every locator exists in the index of the edition; a name that is not in the cited verse or within two verses of it needs a note saying why.
3. A model other than the drafter then reviewed the chunk against the Sanskrit and corrected it.
   Most reviews were made by a newer model of the drafter's own vendor; the table under [Reviewers](#reviewers) counts them.
   Each review records what it read in full, what it sampled and what it changed.
4. After the reviews a Claude model corrected single rows where a later reader had found a slip, each at its verses; on 2027-01-01 these were 111 rows of 21 chunks, most of them parents missing in a genealogy.
   No second model has read these corrections.
5. The desk's `sweep/assemble.py` merged the chunks into the files above.
   It rewrites merged keys through `aliases.csv`, gives a statement one row with all its places, and matches the beings to the archive's records.
   It refuses to write the files while a chunk is not reviewed by another model, or while a key is defined nowhere.

### Progress

<!-- figures:progress -->
| Part | Chunks | Drafted | Reviewed by another model |
|---|---|---|---|
| Critical edition, pilot (1.57-1.123) | 1 | 1 | 1 |
| Critical edition, the rest | 184 | 184 | 184 |
| Harivamsha | 16 | 16 | 16 |
<!-- /figures:progress -->

<!-- figures:summary -->
The 201 drafted chunks name 16,230 beings, places, things and stories, of which 8,986 are persons, deities or groups.
They hold 34,661 kinship rows, which make 18,555 distinct statements; a character makes at least one of the rows in 10,173 of them.
16,230 rows of `ledger.csv` rest on reviewed chunks only, 0 on some, and 0 on none.
<!-- /figures:summary -->

### Reviewers

<!-- figures:reviewers -->
| Drafted by | Reviewed by | Chunks |
|---|---|---|
| claude-opus-5-5 | claude-opus-5-6 | 165 |
| claude-opus-5-5 | gemini-4-carbon | 16 |
| claude-opus-5-5 | gpt-codex | 12 |
| gpt-codex | claude-opus-5-5 | 5 |
| grok-4.7 | gemini-4-carbon | 1 |
| grok-4.7 | gpt-codex | 2 |

In 165 of the 201 reviewed chunks the reviewer was another model of the drafter's own vendor, which may share its blind spots; in the other 36 it was a model of another vendor.
<!-- /figures:reviewers -->

## Limits

- The models that drafted and reviewed the chunks are not Sanskritists of record.
  A statement taken from the ledger into the archive is read again in the edition, like any other claim.
- Chunks were drafted side by side, so one being can have two keys and one key can hold two beings.
  The doubtful keys were decided by the verses, never by spelling alone, and two fathers for one man in two passages count as a disagreement of the text, not as two men.
  A Claude model made these decisions; on 2027-01-01 a Codex model read the 606 made by then against the verses and disputed 11, and after a second reading all 11 were changed.
  The decisions made after that reading, also by a Claude model, have not been read by a model of another vendor: nine in the rewrites that followed it, and in the rewrite for the sixth release 18 keys merged, 13 uses split off and 16 doubts added or restated.
- The matches by hand between keys and records (`entity-map.csv`, 558 rows) are a Claude model's as well, and nobody else has read them.
  They compare the role and the verses of the key with the record, and a record of the Ramayana's figure or place was taken for the epic's where nothing in the two speaks against it.
- `ledger-stats.md` lists the questions the verses leave open and the doubts nobody has read; the checks see shared parents, spouses and killers, spellings, kinds and sexes, and miss a namesake who differs in none of these.
- `role`, `name_en` and `first_locator` come from single chunks, and the first chunk to give a role is not always the one that matters most.
- `mentions` depends on how many statements the chunks wrote, so it ranks beings only roughly.
- The ledger has no column for Sorensen's headwords or for the upaparvan: the cross-check against his Index has not been done.
- Readings of the electronic text have not been checked against the printed edition, as those of the [Ramayana ledger](../ramayana/ledger.md) were.

## Rebuilding the files

The chunks, the tools and the corpus live in the desk's working directory, outside this repository, as they do for the Ramayana.
From that directory:

```sh
python3 -I sweep/assemble.py --repo <checkout>            # report only: ledger/ASSEMBLY.md and ledger/collisions.csv
python3 -I sweep/assemble.py --repo <checkout> --gaps     # also ledger/gaps.md, the beings with a role and no record
python3 -I sweep/assemble.py --repo <checkout> --write    # the files of this directory and the figures on this page
python3 -B sweep/selftest_assemble.py                     # the script's own tests
```

The same input gives the same output, and `ledger-stats.md` carries a digest of the input.
A decision about a key is recorded in the desk's `ledger/` directory, each with its reason and the verses it rests on, and the files are then written again:

- `aliases.csv`: two keys are one being, and the first becomes the second.
- `splits.csv`: one key holds two beings, and the uses of one chunk, or the rows it names, get a key of their own.
- `identity.csv`: a doubt that was read and changes no key: the key is one being although its rows disagree, two keys stay apart, or the verses leave the question open.
- `entity-map.csv`: the archive's record of a being, or that it has none, or only a place in another's.
  It comes before the script's own matching: a being read as having no record does not keep one from its namesake.
