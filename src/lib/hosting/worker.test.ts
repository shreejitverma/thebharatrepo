import { describe, expect, it } from 'vitest';
import { boundEndpoints } from './agents-binding';
import { rewriteMarkdownRequest } from './zone-rules';
import { workerRoutes } from './cloudflare';
import { createHandler, type Assets } from './worker';

const SITE = 'https://www.thebharatrepo.com';
const ORIGIN = 'https://worker.test';
const HSTS = 'max-age=63072000';

const routes = workerRoutes({
  entities: new Map([
    ['concept.rigvedic-sarasvati', 'concept.ghaggar-hakra-sarasvati-debate'],
    ['event.dholavira-unesco-inscription', 'site.dholavira'],
  ]),
  sources: new Map([['src.steinkellner-1999-tabo-renovation', 'src.petech-luczanits-1999-tabo-inscriptions']]),
}, { languageWorkers: [] });
const handle = createHandler(routes);

const FILES: Record<string, { type: string; body: string }> = {
  '/robots.txt': { type: 'text/plain', body: 'rules' },
  '/': { type: 'text/html; charset=utf-8', body: '<html lang="en">home' },
  '/home.md': { type: 'text/markdown', body: '# The Bharat Repo' },
  '/hi': { type: 'text/html; charset=utf-8', body: '<html lang="hi">home' },
  '/kaalchakra': { type: 'text/html; charset=utf-8', body: '<html lang="en">kaalchakra' },
  '/hi/kaalchakra': { type: 'text/html; charset=utf-8', body: '<html lang="hi">kaalchakra' },
  '/archive/person': { type: 'text/html; charset=utf-8', body: '<html lang="en">people' },
  '/archive/person/ashoka': { type: 'text/html; charset=utf-8', body: '<html lang="en">Ashoka' },
  '/archive/person/ashoka.md': { type: 'text/markdown', body: '# Ashoka' },
  '/hi/archive/person/ashoka': { type: 'text/html; charset=utf-8', body: '<html lang="hi">अशोक' },
  '/music/the-72-melakartas': { type: 'text/html; charset=utf-8', body: '<html lang="en">Melakartas' },
  '/music/the-72-melakartas.md': { type: 'text/markdown', body: '# Melakartas' },
  '/learn/how-we-date-ashoka/print': { type: 'text/html; charset=utf-8', body: '<html lang="en">print' },
  '/archive/person/ashoka.txt': { type: 'text/plain; charset=utf-8', body: '0:{}' },
  '/404': { type: 'text/html; charset=utf-8', body: '<html lang="en">Page not found' },
};

/** The asset layer as wrangler.jsonc configures it: a file by its path, and a bare 404 for the rest. */
function fakeAssets(): Assets & { requests: Request[] } {
  const requests: Request[] = [];
  return {
    requests,
    async fetch(request) {
      requests.push(request);
      const file = FILES[new URL(request.url).pathname];
      if (!file) return new Response(null, { status: 404 });
      // As the asset layer would with the `_headers` of a hashed file's directory.
      const cache = new URL(request.url).pathname.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate';
      return new Response(request.method === 'HEAD' ? null : file.body, { status: 200, headers: { 'Content-Type': file.type, ETag: '"abc"', 'Cache-Control': cache } });
    },
  };
}

function get(path: string, headers: Record<string, string> = {}, method = 'GET') {
  const assets = fakeAssets();
  return handle(new Request(`${ORIGIN}${path}`, { method, headers }), assets).then((response) => ({ response, assets }));
}

describe('a language with a Worker of its own', () => {
  const split = createHandler({ ...routes, languageWorkers: [{ prefix: '/hi', binding: 'LANGUAGE_HI' }] });
  const asked: string[] = [];
  const other = { async fetch(request: Request) { const { pathname, search } = new URL(request.url); asked.push(pathname + search); return pathname.endsWith('/missing.js') ? new Response(null, { status: 404 }) : new Response(`other ${pathname}`, { headers: { 'X-From': 'hi' } }); } };
  const ask = async (path: string, env: Record<string, unknown> = { LANGUAGE_HI: other }) => {
    asked.length = 0;
    const response = await split(new Request(`${ORIGIN}${path}`), fakeAssets(), env);
    return { status: response.status, from: response.headers.get('x-from'), cache: response.headers.get('cache-control'), asked: [...asked] };
  };

  it('gets what its routes do not name, with the query, and nothing else', async () => {
    for (const path of ['/hi', '/hi.html', '/hi?from=x', '/hi.txt?_rsc=1', '/hi/archive/person/ashoka']) expect(await ask(path), path).toMatchObject({ status: 200, from: 'hi', asked: [path] });
    for (const path of ['/', '/history', '/hindi', '/hi.json', '/hi.txt.js', '/archive/person/ashoka']) expect((await ask(path)).asked, path).toEqual([]);
  });

  it('is asked for a script this build does not have, and a script nobody has is a 404 that is not kept', async () => {
    expect(await ask('/_next/static/chunks/old.js')).toMatchObject({ status: 200, from: 'hi' });
    const none = await ask('/_next/static/chunks/missing.js');
    expect([none.status, none.cache, none.asked]).toEqual([404, 'public, max-age=0, must-revalidate', ['/_next/static/chunks/missing.js']]);
  });

  it('fails loudly without its binding', async () => {
    await expect(ask('/hi', {})).rejects.toThrow(/no binding LANGUAGE_HI/);
  });
});

describe('the agent endpoints in a Worker of their own', () => {
  const errors: string[] = [];
  const forward = createHandler(routes, boundEndpoints((_error, where) => errors.push(where)));
  const ask = (path: string, answer: (request: Request, secrets: Record<string, string>) => Promise<Response | null>, env: Record<string, unknown> = {}) => forward(new Request(`${ORIGIN}${path}`, { method: 'POST', body: '{}' }), fakeAssets(), { AGENTS: { answer }, ...env });

  it('are answered by it at their own addresses, with the secrets this Worker holds and no others', async () => {
    let given: Record<string, string> = {};
    const response = await ask('/mcp', async (request, secrets) => { given = secrets; return new Response(`${request.method} ${new URL(request.url).pathname} ${await request.text()}`); }, { OAUTH_SIGNING_KEY: 'key', OTHER: 'no', OAUTH_PREVIOUS_KEYS: '' });
    expect(await response.text()).toBe('POST /mcp {}');
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(given).toEqual({ OAUTH_SIGNING_KEY: 'key' });
  });

  it('answer 503 when it fails, say where the same knowledge is, and touch no page', async () => {
    const response = await ask('/a2a', async () => { throw new Error('out of memory'); });
    expect([response.status, response.headers.get('retry-after')]).toEqual([503, '60']);
    expect(await response.text()).toContain('/data/manifest.json');
    expect(errors).toEqual(["agents' Worker, /a2a"]);
    expect((await forward(new Request(`${ORIGIN}/archive/person/ashoka`), fakeAssets(), {})).status).toBe(200);
  });

  it('may decline, and the path is then like any other', async () => {
    expect((await ask('/.well-known/http-message-signatures-directory', async () => null)).status).toBe(404);
  });
});

describe('a request the zone rewrote to a page\'s .md address', () => {
  const MARKDOWN = { Accept: 'text/markdown' };

  it('is the Markdown where there is one, without the mark of a page the Worker negotiated itself', async () => {
    const zone = (await get('/archive/person/ashoka.md', MARKDOWN)).response;
    expect([zone.status, await zone.text(), zone.headers.get('content-location')]).toEqual([200, '# Ashoka', null]);
    expect(zone.headers.get('x-markdown-asset')).toBe('/archive/person/ashoka.md');
    const worker = (await get('/archive/person/ashoka', MARKDOWN)).response;
    expect(worker.headers.get('x-markdown-asset')).not.toBe('/archive/person/ashoka.md');
    expect([worker.status, await worker.text(), worker.headers.get('content-location')]).toEqual([200, '# Ashoka', '/archive/person/ashoka.md']);
  });

  it.each([MARKDOWN, {}])('answers old pages and listings consistently for %j', async (headers) => {
    const old = (await get('/archive/concept/rigvedic-sarasvati.md?x=1', headers)).response;
    expect([old.status, old.headers.get('location')]).toEqual([308, '/archive/concept/ghaggar-hakra-sarasvati-debate?x=1']);
    for (const path of ['/learn/how-we-date-ashoka/print', '/archive/person']) {
      const target = rewriteMarkdownRequest({ host: new URL(SITE).host, method: 'GET', path, accept: new Headers(headers).get('accept') ?? '' });
      const listing = (await get(target, headers)).response;
      expect([listing.status, listing.headers.get('content-type')]).toEqual([200, 'text/html; charset=utf-8']);
      expect(await listing.text()).toBe(FILES[path].body);
      expect((await get(`${path}.md`, headers)).response.status).toBe(404);
    }
  });

  it('never aliases assets outside the rewrite surface', async () => {
    for (const path of ['/archive/person/nobody.md', '/nowhere.md']) expect((await get(path, MARKDOWN)).response.status, path).toBe(404);
    for (const path of ['/robots.txt.md', '/archive/person/ashoka.txt.md', '/archive/person/ashoka.md.md']) {
      expect((await get(path, MARKDOWN)).response.status, path).toBe(404);
    }
  });

  it('protects every negotiated outcome from shared caches', async () => {
    for (const path of ['/', '/archive/person/ashoka', '/archive/person/nobody', '/archive/concept/rigvedic-sarasvati']) {
      for (const headers of [MARKDOWN, {}]) {
        const { response } = await get(path, headers);
        expect(response.headers.get('vary'), path).toContain('Accept');
        expect(response.headers.get('cache-control'), path).toBe('private, max-age=0, must-revalidate'); // and never no-store, which would end the browser's instant Back
      }
    }
  });
});

describe('Kaalchakra deep links of merged entities', () => {
  it('redirects an old id to the surviving entity, keeping every other parameter, in each language', async () => {
    const en = (await get('/kaalchakra?view=list&id=event.dholavira-unesco-inscription')).response;
    expect(en.status).toBe(308);
    expect(en.headers.get('location')).toBe('/kaalchakra?view=list&id=site.dholavira');
    expect(en.headers.get('strict-transport-security')).toBe(HSTS);
    const hi = (await get('/hi/kaalchakra?id=concept.rigvedic-sarasvati')).response;
    expect(hi.status).toBe(308);
    expect(hi.headers.get('location')).toBe('/hi/kaalchakra?id=concept.ghaggar-hakra-sarasvati-debate');
  });

  it('serves the page for a current id, no id, and ids that only look like object properties', async () => {
    for (const path of ['/kaalchakra', '/kaalchakra?id=person.ashoka', '/kaalchakra?id=constructor', '/kaalchakra?id=__proto__', '/hi/kaalchakra?view=map']) {
      const { response, assets } = await get(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('location'), path).toBeNull();
      expect(assets.requests).toHaveLength(1);
      expect(response.headers.get('link'), path).toBeNull();
    }
  });
});

describe('old pages of merged entities and renamed sources', () => {
  it('redirects permanently, with a site-relative Location and the query string', async () => {
    const entity = await get('/archive/concept/rigvedic-sarasvati');
    expect(entity.response.status).toBe(308);
    expect(entity.response.headers.get('location')).toBe('/archive/concept/ghaggar-hakra-sarasvati-debate');
    expect(entity.assets.requests).toHaveLength(0);
    const source = (await get('/sources/steinkellner-1999-tabo-renovation?from=x')).response;
    expect(source.status).toBe(308);
    expect(source.headers.get('location')).toBe('/sources/petech-luczanits-1999-tabo-inscriptions?from=x');
  });

  it('redirects before it negotiates, so an old URL asked for as Markdown is redirected too', async () => {
    const { response } = await get('/archive/concept/rigvedic-sarasvati', { Accept: 'text/markdown' });
    expect(response.status).toBe(308);
  });
});

describe('Markdown content negotiation', () => {
  it('serves the rendition for an English content page asked for as Markdown', async () => {
    for (const accept of ['text/markdown', 'text/markdown, text/html;q=0.8', 'text/html;q=0.5, text/markdown;q=0.9']) {
      const { response, assets } = await get('/archive/person/ashoka', { Accept: accept });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('# Ashoka');
      expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
      expect(response.headers.get('link')).toBe(`<${SITE}/archive/person/ashoka>; rel="canonical"`);
      expect(response.headers.get('content-signal')).toBe('search=yes, ai-input=yes, ai-train=yes');
      expect(response.headers.get('vary')).toBe('Accept');
      expect(response.headers.get('etag')).toBe('"abc"');
      expect(new URL(assets.requests[0].url).pathname).toBe('/archive/person/ashoka.md');
    }
  });

  it('serves the page to a browser, naming its Markdown and varying on Accept', async () => {
    for (const headers of [undefined, { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }]) {
      const { response } = await get('/music/the-72-melakartas', headers);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await response.text()).toContain('<html lang="en">');
      expect(response.headers.get('link')).toBe('</music/the-72-melakartas.md>; rel="alternate"; type="text/markdown"');
      expect(response.headers.get('vary')).toBe('Accept');
      expect(response.headers.get('content-signal')).toBeNull();
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
    }
  });

  it('serves the .md URL itself with the same headers as the negotiated response', async () => {
    const { response } = await get('/archive/person/ashoka.md');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('link')).toBe(`<${SITE}/archive/person/ashoka>; rel="canonical"`);
    expect(response.headers.get('content-signal')).toBe('search=yes, ai-input=yes, ai-train=yes');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(response.headers.get('strict-transport-security')).toBe(HSTS);
  });

  it('answers a HEAD request like a GET, without a body', async () => {
    const { response, assets } = await get('/archive/person/ashoka', { Accept: 'text/markdown' }, 'HEAD');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(assets.requests[0].method).toBe('HEAD');
    expect(await response.text()).toBe('');
  });

  it('never serves a page in another language as Markdown', async () => {
    for (const accept of ['text/markdown', 'text/markdown, text/html;q=0.8']) {
      const { response, assets } = await get('/hi/archive/person/ashoka', { Accept: accept });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await response.text()).toContain('<html lang="hi">');
      expect(response.headers.get('link')).toBeNull();
      expect(new URL(assets.requests[0].url).pathname).toBe('/hi/archive/person/ashoka');
    }
  });

  it('gives the 404 page, without Markdown headers, for a record with no rendition', async () => {
    for (const path of ['/debates/an-unpublished-draft', '/debates/an-unpublished-draft.md', '/archive/person/no-such-person']) {
      const { response } = await get(path, { Accept: 'text/markdown' });
      expect(response.status, path).toBe(404);
      expect(response.headers.get('content-type'), path).toBe('text/html; charset=utf-8');
      expect(response.headers.get('link'), path).toBeNull();
      expect(response.headers.get('content-signal'), path).toBeNull();
      expect(await response.text(), path).toContain('Page not found');
    }
    const html = (await get('/archive/person/no-such-person')).response;
    expect(html.status).toBe(404);
    expect(html.headers.get('link')).toBeNull();
  });

  it('passes every other path on its routes through untouched, with the site headers', async () => {
    for (const path of ['/learn/how-we-date-ashoka/print', '/archive/person/ashoka.txt']) {
      const { response, assets } = await get(path, { Accept: 'text/markdown' });
      expect(response.status, path).toBe(200);
      expect(response.headers.get('content-type'), path).toBe(FILES[path].type);
      expect(response.headers.get('link'), path).toBeNull();
      expect(response.headers.get('strict-transport-security'), path).toBe(HSTS);
      expect(new URL(assets.requests[0].url).pathname).toBe(path);
    }
  });
});

describe('the home page', () => {
  const DISCOVERY = [
    '</home.md>; rel="alternate"; type="text/markdown"',
    '</.well-known/api-catalog>; rel="api-catalog"',
    '</llms.txt>; rel="describedby"; type="text/markdown"',
    '</auth.md>; rel="help"; type="text/markdown"',
    '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"',
    '</mcp/server-card>; rel="service-desc"; type="application/mcp-server-card+json"',
  ].join(', ');

  it('is served as its Markdown to a request that asks for it, with the headers of a Markdown rendition', async () => {
    for (const path of ['/', '/?utm=x']) {
      const { response, assets } = await get(path, { Accept: 'text/markdown, text/html;q=0.8' });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('# The Bharat Repo');
      expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
      expect(response.headers.get('link')).toBe(`<${SITE}/>; rel="canonical"`);
      expect(response.headers.get('content-signal')).toBe('search=yes, ai-input=yes, ai-train=yes');
      expect(response.headers.get('vary')).toBe('Accept');
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect(new URL(assets.requests[0].url).pathname).toBe('/home.md');
    }
  });

  it('is served as HTML to a browser, naming the discovery files in one Link header', async () => {
    for (const headers of [undefined, { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }]) {
      const { response } = await get('/', headers);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await response.text()).toContain('<html lang="en">');
      expect(response.headers.get('link')).toBe(DISCOVERY);
      expect(response.headers.get('vary')).toBe('Accept');
      expect(response.headers.get('content-signal')).toBeNull();
    }
  });

  it('in another language is never Markdown and carries no discovery Link', async () => {
    const { response } = await get('/hi', { Accept: 'text/markdown' });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<html lang="hi">');
    expect(response.headers.get('link')).toBeNull();
  });
});

describe('the Worker\'s own workers.dev addresses', () => {
  it('serve a copy of the site that search engines must not index; the public host is indexable', async () => {
    const assets = fakeAssets();
    for (const path of ['/', '/archive/person/ashoka', '/archive/person/ashoka.md', '/no-such-page', '/kaalchakra?id=event.dholavira-unesco-inscription', '/kaalchakra']) {
      for (const host of ['thebharatrepo.example.workers.dev', 'pr-12-thebharatrepo.example.workers.dev']) {
        expect((await handle(new Request(`https://${host}${path}`), assets)).headers.get('x-robots-tag'), `${host}${path}`).toBe('noindex');
      }
      expect((await handle(new Request(`https://www.thebharatrepo.com${path}`), assets)).headers.get('x-robots-tag'), path).toBeNull();
    }
  });
});

describe('the 404 page', () => {
  it('answers every address that matches no file, in any language, and is never cached as the file asked for', async () => {
    for (const path of ['/no-such-page', '/hi/no-such-page', '/xx/history', '/hi/archive/person/no-such-person', '/_next/static/chunks/replaced-by-a-deployment.js', '/data/no-such.json']) {
      const { response, assets } = await get(path, { 'If-None-Match': '"abc"' });
      expect(response.status, path).toBe(404);
      expect(await response.text(), path).toContain('Page not found');
      expect(response.headers.get('content-type'), path).toBe('text/html; charset=utf-8');
      expect(response.headers.get('cache-control'), path).toBe('public, max-age=0, must-revalidate');
      expect(response.headers.get('strict-transport-security'), path).toBe(HSTS);
      // The page is fetched without the conditions of the request that missed.
      expect(new URL(assets.requests[1].url).pathname).toBe('/404');
      expect(assets.requests[1].headers.get('if-none-match')).toBeNull();
    }
  });

  it('is a 404 when asked for by its own address, and has no body for HEAD', async () => {
    const { response } = await get('/404?x=1');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Page not found');
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const head = (await get('/no-such-page', {}, 'HEAD')).response;
    expect(head.status).toBe(404);
    expect(await head.text()).toBe('');
  });

  it('fails loudly when the export has no 404 page, so the Worker entry can log it', async () => {
    const empty = { fetch: async () => new Response(null, { status: 404 }) };
    await expect(handle(new Request(`${ORIGIN}/no-such-page`), empty)).rejects.toThrow(/404 page \/404 answered 404/);
  });
});

describe('the MCP endpoint', () => {
  it('hands /mcp to the MCP handler with the assets, marks it noindex and keeps HSTS', async () => {
    const seen: string[] = [];
    const files = fakeAssets();
    const withMcp = createHandler(routes, {
      '/mcp': async (request, assets) => {
        seen.push(`${request.method} ${new URL(request.url).pathname} ${assets === files}`);
        return new Response('{}', { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
      },
    });
    const response = await withMcp(new Request(`${ORIGIN}/mcp`, { method: 'POST', body: '{}' }), files);
    expect(seen).toEqual(['POST /mcp true']);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('Strict-Transport-Security')).toBe(HSTS);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('is the 404 page when no MCP handler is given', async () => {
    const response = await handle(new Request(`${ORIGIN}/mcp`), fakeAssets());
    expect(response.status).toBe(404);
  });
});
