/**
 * Finding words in many short texts with little memory, for the agent endpoints' two searches (src/lib/mcp/archive.ts,
 * src/lib/agents/agent-search.ts), which hold every page of the site in a Worker isolate of 128 MB.
 *
 * A text is kept as the words of its fields in one string, each word between spaces and each field ended by a line break, the
 * heaviest field first. So the first place a word is found at is in the heaviest field that has it. Words outside Latin-1, which are few in
 * an English text, are in a second string: V8 keeps a string at two bytes a character as soon as one needs them.
 *
 * Client-safe: no node APIs.
 */

export interface FieldWords {
  latin: string;
  wide: string;
}

const WIDE = /[^\u0000-\u00ff]/;

function lines(fields: readonly (readonly string[])[], keep: (word: string) => boolean): string {
  const kept = fields.map((words) => words.filter(keep));
  return kept.some((words) => words.length) ? kept.map((words) => (words.length ? ` ${words.join(' ')} \n` : '\n')).join('') : '';
}

/** Words hold no space or line break: both callers split on everything that is not a letter, digit or mark. */
export function fieldWords(fields: readonly (readonly string[])[]): FieldWords {
  return { latin: lines(fields, (w) => !WIDE.test(w)), wide: lines(fields, (w) => WIDE.test(w)) };
}

/** Which field a position of a text is in. */
function fieldAt(text: string, position: number): number {
  let field = 0;
  for (let at = text.indexOf('\n'); at !== -1 && at < position; at = text.indexOf('\n', at + 1)) field += 1;
  return field;
}

/** The first field that has the word, or -1. */
export function fieldOfWord({ latin, wide }: FieldWords, word: string): number {
  const text = WIDE.test(word) ? wide : latin;
  const at = text.indexOf(` ${word} `);
  return at === -1 ? -1 : fieldAt(text, at);
}

/** The first field that has a longer word with this start, or -1. A start in Latin letters may continue in others, so both strings are read. */
export function fieldOfStart({ latin, wide }: FieldWords, start: string): number {
  let first = -1;
  for (const text of [latin, wide]) {
    const sought = ` ${start}`;
    for (let at = text.indexOf(sought); at !== -1; at = text.indexOf(sought, at + 1)) {
      if (text[at + sought.length] === ' ') continue;
      const field = fieldAt(text, at);
      if (first === -1 || field < first) first = field;
      break;
    }
  }
  return first;
}
