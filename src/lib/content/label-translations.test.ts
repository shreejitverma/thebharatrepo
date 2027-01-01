/**
 * Translations of the labels of the registries (houses, tellings, wheel clusters) and of the contexts of lineages: one row
 * or record at a time, a stale one reported and kept, a missing one English and marked so, on every surface that shows
 * it. Over the fictional Fixture epic, which has no translations, with some given to it here, then over the real content.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TreeView from '@/components/epics/TreeView';
import WarView from '@/components/epics/WarView';
import { i18n } from '@/i18n/server';
import { hubData } from '../epics/hub-data';
import { HUBS, MAHABHARATA } from '../epics/hubs';
import { houseLabel, personRef, tellingLabeller } from '../epics/view';
import { corpusWars } from '../epics/war';
import { lineageNameRecords } from '../search/lineage-names';
import { epicGraph, epicRecords, f, LUNAR, MAIN, RIVAL, VARIANT } from './__fixtures__/fixture-epic';
import { clusterItemId } from './clusters';
import { buildKaalchakraIndex } from './kaalchakra';
import { kinshipOf, nodeRef } from './kinship';
import { assembleContent, loadContentUncached, type ContentGraph, type ContentProblem } from './load';
import { basisOf, entityText, labelKey, labelRows, labelText, langAttr, lineageText, localizeGraph, LABEL_REGISTRIES, type LabelRegistry, type TranslationRecord } from './translations';

const review = { status: 'draft' as const, author: 'test', reviewer: null, lastReviewed: null };
const english = epicGraph();
const label = (registry: LabelRegistry, id: string, text: { label: string; summary?: string }, basis?: string): TranslationRecord => ({
  locale: 'hi',
  kind: 'labels',
  registry,
  file: `content/i18n/hi/${registry}.yaml`,
  data: { id, basis: basis ?? basisOf(labelText(labelRows(english, registry).get(id)!)), ...text, review },
});
function withTranslations(translations: TranslationRecord[]): { g: ContentGraph; errors: ContentProblem[]; warnings: ContentProblem[] } {
  const errors: ContentProblem[] = [];
  const g = assembleContent({ ...epicRecords(), translations }, errors);
  return { g, errors, warnings: g.warnings.filter((w) => w.file.includes('i18n')) };
}

describe('the translation of a registry label', () => {
  it('replaces the label of its own row and leaves the others English, each marked with its language', () => {
    const { g, errors, warnings } = withTranslations([label('house', LUNAR, { label: 'परीक्षण चंद्रवंश' }), label('telling', MAIN, { label: 'परीक्षण कथा' })]);
    expect([...errors, ...warnings]).toEqual([]);
    const hi = localizeGraph(g, 'hi');
    expect([houseLabel(hi, LUNAR), langAttr(hi, LUNAR)]).toEqual(['परीक्षण चंद्रवंश', undefined]);
    expect([houseLabel(hi, RIVAL), langAttr(hi, RIVAL)]).toEqual([english.houses.get(RIVAL)!.label, 'en']);
    expect(tellingLabeller(hi)(MAIN)).toEqual({ label: 'परीक्षण कथा', lang: undefined });
    expect(tellingLabeller(hi)(VARIANT)).toEqual({ label: english.tellings.get(VARIANT)!.label, lang: 'en' });
    // English reads as before.
    expect(tellingLabeller(localizeGraph(g, 'en'))(MAIN)).toEqual({ label: english.tellings.get(MAIN)!.label, lang: undefined });
  });

  it('is reported when its own English label changed, by its row, and still shown', () => {
    const { g, errors, warnings } = withTranslations([label('house', LUNAR, { label: 'परीक्षण चंद्रवंश' }, '0123456789abcdef'), label('house', RIVAL, { label: 'परीक्षण कुल' })]);
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(new RegExp(`^house ${LUNAR}: stale translation: .*basis 0123456789abcdef`))]);
    const hi = localizeGraph(g, 'hi');
    expect([houseLabel(hi, LUNAR), hi.state(LUNAR), hi.state(RIVAL)]).toEqual(['परीक्षण चंद्रवंश', 'stale', 'translated']);
  });

  it('is an error for an unknown row, a row given twice, and a cluster without its summary', () => {
    const cluster = english.clusters[0];
    const { errors } = withTranslations([{ ...label('house', LUNAR, { label: 'क ख' }), data: { id: 'house.none', basis: '0123456789abcdef', label: 'क ख', review } } as TranslationRecord, label('telling', MAIN, { label: 'एक' }), label('telling', MAIN, { label: 'दो' }), label('cluster', cluster.id, { label: 'समूह' })]);
    expect(errors.map((e) => e.message)).toEqual([expect.stringContaining('unknown house house.none'), expect.stringContaining(`duplicate translation of telling ${MAIN}`), expect.stringContaining(`cluster ${cluster.id}: summary: missing`)]);
  });

  it("gives the Kaalchakra a cluster's name and summary", () => {
    const cluster = english.clusters[0];
    const text = { label: 'परीक्षण महाकाव्य', summary: 'केवल परीक्षण के लिए बनाए गए एक महाकाव्य के पात्र।' };
    const item = (g: ContentGraph) => buildKaalchakraIndex(localizeGraph(g, 'hi')).find((i) => i.id === clusterItemId(cluster))!;
    expect(item(withTranslations([label('cluster', cluster.id, text)]).g)).toMatchObject({ name: text.label, summary: text.summary });
    expect(item(withTranslations([]).g)).toMatchObject({ name: cluster.label, summary: cluster.summary });
  });
});

describe('the translation of a lineage', () => {
  it('replaces its context, and is reported when that changed', () => {
    const [l, other] = english.lineages;
    const record = (basis: string): TranslationRecord => ({ locale: 'hi', kind: 'lineages', file: 'content/i18n/hi/lineages/x.yaml', data: { id: l.id, basis, context: 'परीक्षण का अवसर, जो कहीं नहीं कहा गया।', review } });
    const { g, warnings } = withTranslations([record(basisOf(lineageText(l)))]);
    expect(warnings).toEqual([]);
    const hi = localizeGraph(g, 'hi');
    expect(hi.lineages.map((x) => [x.context, langAttr(hi, x.id)]).slice(0, 2)).toEqual([['परीक्षण का अवसर, जो कहीं नहीं कहा गया।', undefined], [other.context, 'en']]);
    expect(withTranslations([record('0123456789abcdef')]).warnings).toHaveLength(1);
  });
});

describe('the Hindi pages', () => {
  const hiT = i18n('hi');
  const tree = (g: ContentGraph) => {
    const hi = localizeGraph(g, 'hi');
    return renderToStaticMarkup(createElement(TreeView, { model: hubData(g, MAHABHARATA).combined, g: hi, i18n: hiT, houseName: (h: string) => houseLabel(hi, h), id: 'tree' }));
  };

  it('name the houses and the tellings of a tree in Hindi where they have it, in the accessible names too, and mark the rest', () => {
    const { g } = withTranslations([label('house', LUNAR, { label: 'परीक्षण चंद्रवंश' }), label('telling', VARIANT, { label: 'परीक्षण कथा' })]);
    const html = tree(g);
    expect(html).toContain('<span>परीक्षण चंद्रवंश</span>');
    expect(html).toContain(`<span lang="en">${english.houses.get(RIVAL)!.label}</span>`);
    // A line of another telling names it in its accessible name.
    expect(html).toMatch(/<title>[^<]*; परीक्षण कथा के अनुसार<\/title>/);
    expect(html).not.toContain(english.tellings.get(VARIANT)!.label);
    expect(html).toContain(`<span lang="en">${english.tellings.get(MAIN)!.label}</span>`);
  });

  it("give the note of a bond in the tree's list as the person's own page does", () => {
    const osha = english.entities.get(f('osha'))!;
    const text = entityText(osha) as Record<string, unknown>;
    const note = 'देवता उससे कहते हैं कि विधि से वह राजा का ज्येष्ठ पुत्र है।';
    const bonds = osha.bonds!.map((b) => (b.note ? { note: b.speaker ? note : 'दूसरी कथा किसी दिव्य पिता को नहीं जानती।' } : {}));
    const data = { ...text, id: osha.id, basis: basisOf(entityText(osha)), name: 'परीक्षण ओशा', summary: 'परीक्षण के लिए बनाया गया एक पात्र, जो कहीं और नहीं मिलता।', region: 'कहीं नहीं', datings: osha.datings.map((d) => ({ ...(d.label ? { label: 'परीक्षण तिथि' } : {}), ...(d.note ? { note: 'परीक्षण टिप्पणी' } : {}) })), bonds, review };
    const { g, errors } = withTranslations([{ locale: 'hi', kind: 'entities', file: 'content/i18n/hi/entities/person/osha.yaml', data } as unknown as TranslationRecord]);
    expect(errors).toEqual([]);
    expect(tree(g)).toContain(`<span class="cite__note">${note}</span>`);
    // Without a translation the note is English and says so.
    expect(tree(withTranslations([]).g)).toMatch(/<span class="cite__note" lang="en">The god tells him/);
  });

  it('name a formation as the day’s translation does, else in English, marked', () => {
    const day = [...english.entities.values()].find((e) => e.battle?.formations.length)!;
    const war = (g: ContentGraph) => {
      const hi = localizeGraph(g, 'hi');
      return renderToStaticMarkup(createElement(WarView, { wars: corpusWars(hi, kinshipOf(hi), 'mahabharata'), g: hi, i18n: hiT, primary: MAIN, path: '/mahabharata/war' }));
    };
    expect(war(english)).toContain(`<span lang="en">${day.battle!.formations[0].name}</span>`);
    const hi = localizeGraph(english, 'hi');
    expect(entityText(day)).toHaveProperty('formations', day.battle!.formations.map((x) => x.name));
    expect(hi.state(day.id)).toBe('fallback');
  });

  it('name a figure only a lineage names by its Devanagari name, and find it by every name', () => {
    const at = english.lineages.findIndex((l) => l.members.some((m) => 'node' in m));
    const lineages = english.lineages.map((l, i) => (i === at ? { ...l, members: l.members.map((m) => ('node' in m ? { ...m, name: { ...m.name, native: 'परीक्षण नाम' } } : m)) } : l));
    const member = lineages[at].members.find((m) => 'node' in m)! as { node: string; name: { en: string } };
    const id = nodeRef(lineages[at].id, member.node);
    const g = { ...english, lineages };
    const shown = (graph: ContentGraph, locale: 'en' | 'hi') => {
      const { name, lang } = personRef(localizeGraph(graph, locale), id, (p) => p);
      return [name, lang];
    };
    expect(shown(g, 'hi')).toEqual(['परीक्षण नाम', undefined]);
    expect(shown(g, 'en')).toEqual([member.name.en, undefined]);
    expect(shown(english, 'hi')).toEqual([member.name.en, 'en']);
    const record = (locale: 'en' | 'hi') => lineageNameRecords(localizeGraph(g, locale)).find((r) => r.url.endsWith(`#member-${member.node}`))!;
    expect(record('hi').meta.title).toBe('परीक्षण नाम');
    expect(record('en').meta.title).toBe(member.name.en);
    for (const locale of ['en', 'hi'] as const) for (const name of [member.name.en, 'परीक्षण नाम']) expect(record(locale).content).toContain(name);
  });
});

describe('the Hindi of the real registries', () => {
  const g = loadContentUncached();
  const hi = localizeGraph(g, 'hi');
  const latin = /[A-Za-z]/;

  it('has every label a page shows and the context of every lineage, current', () => {
    const keys = [...LABEL_REGISTRIES.flatMap((r) => [...labelRows(g, r).keys()].map((id) => labelKey(r, id))), ...g.lineages.map((l) => l.id)];
    expect(keys.filter((k) => hi.state(k) !== 'translated')).toEqual([]);
    for (const r of LABEL_REGISTRIES) for (const row of labelRows(hi, r).values()) expect(row.label, row.id).not.toMatch(latin);
  });

  it('gives every figure only a lineage names, and every mother or begetter named there, a Devanagari name', () => {
    const names = g.lineages.flatMap((l) => l.members.flatMap((m) => [...('node' in m ? [m.name] : []), ...[m.mother, m.begetter].flatMap((x) => (x && 'name' in x ? [x.name] : []))]));
    // How many there are is for the content to say: a figure leaves this list when it gets a record of its own.
    expect(names).not.toEqual([]);
    expect(names.filter((n) => !/\p{Script=Devanagari}/u.test(n.native ?? '') || latin.test(n.native!)).map((n) => n.en)).toEqual([]);
  });

  it.each(HUBS.map((h) => [h.id, h] as const))('leaves no English house, telling, name or note in the trees of %s', (_id, hub) => {
    const d = hubData(g, hub);
    for (const [name, model] of [['combined', d.combined] as const, ...d.trees]) {
      const html = renderToStaticMarkup(createElement(TreeView, { model, g: hi, i18n: hiT(), houseName: (h: string) => houseLabel(hi, h), id: 'tree' }));
      // Citations stay as catalogued; everything else marked English would be a fallback.
      const shown = html.replace(/<span class="cite__source">[\s\S]*?<\/span>(?=<\/li>|<span class="cite__note")/g, '');
      expect([...shown.matchAll(/lang="en"[^>]*>([^<]+)/g)].map((m) => m[1]), name).toEqual([]);
    }
  });
  const hiT = () => i18n('hi');
});
