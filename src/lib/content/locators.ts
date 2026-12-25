/**
 * Locator schemes: the shape of a citation's locator in one source, declared on the source record as
 * `locatorScheme` and checked against every locator that cites the source.
 *
 * A scheme is one or more alternatives separated by "|". Each alternative is a dot-separated list of parts:
 *
 *   lower-case word      a number the citation supplies, named for the reader: kanda, sarga, verse, n
 *   lower-case word + *  the same, followed by a literal asterisk (the star passages of a critical edition)
 *   capitalised word     written as it stands: App, I
 *
 *   "kanda.sarga.verse"            fits 1.5.12
 *   "kanda.sarga.verse|App.I.n"    also fits App.I.8, an appendix passage
 *   "kanda.sarga.verse|kanda.n*"   also fits 2.1034*, a star passage
 *
 * The last number of a reference may carry quarter-verse letters (2.16.4ab) and run to a later one (2.16.4-9,
 * 2.16.4cd-5ab). A locator may list several references separated by "," or ";". A source that should also accept a
 * whole chapter says so with its own alternative ("kanda.sarga.verse|kanda.sarga").
 *
 * A critical edition with books, star passages and appendices is cited in a form a pattern cannot describe
 * ("1.57.68*123", "1 App.I.63.12", "HV 23.5"), so it has a named scheme instead: `locatorScheme: mbh-ce`. A named
 * scheme knows how many books its text has, and its locators can be checked a second time against a shape: a file
 * `locator-shapes/<id>.json` of a content root that lists how many verses each chapter of the edition has, counted
 * from the edition's e-text. A source record names its shape (`locatorShape`); a shape never names a source, so the
 * printed edition and its e-text share one shape and renaming a source leaves the shape file alone. A source without
 * a shape is checked by pattern only.
 *
 * Client-safe: no zod, no Node modules.
 */

/**
 * The named schemes. The examples are written with letters, so that none reads as a real citation. `books` is the
 * number of numbered books (parvans, kandas); a text cited without a book number has a `prefix` instead, which
 * every reference starts with.
 */
export const NAMED_SCHEMES = {
  /** Pune critical edition of the Mahabharata: parvan.adhyaya.verse. */
  'mbh-ce': { label: 'Mahabharata, critical edition', books: 18, prefix: null, example: 'P.A.V, P.A.V-V, P.A, P.A.V*N or P App.I.N.L (parvan, adhyaya, verse; star passage N; appendix passage N, line L)' },
  /** Critical edition of the Harivamsha: "HV" then adhyaya.verse. */
  'harivamsha-ce': { label: 'Harivamsha, critical edition', books: null, prefix: 'HV', example: 'HV A.V, HV A.V-V, HV A, HV A.V*N or HV App.I.N.L (adhyaya, verse; star passage N; appendix passage N, line L)' },
  /** Baroda critical edition of the Valmiki Ramayana: kanda.sarga.verse. */
  'ramayana-ce': { label: 'Valmiki Ramayana, critical edition', books: 7, prefix: null, example: 'K.S.V, K.S.V-V, K.S, K.S.V*N or K App.I.N.L (kanda, sarga, verse; star passage N; appendix passage N, line L)' },
} as const satisfies Record<string, { label: string; books: number | null; prefix: string | null; example: string }>;

export type NamedScheme = keyof typeof NAMED_SCHEMES;
export const NAMED_SCHEME_IDS = Object.keys(NAMED_SCHEMES) as [NamedScheme, ...NamedScheme[]];

interface SchemePart {
  /** A fixed word, or the name of a number. */
  text: string;
  number: boolean;
  /** A literal asterisk after the number. */
  star: boolean;
}

export interface LocatorScheme {
  source: string;
  /** The alternatives of a pattern scheme. Empty for a named scheme. */
  alternatives: { parts: SchemePart[]; pattern: RegExp }[];
  /** Set when `source` is the id of a named scheme. */
  named?: NamedScheme;
}

const NUMBER = '[1-9]\\d*';
/** Quarter-verse letters after a verse number: a to f covers the six padas of the longest common metres. */
const PADAS = '[a-f]{0,6}';

function escape(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Parses a scheme; a string that is not a scheme gives a message that says what is wrong with it. */
export function parseLocatorScheme(source: string): { ok: true; scheme: LocatorScheme } | { ok: false; message: string } {
  if (Object.hasOwn(NAMED_SCHEMES, source)) return { ok: true, scheme: { source, alternatives: [], named: source as NamedScheme } };
  const alternatives: LocatorScheme['alternatives'] = [];
  for (const alt of source.split('|')) {
    const parts: SchemePart[] = [];
    for (const raw of alt.split('.')) {
      if (/^[a-z][a-z-]*\*?$/.test(raw)) parts.push({ text: raw.replace(/\*$/, ''), number: true, star: raw.endsWith('*') });
      else if (/^[A-Z][A-Za-z0-9]*$/.test(raw)) parts.push({ text: raw, number: false, star: false });
      else return { ok: false, message: `locatorScheme "${source}": "${raw}" is neither a lower-case name for a number (verse) nor a capitalised fixed word (App)` };
    }
    const last = parts.findLastIndex((p) => p.number);
    if (last < 0) return { ok: false, message: `locatorScheme "${source}": "${alt}" names no number; a locator must say where in the source` };
    const pattern = parts
      .map((p, i) => {
        if (!p.number) return escape(p.text);
        const value = i === last && !p.star ? `${NUMBER}${PADAS}(?:-${NUMBER}${PADAS})?` : NUMBER;
        return p.star ? `${value}\\*` : value;
      })
      .join('\\.');
    alternatives.push({ parts, pattern: new RegExp(`^${pattern}$`) });
  }
  return { ok: true, scheme: { source, alternatives } };
}

/**
 * Checks a locator against a scheme. Returns null when every reference in it fits, otherwise the first reference
 * that does not.
 */
export function locatorMismatch(scheme: LocatorScheme, locator: string): string | null {
  const references = locator.split(/[;,]/).map((r) => r.trim());
  for (const reference of references) {
    if (scheme.named ? 'problem' in parseNamedReference(scheme.named, reference) : !scheme.alternatives.some((alt) => alt.pattern.test(reference))) return reference;
  }
  return null;
}

/** What a locator scheme asks for, for an error message: the pattern itself, or a named scheme's id and forms. */
export function describeScheme(scheme: LocatorScheme): string {
  return scheme.named ? `${scheme.named}: ${NAMED_SCHEMES[scheme.named].example}` : scheme.source;
}

/* ---------- Named schemes ---------- */

/** One cited passage of a named scheme. `book` is the book number as written, or the scheme's prefix for a text without books. */
export type LocatorPart =
  | { kind: 'chapter'; book: string; chapter: number; chapterEnd?: number }
  | { kind: 'verse'; book: string; chapter: number; verse: number; verseEnd?: number }
  /** A star passage of the apparatus: passage `star`, which the edition prints at `chapter.verse`. */
  | { kind: 'star'; book: string; chapter: number; verse: number; star: number }
  /**
   * A passage of an appendix, by its number, with a line or a run of lines when one is cited. An edition that prints
   * several versions of one passage tells them apart by a letter: "4 App.I.4D".
   */
  | { kind: 'appendix'; book: string; appendix: 'I' | 'II'; passage: number; letter?: string; line?: number; lineEnd?: number };

const VERSE = new RegExp(`^(\\d+)\\.(\\d+)${PADAS}(?:-(\\d+)${PADAS})?$`);
const STAR = /^(\d+)\.(\d+)\*(\d+)$/;
const CHAPTER = /^(\d+)(?:-(\d+))?$/;
const APPENDIX = /^App\.(I{1,2})\.(\d+)([A-Z])?(?:\.(\d+)(?:-(\d+))?)?$/;

/**
 * Parses one reference of a named scheme: the passage, or why it is none. A verse may carry quarter-verse letters
 * ("1.1.1ab"), which are accepted and not checked, and may be numbered 0: editions number an opening invocation so.
 */
export function parseNamedReference(scheme: NamedScheme, reference: string): { part: LocatorPart } | { problem: string } {
  const def = NAMED_SCHEMES[scheme];
  // Split off the book: a prefix and a space ("HV 23.5"), or the leading number ("1.57.68", "1 App.I.63").
  let book: string;
  let rest: string;
  if (def.prefix !== null) {
    if (!reference.startsWith(`${def.prefix} `)) return { problem: `does not start with "${def.prefix} "` };
    book = def.prefix;
    rest = reference.slice(def.prefix.length + 1);
  } else {
    const m = /^(\d+)(?:\.| (?=App\.))(.+)$/.exec(reference);
    if (!m) return { problem: 'is not a book number followed by a chapter or an appendix' };
    book = m[1];
    rest = m[2];
    if (Number(book) < 1 || Number(book) > def.books) return { problem: `names book ${book}, and the text has books 1 to ${def.books}` };
  }
  const backwards = (from: string, to: string | undefined) => to !== undefined && Number(to) <= Number(from);
  const zero = (...ns: (string | undefined)[]) => ns.some((n) => n !== undefined && Number(n) < 1);
  const ZERO = 'uses the number 0; chapters, passages and lines count from 1, and only a verse may be 0';
  const num = (n: string | undefined) => (n === undefined ? undefined : Number(n));

  let m: RegExpExecArray | null;
  if ((m = APPENDIX.exec(rest))) {
    if (zero(m[2], m[4], m[5])) return { problem: ZERO };
    if (backwards(m[4], m[5])) return { problem: 'gives a line range that does not run forwards' };
    return { part: { kind: 'appendix', book, appendix: m[1] as 'I' | 'II', passage: Number(m[2]), ...(m[3] ? { letter: m[3] } : {}), ...(m[4] ? { line: Number(m[4]) } : {}), ...(m[5] ? { lineEnd: Number(m[5]) } : {}) } };
  }
  if ((m = STAR.exec(rest))) {
    if (zero(m[1], m[3])) return { problem: ZERO };
    return { part: { kind: 'star', book, chapter: Number(m[1]), verse: Number(m[2]), star: Number(m[3]) } };
  }
  if ((m = VERSE.exec(rest))) {
    if (zero(m[1], m[3])) return { problem: ZERO };
    if (backwards(m[2], m[3])) return { problem: 'gives a verse range that does not run forwards' };
    const verseEnd = num(m[3]);
    return { part: { kind: 'verse', book, chapter: Number(m[1]), verse: Number(m[2]), ...(verseEnd === undefined ? {} : { verseEnd }) } };
  }
  if ((m = CHAPTER.exec(rest))) {
    if (zero(m[1], m[2])) return { problem: ZERO };
    if (backwards(m[1], m[2])) return { problem: 'gives a chapter range that does not run forwards' };
    const chapterEnd = num(m[2]);
    return { part: { kind: 'chapter', book, chapter: Number(m[1]), ...(chapterEnd === undefined ? {} : { chapterEnd }) } };
  }
  return { problem: 'is not a chapter, a verse, a star passage or an appendix passage' };
}

/* ---------- Shapes: <content root>/locator-shapes/<id>.json ---------- */

/**
 * The shape of one edition, counted from its e-text (validated by LocatorShapeSchema in schema.ts).
 *
 * - `chapters`: "<book>.<chapter>" -> number of verses in that chapter. Every chapter of the edition is listed, so
 *   a chapter that is not a key does not exist. For a text without books the book is the scheme's prefix ("HV.23").
 * - `stars` (optional): "<book>" -> the highest star passage number of that book. Without it star numbers are not
 *   checked.
 * - `appendices` (optional): "<book>.<I|II>.<passage>", with the passage's letter if it has one ("4.I.4D") -> number
 *   of lines of that appendix passage. Without it
 *   appendix passages are not checked.
 */
export interface LocatorShape {
  id: string;
  scheme: NamedScheme;
  basis: string;
  chapters: Record<string, number>;
  stars?: Record<string, number>;
  appendices?: Record<string, number>;
}

/**
 * Why a locator that fits its named scheme is still no citation of the edition: it cites a chapter, verse, star
 * passage or appendix line the edition does not have. Empty when every reference exists, and for a reference that
 * does not fit the scheme at all (locatorMismatch reports that).
 */
export function shapeProblems(scheme: NamedScheme, locator: string, shape: LocatorShape): string[] {
  const out: string[] = [];
  const verses = (book: string, chapter: number): number | undefined => {
    const n = shape.chapters[`${book}.${chapter}`];
    if (n === undefined) out.push(`"${locator}" cites ${book}.${chapter}, which the edition does not have`);
    return n;
  };
  for (const reference of locator.split(/[;,]/).map((r) => r.trim())) {
    const parsed = parseNamedReference(scheme, reference);
    if ('problem' in parsed) continue;
    const p = parsed.part;
    if (p.kind === 'chapter') {
      for (let c = p.chapter; c <= (p.chapterEnd ?? p.chapter); c++) if (verses(p.book, c) === undefined) break;
    } else if (p.kind === 'verse' || p.kind === 'star') {
      const n = verses(p.book, p.chapter);
      const last = p.kind === 'verse' ? (p.verseEnd ?? p.verse) : p.verse;
      if (n !== undefined && last > n) out.push(`"${locator}" cites verse ${p.book}.${p.chapter}.${last}, and that chapter has ${n} verses`);
      if (p.kind === 'star' && shape.stars) {
        const max = shape.stars[p.book];
        if (max === undefined) out.push(`"${locator}" cites a star passage of book ${p.book}, which has none in the edition`);
        else if (p.star > max) out.push(`"${locator}" cites star passage ${p.star}, and book ${p.book} has ${max}`);
      }
    } else if (shape.appendices) {
      const passage = `${p.passage}${p.letter ?? ''}`;
      const lines = shape.appendices[`${p.book}.${p.appendix}.${passage}`];
      const last = p.lineEnd ?? p.line;
      if (lines === undefined) out.push(`"${locator}" cites appendix ${p.appendix} passage ${passage} of book ${p.book}, which the edition does not have`);
      else if (last !== undefined && last > lines) out.push(`"${locator}" cites line ${last} of appendix ${p.appendix} passage ${passage}, which has ${lines} lines`);
    }
  }
  return out;
}
