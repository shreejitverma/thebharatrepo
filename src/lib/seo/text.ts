/**
 * Page titles and meta descriptions sized for search results (the ranges in src/lib/seo/audit.ts): a title of 50 to
 * 65 characters, with the site name where it fits, and a description of 120 to 160 characters cut at a sentence.
 */

import type { Metadata } from 'next';
import { DESCRIPTION_RANGE, TITLE_RANGE, length } from './audit';
import { fmt } from '../../i18n/format';

/** The root layout's title template appends this to every page title (src/app/[lang]/layout.tsx). */
export function titleSuffix(siteName: string): string {
  return ` | ${siteName}`;
}

/**
 * The most informative title that fits. Candidates run from the fullest to the barest; each can be written with the
 * site name (the layout's template) or without it. In order of preference:
 * 1. the first candidate, with the site name and then without, whose length is in the range (50 to 65);
 * 2. the first that is not longer than 65 characters, with the site name and then without;
 * 3. the barest candidate, without the site name: search engines cut a long title, and a title is never cut here.
 */
export function fitTitle(candidates: readonly string[], siteName: string, [min, max]: readonly [number, number] = TITLE_RANGE): NonNullable<Metadata['title']> {
  const list = candidates.map((c) => c.trim()).filter(Boolean);
  if (!list.length) throw new Error('fitTitle: no title');
  const suffix = length(titleSuffix(siteName));
  const options = list.flatMap((c) => [
    { title: c as NonNullable<Metadata['title']>, size: length(c) + suffix },
    { title: { absolute: c }, size: length(c) },
  ]);
  return (options.find((o) => o.size >= min && o.size <= max) ?? options.find((o) => o.size <= max))?.title ?? { absolute: list[list.length - 1] };
}

/** The title as written by the page, without the site name: what og:title and twitter:title carry. */
export function coreTitle(title: NonNullable<Metadata['title']>): string {
  return typeof title === 'string' ? title : (title as { absolute: string }).absolute;
}

/** The text of a title as fitTitle returns it, with the site name where the template adds it. */
export function titleText(title: NonNullable<Metadata['title']>, siteName: string): string {
  return typeof title === 'string' ? `${title}${titleSuffix(siteName)}` : (title as { absolute: string }).absolute;
}

/** Sentence ends: a full stop, question or exclamation mark, or the Devanagari danda, before a capital, a letter of a script without case, or an opening quote. Not "c. 268". */
const SENTENCE_END = /(?<=[.!?।])\s+(?=[\p{Lu}\p{Lo}"“'‘(])/u;

/** Text cut to at most `max` characters at a word, ending with an ellipsis; the text itself when it fits. */
export function cutAtWord(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  // Room for the ellipsis.
  let cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  if (space > max / 2) cut = cut.slice(0, space);
  return `${cut.replace(/[\s.,;:।–—-]+$/u, '')}…`;
}

/**
 * A meta description of at most `max` characters from a summary: the summary itself when it fits; else as many whole
 * sentences as fit, when they reach `min`; else those sentences and as much of the next as fits, cut at a word with an
 * ellipsis. A summary shorter than `min` is returned whole: padding it with boilerplate would not help a reader.
 */
export function metaDescription(text: string, { min = DESCRIPTION_RANGE[0], max = DESCRIPTION_RANGE[1] }: { min?: number; max?: number } = {}): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (length(clean) <= max) return clean;
  const sentences = clean.split(SENTENCE_END);
  let out = '';
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (length(next) > max) break;
    out = next;
  }
  if (out && length(out) >= min) return out;
  return cutAtWord(clean, max);
}

/**
 * A description from a message template with one long value (a citation): when it is too long, the value is cut,
 * not the template's own words, which say in the page's language what the page is (and keep the English and Hindi
 * pages of one work from sharing a description). The punctuation that followed the value is dropped after the ellipsis.
 */
export function templateDescription(template: string, key: string, text: string, max: number = DESCRIPTION_RANGE[1]): string {
  // A value that ends a sentence (a citation does) gives up its own full stop to the template's.
  const value = new RegExp(`\\{${key}\\}[.\u0964]`).test(template) ? text.replace(/[.\u0964]$/u, '') : text;
  const full = fmt(template, { [key]: value });
  if (length(full) <= max) return full;
  const room = max - length(fmt(template, { [key]: '' }));
  if (room < 40) return metaDescription(full, { max });
  return fmt(template, { [key]: cutAtWord(value, room) }).replace(/…[.।]/u, '…');
}
