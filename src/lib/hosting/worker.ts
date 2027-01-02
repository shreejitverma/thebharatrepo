/**
 * The request-time logic of the Cloudflare deployment: everything a static file host cannot decide from the path
 * alone. cloudflare/worker.ts wraps it in a Worker beside the static assets. It runs for two kinds of request only:
 * the paths that must be decided before a file is served (`run_worker_first` in wrangler.jsonc, checked against
 * workerFirstPatterns in ./cloudflare.ts), and the paths that match no file. Every other request is answered by the
 * asset layer without running any code.
 *
 * What it replaces from next.config.ts, which a static export drops:
 *
 * 1. Kaalchakra deep links of merged entities (`/kaalchakra?id=<old id>`): a redirect that depends on the query
 *    string, which a `_redirects` file cannot match.
 * 2. The archive and source pages of merged or renamed records, in English. `_redirects` holds them too, for every
 *    language, but Cloudflare does not promise to apply that file to a request the Worker handles, and the English
 *    ones are on Worker paths, so they are answered here from the same list.
 * 3. Markdown content negotiation: an English content page asked for with `Accept: text/markdown` is served its
 *    .md rendition (src/lib/agents/negotiation.ts). Pages in other languages have no rendition and no Worker path,
 *    so they are never served as Markdown.
 *    The zone can do this instead, by rewriting the address before the Worker sees it (`staticPages` in ./switches.ts); then
 *    pages are static assets, and only a rewritten request with no .md file to answer it arrives here (`rewritten`).
 * 4. The headers of those responses: the Markdown's content type, canonical Link, Content-Signal and Vary, and the
 *    HTML page's Link to its Markdown. `_headers` rules do not apply to responses a Worker builds.
 * 5. The home page asked for as Markdown, and the Link header of its HTML that names the agent discovery files
 *    (src/lib/agents/discovery.ts): the same negotiation for one exact path, from the same rules as next.config.ts.
 * 6. The 404 page (src/app/global-not-found.tsx, exported as /404), with status 404, for every address that
 *    matches nothing, in any language. The asset layer could serve it by itself (`not_found_handling`), but it
 *    would then give it the `_headers` of the path asked for: a missing script under /_next/static, as a browser
 *    asks for after a deployment replaced it, would be a 404 that the browser may keep for a year.
 * 7. The agent endpoints that no file can be (src/lib/agents/endpoints.ts): the MCP server at /mcp (src/lib/agents/mcp.ts,
 *    loaded only when /mcp is asked for, so the rest of the site never pays for it), the A2A agent, Search for Agents,
 *    the OAuth provider and the signed bot key directory, passed in as `endpoints` (src/lib/mcp/worker.ts) and given
 *    the site's headers and noindex.
 * 8. What belongs to a language served by a Worker of its own (`languageWorkers` in ./switches.ts), for the few requests its routes do not catch.
 *
 * No node or Next.js imports: this file is bundled into the Worker. Everything it knows about the content comes in
 * as WorkerRoutes, generated at build time (scripts/build-cloudflare.ts).
 */

/** A page at one exact path that is served as a Markdown file when the request's Accept names text/markdown. */
export interface NegotiatedPage {
  /** The Markdown file, such as "/home.md". */
  markdown: string;
  /** Headers of the Markdown response. */
  markdownHeaders: Readonly<Record<string, string>>;
  /** Headers of the page served as HTML. */
  pageHeaders: Readonly<Record<string, string>>;
}

export interface WorkerRoutes {
  /** Source of a regular expression matching, whole, the path of every English page kind that has a Markdown rendition. */
  markdownPages: string;
  markdownSections: readonly string[];
  /** Pages negotiated by exact path: the home page, "/". */
  negotiated: Readonly<Record<string, NegotiatedPage>>;
  /** The Kaalchakra page in every language: "/kaalchakra", "/hi/kaalchakra". */
  kaalchakraPaths: readonly string[];
  /** Entity id of a merged entity to the id of the entity it was merged into. */
  kaalchakraAliases: Readonly<Record<string, string>>;
  /** Permanent redirects by exact path, for the Worker's own paths: old English archive and source pages. */
  pathRedirects: Readonly<Record<string, string>>;
  /** The address the export gives the 404 page. Asked for directly it is a 404 too. */
  notFoundPage: string;
  /** The site's public origin, for the canonical Link of a Markdown response. */
  siteUrl: string;
  /** The Content-Signal header value of a Markdown response. */
  contentSignal: string;
  /** Headers sent with every response: the ones `_headers` gives every static file. */
  headers: Readonly<Record<string, string>>;
  /**
   * Host name ending of the Worker's own addresses (".workers.dev": the Worker and its preview versions). They serve
   * a copy of the site, so every response from them says noindex, as `_headers` does for the static files.
   */
  noindexHostSuffix: string;
  /** Languages whose pages another Worker serves: the path of the home page, "/hi", and that Worker's binding. Empty while `languageWorkers` is off. */
  languageWorkers: readonly { prefix: string; binding: string }[];
  /** Directory of the scripts and styles, whose names change with their content: "/_next/static/". */
  hashedFiles: string;
}

/** The static assets of the Worker: `env.ASSETS` in production, a fake in tests. */
export interface Assets {
  fetch(request: Request): Promise<Response>;
}

/** The Worker's bindings and secrets (wrangler.jsonc, `wrangler secret put`), as endpoints read them. */
export type WorkerEnv = Readonly<Record<string, unknown>>;

/**
 * A path the Worker answers in code, whatever the method (src/lib/mcp/worker.ts, src/lib/oauth/provider.ts). An
 * endpoint that answers null declines the request, which is then routed like any other path (its file, or the 404 page).
 */
export type Endpoint = (request: Request, assets: Assets, env: WorkerEnv) => Promise<Response | null>;

const MARKDOWN_TYPE = 'text/markdown; charset=utf-8';
const PERMANENT_REDIRECT = 308;
/** What the asset layer sends with every file that is not immutable: reuse only after asking again. */
const REVALIDATE = 'public, max-age=0, must-revalidate';

export function acceptsMarkdown(request: Request): boolean {
  // The same test as ACCEPTS_MARKDOWN in src/lib/agents/negotiation.ts: the header names text/markdown anywhere.
  return (request.headers.get('accept') ?? '').includes('text/markdown');
}

/** A copy of an asset response with headers set on it; asset responses are immutable. */
function withHeaders(response: Response, headers: Record<string, string>): Response {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
  return out;
}

function withPath(request: Request, pathname: string): Request {
  const url = new URL(request.url);
  url.pathname = pathname;
  return new Request(url, request);
}

/** Another Worker, over its service binding. */
function fetcher(env: WorkerEnv, binding: string): Assets {
  const service = env[binding] as Assets | undefined;
  if (!service) throw new Error(`the Worker has no binding ${binding}`);
  return service;
}

export function createHandler(routes: WorkerRoutes, endpoints: Readonly<Record<string, Endpoint>> = {}) {
  const markdownPage = new RegExp(`^(?:${routes.markdownPages})$`);
  const kaalchakra = new Set(routes.kaalchakraPaths);

  /** The headers of every response to this URL. */
  const siteHeaders = (url: URL): Record<string, string> => (url.hostname.endsWith(routes.noindexHostSuffix) ? { ...routes.headers, 'X-Robots-Tag': 'noindex' } : { ...routes.headers });

  /** A redirect with a site-relative Location, as Next.js and Vercel send it. `Response.redirect` only takes absolute URLs. */
  const redirect = (location: string, site: Record<string, string>) => new Response(null, { status: PERMANENT_REDIRECT, headers: { ...site, Location: location } });

  /** The 404 page with status 404, never cached as the file that was asked for. */
  async function notFound(request: Request, assets: Assets, headers: Record<string, string>): Promise<Response> {
    const url = new URL(request.url);
    url.pathname = routes.notFoundPage;
    url.search = '';
    // A new request, so that no condition of the original (If-None-Match) applies to the page.
    const page = await assets.fetch(new Request(url, { method: request.method === 'HEAD' ? 'HEAD' : 'GET' }));
    if (page.status !== 200) throw new Error(`the 404 page ${routes.notFoundPage} answered ${page.status}`);
    return new Response(page.body, {
      status: 404,
      headers: { 'Content-Type': page.headers.get('content-type') ?? 'text/html; charset=utf-8', 'Cache-Control': REVALIDATE, ...headers },
    });
  }

  /**
   * A request for a page that asked for Markdown, after the zone's rules rewrote it to `<page>.md` (./zone-rules.ts), where there is no such file.
   * It is answered as the page's own address would be: an old page redirects, a page without a Markdown rendition (a
   * listing) is served as it is. Only the address determines this fallback, including for direct .md requests.
   */
  async function rewritten(request: Request, url: URL, page: string, assets: Assets, site: Record<string, string>): Promise<Response | null> {
    if (!['GET', 'HEAD'].includes(request.method) || page.endsWith('/') || page.endsWith('.txt') || page.endsWith('.md')) return null;
    if (!routes.markdownSections.some((section) => page.startsWith(`/${section}/`))) return null;
    if (Object.prototype.hasOwnProperty.call(routes.pathRedirects, page)) return redirect(`${routes.pathRedirects[page]}${url.search}`, site);
    const response = await assets.fetch(withPath(request, page));
    // Found, unchanged, or sent on by the asset layer ("/history.html"): all but an error.
    return response.status < 400 ? withHeaders(response, { ...site, Vary: 'Accept' }) : null;
  }

  return async function handle(request: Request, assets: Assets, env: WorkerEnv = {}): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const isPage = markdownPage.test(pathname);
    const negotiated = isPage || Object.hasOwn(routes.negotiated, pathname);
    const site = negotiated ? { ...siteHeaders(url), Vary: 'Accept', 'Cache-Control': 'private, no-store' } : siteHeaders(url);

    // A language with a Worker of its own. Its routes in the zone send it nearly everything; what still comes here is what a route cannot name
    // ("/hi?from=x": a route without a wildcard matches no query, and "/hi*" would match /history), and the workers.dev address.
    const language = routes.languageWorkers.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname === `${prefix}.html` || pathname === `${prefix}.txt`);
    if (language) return fetcher(env, language.binding).fetch(request);

    // The agent endpoints: APIs, not pages, so never indexed; their own CORS and caching headers stand beside the site's.
    if (Object.prototype.hasOwnProperty.call(endpoints, pathname)) {
      const answer = await endpoints[pathname](request, assets, env);
      if (answer) return withHeaders(answer, { ...site, 'X-Robots-Tag': 'noindex' });
    }

    if (kaalchakra.has(pathname)) {
      const id = url.searchParams.get('id');
      if (id !== null && Object.prototype.hasOwnProperty.call(routes.kaalchakraAliases, id)) {
        url.searchParams.set('id', routes.kaalchakraAliases[id]);
        return redirect(`${pathname}${url.search}`, site);
      }
    }

    if (Object.prototype.hasOwnProperty.call(routes.pathRedirects, pathname)) {
      return redirect(`${routes.pathRedirects[pathname]}${url.search}`, site);
    }

    // The asset layer serves the 404 page with 200 when it is asked for by name.
    if (pathname === routes.notFoundPage) return notFound(request, assets, site);

    if (Object.prototype.hasOwnProperty.call(routes.negotiated, pathname)) {
      const page = routes.negotiated[pathname];
      const markdown = acceptsMarkdown(request);
      const response = await assets.fetch(markdown ? withPath(request, page.markdown) : request);
      if (response.status === 404) return notFound(request, assets, { ...site, Vary: 'Accept' });
      if (response.status !== 200 && response.status !== 304) return withHeaders(response, site);
      return withHeaders(response, { ...site, ...(markdown ? { ...page.markdownHeaders, 'Content-Location': page.markdown, 'X-Markdown-Asset': 'negotiated' } : page.pageHeaders), Vary: 'Accept' });
    }

    const withoutExtension = pathname.endsWith('.md') ? pathname.slice(0, -'.md'.length) : null;
    const isMarkdownFile = withoutExtension !== null && markdownPage.test(withoutExtension);
    if (isMarkdownFile || (isPage && acceptsMarkdown(request))) {
      const page = isMarkdownFile ? withoutExtension : pathname;
      const response = await assets.fetch(isMarkdownFile ? request : withPath(request, `${pathname}.md`));
      // No rendition: an unknown record, or an unpublished debate; or an old page, which its rewritten request still has to be sent on from.
      if (response.status === 404) return (isMarkdownFile && await rewritten(request, url, page, assets, site)) || notFound(request, assets, site);
      return withHeaders(response, {
        ...site,
        'Content-Type': MARKDOWN_TYPE,
        Link: `<${routes.siteUrl}${page}>; rel="canonical"`,
        'Content-Signal': routes.contentSignal,
        Vary: 'Accept',
        // The address of what was negotiated, which also tells a deploy that the Worker answered and not the zone's rules (scripts/cloudflare-deploy.ts).
        ...(isMarkdownFile ? { 'X-Markdown-Asset': pathname } : { 'X-Markdown-Asset': 'negotiated', 'Content-Location': `${pathname}.md` }),
      });
    }

    const response = await assets.fetch(request);
    // A script of another build than this Worker's: a language's pages are of an earlier or later deploy, and their own Worker has it.
    if (response.status === 404 && pathname.startsWith(routes.hashedFiles)) {
      for (const { binding } of routes.languageWorkers) {
        const other = await fetcher(env, binding).fetch(request);
        if (other.status === 200 || other.status === 304) return other;
      }
    }
    if (response.status === 404 && withoutExtension !== null) {
      const page = await rewritten(request, url, withoutExtension, assets, site);
      if (page) return page;
    }
    if (response.status === 404) return notFound(request, assets, isPage ? { ...site, Vary: 'Accept' } : site);
    // An English content page as HTML: name its Markdown, and tell caches the answer depends on Accept.
    if (isPage && (response.status === 200 || response.status === 304)) {
      return withHeaders(response, { ...site, Link: `<${pathname}.md>; rel="alternate"; type="text/markdown"`, Vary: 'Accept' });
    }
    return withHeaders(response, site);
  };
}
