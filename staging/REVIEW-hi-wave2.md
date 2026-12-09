# Independent review of Hindi wave 2

Review date 2026-12-06.
The batch was drafted by `gemini-4-carbon` and reviewed independently against the English records in `content/entities`.
All 495 translations retain `review.status: draft` and `review.author: gemini-4-carbon`.

## Counts

| Type | Reviewed and merged | Random full-file sample | Records with dates or quantities in claims | Corrected | Deleted |
| --- | ---: | ---: | ---: | ---: | ---: |
| Site | 167 | 58 | 140 | 89 | 0 |
| Text | 130 | 31 | 94 | 60 | 0 |
| Tradition | 72 | 22 | 60 | 37 | 0 |
| Concept | 41 | 14 | 31 | 30 | 0 |
| Cosmology | 12 | 4 | 12 | 12 | 0 |
| Artifact | 73 | 20 | 72 | 56 | 0 |
| **Total** | **495** | **149** | **409** | **284** | **0** |

Corrected counts are sidecars changed relative to the starting batch.
No scaffold-only or truncated sidecars were found.

## Review coverage

- Read the translation rules in `docs/i18n.md`, the editorial style guide, the first Hindi batch review, existing Hindi translations, and the Hindi interface glossary.
- Read 149 sidecars line by line against the English, covering 30.1% of the batch.
  The sample is reproducible by sorting entity IDs by the SHA-256 digest of `hi-wave2-review-2026-12-06:<id>` and taking the first 149.
- Compared the evidence claims for all 495 sidecars, including every one of the 409 records selected for dates, digits, or written quantities in English claims.
  The numbered-record set and the random sample covered 435 distinct sidecars.
  The full-field manual pass covered the random sample, with additional checks of summaries, dating notes, and terminology outside the sample.
- Checked all fields in all sidecars for Latin passages of at least 20 letters, Devanagari digits, em dashes, untranslated or visibly clipped text, and century-to-decade substitutions.
  Also compared digit strings against the English to flag discrepancies for inspection, and checked for prose full stops written as periods.
  The period check also flagged initials and catalog references, and the number check also flagged equivalent expressions in Hindi words or units.
- Kept claim order and English claim grades and sources as defined by the entity schema.
  The sidecars carry the translated claim text, while the English record supplies the evidence grade and citations.

## Notable corrections

- Restored “millions of years” in the Siwalik fossil summary and made the per-unit counts explicit in the Kalpa and Mahayuga descriptions.
  The Bengal School's “early 1900s” and the Sangita Ratnakara's “early 1200s” already used the correct centuries in Hindi.
- Restored the legendary status of Vikramaditya in the Vikram Samvat teen summary and the qualified similarity of the Gwalior zero to its modern written form.
  Retained ‘just under’ for the Kankali Tila count and ‘nearly’ for the Rijksmuseum Nataraja's weight.
- Removed an added Rajasuya identification from the Krishna Yajurveda and restored the synodic qualifier in Vedanga Jyotisha.
  Corrected the Shatapatha Brahmana's direction of movement to ‘eastward’ and the Aitareya Brahmana's royal titles to सम्राट् and स्वराट्.
- Distinguished conventionally assigned dates from traditional accounts, used रूपांकन for motifs in art and archaeology, and used विश्व धरोहर स्थल for UNESCO's designation.
  Aligned धोलावीरा, कालीबंगन, बैराठ, and सिनौली with the Hindi forms in the underlying records, keeping सनौली as an alternate display name.
- Removed a species-level identification from generic antler references and corrected the description of the Piprahwa casket as a receptacle for relics.
  Simplified age-level summaries while retaining the source's actors, dates, and attributions.

## Doubts for human review

- The English Bhitari pillar claim uses the compact phrase “Yuddhyamitra wealth-allies.”
  The Hindi preserves the proposed reading and the alternative identification, but the exact relation in the English compound could use an editorial check.
- The English Black-and-Red Ware dating note describes the stratum at Atranjikhera and Noh as “unpaved.”
  The Hindi retains that literal description, whose intended archaeological sense is unclear.
- Some archaeology and manuscript terms have several defensible Hindi equivalents.
  A human Hindi reader can check specialist register and name transliterations as part of the normal draft review.

## Verification

- `CONTENT_ROOTS=content:staging/hi-wave2 npm run content:validate -- --scope staging/hi-wave2` passed with zero errors and zero stale translations.
- `npm run content:merge -- staging/hi-wave2` copied 495 sidecars, each verified byte for byte against the reviewed staging file.
- `npm run content:validate` passed after the merge for 2,116 entities, 2,097 sources, and 82 articles.
  It reported 824 Hindi entity translations and zero stale translations, with the existing catalog-wide name coverage warning.
- `npm run i18n:status -- hi` reported 824 of 2,116 entities, 77 of 82 articles, 0 of 16 learning paths, 1 of 306 source notes, zero stale translations, and 902 items awaiting review across Hindi content.
