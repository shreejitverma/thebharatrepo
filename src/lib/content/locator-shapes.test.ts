/**
 * The shapes of the real editions (content/locator-shapes) against what the editions print. The corpus they were counted
 * from is no part of this repository, so what can go wrong in the count is stated here: a passage the counter skipped
 * leaves a gap in the numbers, and every gap must be one the edition itself leaves.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shapeProblems } from './locators';
import { LocatorShapeSchema } from './schema';

const shapeOf = (id: string) => LocatorShapeSchema.parse(JSON.parse(readFileSync(`content/locator-shapes/${id}.json`, 'utf8')));

/** "1.I.62" for every number below the last of its book that the shape has no passage for, with or without a letter. */
function gaps(appendices: Record<string, number>): string[] {
  const books = new Map<string, Set<number>>();
  for (const key of Object.keys(appendices)) {
    const [, series, n] = /^(.+\.I{1,2})\.(\d+)[A-Z]?$/.exec(key)!;
    books.set(series, (books.get(series) ?? new Set()).add(Number(n)));
  }
  return [...books].flatMap(([series, have]) => Array.from({ length: Math.max(...have) }, (_, i) => i + 1).filter((n) => !have.has(n)).map((n) => `${series}.${n}`));
}

describe('the shape of the critical edition of the Mahabharata', () => {
  const shape = shapeOf('mbh-ce');
  const problems = (locator: string) => shapeProblems('mbh-ce', locator, shape);

  it('has every appendix passage the edition prints', () => {
    // 3.5 is cancelled; the edition describes the other three, as repetitions of its text or a misplaced note, and prints no line of them.
    expect(gaps(shape.appendices!)).toEqual(['1.I.62', '1.I.90', '3.I.5', '4.I.40']);
    for (const [key, lines] of Object.entries(shape.appendices!)) expect(lines, key).toBeGreaterThan(0);
  });

  it('accepts the talk of Baka and Indra, which is printed without line numbers, and no line past its end', () => {
    for (const locator of ['3 App.I.21', '3 App.I.21.1-50', '3 App.I.21.319']) expect(problems(locator), locator).toEqual([]);
    expect(problems('3 App.I.21.320')).toEqual(['"3 App.I.21.320" cites line 320 of appendix I passage 21, which has 319 lines']);
    expect(problems('3 App.I.5')).toEqual(['"3 App.I.5" cites appendix I passage 5 of book 3, which the edition does not have']);
  });
});

it('the shape of the Harivamsha has every appendix passage', () => {
  expect(gaps(shapeOf('harivamsha-ce').appendices!)).toEqual([]);
});
