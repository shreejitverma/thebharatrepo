import { describe, expect, it } from 'vitest';
import { localizeGraph } from '../content/translations';
import { CATEGORIES } from '../content/labels';
import { fixtureGraph, i18nFixtureGraph } from './__fixtures__/graph';
import { agentFileRoot, entityFile, publicPages } from './pages';
import { ATOM_TYPE, FEED_LIMIT, atomFeed, feedEntries, feedPath, feeds, hasCategoryFeed, type FeedEntry } from './feed';

const SITE = 'https://www.thebharatrepo.com';

/** A minimal XML reader: enough to check well-formedness and walk elements, which RFC 4287 is written against. */
interface El {
  name: string;
  attrs: Record<string, string>;
  children: El[];
  text: string;
}
function parseXml(doc: string): El {
  expect(doc.startsWith('<?xml version="1.0" encoding="utf-8"?>\n')).toBe(true);
  const body = doc.slice(doc.indexOf('?>') + 2);
  const root: El = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>|([^<]+)/g;
  let consumed = 0;
  for (const m of body.matchAll(re)) {
    expect(m.index, `unparsed text at ${consumed}`).toBe(consumed);
    consumed = m.index! + m[0].length;
    const [, close, name, attrs, selfClose, text] = m;
    const top = stack[stack.length - 1];
    if (text !== undefined) {
      expect(text, 'no bare & in text').not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
      top.text += text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      continue;
    }
    if (close) {
      expect(top.name, `</${name}> closes <${top.name}>`).toBe(name);
      stack.pop();
      continue;
    }
    const el: El = { name, attrs: Object.fromEntries([...attrs.matchAll(/([\w:]+)="([^"]*)"/g)].map(([, k, v]) => [k, v.replace(/&quot;/g, '"').replace(/&amp;/g, '&')])), children: [], text: '' };
    top.children.push(el);
    if (!selfClose) stack.push(el);
  }
  expect(consumed).toBe(body.length);
  expect(stack).toHaveLength(1);
  const elements = root.children;
  expect(elements).toHaveLength(1);
  return elements[0];
}

const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const one = (el: El, name: string) => {
  const found = el.children.filter((c) => c.name === name);
  expect(found, `exactly one <${name}> in <${el.name}>`).toHaveLength(1);
  return found[0];
};

/** The constraints RFC 4287 section 4.1 puts on atom:feed and atom:entry. */
function expectAtom(doc: string): El {
  const feed = parseXml(doc);
  expect(feed.name).toBe('feed');
  expect(feed.attrs.xmlns).toBe('http://www.w3.org/2005/Atom');
  expect(feed.attrs['xml:lang']).toMatch(/^[a-z]{2}$/);
  for (const name of ['id', 'title', 'updated']) one(feed, name);
  expect(one(feed, 'updated').text).toMatch(RFC3339);
  // The feed names an author, so its entries need none (4.1.1).
  expect(one(feed, 'author').children.map((c) => c.name)).toContain('name');
  const links = feed.children.filter((c) => c.name === 'link');
  expect(links.filter((l) => l.attrs.rel === 'self')).toHaveLength(1);
  expect(links.find((l) => l.attrs.rel === 'self')!.attrs.type).toBe(ATOM_TYPE);
  // At most one alternate link per type and hreflang (4.1.1).
  const alternates = links.filter((l) => l.attrs.rel === 'alternate').map((l) => `${l.attrs.type}|${l.attrs.hreflang}`);
  expect(new Set(alternates).size).toBe(alternates.length);
  const entries = feed.children.filter((c) => c.name === 'entry');
  const ids = entries.map((e) => one(e, 'id').text);
  expect(new Set(ids).size).toBe(ids.length);
  for (const e of entries) {
    for (const name of ['id', 'title', 'updated', 'summary']) one(e, name);
    expect(one(e, 'id').text).toMatch(/^https:\/\//);
    expect(one(e, 'updated').text).toMatch(RFC3339);
    expect(e.children.filter((c) => c.name === 'link' && c.attrs.rel === 'alternate' && c.attrs.type === 'text/html')).toHaveLength(1);
    expect(one(e, 'summary').attrs.type).toBe('text');
  }
  // Entries newest first.
  const dates = entries.map((e) => one(e, 'updated').text);
  expect([...dates].sort().reverse()).toEqual(dates);
  return feed;
}

describe('Atom feeds', () => {
  const g = fixtureGraph();
  const pages = publicPages(g);
  const dates = new Map([
    [entityFile('person.someone'), '2026-11-01T10:00:00.000Z'],
    [entityFile('event.thing'), '2026-11-20T08:30:00.000Z'],
    ['_content/history/fixture.md', '2026-11-10T00:00:00.000Z'],
  ]);

  it('lists entities and articles, newest change first, dated as the sitemap dates them', () => {
    const entries = feedEntries({ pages, graph: localizeGraph(g, 'en'), dates, archiveDate: null, locale: 'en' });
    expect(entries.map((e) => [e.path, e.updated])).toEqual([
      ['/archive/event/thing', '2026-11-20T08:30:00.000Z'],
      ['/history/fixture', '2026-11-10T00:00:00.000Z'],
      ['/archive/person/someone', '2026-11-01T10:00:00.000Z'],
    ]);
    expect(entries[0]).toMatchObject({ title: 'A thing <happened>', category: { term: 'event', label: 'Events' }, markdown: '/archive/event/thing.md' });
    expect(entries[1].category).toEqual({ term: 'article/history', label: 'History' });
    // Sources, learning paths and debates are not in the feed; an undated page is left out rather than guessed.
    const undated = feedEntries({ pages, graph: localizeGraph(g, 'en'), dates: new Map([...dates].slice(0, 1)), archiveDate: '2026-12-01T00:00:00.000Z', locale: 'en' });
    expect(undated.map((e) => e.path)).toEqual(['/archive/person/someone']);
    expect(feedEntries({ pages, graph: localizeGraph(g, 'en'), dates, archiveDate: null, locale: 'en', limit: 1 })).toHaveLength(1);
    expect(FEED_LIMIT).toBeGreaterThanOrEqual(50);
  });

  it('keeps a category feed to that category, and a language feed to the pages published in that language', () => {
    expect(feedEntries({ pages, graph: localizeGraph(g, 'en'), dates, archiveDate: null, locale: 'en', category: 'history' }).map((e) => e.path)).toEqual(['/history/fixture']);
    expect(feedEntries({ pages, graph: localizeGraph(g, 'en'), dates, archiveDate: null, locale: 'en', category: 'music' })).toEqual([]);

    const content = i18nFixtureGraph();
    const i18nPages = publicPages(content);
    const hiDates = new Map(i18nPages.flatMap((p) => [...p.files, ...(p.translationFiles?.hi ?? [])].map((f) => [f, '2026-11-15T00:00:00.000Z'] as const)));
    const hi = feedEntries({ pages: i18nPages, graph: localizeGraph(content, 'hi'), dates: hiDates, archiveDate: null, locale: 'hi' });
    expect(hi.map((e) => e.path).sort()).toEqual(['/hi/archive/person/someone', '/hi/history/fixture']);
    expect(hi.every((e) => /[ऀ-ॿ]/.test(e.title))).toBe(true);
    // The Markdown renditions are English: a Hindi entry names none.
    expect(hi.every((e) => e.markdown === undefined)).toBe(true);
    // Without the translations, nothing is published in Hindi.
    const none = { ...content, translations: new Map() };
    expect(feedEntries({ pages: publicPages(none), graph: localizeGraph(none, 'hi'), dates: hiDates, archiveDate: null, locale: 'hi' })).toEqual([]);
    expect(hasCategoryFeed(content, 'hi', 'history')).toBe(true);
    expect(hasCategoryFeed(none, 'hi', 'history')).toBe(false);
    expect(hasCategoryFeed(none, 'en', 'history')).toBe(true);
    expect(hasCategoryFeed(none, 'en', 'music')).toBe(false);
    expect(feeds(none)).toEqual([{ locale: 'en' }, { locale: 'en', category: 'history' }, { locale: 'hi' }]);
  });

  it('writes a valid Atom document (RFC 4287) with escaped text and absolute links', () => {
    const entries = feedEntries({ pages, graph: localizeGraph(g, 'en'), dates, archiveDate: null, locale: 'en' });
    const doc = atomFeed({ locale: 'en', entries, fallbackUpdated: '2020-01-01T00:00:00.000Z' });
    const feed = expectAtom(doc);
    expect(one(feed, 'id').text).toBe(`${SITE}/feed.xml`);
    expect(one(feed, 'updated').text).toBe('2026-11-20T08:30:00Z');
    expect(one(feed, 'title').text).toBe('The Bharat Repo');
    const first = feed.children.find((c) => c.name === 'entry')!;
    expect(one(first, 'title').text).toBe('A thing <happened>');
    expect(one(first, 'summary').text).toContain('</script>');
    expect(first.children.find((c) => c.name === 'link' && c.attrs.type === 'text/markdown')!.attrs.href).toBe(`${SITE}/archive/event/thing.md`);

    const hi = expectAtom(atomFeed({ locale: 'hi', category: 'history', entries: [], fallbackUpdated: '2026-12-01T00:00:00.000Z' }));
    expect(hi.attrs['xml:lang']).toBe('hi');
    expect(one(hi, 'id').text).toBe(`${SITE}/hi/history/feed.xml`);
    expect(one(hi, 'updated').text).toBe('2026-12-01T00:00:00Z');
    expect(hi.children.find((c) => c.name === 'link' && c.attrs.rel === 'alternate')!.attrs.href).toBe(`${SITE}/hi/history`);
    expect(one(hi, 'title').text).toMatch(/[ऀ-ॿ]/);
  });

  it('puts every feed in a public/ entry the agent files build owns', () => {
    expect(feedPath('en')).toBe('/feed.xml');
    expect(feedPath('hi')).toBe('/hi/feed.xml');
    expect(feedPath('en', 'history')).toBe('/history/feed.xml');
    expect(feedPath('hi', 'art-and-culture')).toBe('/hi/art-and-culture/feed.xml');
    for (const locale of ['en', 'hi'] as const) {
      for (const category of [undefined, ...CATEGORIES]) expect(agentFileRoot(feedPath(locale, category).slice(1)), feedPath(locale, category)).toBeDefined();
    }
    // Owned file by file under /hi, which is the Hindi pages' own directory.
    expect(agentFileRoot('hi/feed.xml')).toBe('hi/feed.xml');
    expect(agentFileRoot('hi/history/other.html')).toBeUndefined();
    expect(agentFileRoot('history/fixture.md')).toBe('history');
  });

  it('types FeedEntry for the builder only', () => {
    const e: FeedEntry = { path: '/x', title: 't', summary: 's', updated: '2026-01-01T00:00:00.000Z', category: { term: 'event', label: 'Events' } };
    expect(expectAtom(atomFeed({ locale: 'en', entries: [e], fallbackUpdated: e.updated })).children.filter((c) => c.name === 'entry')).toHaveLength(1);
  });
});
