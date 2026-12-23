/**
 * The archive records on a source's page (CitingRecords.tsx), rendered to static markup over the fictional Fixture epic,
 * whose edition is cited by its persons and events in claims, datings, bonds, births and formations.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n/server';
import { EDITION, epicGraph, f } from '@/lib/content/__fixtures__/fixture-epic';
import { buildCitationIndex, summarizeContexts, type EntityCitation } from '@/lib/content/references';
import { localizeGraph } from '@/lib/content/translations';
import CitingRecords, { DETAILED_RECORDS, OPEN_GROUP } from './CitingRecords';

const graph = epicGraph();
const records = buildCitationIndex(graph).get(EDITION)!.entities;
const render = (list: readonly EntityCitation[], locale: 'en' | 'hi' = 'en', withSummary = false) =>
  renderToStaticMarkup(createElement(CitingRecords, { records: list, withSummary, g: localizeGraph(graph, locale), i18n: i18n(locale) }));
/** The markup of each record's list item, by the path its name links. */
const itemOf = (html: string, id: string) => html.slice(html.indexOf(`href="/archive/${id.replace('.', '/')}"`)).split('</li>')[0];

describe('the archive records of a source many records cite', () => {
  it('lists each record once, with every place it cites', () => {
    expect(records.length).toBeGreaterThan(DETAILED_RECORDS);
    const html = render(records);
    expect(html.match(/<a /g)).toHaveLength(records.length);
    for (const { entity, contexts } of records) {
      const item = itemOf(html, entity.id);
      for (const locator of contexts.flatMap((c) => c.locators)) expect(item, `${entity.id} ${locator}`).toContain(locator);
    }
  });

  it('counts the statements of each kind instead of printing them', () => {
    const ivar = records.find((r) => r.entity.id === f('ivar'))!;
    const bonds = ivar.contexts.filter((c) => c.kind === 'bond').length;
    expect(bonds).toBeGreaterThan(1);
    expect(itemOf(render(records), f('ivar'))).toMatch(new RegExp(`${bonds} bonds \\(.+\\) at `));
    const claim = records.flatMap((r) => r.contexts).find((c) => c.kind === 'claim');
    if (claim?.kind === 'claim') expect(render(records)).not.toContain(claim.claim.text);
    expect(render(records, 'hi')).toMatch(new RegExp(`${bonds} नाते \\(.+\\), उद्धृत स्थल `));
  });

  it('names every bond that cites the source, with its status when the telling does more than state it', () => {
    const html = render(records);
    const { labels } = i18n('en').t;
    const plain = (s: string) => s.replace(/<[^>]*>/g, '');
    let qualified = 0;
    for (const { entity, contexts } of records) {
      const item = plain(itemOf(html, entity.id));
      for (const c of contexts) {
        if (c.kind !== 'bond') continue;
        const { bond, target, status } = c.bond;
        const said = `${labels.bond[bond]} ${graph.entities.get(target)!.names.en}`;
        if (status && status !== 'stated') qualified++;
        expect(item, entity.id).toContain(status && status !== 'stated' ? `${said}, ${labels.bondStatus[status]}` : said);
      }
    }
    expect(qualified).toBeGreaterThan(0);
  });

  it('groups records by type and closes only a long group, in markup that needs no script', () => {
    const many = Array.from({ length: OPEN_GROUP + 1 }, (_, i) => ({ ...records[0], entity: { ...records.find((r) => r.entity.type === 'person')!.entity, id: `person.p${i}` } }));
    const html = render([...many, ...records.filter((r) => r.entity.type === 'event')]);
    expect(html).toContain(`<details class="cited-by__group"><summary>People (${OPEN_GROUP + 1})</summary>`);
    expect(html).toMatch(/<details class="cited-by__group" open=""><summary>Events \(\d+\)<\/summary>/);
    expect(html.match(/person\/p\d+"/g)).toHaveLength(OPEN_GROUP + 1);
  });

  it('stays small: a record costs a line, whatever its claims say', () => {
    expect(render(records).length / records.length).toBeLessThan(500);
  });
});

describe('the archive records of a source few records cite', () => {
  const few = records.filter((r) => r.contexts.some((c) => c.kind === 'bond')).slice(0, 2);

  it('says in full what each record cites it for, with no groups', () => {
    const html = render(few, 'en', true);
    expect(html).not.toContain('<details');
    expect(html).toContain('cited-by__record-summary');
    expect(html).toContain('as told in');
    for (const c of few.flatMap((r) => r.contexts)) for (const l of c.locators) expect(html).toContain(l);
    expect(render(few)).not.toContain('cited-by__record-summary');
  });
});

describe('summarizeContexts', () => {
  it('keeps every distinct place of each kind, and counts every statement', () => {
    for (const { contexts } of records) {
      const summary = summarizeContexts(contexts);
      expect(summary.reduce((n, s) => n + s.count, 0)).toBe(contexts.length);
      for (const c of contexts) expect(summary.find((s) => s.kind === c.kind)!.locators).toEqual(expect.arrayContaining(c.locators));
    }
  });
});
