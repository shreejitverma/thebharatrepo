import { describe, expect, it } from 'vitest';
import { publicPages } from '../agents/pages';
import { loadContentUncached } from '../content/load';
import { markdownPagesPattern } from './cloudflare';
import { markdownRewriteRules, rewriteMarkdownRequest, type RuleRequest } from './zone-rules';

const MARKDOWN = 'text/markdown, text/html;q=0.9';
const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
const request = (path: string, accept = MARKDOWN, method = 'GET', host = 'www.thebharatrepo.com'): RuleRequest => ({ host, method, path, accept });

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
    for (const { expression } of rules) {
      expect(expression).not.toMatch(/ matches | ~ |regex_replace/);
      expect(expression).toContain('http.host eq "www.thebharatrepo.com"');
      expect(expression.length).toBeLessThan(4096);
      expect(expression.split('(').length).toBe(expression.split(')').length);
    }
    expect(rules[0].path).toEqual({ type: 'static', value: '/home.md' });
    expect(rules[1].path).toEqual({ type: 'dynamic', value: 'concat(http.request.uri.path, ".md")' });
  });
});
