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
 * Client-safe: no zod, no Node modules.
 */

interface SchemePart {
  /** A fixed word, or the name of a number. */
  text: string;
  number: boolean;
  /** A literal asterisk after the number. */
  star: boolean;
}

export interface LocatorScheme {
  source: string;
  alternatives: { parts: SchemePart[]; pattern: RegExp }[];
}

const NUMBER = '[1-9]\\d*';
/** Quarter-verse letters after a verse number: a to f covers the six padas of the longest common metres. */
const PADAS = '[a-f]{0,6}';

function escape(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Parses a scheme; a string that is not a scheme gives a message that says what is wrong with it. */
export function parseLocatorScheme(source: string): { ok: true; scheme: LocatorScheme } | { ok: false; message: string } {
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
    if (!scheme.alternatives.some((alt) => alt.pattern.test(reference))) return reference;
  }
  return null;
}
