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
import { basisOf, emptyTranslations, localizeGraph, orderText, type EntityTranslation, type OrderOfBattleTranslation } from '@/lib/content/translations';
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
  return [{ ...war, days, warriors: warriors(days, war.order) }];
}

function render(wars: War[], locale: 'en' | 'hi' = 'en', primary = MAIN): string {
  return renderToStaticMarkup(createElement(WarView, { wars, g: localizeGraph(epicGraph(), locale), i18n: i18n(locale), primary, path: '/mahabharata/war' }));
}
const text = (s: string) => s.replace(/<details class="cite[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Each fate card by the warrior's name: its data-fate, its facts and its closing line, as text. */
function fates(wars: War[]): Map<string, { fate: string; facts: string[]; end: string }> {
  const html = render(wars);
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
    expect(cards.get('Fixture Kesh')!.facts).toEqual(['Slew Fixture Osha on Day 1', `Slew Fixture Garen and Fixture Tovan on Day 1 As told in ${VARIANT_LABEL}`]);
  });
});

describe('a warrior with many days and deeds', () => {
  it('reads days in command as spans, and names together the slain of a day and the slayers of one warrior', () => {
    const [war] = warWith([]);
    const [day] = war.days;
    const sources = day.deaths[0].sources;
    const on = (n: number, deaths: WarDeath[] = []) => ({ ...day, id: `event.fixture-day-${n}`, day: n, deaths });
    const days = [on(1), on(2), on(3, [f('osha'), f('kesh')].map((victim) => ({ victim, slayer: f('garen'), telling: MAIN, sources }))), on(5, [f('ivar'), f('kesh')].map((slayer) => ({ victim: f('tovan'), slayer, telling: MAIN, sources })))];
    const wars = [{ ...war, days, warriors: warriors(days, war.order) }];
    const cards = fates(wars);
    expect(cards.get('Fixture Garen')!.facts).toEqual(['Led the Fixture Lunar host on Days 1 to 3 and Day 5', 'Slew Fixture Osha and Fixture Kesh on Day 3']);
    expect(cards.get('Fixture Tovan')!.end).toBe('Fell on Day 5, slain by Fixture Ivar and Fixture Kesh');
    // The day's card has one line for a warrior slain by two, with a place for each.
    const html = render(wars);
    const fallen = html.slice(html.indexOf('id="fixture-day-5-fallen"')).split('</section>')[0];
    expect(fallen.match(/<li class="kin">/g)).toHaveLength(1);
    expect(text(fallen)).toContain('slain by Fixture Ivar and Fixture Kesh');
    expect(fallen).toContain('+1');
  });

  it('never says no death is recorded of one slain on none of the days', () => {
    const [war] = warWith([]);
    const at = (event?: string) => [{ ...war, warriors: war.warriors.map((w) => (w.id === f('garen') ? { ...w, elsewhere: [{ slayer: f('kesh'), telling: MAIN, ...(event ? { event } : {}) }] } : w)) }];
    expect(fates(at()).get('Fixture Garen')).toMatchObject({ fate: 'unrecorded', end: 'Slain by Fixture Kesh; no day is recorded for it' });
    expect(fates(at('event.fixture-war')).get('Fixture Garen')!.end).toBe('Slain by Fixture Kesh (Fixture War)');
    expect(fates(warWith([])).get('Fixture Garen')!.end).toBe('No death in the war is recorded.');
  });
});

describe('the order of battle', () => {
  const order = (html: string) => html.slice(html.indexOf('<section class="war-order"'), html.indexOf('<ol class="war__days"'));

  it('gives each side its total per telling, its commanders, then the others behind a disclosure', () => {
    const html = order(render(warWith([])));
    expect(text(html)).toMatch(/Fixture Lunar host 2 akshauhinis 3 akshauhinis As told in Fixture epic, a regional variant \(test fixture\) The variant counts the forest host too\./);
    expect(text(html)).toMatch(/Commanders Fixture Garen Commands the host Fixture Kesh Fixture hills Commands a division Brings 1 akshauhini 1 other named on this side Fixture Sumar Phikscara Sumāra Fixture shore The epic gives his troops no number\./);
    expect(text(html)).toMatch(/Who joined neither side Fixture Hesh He goes to the river instead\.$/);
  });

  it('links a leader with a record and leaves one without as a name', () => {
    const html = order(render(warWith([])));
    expect(html).toContain('href="/archive/person/fixture-garen"');
    expect(html).toMatch(/<span class="war-leader__name">Fixture Sumar<\/span>/);
  });

  it('holds no citation in a paragraph, which a browser would split', () => {
    for (const p of order(render(warWith([]))).match(/<p[ >][\s\S]*?<\/p>/g) ?? []) expect(p).not.toContain('<details');
  });

  it('is in Hindi with the Devanagari names it has, and marks what is still English', () => {
    const html = order(render(warWith([]), 'hi'));
    expect(html).toContain('>फिक्स्चर चंद्र पक्ष</h4>');
    expect(html).toMatch(/<span class="war-leader__name">फिक्स्चर सुमार<\/span>/);
    expect(html).toContain('<span lang="en" class="war-leader__name">Fixture Orvane</span>');
    expect(html).toContain('lang="en">The epic gives his troops no number.</p>');
  });

  it('stands before the first day is entered, and says that no day is', () => {
    const [war] = warWith([]);
    const html = render([{ ...war, days: [], warriors: [] }]);
    expect(html).toContain('class="war-order"');
    expect(text(html)).toContain('The days of this war are not entered yet.');
    expect(html).not.toContain('war-fates');
  });
});

describe('the notes on a page in Hindi', () => {
  const graph = epicGraph();
  const order = graph.ordersOfBattle.get('event.fixture-war')!;
  const data = {
    id: order.war,
    basis: basisOf(orderText(order)),
    unit: 'एक अक्षौहिणी सौ रथ है।',
    sides: { 'fixture-lunar': { strength: { [VARIANT]: 'वन की सेना भी गिनी गई है।' }, leaders: { 'Fixture Sumar': 'संख्या नहीं दी गई।' } } },
    apart: { [f('hesh')]: 'वे नदी को जाते हैं।' },
  } as unknown as OrderOfBattleTranslation;
  const page = (stale: boolean | undefined) => {
    const g = localizeGraph(stale === undefined ? graph : { ...graph, translations: new Map([['hi', { ...emptyTranslations(), ordersOfBattle: new Map([[order.war, { file: 'x', data, stale }]]) }]]) }, 'hi');
    return renderToStaticMarkup(createElement(WarView, { wars: corpusWars(g, kinshipOf(g), 'mahabharata'), g, i18n: i18n('hi'), primary: MAIN, path: '/mahabharata/war' }));
  };
  const notes = (html: string) => [...html.matchAll(/<p class="war-leader__note"( lang="en")?>([^<]*)<\/p>/g)].map((m) => [m[2], m[1] !== undefined]);

  it('are the translated ones of the order of battle, in the language of the page', () => {
    const html = page(false);
    expect(notes(html)).toEqual([['वन की सेना भी गिनी गई है।', false], ['संख्या नहीं दी गई।', false], ['वे नदी को जाते हैं।', false]]);
    expect(html).toContain('<span>एक अक्षौहिणी सौ रथ है।</span>');
    expect(html).not.toContain('translation-notice');
  });

  it('of a day are the translated ones too', () => {
    const day = graph.entities.get('event.fixture-war-day-01')!;
    const note = 'पहले आक्रमण से पहले दोनों सेनापतियों के नाम लिए जाते हैं।';
    const entities = new Map([[day.id, { file: 'x', data: { id: day.id, name: 'पहला दिन', summary: day.summary, battleNote: note } as EntityTranslation, stale: false }]]);
    const g = localizeGraph({ ...graph, translations: new Map([['hi', { ...emptyTranslations(), entities }]]) }, 'hi');
    const html = renderToStaticMarkup(createElement(WarView, { wars: corpusWars(g, kinshipOf(g), 'mahabharata'), g, i18n: i18n('hi'), primary: MAIN, path: '/mahabharata/war' }));
    expect(html).toContain(`<p class="war-day__note">${note}</p>`);
  });

  it('are said to be out of date when the English has changed since, and stay English and marked so without a translation', () => {
    expect(page(true)).toMatch(/<p class="translation-notice" data-translation="stale"[^>]*>[^<]*<a href="\/mahabharata\/war"/);
    const html = page(undefined);
    expect(notes(html).every(([, english]) => english)).toBe(true);
    expect(html).toContain(`<span lang="en">${order.unit!.note}</span>`);
  });
});
