/**
 * Kinship a character tells, as the drawings show it: always apart from the narrator's, always with the teller.
 *
 * The derived kinship (src/lib/content/kinship.ts) keeps what characters say on its own (`asserted`) and derives
 * nothing from it. This module only picks, from there, the parents, spouses and children a drawing adds as lines of
 * their own class. A tie the narrator of the same telling states between the same two persons is the narrator's, and
 * what a character says of it adds nothing to a drawing. Bonds a telling denies, leaves under a condition or only
 * foretells are not among them (`qualified`), whoever says so.
 *
 * Pure functions over the derived kinship.
 */

import type { AssertedLink, Family } from '../content/kinship';

export interface SpokenKin {
  parents: AssertedLink[];
  spouses: AssertedLink[];
  children: AssertedLink[];
}

/**
 * The parents, spouses and children that only characters give a person. `primary` is the telling a drawing shows
 * first: a tie its narrator states is drawn as his, so a character of another telling who repeats it adds nothing.
 */
export function spokenKin(f: Pick<Family, 'parents' | 'spouses' | 'children' | 'asserted'> | undefined, primary?: string): SpokenKin {
  const out: SpokenKin = { parents: [], spouses: [], children: [] };
  for (const l of f?.asserted ?? []) {
    const group = l.bond === 'spouse-of' ? 'spouses' : l.bond !== 'child-of' ? undefined : l.direction === 'outbound' ? 'parents' : 'children';
    if (!group) continue;
    if (f![group].some((n) => n.id === l.id && (n.telling === l.telling || n.telling === primary))) continue;
    out[group].push(l);
  }
  return out;
}

/** The persons who say something, each once, in the order given. */
export function tellersOf(links: Iterable<{ speaker?: string }>): string[] {
  return [...new Set([...links].flatMap((l) => (l.speaker ? [l.speaker] : [])))];
}
