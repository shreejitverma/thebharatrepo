# Independent review of Hindi wave 3

Review date 2026-12-14.
The batch `staging/hi-wave3` was drafted by `gemini-4-carbon` and reviewed independently against the English records in `content/entities/polity`, `_content/science` and `content/learning`.
All 59 translations keep `review.status: draft` and `review.author: gemini-4-carbon`.
They still need a human Hindi reader before any file moves to `reviewed` (STYLE.md, section 10).

## Counts

| Type | Files on disk | Read line by line | Corrected | Deleted | Merged |
| --- | ---: | ---: | ---: | ---: | ---: |
| Polity entities | 38 | 38 | 5 | 0 | 38 |
| Science articles | 5 | 5 | 5 | 0 | 5 |
| Learning paths | 16 | 16 | 13 | 0 | 16 |
| **Total** | **59** | **59** | **23** | **0** | **59** |

No file was untranslated, truncated or half in English, so none was deleted.
Every field was present, in the English order, with list lengths matching the English.

## Review coverage

- Every file was read in full, field by field (entities and learning paths) or block by block (articles), against the English record, instead of the 30% sample of earlier waves.
- For every learning-path quiz, the Hindi question, each choice and each explanation were read against the English choice in the same position, with the English `correct` flag shown beside it.
  All 87 questions keep the correct choice in its English position, and no explanation contradicts its choice.
- Articles were split into paragraph blocks and compared one to one (17, 14, 17, 17 and 18 blocks); every citation and internal link is unchanged, as the validator also confirms.
- All 59 files were script-checked for Latin runs of 20 or more letters, Latin letters inside Devanagari words, Devanagari digits, em and en dashes, Latin full stops after Devanagari, decade forms (`के दशक`) and per-field digit strings against the English.
  The only Latin runs are ids, citation keys, link slugs and the quoted map-plate legends that the English also quotes.
  Every `के दशक` corresponds to a ten-year decade in the English (750s, 970s, 1180s, 1320s, 640s, 1340s, 1640s, 1730s, 870s); the centuries `1300s and 1400s` and `1500s` are rendered as चौदहवीं और पंद्रहवीं and सोलहवीं शताब्दी.
  Every digit mismatch the script flagged was a century or small number written in Hindi words (चौथी शताब्दी, तीन, बारह), checked by hand.

## Notable corrections

- Added intensifiers removed: "their wealth" had become अपार धन-संपदा (nanda-dynasty kids); "many more died" after Kalinga had become कई गुना अधिक (many times over); "a single wrong syllable would be noticed" had gained तुरंत; "its big questions" had gained दार्शनिक; Indian mathematics "better attested" had become कहीं बेहतर.
- Wrong words: wootz ingots "forged into blades" were said to be cast (ढाला); Atharvaveda "charms and spells" against fever were rendered as अभिचार (hostile sorcery); "who set" shared brick standards became who "made" them; Videha and Panchala "debated" became संवाद (dialogue); "Listen for" the chant's pitch became "look"; "regret" became plain दुख; Rock Edict XIII's "great majority of the edicts" lost its subject; a kids explanation said the Lumbini village "will reduce" tax instead of paying less.
- Names and terms aligned with reviewed sidecars: कालीबंगन (not कालीबंगा); Piyadasi glossed प्रियदर्शी as in `person.ashoka` (not सौम्य दृष्टि वाला); Prakrit दानं and सुगनं रजे; the Kerala school as केरल परंपरा, the name of `tradition.kerala-school-of-mathematics`, across the batch.
- Grammar and register: missing genitives in "Thanjavur Maharaja Serfoji's Sarasvati Mahal Library"; gender agreement (इसके टिकाऊपन, बने धातुमल); "870s CE" reordered to 870 ईस्वी के दशक; "civil" time as लौकिक, not the misspelled व्यवहारिक; Ganga-plain iron "case" as उदाहरण, not पक्ष; "qualifications" as सावधानियाँ; "latest dateable folio" made idiomatic.
- The drafting was otherwise strong: hedges (लगभग, संभवतः, अनिश्चित, विवादित), grades, dates, regnal years and tradition-versus-scholarship framing were preserved throughout, and no added or dropped facts were found.

## Doubts for human review

- `science/ancient-astronomy` (English) said Nilakantha revised "the models of the inner planets" and then lists Mercury, Venus, Mars, Jupiter and Saturn; the Hindi followed the English.
  Corrected at source in commit f6ed0f2 (all five planets), with the Hindi and its `basis` updated.
- `polity.rashtrakuta-dynasty` (English) said the dynasty ruled "from Manyakheta (Malkhed) after the reign of Amoghavarsha I", whereas Manyakheta is usually credited to Amoghavarsha I himself.
  Corrected at source in commit f6ed0f2 ("from the reign of"), with the Hindi and its `basis` updated.
- "Persianate" is rendered फ़ारसी-प्रभावित संस्कृति वाला; a shorter specialist term may be preferred.
- Large numbers keep the English grouping (150,000, 4,320,000) rather than Indian grouping (1,50,000); this matches earlier waves but is a house-style choice.
- The kids path renders "5 plus 0" as 5 धन 0, the school-textbook form; जमा would be more colloquial.
- Quoted map-plate legends in `extents[].note` (Mughal, Pala, Rashtrakuta, Satavahana, Vijayanagara) stay in English inside quotation marks, following earlier polity sidecars.

## Verification

- `CONTENT_ROOTS=content:staging/hi-wave3 npm run content:validate -- --scope staging/hi-wave3` passed before and after the fixes: 2,116 entities, 2,097 sources, 82 articles, 16 learning paths, 0 stale translations.
- `npm run content:merge -- staging/hi-wave3` wrote 59 files; each merged file was compared byte for byte with its reviewed staging file (`cmp`), with no differences.
- `npm run content:validate` after the merge: ok, 2,116 entities, 2,097 sources, 82 articles; translations (hi) 862 entities, 82 articles, 16 learning paths, 1 source note, 0 stale.
- `npm run i18n:status -- hi`: entities 862 of 2,116, sources 1 of 306, learning 16 of 16, articles 82 of 82, 0 stale, 961 awaiting review.
