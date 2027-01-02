# Fonts

The site serves its own font files, so neither a build nor a page view contacts Google Fonts.

| Family | Files | Copyright | Licence |
|---|---|---|---|
| Tiro Devanagari Hindi | `v1/tiro-devanagari-hindi-*.woff2` | Copyright 2020 The Indigo Project Authors (https://github.com/TiroTypeworks/Indigo) | SIL Open Font License 1.1, [`licenses/OFL-tiro-devanagari-hindi.txt`](licenses/OFL-tiro-devanagari-hindi.txt) |
| Noto Serif | `v1/noto-serif-normal-*.woff2`, `v1/noto-serif-italic-*.woff2` | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic) | SIL Open Font License 1.1, [`licenses/OFL-noto-serif.txt`](licenses/OFL-noto-serif.txt) |
| Noto Sans | `v1/noto-sans-normal-*.woff2` | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic) | SIL Open Font License 1.1, [`licenses/OFL-noto-sans.txt`](licenses/OFL-noto-sans.txt) |
| Noto Serif Devanagari | `v1/noto-serif-devanagari-*.woff2` | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/devanagari) | SIL Open Font License 1.1, [`licenses/OFL-noto-serif-devanagari.txt`](licenses/OFL-noto-serif-devanagari.txt) |

The licence texts are the `OFL.txt` files of each family in the Google Fonts repository (https://github.com/google/fonts, directory `ofl/`).

## Where the files come from

The woff2 files are the per-subset files that Google Fonts serves for these families, unmodified, except the three `*-latin-ext-iast-<hash>.woff2` files (see below).
They were taken from the output of a `next/font/google` build of this site, which downloads them from fonts.gstatic.com.
Each file holds one subset of one style; Noto Serif and Noto Sans are variable fonts, so one file covers every weight the site uses.
The `@font-face` rules in `src/styles/fonts.css` carry the same `unicode-range` per subset as Google's CSS, so a browser downloads only the subsets a page needs.
Two subsets with no character anywhere on the site, cyrillic-ext and greek-ext, are not shipped.

## The transliteration subsets of latin-ext

Google's latin-ext files of Noto Serif (both styles) and Noto Sans are 160 to 230 KB, and a page fetched one for a single IAST character (ā, ṣ, ś, ṇ and the like).
Search results set such a character in their first excerpt, so that download sat on their LCP path.
`scripts/fonts-subset-latin-ext.py` cuts each of those three files down to the latin-ext characters the site uses: every one in a text file under `content/`, `_content/` or `src/` (tests excluded).
The result is `v1/<family>-<style>-latin-ext-iast-<hash>.woff2`, 11 to 15 KB, with the same outlines, metrics, variable weight axis, OpenType layout and name records (copyright and licence included) as the file it is cut from.
It is a Modified Version under the SIL Open Font License; Noto declares no Reserved Font Name, so the family name is kept, and the licence above covers it.

Each of those faces has two `@font-face` rules in `src/styles/fonts.css`, written by the script between its `BEGIN` and `END` markers: the subset with exactly the characters it holds as its `unicode-range`, and the unmodified Google file with the rest of Google's latin-ext range.
The two ranges are disjoint and together are Google's range, so a character outside the subset still gets its glyph, at the old cost; none falls back to another font.
The Tiro Devanagari Hindi and Noto Serif Devanagari latin-ext files are 7 to 9 KB and are not subset; the Open Graph images (`src/lib/seo/og-render.ts`) use the unmodified files.

To regenerate, which `src/styles/fonts-latin-ext.test.ts` asks for when content uses a latin-ext character the subsets lack, run the script with [uv](https://docs.astral.sh/uv/) (it pins fontTools and Brotli, and its output is byte-for-byte reproducible):

```sh
uv run scripts/fonts-subset-latin-ext.py
```

It writes the new subsets, deletes the ones they replace, and rewrites the generated rules in `src/styles/fonts.css`.
A new subset gets a new hash in its name, so the immutable cache below never serves a stale one.
When the Noto Sans subset gets a new name, set `IAST_FONT` in `src/i18n/locales.ts`, which family trees preload, to it; `src/i18n/fonts.test.ts` fails until then.

## Scripts covered

Latin (with the latin-ext subset for IAST diacritics), Devanagari, Greek, Cyrillic and Vietnamese.
Devanagari is covered in all three roles, so the Hindi site (`/hi`) needed no new file: Tiro Devanagari Hindi for headings, Noto Sans for interface text, and Noto Serif Devanagari for reading text (on a Devanagari page, `--font-read` in `src/app/globals.css` falls through Noto Serif to it; a Latin page does not name it).
Noto Serif Devanagari is the weight 400 file only, so bold Devanagari reading text is synthesised by the browser.
Each language preloads the subsets its first screen needs (`preloadFonts` in `src/i18n/locales.ts`), and a family tree the transliteration subset of Noto Sans too (`IAST_FONT`); every other subset loads on demand through its `unicode-range`.
A language in another script needs its Noto family added here in the same way, with its licence text in `licenses/` and a row in the table above.

## Changing a font

`/fonts/*` is served with an immutable, one-year cache (`next.config.ts`).
Never replace a file in place: add the new files in a new directory (`v2`), point `src/styles/fonts.css` and the preloads (`preloadFonts` and `IAST_FONT` in `src/i18n/locales.ts`, used by `src/components/SiteShell.tsx` and `src/components/epics/TreeView.tsx`) at it, and delete the old directory.
Keep the fallback faces in `src/styles/fonts.css` in step with the new font's metrics, or text will shift when the web font loads.
