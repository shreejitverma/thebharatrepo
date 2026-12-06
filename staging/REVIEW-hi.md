# Review of the gemini-4-carbon Hindi batches (hi-articles, hi-people-polities)

Reviewer: Claude (Opus 5.5), independent of the translating model.
Date: 2026-12-06.
All merged files keep `review.status: draft` and `review.author: gemini-4-carbon`; nothing else was added to them.
They still need a human Hindi reader before any file moves to `reviewed` (STYLE.md, section 10).

## Counts

| Batch | Files on disk | Deleted (untranslated) | Reviewed and merged | Read line by line | Files corrected | Corrections |
|---|---|---|---|---|---|---|
| hi-articles | 81 | 5 | 76 | 76 (all) | 71 | 312 |
| hi-people-polities | 363 | 38 | 325 (245 person, 80 polity) | 82 (random 25 percent sample) | 12 | 13 |

Learning paths were in the articles brief but the run never reached them: 0 of 16 exist.

## What was checked

- Structure: `CONTENT_ROOTS=content:staging/<batch> npm run content:validate -- --scope staging/<batch>` before and after the fixes; both batches end with 0 problems, so every citation (with its locator) and every internal link matches the English.
- All 401 records, automatically: Latin text runs of 20 or more characters, Latin letters inside Devanagari words, Devanagari digits, em dashes, `.` used as a Hindi full stop, numbers per field against the English field, and the review fields.
- Faithfulness and language: every article read in full against the English, block by block; for entities, a seeded random sample of 82 of the 325 read field by field.
- Sample ids: abanindranath-tagore, ahilyabai-holkar, alauddin-khalji, amrita-sher-gil, andal, aryabhata-ii, bal-gangadhar-tilak, balaji-vishwanath, ballala-sena, banda-singh-bahadur, bhaskara-i, bhaskara-ii, bhatarka, bhillama-v, chandradeva, chokhamela, dadu-dayal, dara-shikoh, dharmapala, durlabhavardhana, dwarkanath-tagore, gondophares, gopala, guru-amar-das, guru-har-rai, harihara-i, henry-louis-vivian-derozio, jalaluddin-khalji, kabir, kalidasa, kanada, kujula-kadphises, kumarila-bhatta, lopamudra, madhava-of-sangamagrama, mandana-mishra, marthanda-varma, maues, meghnad-saha, nainsukh, nannaya, nilakantha-somayaji, nimbarka, panini, pingala, pushyamitra-shunga, ramanuja, rana-sanga, ranjit-singh, satyajit-ray, shabara, shashanka, shripati, somananda, sri-aurobindo, sultan-quli-qutb-al-mulk, tipu-sultan, vagbhata, vaivasvata-manu, vasudeva-kanva, vindhyashakti, vishnuvardhana-hoysala, yajnavalkya, yaska, zain-ul-abidin (person); ahom-kingdom, bhaumakara-dynasty, chalukya-dynasty-of-kalyani, chaulukya-dynasty-gujarat, chedi, delhi-sultanate, early-cheras, ghaznavid-empire, golconda-sultanate, jaintia-kingdom, karkota-dynasty, kingdom-of-ladakh, kingdom-of-mysore, maitraka-dynasty, marwar, matsya, mewar (polity).

## Deleted files (to be redone)

All were the scaffolded English text, untouched; the validator flagged every field as "still the English text".

- Articles (5): science/ancient-astronomy, science/ancient-mathematics, science/ancient-metallurgy, science/ayurveda, science/zero-and-the-decimal-system.
- Polities (38): mughal-empire, mughal-gujarat, musunuri-nayakas, nanda-dynasty, pala-empire, pallava-dynasty, panchala, pandya-dynasty, paramara-dynasty, peshwa-government, provisional-government-of-azad-hind, pushyabhuti-dynasty, rai-dynasty-of-sindh, rashtrakuta-dynasty, reddi-kingdom, satavahana-dynasty, sayyid-dynasty, sena-dynasty, seuna-yadava-dynasty, shishunaga-dynasty, shunga-dynasty, sikh-empire, sixteen-mahajanapadas, somavamshi-dynasty, sur-empire, surasena, thanjavur-nayak-kingdom, tughlaq-dynasty, utpala-dynasty, vajji-confederacy, vakataka-dynasty, varman-dynasty-of-kamarupa, vatsa, videha, vijayanagara-empire, western-ganga-dynasty, western-satraps, zamorins-of-calicut.

No partially translated or truncated file was found among the rest: every remaining file is fully in Devanagari apart from IAST transliterations, quoted English titles and map-plate legends that the English also quotes.

## Notable corrections

The translations are fluent, formal and terminologically consistent; the errors are of a few recurring kinds.

- Centuries read as decades: "the 1800s", "the 1600s and 1700s", "early 1700s" became "1800 के दशक" (the decade 1800-09) or a garbled "after the decades 1800 and 1900"; corrected to उन्नीसवीं, सत्रहवीं, अठारहवीं शताब्दी (classical-dances-of-india, martial-arts, banda-singh-bahadur, krishnadevaraya, kachari-kingdom, manipur-kingdom).
- Added facts and glosses not in the English, especially in the philosophy and music articles: named sub-schools (Vadakalai and Tenkalai, Vivarana and Bhamati), text titles (Nyayakusumanjali, Sirr-i Akbar, Nyayavarttika), extra list items (the six viniyoga pramanas, jata and ghana recitation, the syntonic comma 81/80), Madhva's "atat tvam asi" split, a Rigveda origin for "Vishnu's highest place", a Kamadeva gloss, a Hindustani-Bhairavi equivalence for Carnatic Todi. Removed.
- Softened or strengthened claims: "or at all" dropped from "we cannot say the war happened on a particular day, or at all" (mahabharata); "not found in the Rigveda" softened to "not found in this form" (the-upanishads); "largely absent" softened (the-vedas); "rather than" weakened to "more than" (Staal on mantra); "shows" made "proves" (sangam-literature); "not secure" made "not fully certain" (mahajanapadas); many "slightly" insertions where the English says sources differ. Restored.
- Wrong words: "priests" rendered as mullahs (Kabir, bhakti-movement); "aversion" as detachment (yoga-sutras); "metalinguistic" as अधोभाषायी (panini); "regent" as de facto ruler (vijayanagara-empire); "dominated" as monopoly (textiles); "shorthand" as promotional statement (indian-cuisine); "millions" as lakhs (british-raj, modern-india); "theological" as philosophical (the-tanpura); "born of six" inverted (shrutis-and-svaras); "river" in a list of yati shapes rendered as mridanga (marga-talas); "the Old World" as the ancient world (indus-valley-civilisation).
- A changed fact: the-tanpura said the first string is mandra Pa below middle Sa, where the English says Pa a fifth above Sa; restored to the English.
- Intensifiers added throughout (अत्यंत, कहीं अधिक, गहन, प्रखर, सर्वोपरि); removed where they changed the weight of a claim.

## Remaining doubts for the human reviewer

- Entities outside the 82-record sample (243 files) passed only the automated checks; the sample's error rate (13 corrections in 12 of 82 files, none severe after the century fixes) suggests a light pass is still worth doing.
- Redundant double hedges such as "लगभग 600 से 636 के आसपास" remain in some entities; they are not wrong but read heavily.
- Technical Sanskrit glosses that Gemini added in the philosophy articles and that match the tradition (for example अपौरुषेय, सामानाधिकरण्य, अध्वर्यु and the khyati names) were kept where they explain rather than add a claim; a reader may prefer to trim them further.
- Proper-name spellings follow common Hindi usage (अवनींद्रनाथ, ह्वेनसांग, गोंडोफ़ारेस, आँकेतिल-दुपेरों); a reviewer may standardise transliterations of European and Chinese names against the glossary.
- Ordinal centuries are written both as words (तीसरी शताब्दी) and with digits (9वीं शताब्दी) across files, as the translator chose; both are standard.

## Command results

- `npm run content:validate`: ok, 2116 entities, 2097 sources, 82 articles; translations (hi): 329 entities, 77 articles, 1 source note, 0 stale.
- `npm run i18n:status -- hi`: entities 329 of 2116, articles 77 of 82, learning 0 of 16, sources 1 of 306; 407 awaiting review.
- `npx vitest run src/lib/content src/i18n`: 215 passed, 1 failed by timeout (`phase3.test.ts`, "keeps the e2e fixture draft ... out of every public output", 38.7 s against a 30 s limit); the same test also times out on the pre-merge commit 47be0cf (30.06 s), with the machine at a load average near 250, so it is pre-existing and not caused by these translations.
