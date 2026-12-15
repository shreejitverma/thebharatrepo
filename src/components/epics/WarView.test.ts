/**
 * The war view's fate cards, rendered to static markup over the fictional Fixture epic of e2e/fixtures/content
 * (__fixtures__/fixture-epic.ts). The fixture's day names two deaths, both in the main telling (fixture-osha.yaml,
 * fixture-tovan.yaml); the tests add deaths told only in the regional variant. As on the day card, a statement of a
 * telling other than the one shown first is labelled with its telling, so a death or a kill a variant alone tells
 * never reads as the story's own fact.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n/server';
import { kinshipOf } from '@/lib/content/kinship';
import { localizeGraph } from '@/lib/content/translations';
import { MAIN, VARIANT, epicGraph, f } from '@/lib/content/__fixtures__/fixture-epic';
import { corpusWars, warriors, type War, type WarDeath } from '@/lib/epics/war';
import WarView from './WarView';

const VARIANT_LABEL = 'Fixture epic, a regional variant (test fixture)';

/** The fixture's war, with extra deaths on its one day. */
function warWith(extra: WarDeath[]): War[] {
  const g = epicGraph();
  const [war] = corpusWars(g, kinshipOf(g), 'mahabharata');
  const [day] = war.days;
  const days = [{ ...day, deaths: [...day.deaths, ...extra] }];
  return [{ ...war, days, warriors: warriors(days) }];
}

/** Each fate card by the warrior's name: its data-fate, its facts and its closing line, as text. */
function fates(wars: War[]): Map<string, { fate: string; facts: string[]; end: string }> {
  const g = localizeGraph(epicGraph(), 'en');
  const html = renderToStaticMarkup(createElement(WarView, { wars, g, i18n: i18n('en'), primary: MAIN }));
  const text = (s: string) => s.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const out = new Map<string, { fate: string; facts: string[]; end: string }>();
  for (const [, fate, body] of html.matchAll(/<li class="war-fate" data-fate="([^"]+)">([\s\S]*?<p class="war-fate__end">[\s\S]*?<\/p>)<\/li>/g)) {
    const name = text(body.match(/class="war-fate__name"[^>]*>([\s\S]*?)<\/a>/)![1]);
    const facts = [...body.matchAll(/<ul class="war-fate__facts">([\s\S]*?)<\/ul>/g)].flatMap(([, ul]) => [...ul.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])));
    out.set(name, { fate, facts, end: text(body.match(/<p class="war-fate__end">([\s\S]*?)<\/p>/)![1]) });
  }
  return out;
}

describe('the fate of a warrior', () => {
  it('states a death and a kill of the main telling with no label', () => {
    const cards = fates(warWith([]));
    expect(cards.get('Fixture Tovan')).toMatchObject({ fate: 'fell', end: 'Fell on Day 1, slain by Fixture Ivar' });
    expect(cards.get('Fixture Ivar')!.facts).toEqual(['Slew Fixture Tovan on Day 1']);
  });

  it('names the telling of a death and a kill only a variant tells, and does not mark that warrior as fallen', () => {
    const [day] = warWith([])[0].days;
    const sources = day.deaths[0].sources;
    // Fixture Garen falls only in the variant; Fixture Tovan falls in both, by another hand in the variant.
    const cards = fates(
      warWith([
        { victim: f('garen'), slayer: f('kesh'), telling: VARIANT, sources },
        { victim: f('tovan'), slayer: f('kesh'), telling: VARIANT, sources },
      ]),
    );
    expect(cards.get('Fixture Garen')).toMatchObject({ fate: 'unrecorded', end: `Fell on Day 1, slain by Fixture Kesh As told in ${VARIANT_LABEL}` });
    expect(cards.get('Fixture Tovan')).toMatchObject({ fate: 'fell', end: `Fell on Day 1, slain by Fixture Ivar; Fell on Day 1, slain by Fixture Kesh As told in ${VARIANT_LABEL}` });
    expect(cards.get('Fixture Kesh')!.facts).toEqual(['Slew Fixture Osha on Day 1', `Slew Fixture Garen on Day 1 As told in ${VARIANT_LABEL}`, `Slew Fixture Tovan on Day 1 As told in ${VARIANT_LABEL}`]);
  });
});
