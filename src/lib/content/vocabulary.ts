/**
 * The value lists the search page's browser code needs, without their labels. This module imports nothing: labels.ts
 * reads the English message catalogue, and a bundle that contains it carries the whole catalogue (2.4 KB compressed).
 * Everything else imports these from labels.ts, which re-exports them.
 */

export const GRADES = ['A', 'B', 'C', 'D', 'E'] as const;
export type Grade = (typeof GRADES)[number];

/** Rings of the Kaalchakra wheel, innermost first. */
export const KINDS = [
  'cosmology',
  'prehistory',
  'civilisation',
  'polity',
  'text',
  'person',
  'science',
  'art',
  'dharma',
  'site',
  'event',
] as const;
export type Kind = (typeof KINDS)[number];

/** Article categories, one directory each under _content/. */
export const CATEGORIES = ['history', 'philosophy', 'science', 'literature', 'art-and-culture', 'music', 'language'] as const;
export type Category = (typeof CATEGORIES)[number];
