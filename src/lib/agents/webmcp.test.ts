import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pagefind, PagefindResult } from '../search/pagefind';
import { browserPage, entryPath, registerWebMcpTools, webMcpTools, type ModelContext, type PageEnv, type WebMcpTool } from './webmcp';

const ORIGIN = 'https://www.thebharatrepo.com';

const stub = vi.hoisted(() => ({ pagefind: null as unknown }));
vi.mock('../search/pagefind', async (original) => ({
  ...(await original<typeof import('../search/pagefind')>()),
  loadPagefind: async () => ({ pagefind: stub.pagefind, filtersReady: Promise.resolve() }),
}));

function page(over: Partial<PageEnv> = {}): PageEnv & { assigned: string[] } {
  const assigned: string[] = [];
  return {
    assigned,
    location: { href: `${ORIGIN}/archive/person/ashoka`, origin: ORIGIN, assign: (url: string) => void assigned.push(url) },
    lang: 'en',
    title: 'Ashoka | The Bharat Repo',
    link: (rel, type) => (rel === 'canonical' ? `${ORIGIN}/archive/person/ashoka` : rel === 'alternate' && type === 'text/markdown' ? '/archive/person/ashoka.md' : null),
    search: async (query, limit) => ({ results: Array.from({ length: limit }, (_, i) => ({ title: `${query} ${i}`, url: `${ORIGIN}/x/${i}`, excerpt: '' })), similar: query === 'कर्न' }),
    today: () => '2026-12-06',
    ...over,
  };
}

const run = (tools: WebMcpTool[], name: string, input: Record<string, unknown> = {}) => tools.find((t) => t.name === name)!.execute(input) as Promise<{ structuredContent?: Record<string, unknown>; isError?: boolean }>;

describe('WebMCP tools', () => {
  it('are three read-only tools with schemas', () => {
    const tools = webMcpTools(page());
    expect(tools.map((t) => t.name)).toEqual(['search_archive', 'open_entry', 'get_page_citation']);
    for (const t of tools) {
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(t.inputSchema.type).toBe('object');
      expect(t.description.length).toBeGreaterThan(30);
    }
  });

  it('maps ids and addresses on this site to page paths, and nothing else', () => {
    expect(entryPath('person.ashoka', ORIGIN)).toBe('/archive/person/ashoka');
    expect(entryPath('src.thapar-2002-early-india', ORIGIN)).toBe('/sources/thapar-2002-early-india');
    expect(entryPath('learn.harappan-evidence-adult', ORIGIN)).toBe('/learn/harappan-evidence-adult');
    expect(entryPath('debate.date-of-the-rigveda', ORIGIN)).toBe('/debates/date-of-the-rigveda');
    expect(entryPath('history/maurya-empire', ORIGIN)).toBe('/history/maurya-empire');
    expect(entryPath('https://thebharatrepo.com/archive/person/ashoka.md', ORIGIN)).toBe('/archive/person/ashoka');
    expect(entryPath('/kaalchakra?id=person.ashoka', ORIGIN)).toBe('/kaalchakra?id=person.ashoka');
    expect(entryPath('https://evil.example/archive/person/ashoka', ORIGIN)).toBeNull();
    expect(entryPath('javascript:alert(1)', ORIGIN)).toBeNull();
  });

  it('searches, opens an entry in the page language, and cites the page', async () => {
    const p = page();
    const tools = webMcpTools(p);
    const found = await run(tools, 'search_archive', { query: 'ashoka', limit: 2 });
    expect((found.structuredContent!.results as unknown[]).length).toBe(2);
    expect(found.structuredContent).not.toHaveProperty('note');
    expect((await run(tools, 'search_archive', { query: 'कर्न' })).structuredContent!.note).toBe('No exact match for "कर्न". These results are for similar spellings.');
    expect((await run(tools, 'search_archive', { query: ' ' })).isError).toBe(true);

    expect((await run(tools, 'open_entry', { id: 'person.ashoka' })).structuredContent).toEqual({ url: `${ORIGIN}/archive/person/ashoka` });
    const hi = page({ lang: 'hi' });
    await run(webMcpTools(hi), 'open_entry', { id: 'person.ashoka' });
    expect(hi.assigned).toEqual([`${ORIGIN}/hi/archive/person/ashoka`]);
    expect((await run(tools, 'open_entry', { id: 'https://evil.example/' })).isError).toBe(true);
    expect(p.assigned).toEqual([`${ORIGIN}/archive/person/ashoka`]);

    const cite = (await run(tools, 'get_page_citation')).structuredContent!;
    expect(cite).toMatchObject({ title: 'Ashoka', url: `${ORIGIN}/archive/person/ashoka`, markdownUrl: `${ORIGIN}/archive/person/ashoka.md`, license: 'CC BY-SA 4.0' });
    expect(cite.citation).toBe(`"Ashoka." The Bharat Repo. ${ORIGIN}/archive/person/ashoka. Licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Accessed 2026-12-06.`);
  });

  it('registers each tool with the abort signal, and goes on past a tool the browser refuses', async () => {
    const registered: { name: string; signal?: AbortSignal }[] = [];
    const context: ModelContext = {
      async registerTool(tool, options) {
        if (tool.name === 'open_entry') throw new DOMException('duplicate', 'InvalidStateError');
        registered.push({ name: tool.name, signal: options?.signal });
      },
    };
    const controller = new AbortController();
    const names = await registerWebMcpTools(context, page(), controller.signal);
    expect(names).toEqual(['search_archive', 'get_page_citation']);
    expect(registered.every((r) => r.signal === controller.signal)).toBe(true);
  });
});

describe('search_archive in the browser', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** One page, whose first word is the word Pagefind matched. */
  const hit = (url: string, content: string): PagefindResult => ({
    id: url,
    score: 1,
    data: async () => ({ url, excerpt: `<mark>${content}</mark>`, content, locations: [0], meta: { title: content }, filters: {} }),
  });

  /**
   * Pagefind as its documentation describes it: a term no page has falls back to the pages with a shorter word it
   * begins with, a quoted term has no fallback, and `exactDiacritics: false` ignores vowel signs.
   */
  function stubPagefind(): Pagefind {
    let exactDiacritics = false;
    const ashoka = hit('/archive/person/ashoka', 'Ashoka');
    const guest = hit('/archive/concept/atithi', 'अतिथि');
    const fallback = hit('/archive/site/x', 'x');
    const found = (term: string | null): PagefindResult[] => {
      if (term === 'ashoka') return [ashoka];
      if (term === 'अतिथी') return exactDiacritics ? [] : [guest];
      return term?.startsWith('"') ? [] : [fallback];
    };
    return {
      options: async (o) => void (exactDiacritics = (o.exactDiacritics as boolean | undefined) ?? exactDiacritics),
      init: async () => {},
      search: async (term) => ({ results: found(term), unfilteredResultCount: 0, filters: {}, totalFilters: {} }),
      filters: async () => ({}),
      preload: async () => {},
    };
  }

  async function search(query: string) {
    stub.pagefind = stubPagefind();
    vi.stubGlobal('window', { location: { origin: ORIGIN } });
    return (await run(webMcpTools(browserPage()), 'search_archive', { query })).structuredContent;
  }

  it('returns the matches of a query spelled as the archive spells it, without a note', async () => {
    expect(await search('ashoka')).toEqual({ query: 'ashoka', results: [{ title: 'Ashoka', url: `${ORIGIN}/archive/person/ashoka`, excerpt: 'Ashoka' }] });
  });

  it('returns similar spellings of a misspelt Hindi word and says that they are', async () => {
    expect(await search('अतिथी')).toEqual({
      query: 'अतिथी',
      results: [{ title: 'अतिथि', url: `${ORIGIN}/archive/concept/atithi`, excerpt: 'अतिथि' }],
      note: 'No exact match for "अतिथी". These results are for similar spellings.',
    });
  });

  it.each(['xyzzyplugh', 'झठढञ'])('returns nothing for %s, which no page has in any spelling', async (query) => {
    expect(await search(query)).toEqual({ query, results: [] });
  });
});
