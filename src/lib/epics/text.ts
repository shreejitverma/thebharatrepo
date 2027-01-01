/**
 * A name set in a fixed-width box of a drawing: at most two lines of at most `max` characters each, broken at spaces,
 * the second line ending in an ellipsis when the name is longer. SVG text does not wrap, so the build breaks it.
 * Client-safe.
 */
export function nameLines(name: string, max: number): [string, string?] {
  const clean = name.replace(/\s+/g, ' ').trim();
  if ([...clean].length <= max) return [clean];
  const words = clean.split(' ');
  let first = '';
  let i = 0;
  while (i < words.length && [...(first ? `${first} ${words[i]}` : words[i])].length <= max) first = first ? `${first} ${words[i++]}` : words[i++];
  if (!first) {
    // One word longer than the line: cut it.
    const chars = [...words[0]];
    first = chars.slice(0, max - 1).join('') + '-';
    words[0] = chars.slice(max - 1).join('');
  }
  const rest = words.slice(i).join(' ');
  const chars = [...rest];
  return [first, chars.length <= max ? rest : `${chars.slice(0, max - 1).join('').trimEnd()}…`];
}

/** Characters that take room on a line: the signs Devanagari sets above and below its letters take none. */
const width = (s: string) => [...s.replace(/\p{Mn}/gu, '')].length;

/**
 * Small text under a name in a box: at most `lines` lines of at most `max` characters (`width`). Unlike a name it is never cut
 * inside a word: what does not fit ends in an ellipsis after the last whole word, and the box's <title> has it in full.
 */
export function clampLines(text: string, max: number, lines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= max) {
      line = next;
      continue;
    }
    // The last line keeps a place for the ellipsis.
    if (out.length === lines - 1 || !line) {
      while (line && width(line) > max - 1) line = line.slice(0, Math.max(0, line.lastIndexOf(' ')));
      return [...out, `${(line || [...word].slice(0, max - 1).join('')).replace(/[,;:.]+$/, '')}…`];
    }
    out.push(line);
    line = word;
  }
  return line ? [...out, line] : out;
}

/** What a box holds: a name on one or two lines and, under it, as much of the qualifier as makes three lines in all. */
export interface BoxText {
  name: string[];
  qualifier: string[];
}

const BOX_LINES = 3;

/**
 * Breaks a person's name and qualifier (names.qualifier) for a box. The qualifier stands in for the parenthesis that
 * closes the title of a namesake, "Lakshmana (son of Duryodhana)", which says the same and would take its room.
 */
export function boxText(person: { name: string; qualifier?: string }, nameMax: number, qualifierMax: number): BoxText {
  const bare = person.qualifier ? person.name.replace(/\s*\([^()]*\)\s*$/, '') : '';
  const name = nameLines(bare || person.name, nameMax).filter((l) => l !== undefined);
  return { name, qualifier: person.qualifier ? clampLines(person.qualifier, qualifierMax, BOX_LINES - name.length) : [] };
}

/** The baselines of a box's lines, from its top, with the whole block centred in `height`. */
export function boxBaselines(text: BoxText, height: number, nameLine: number, qualifierLine: number): { name: number[]; qualifier: number[] } {
  const block = text.name.length * nameLine + text.qualifier.length * qualifierLine;
  const top = (height - block) / 2;
  const under = top + text.name.length * nameLine;
  return {
    name: text.name.map((_, i) => top + i * nameLine + nameLine * 0.75),
    qualifier: text.qualifier.map((_, i) => under + i * qualifierLine + qualifierLine * 0.75),
  };
}
