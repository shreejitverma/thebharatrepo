#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.69.1", "brotli==1.2.1"]
# ///
"""
Cuts the transliteration subset out of the large latin-ext font files, so a page with IAST in it fetches a few KB.

Google's latin-ext subset of Noto Serif or Noto Sans is 160 to 230 KB, and an English page fetches it for a single
IAST character (a, i, u with macron, r, s, n, t, d, m, h with dot below, s acute). Search results set an excerpt with
one in their first result, so that download sat on their LCP path. For each face in FACES this script writes:

  * a subset of the Google file holding only the latin-ext code points the site needs: every one that occurs in
    content/, _content/ or src/ (text files, test files excluded), plus the full IAST, ISO 15919 and Perso-Arabic
    transliteration set (INDOLOGICAL), so a new article in the usual schemes needs no new subset;
  * the @font-face rules for the face in src/styles/fonts.css, between its BEGIN and END markers: the subset with
    exactly the code points it holds as its unicode-range, and the unmodified Google file with the rest of Google's
    latin-ext range. The two ranges are disjoint and together are Google's range, so a character outside the subset
    still finds its glyph (at the old cost) and no glyph is missing.

The subset's file name carries a hash of its bytes, because /fonts/* is served as immutable: new content gives a new
file name, and the stale file is deleted. The output is byte-for-byte reproducible with the pinned versions above.
src/styles/fonts-latin-ext.test.ts fails when content uses a latin-ext character the subsets do not hold.

Run from anywhere: `uv run scripts/fonts-subset-latin-ext.py`. Licences and provenance: public/fonts/README.md.
"""

from __future__ import annotations

import hashlib
import io
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = ROOT / "public" / "fonts" / "v1"
FONTS_CSS = ROOT / "src" / "styles" / "fonts.css"

# The directories whose text reaches a page, and the files in them that hold text. Mirrored in src/styles/fonts-latin-ext.test.ts.
SCAN_DIRS = ("content", "_content", "src")
TEXT_SUFFIXES = {".md", ".yaml", ".yml", ".json", ".ts", ".tsx", ".css", ".txt"}

# Google Fonts' unicode-range for the latin-ext subset, as in src/styles/fonts.css.
LATIN_EXT_RANGE = (
    "U+100-2BA, U+2BD-2C5, U+2C7-2CC, U+2CE-2D7, U+2DD-2FF, U+304, U+308, U+329, U+1D00-1DBF, U+1E00-1E9F, "
    "U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"
)
# Google's unicode-range for the latin subset. Its rule comes after latin-ext in fonts.css, so where the two overlap
# (U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329) the latin file is used and latin-ext is not.
LATIN_RANGE = (
    "U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, "
    "U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"
)

# Indological transliteration, upper and lower case: IAST and ISO 15919 (Sanskrit and the Dravidian letters), the dot
# above of Bengali and Odia, Perso-Arabic names in the usual schemes, and the breve of short vowels.
INDOLOGICAL = (
    "ĀāĪīŪūĒēŌōŚśṚṛṜṝḶḷḸḹṄṅṬṭḌḍṆṇṢṣṂṃṀṁḤḥṞṟṈṉḺḻḴḵẎẏẒẓŻżṮṯḎḏḪḫḲḳĠġẔẕẖʾʿĂăĔĕĬĭŎŏŬŭ"
)


@dataclass(frozen=True)
class Face:
    family: str
    style: str
    weight: str
    stretch: str
    file_stem: str  # the Google file is <file_stem>-latin-ext.woff2


# The latin-ext files large enough to matter; the Tiro Devanagari Hindi and Noto Serif Devanagari ones are 7 to 9 KB.
FACES = (
    Face("Noto Serif", "italic", "400 700", "100%", "noto-serif-italic"),
    Face("Noto Serif", "normal", "400 700", "100%", "noto-serif-normal"),
    Face("Noto Sans", "normal", "400 700", "100%", "noto-sans-normal"),
)


def parse_ranges(text: str) -> set[int]:
    points: set[int] = set()
    for part in text.split(","):
        m = re.fullmatch(r"\s*U\+([0-9A-F]+)(?:-([0-9A-F]+))?\s*", part, re.IGNORECASE)
        if not m:
            raise ValueError(f"not a unicode-range item: {part!r}")
        lo = int(m.group(1), 16)
        hi = int(m.group(2), 16) if m.group(2) else lo
        points.update(range(lo, hi + 1))
    return points


def format_ranges(points: set[int]) -> str:
    """Code points as a unicode-range, in Google's spelling (U+100-2BA): runs collapsed, upper-case hex."""
    items: list[str] = []
    ordered = sorted(points)
    i = 0
    while i < len(ordered):
        j = i
        while j + 1 < len(ordered) and ordered[j + 1] == ordered[j] + 1:
            j += 1
        lo, hi = ordered[i], ordered[j]
        items.append(f"U+{lo:X}" if lo == hi else f"U+{lo:X}-{hi:X}")
        i = j + 1
    return ", ".join(items)


def used_code_points() -> set[int]:
    points: set[int] = set()
    for top in SCAN_DIRS:
        for path in sorted((ROOT / top).rglob("*")):
            if (
                not path.is_file()
                or path.suffix not in TEXT_SUFFIXES
                or ".test." in path.name
            ):
                continue
            points.update(ord(ch) for ch in path.read_text(encoding="utf-8"))
    return points


def subset_bytes(source: Path, unicodes: set[int]) -> bytes:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = [
        "*"
    ]  # keep kerning and mark positioning for the diacritics
    options.name_IDs = ["*"]  # keep the copyright and licence records (OFL)
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recalc_timestamp = False  # reproducible bytes
    font = TTFont(source, recalcTimestamp=False)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=sorted(unicodes))
    subsetter.subset(font)
    out = io.BytesIO()
    font.flavor = "woff2"
    font.save(out)
    return out.getvalue()


def font_face(face: Face, file_name: str, unicode_range: str) -> str:
    return (
        "@font-face {\n"
        f"  font-family: '{face.family}';\n"
        f"  font-style: {face.style};\n"
        f"  font-weight: {face.weight};\n"
        f"  font-stretch: {face.stretch};\n"
        "  font-display: swap;\n"
        f"  src: url('/fonts/v1/{file_name}') format('woff2');\n"
        f"  unicode-range: {unicode_range};\n"
        "}"
    )


def main() -> int:
    latin_ext = parse_ranges(LATIN_EXT_RANGE)
    wanted = (used_code_points() | {ord(ch) for ch in INDOLOGICAL}) & (
        latin_ext - parse_ranges(LATIN_RANGE)
    )
    css = FONTS_CSS.read_text(encoding="utf-8")

    for face in FACES:
        begin = f"/* BEGIN latin-ext {face.file_stem}: generated by scripts/fonts-subset-latin-ext.py, do not edit */"
        end = f"/* END latin-ext {face.file_stem} */"
        region = re.search(re.escape(begin) + r".*?" + re.escape(end), css, re.DOTALL)
        if not region:
            print(
                f"src/styles/fonts.css has no generated block for {face.file_stem}: add its BEGIN and END markers",
                file=sys.stderr,
            )
            return 1

        source = FONT_DIR / f"{face.file_stem}-latin-ext.woff2"
        cmap = set(TTFont(source)["cmap"].getBestCmap())
        held = wanted & cmap
        if missing := wanted - cmap:
            # Left in the unmodified file's range, where they fall back to a system face exactly as before.
            print(
                f"{face.file_stem}: the Google file has no glyph for {format_ranges(missing)}",
                file=sys.stderr,
            )
        data = subset_bytes(source, held)
        name = f"{face.file_stem}-latin-ext-iast-{hashlib.sha256(data).hexdigest()[:8]}.woff2"

        for stale in FONT_DIR.glob(f"{face.file_stem}-latin-ext-iast-*.woff2"):
            if stale.name != name:
                stale.unlink()
        (FONT_DIR / name).write_bytes(data)

        block = "\n\n".join(
            [
                begin,
                "/* latin-ext, the code points the site uses */\n"
                + font_face(face, name, format_ranges(held)),
                "/* latin-ext, the rest of Google's range: the unmodified file */\n"
                + font_face(face, source.name, format_ranges(latin_ext - held)),
                end,
            ]
        )
        css = css[: region.start()] + block + css[region.end() :]
        print(
            f"{name}: {len(held)} code points, {len(data) / 1024:.1f} KB (the full file is {source.stat().st_size / 1024:.1f} KB)"
        )

    FONTS_CSS.write_text(css, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
