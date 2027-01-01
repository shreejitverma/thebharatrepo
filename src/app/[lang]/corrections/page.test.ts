/**
 * The index of the corrections log, rendered to static markup over logs the site does not have yet: more days than it
 * shows in full, and a correction of several records first on its day. The Hindi title is the one
 * content/i18n/hi/entities gives text.rigveda; the e2e fixture event is never translated (e2e/i18n-samples.ts).
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Locale } from '@/i18n/locales';
import { loadContentUncached, type ContentGraph } from '@/lib/content/load';
import type { Correction } from '@/lib/content/schema';
import { localizeGraph } from '@/lib/content/translations';
import CorrectionsPage from './page';

const site = vi.hoisted(() => ({ getGraph: vi.fn() }));
vi.mock('@/lib/content/site', async (original) => ({ ...(await original<object>()), getGraph: site.getGraph }));

let content: ContentGraph;
beforeAll(() => {
  vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
  content = loadContentUncached();
});
afterAll(() => vi.unstubAllEnvs());

const fix = (date: string, target: string): Correction => ({ date, target, before: 'x', after: 'y', reason: 'z', sources: [] });

async function render(lang: Locale, corrections: Correction[]): Promise<string> {
  site.getGraph.mockImplementation((locale: Locale) => localizeGraph({ ...content, corrections }, locale));
  return renderToStaticMarkup(await CorrectionsPage({ params: Promise.resolve({ lang }) }));
}

const days = (n: number) => Array.from({ length: n }, (_, i) => fix(`2027-01-${String(i + 1).padStart(2, '0')}`, 'text.rigveda'));
const sections = (html: string, name: string) => [...html.matchAll(/<section class="([^"]+)"[\s\S]*?<\/section>/g)].filter((m) => m[1] === name).map((m) => m[0]);

describe('the index of the corrections log', () => {
  it.each(['en', 'hi'] as const)('keeps every group counted and linked in full when a 13th day is logged (%s)', async (lang) => {
    const html = await render(lang, days(13));
    const groups = sections(html, 'index-group');
    expect(groups).toHaveLength(12);
    for (const group of groups) {
      expect(group).toMatch(/<h2[^>]*>[^<]*\(1\)<\/h2>/);
      expect(group).toMatch(/<p class="index-group__all"><a /);
    }
    const [rest, ...more] = sections(html, 'index-rest');
    expect(more).toEqual([]);
    expect([...rest.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual([`${lang === 'en' ? '' : '/hi'}/corrections/2027-01-01`]);
    expect(sections(await render(lang, days(12)), 'index-rest')).toEqual([]);
  });

  it('tags each part of a target that names several records with its own language', async () => {
    const link = (html: string) => /<ul class="correction-list"><li><a [^>]*>([\s\S]*?)<\/a>/.exec(html)![1];
    const log = [fix('2027-01-01', 'text.rigveda and event.e2e-untranslated-fixture')];
    const english = content.entities.get('event.e2e-untranslated-fixture')!.names.en;
    const hindi = link(await render('hi', log));
    expect(hindi).toMatch(/^[\u0900-\u097F]+<span lang="en"> and <\/span>/);
    expect(hindi.endsWith(`<span lang="en">${english}</span>`)).toBe(true);
    expect(link(await render('en', log))).not.toContain('lang=');
  });
});
