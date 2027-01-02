import { describe, expect, it } from 'vitest';
import { publicPages } from '../agents/pages';
import { loadContentUncached } from '../content/load';
import { markdownPagesPattern } from './cloudflare';
import { languageRoutes, markdownRewriteRules, rewriteMarkdownRequest, routeMatches, type RuleRequest } from './zone-rules';

const MARKDOWN = 'text/markdown, text/html;q=0.9';
const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
const request = (path: string, accept = MARKDOWN, method = 'GET', host = 'www.thebharatrepo.com'): RuleRequest => ({ host, method, path, accept });

// Interpret the emitted subset independently of the local proxy's matches callbacks.
// Refuse unknown forms, including a disjunction that escapes its parentheses.
function applies(expression: string, r: RuleRequest): boolean {
  if (!expression.startsWith('(') || !expression.endsWith(')')) throw new Error(expression);
  return expression.slice(1, -1).split(' and ').map((term) => {
    const equal = /^(http\.host|http\.request\.uri\.path) eq "([^"]+)"$/.exec(term);
    if (equal) return (equal[1] === 'http.host' ? r.host : r.path) === equal[2];
    const methods = /^http\.request\.method in \{("[A-Z]+"(?: "[A-Z]+")*)\}$/.exec(term);
    if (methods) return methods[1].split(' ').includes(JSON.stringify(r.method));
    const accept = /^any\(http\.request\.headers\["accept"\]\[\*\] contains "([^"]+)"\)$/.exec(term);
    if (accept) return r.accept.includes(accept[1]);
    const suffix = /^not ends_with\(http\.request\.uri\.path, "([^"]+)"\)$/.exec(term);
    if (suffix) return !r.path.endsWith(suffix[1]);
    if (!term.startsWith('(') || !term.endsWith(')')) throw new Error(term);
    return term.slice(1, -1).split(' or ').map((prefix) => {
      const match = /^starts_with\(http\.request\.uri\.path, "([^"]+)"\)$/.exec(prefix);
      if (!match) throw new Error(prefix);
      return r.path.startsWith(match[1]);
    }).some(Boolean);
  }).every(Boolean);
}

describe('the zone rules that answer a request for Markdown', () => {
  it('rewrite a page asked for as Markdown to its own .md file, and nothing else', () => {
    expect(rewriteMarkdownRequest(request('/'))).toBe('/home.md');
    expect(rewriteMarkdownRequest(request('/archive/person/ashoka'))).toBe('/archive/person/ashoka.md');
    expect(rewriteMarkdownRequest(request('/history/maurya-empire', MARKDOWN, 'HEAD'))).toBe('/history/maurya-empire.md');
    // The files beside a page, pages without a rendition, other languages, and addresses that redirect.
    for (const path of ['/archive/person/ashoka.md', '/archive/person/ashoka.txt', '/archive/person/ashoka/', '/hi', '/hi/archive/person/ashoka', '/kaalchakra', '/archive', '/search', '/robots.txt', '/mcp']) expect(rewriteMarkdownRequest(request(path)), path).toBe(path);
    expect(rewriteMarkdownRequest(request('/archive/person/ashoka', MARKDOWN, 'POST'))).toBe('/archive/person/ashoka');
    expect(rewriteMarkdownRequest(request('/archive/person/ashoka', MARKDOWN, 'GET', 'thebharatrepo.com'))).toBe('/archive/person/ashoka');
  });

  it('never touch a browser, so a page\'s address has one body for it whatever was asked before', () => {
    const g = loadContentUncached();
    const pages = publicPages(g).map((p) => p.path);
    const rendition = new RegExp(`^(?:${markdownPagesPattern()})$`);
    expect(pages.length).toBeGreaterThan(5000);
    const rules = markdownRewriteRules();
    for (const path of pages) {
      expect(rewriteMarkdownRequest(request(path, BROWSER), rules)).toBe(path);
      // Every page the Worker negotiates is one the rules rewrite, to the same file.
      if (rendition.test(path)) expect(rewriteMarkdownRequest(request(path), rules)).toBe(`${path}.md`);
    }
  }, 60_000);

  it('match no request twice, and use only what the Free plan\'s rules language has', () => {
    const rules = markdownRewriteRules();
    expect(rules).toHaveLength(2);
    for (const path of ['/', '/archive/person/ashoka', '/learn/x']) expect(rules.filter((r) => r.matches(request(path)))).toHaveLength(1);
    for (const rule of rules) expect(rule.expression.length).toBeLessThan(4096);
    for (const path of ['/', '/archive/person/ashoka', '/learn/x', '/music/x', '/history/x', '/hi/archive/person/ashoka', '/robots.txt', '/learn/x.md', '/learn/x.txt', '/learn/x/']) {
      for (const r of [request(path), request(path, MARKDOWN, 'HEAD'), request(path, BROWSER), request(path, MARKDOWN, 'POST'), request(path, MARKDOWN, 'GET', 'example.org')]) {
        expect(rules.map((rule) => applies(rule.expression, r)), JSON.stringify(r)).toEqual(rules.map((rule) => rule.matches(r)));
      }
    }
    expect(rules[0].path).toEqual({ type: 'static', value: '/home.md' });
    expect(rules[1].path).toEqual({ type: 'dynamic', value: 'concat(http.request.uri.path, ".md")' });
  });
});

describe('the routes of a language with a Worker of its own', () => {
  const caught = (path: string) => languageRoutes('hi').some((route) => routeMatches(route, `www.thebharatrepo.com${path}`));

  it('take its pages and payloads and no other address', () => {
    expect(languageRoutes('hi')).toEqual(['www.thebharatrepo.com/hi', 'www.thebharatrepo.com/hi/*', 'www.thebharatrepo.com/hi.txt*']);
    for (const path of ['/hi', '/hi/archive/person/ashoka', '/hi/archive/person/ashoka.txt?_rsc=1', '/hi/search?q=x', '/hi.txt?_rsc=1']) expect(caught(path), path).toBe(true);
    for (const path of ['/', '/history', '/history/maurya-empire', '/hi?from=x', '/archive/person/hi', '/_next/static/a.js']) expect(caught(path), path).toBe(false);
  });
});
