/**
 * WebMCP (https://webmachinelearning.github.io/webmcp/): read-only tools a browser agent can call on any page of the
 * site, registered with `document.modelContext.registerTool()`. Loaded by src/components/WebMcp.tsx only in a
 * browser that has the API, so other visitors never download this module.
 *
 *   search_archive      the site search (the same Pagefind index as /search), in the page's language
 *   open_entry          go to a record's page, by id or address on this site
 *   get_page_citation   the current page's title, canonical URL, Markdown URL, citation and licence
 *
 * The page's own search form is also a declarative tool (toolname on the form in src/components/SearchBar.tsx).
 */

import { entityHref, sourceHref } from '../content/hrefs';
import { CATEGORIES, ENTITY_TYPES } from '../content/labels';
import { DATA_LICENSE, DATA_LICENSE_URL, SITE_NAME, SITE_URL } from '../content/site-url';

/** The parts of WebMCP these tools use. `registerTool` returns a promise in the specification; older builds return nothing. */
export interface ModelContext {
  registerTool(tool: WebMcpTool, options?: { signal?: AbortSignal }): Promise<void> | void;
}

export interface WebMcpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: true };
  execute(input: Record<string, unknown>): Promise<unknown>;
}

/** What the tools read from the page: injected, so they can be tested without a browser. */
export interface PageEnv {
  location: { href: string; origin: string; assign(url: string): void };
  /** The document's language (<html lang>), "en" or "hi". */
  lang: string;
  title: string;
  /** href of the first <link> with this rel (and type, when given), or null. */
  link(rel: string, type?: string): string | null;
  /** `similar`: nothing has the query as spelled, and the results are for similar spellings. */
  search(query: string, limit: number): Promise<{ results: { title: string; url: string; excerpt: string }[]; similar: boolean }>;
  today(): string;
}

/** A tool result: the data as JSON text (MCP's text content) and as itself. */
function result(data: Record<string, unknown>) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function failure(message: string) {
  return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
}

/**
 * A record's page path from an id ("person.ashoka", "src.x", "learn.x", "debate.x", "history/maurya-empire") or an
 * address on this site; null for anything else, including other sites.
 */
export function entryPath(input: string, origin: string): string | null {
  const s = input.trim();
  if (/^src\.[a-z0-9-]+$/.test(s)) return sourceHref(s);
  if (/^learn\.[a-z0-9-]+$/.test(s)) return `/learn/${s.slice('learn.'.length)}`;
  if (/^debate\.[a-z0-9-]+$/.test(s)) return `/debates/${s.slice('debate.'.length)}`;
  const entity = /^([a-z]+)\.([a-z0-9-]+)$/.exec(s);
  if (entity && (ENTITY_TYPES as readonly string[]).includes(entity[1])) return entityHref(s);
  const article = /^([a-z-]+)\/([a-z0-9-]+)$/.exec(s);
  if (article && (CATEGORIES as readonly string[]).includes(article[1])) return `/${s}`;
  let url: URL;
  try {
    url = new URL(s, origin);
  } catch {
    return null;
  }
  const site = new URL(SITE_URL);
  const same = url.origin === origin || url.hostname.replace(/^www\./, '') === site.hostname.replace(/^www\./, '');
  if (!same || !/^https?:$/.test(url.protocol)) return null;
  return `${url.pathname.replace(/\.md$/, '')}${url.search}${url.hash}`;
}

export function webMcpTools(page: PageEnv): WebMcpTool[] {
  return [
    {
      name: 'search_archive',
      title: 'Search the archive',
      description: `Search ${SITE_NAME}, an evidence-graded archive of Indian history and traditions, for people, events, texts, sites, articles, sources and debates. Returns titles, URLs and excerpts.`,
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to search for, in English, IAST or Hindi.' },
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 5, description: 'Most results, 1 to 20. Default 5.' },
        },
        required: ['query'],
      },
      annotations: { readOnlyHint: true },
      async execute(input) {
        const query = typeof input.query === 'string' ? input.query.trim() : '';
        if (!query) return failure('query must be a non-empty string');
        const limit = Number.isInteger(input.limit) ? Math.min(20, Math.max(1, input.limit as number)) : 5;
        const { results, similar } = await page.search(query, limit);
        return result({ query, results, ...(similar ? { note: `No exact match for "${query}". These results are for similar spellings.` } : {}) });
      },
    },
    {
      name: 'open_entry',
      title: 'Open an archive entry',
      description: 'Go to the page of an archive record in this tab: an id such as person.ashoka, src.thapar-2002-early-india or history/maurya-empire, or a URL on this site.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', description: 'The record id, or the URL of a page on this site.' } },
        required: ['id'],
      },
      annotations: { readOnlyHint: true },
      async execute(input) {
        const path = typeof input.id === 'string' ? entryPath(input.id, page.location.origin) : null;
        if (!path) return failure('not a record id or an address on this site');
        const localized = page.lang === 'hi' && !path.startsWith('/hi/') && path !== '/hi' ? `/hi${path === '/' ? '' : path}` : path;
        const url = new URL(localized, page.location.origin).href;
        page.location.assign(url);
        return result({ url });
      },
    },
    {
      name: 'get_page_citation',
      title: 'Cite this page',
      description: `How to cite the current page of ${SITE_NAME}: its title, canonical URL, Markdown version, a citation string and the licence (CC BY-SA 4.0).`,
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const url = page.link('canonical') ?? page.location.href;
        const title = page.title.replace(new RegExp(`\\s*\\|\\s*${SITE_NAME}$`), '').trim() || SITE_NAME;
        const markdown = page.link('alternate', 'text/markdown');
        const accessed = page.today();
        return result({
          title,
          url,
          markdownUrl: markdown ? new URL(markdown, page.location.origin).href : null,
          citation: `"${title}." ${SITE_NAME}. ${url}. Licensed ${DATA_LICENSE} (${DATA_LICENSE_URL}). Accessed ${accessed}.`,
          license: DATA_LICENSE,
          licenseUrl: DATA_LICENSE_URL,
          accessed,
        });
      },
    },
  ];
}

/** Registers every tool; each is unregistered when `signal` aborts. Returns the names registered. */
export async function registerWebMcpTools(context: ModelContext, page: PageEnv, signal: AbortSignal): Promise<string[]> {
  const names: string[] = [];
  for (const tool of webMcpTools(page)) {
    try {
      await context.registerTool(tool, { signal });
      names.push(tool.name);
    } catch {
      // A tool of that name already exists (a second registration in one document) or the browser refused it: the
      // others are still worth registering.
    }
  }
  return names;
}

/** The PageEnv of the real document. */
export function browserPage(): PageEnv {
  return {
    location: window.location,
    get lang() {
      return document.documentElement.lang;
    },
    get title() {
      return document.title;
    },
    link(rel, type) {
      const el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]${type ? `[type="${type}"]` : ''}`);
      return el ? el.href : null;
    },
    async search(query, limit) {
      const { isGenuineResult, loadPagefind, matchedWords, prepareQuery, similarSpellings } = await import('../search/pagefind');
      const { pagefind } = await loadPagefind();
      const term = await prepareQuery(pagefind, query);
      const { results } = await pagefind.search(term);
      const exact = results.length > 0 && (await isGenuineResult(pagefind, term, matchedWords(await results[0].data())));
      const similar = exact ? null : await similarSpellings(pagefind, query);
      const data = await Promise.all((exact ? results : (similar ?? [])).slice(0, limit).map((r) => r.data()));
      const found = data.map((d) => ({ title: d.meta.title ?? d.url, url: new URL(d.url, window.location.origin).href, excerpt: d.excerpt.replace(/<[^>]+>/g, '') }));
      return { results: found, similar: similar !== null };
    },
    today: () => new Date().toISOString().slice(0, 10),
  };
}
