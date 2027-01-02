/**
 * The two URL rewrite rules (Cloudflare zone, Rules, Transform Rules) that replace the Worker for a request that asks
 * for Markdown, so that every page can be a static asset served without running code (`staticPages` in ./switches.ts).
 *
 * A rule changes the address before any cache or Worker sees the request: a page asked for with
 * `Accept: text/markdown` becomes a request for its own .md file. So each address has one body whatever the request's
 * headers say, and no cache, Cloudflare's or the browser's, can hand the Markdown to a reader who asked for the page.
 * That was the outage of 2026-12-06 (docs/deploy/cloudflare.md, "Every page a static asset").
 *
 * The rules are written once, as conditions, which give both the text to paste into the dashboard (`npx tsx
 * scripts/zone-rules.ts`) and the function the tests and the local server apply (rewriteMarkdownRequest), so what is
 * tested is what is pasted. They use only what the Free plan's rules language has: no regular expressions.
 */

import { DEFAULT_LOCALE, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';
import { MARKDOWN_PAGE_PATTERNS, homeMarkdownRewrite } from '../agents/negotiation';
import { SOURCE_LISTS } from '../content/source-listing';
import { CATEGORIES, ENTITY_TYPES } from '../content/labels';
import { SITE_URL } from '../content/site-url';

/** Cloudflare's limit on a rule's expression (https://developers.cloudflare.com/ruleset-engine/rules-language/expressions/). */
const RULE_CHARACTERS = 4096;

/** The parts of a request a rule looks at. */
export interface RuleRequest {
  host: string;
  method: string;
  path: string;
  accept: string;
}

interface Condition {
  /** The condition in Cloudflare's rules language. */
  text: string;
  test: (r: RuleRequest) => boolean;
}

export interface RewriteRule {
  name: string;
  expression: string;
  /** What the dashboard asks for under "Path": a fixed path, or an expression. */
  path: { type: 'static' | 'dynamic'; value: string };
  matches: (r: RuleRequest) => boolean;
  rewrite: (path: string) => string;
}

const PATH = 'http.request.uri.path';
const quoted = (s: string) => `"${s}"`;
const startsWith = (prefix: string): Condition => ({ text: `starts_with(${PATH}, ${quoted(prefix)})`, test: (r) => r.path.startsWith(prefix) });
const notStartsWith = (prefix: string): Condition => ({ text: `not starts_with(${PATH}, ${quoted(prefix)})`, test: (r) => !r.path.startsWith(prefix) });
const notEndsWith = (suffix: string): Condition => ({ text: `not ends_with(${PATH}, ${quoted(suffix)})`, test: (r) => !r.path.endsWith(suffix) });
const is = (path: string): Condition => ({ text: `${PATH} eq ${quoted(path)}`, test: (r) => r.path === path });
const all = (conditions: readonly Condition[]): Condition => ({ text: conditions.map((c) => c.text).join(' and '), test: (r) => conditions.every((c) => c.test(r)) });
const any = (conditions: readonly Condition[]): Condition => ({ text: `(${conditions.map((c) => c.text).join(' or ')})`, test: (r) => conditions.some((c) => c.test(r)) });

/** The same test as acceptsMarkdown in ./worker.ts: the header names text/markdown anywhere. */
const asksForMarkdown: Condition = { text: 'any(http.request.headers["accept"][*] contains "text/markdown")', test: (r) => r.accept.includes('text/markdown') };
const reads: Condition = { text: 'http.request.method in {"GET" "HEAD"}', test: (r) => r.method === 'GET' || r.method === 'HEAD' };

/** The first path segment of every page kind that has a Markdown rendition: "archive", "history", "sources", ... */
export function markdownSections(): string[] {
  return [...new Set(MARKDOWN_PAGE_PATTERNS.map((p) => p.split('/')[1]))].flatMap((segment) => {
    if (!segment.startsWith(':')) return [segment];
    if (segment.startsWith(':category(')) return [...CATEGORIES];
    throw new Error(`Markdown page pattern starts with the parameter ${segment}, which cannot be listed as paths`);
  });
}

export function markdownRewriteRules(site: string = SITE_URL): RewriteRule[] {
  const host = new URL(site).host;
  const onSite: Condition = { text: `http.host eq ${quoted(host)}`, test: (r) => r.host === host };
  const sections = markdownSections();
  const clash = sections.find((s) => s !== DEFAULT_LOCALE && (LOCALE_CODES as readonly string[]).includes(s));
  if (clash) throw new Error(`the page section /${clash} is also a language, which has no Markdown renditions`);
  const home = homeMarkdownRewrite();
  const homePage = all([onSite, reads, is(home.source), asksForMarkdown]);
  // Not the files beside a page (its .md and .txt), and not an address with a trailing slash, which redirects first.
  // Keep listings and printable lessons at their HTML address. A direct miss at .md must never alias the HTML.
  const prefixes = sections.flatMap((s) => s === 'archive' ? ENTITY_TYPES.map((type) => `/archive/${type}/`) : [`/${s}/`]);
  const page = all([
    onSite, reads, asksForMarkdown, notEndsWith('.md'), notEndsWith('.txt'), notEndsWith('/'),
    ...SOURCE_LISTS.map((list) => notStartsWith(`/sources/${list}/`)),
    { text: `not (${PATH} contains "/page/")`, test: (r) => !r.path.includes('/page/') },
    any([notStartsWith('/learn/'), notEndsWith('/print'), is('/learn/print')]),
    any(prefixes.map(startsWith)),
  ]);
  const rules: RewriteRule[] = [
    { name: 'Markdown for agents: home page', expression: `(${homePage.text})`, path: { type: 'static', value: home.destination }, matches: homePage.test, rewrite: () => home.destination },
    { name: 'Markdown for agents: content pages', expression: `(${page.text})`, path: { type: 'dynamic', value: `concat(${PATH}, ".md")` }, matches: page.test, rewrite: (path) => `${path}.md` },
  ];
  for (const rule of rules) if (rule.expression.length > RULE_CHARACTERS) throw new Error(`the rule "${rule.name}" is ${rule.expression.length} characters; Cloudflare allows ${RULE_CHARACTERS}`);
  return rules;
}

/** The path a request is served from once the rules have run: its own, unless one of them rewrites it. */
export function rewriteMarkdownRequest(request: RuleRequest, rules: readonly RewriteRule[] = markdownRewriteRules()): string {
  // No two rules match one request, so their order does not matter; a later rule would otherwise win.
  return rules.find((rule) => rule.matches(request))?.rewrite(request.path) ?? request.path;
}

/**
 * The Worker routes of a language with a Worker of its own (`languageWorkers` in ./switches.ts). A route is matched against the whole address,
 * query included, and "*" stands only at its end, so "/hi*" would take /history too: the home page is named exactly, and
 * its payload, "/hi.txt?_rsc=...", beside it. "/hi" with a query is the one address left over, and the site's Worker passes it on.
 */
export function languageRoutes(locale: Locale, site: string = SITE_URL): string[] {
  const home = `${new URL(site).host}${localePath(locale, '/')}`;
  return [home, `${home}/*`, `${home}.txt*`];
}

/** Whether a route matches an address (host, path and query), as Cloudflare matches it. */
export function routeMatches(route: string, address: string): boolean {
  return route.endsWith('*') ? address.startsWith(route.slice(0, -1)) : address === route;
}
