/**
 * Audits the titles and meta of every built page (src/lib/seo/audit.ts): a unique <title> of 50 to 65 characters, a
 * unique meta description of 120 to 160, one <h1>, a canonical URL (none on a noindex printable page), reciprocal
 * hreflang, <html lang> in the page's language, an og:image, a BreadcrumbList on record and article pages, and the
 * internal links of a record page (its type's A to Z listing, the Kaalchakra, another record) and of an article (other
 * articles). Every Kaalchakra deep link on any page must be in the canonical form the Kaalchakra writes itself
 * (src/lib/content/hrefs.ts kaalchakraQuery).
 *
 *   npx tsx scripts/seo-audit.ts                 the build in .next (npm run build)
 *   npx tsx scripts/seo-audit.ts --out            the Cloudflare export in out/ (npm run build:cloudflare)
 *   npx tsx scripts/seo-audit.ts --json report.json [--strict]
 *
 * Prints counts and the first offenders of each kind. Exit code 1 with --strict when any page has an error (a missing
 * title, description, canonical, og:image or breadcrumb, a canonical or no noindex on a printable page, h1 count other
 * than 1, wrong lang, one-sided hreflang, a missing internal link, a Kaalchakra link not in canonical form);
 * duplicates and lengths are reported only, since a few short titles (an index page named "Archive") are right.
 */

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, localePath } from '../src/i18n/locales';
import { isCanonicalQuery } from '../src/components/kaalchakra/urlState';
import { audit, readHead, type AuditProblem, type PageHead } from '../src/lib/seo/audit';
import { CATEGORIES } from '../src/lib/content/labels';
import { isPrintPath } from '../src/lib/content/hrefs';

const args = process.argv.slice(2);
const fromExport = args.includes('--out');
const strict = args.includes('--strict');
const jsonAt = args.indexOf('--json');
const jsonFile = jsonAt >= 0 ? args[jsonAt + 1] : undefined;

/** Every built page as [public path, file]. */
function builtPages(): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string, visit: (rel: string, file: string) => void, rel = '') => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('_') || e.name.startsWith('[') || e.name.startsWith('.')) continue;
      const file = path.join(dir, e.name);
      if (e.isDirectory()) walk(file, visit, `${rel}/${e.name}`);
      else if (e.name.endsWith('.html')) visit(`${rel}/${e.name.slice(0, -'.html'.length)}`, file);
    }
  };
  if (fromExport) {
    const dir = path.join(ROOT, 'out');
    // Public files that are HTML but not pages (search UI assets) are not under these names.
    walk(dir, (rel, file) => {
      if (rel === '/404' || /^(?:\/[a-z]{2})?\/pagefind/.test(rel)) return;
      out.push([rel === '/index' ? '/' : rel, file]);
    });
  } else {
    const dir = path.join(ROOT, '.next', 'server', 'app');
    walk(dir, (rel, file) => {
      const [, locale, ...rest] = rel.split('/');
      if (!LOCALE_CODES.includes(locale as never)) return;
      const tail = rest.length ? `/${rest.join('/')}` : '';
      out.push([locale === DEFAULT_LOCALE ? tail || '/' : `/${locale}${tail}`, file]);
    });
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

function url(p: string): string {
  return p === '/' ? `${SITE_URL}/` : `${SITE_URL}${p}`;
}

function main() {
  const pages = builtPages();
  if (!pages.length) throw new Error(`no built pages in ${fromExport ? 'out/' : '.next/server/app'}: build first`);
  const heads: PageHead[] = pages.map(([p, file]) => readHead(url(p), fs.readFileSync(file, 'utf8')));
  const localeOf = (u: string) => {
    const first = u.slice(SITE_URL.length).split('/')[1] ?? '';
    return LOCALE_CODES.find((l) => l !== DEFAULT_LOCALE && l === first) ?? DEFAULT_LOCALE;
  };
  /** The page's path without its language prefix. */
  const localPath = (u: string) => {
    const p = u.slice(SITE_URL.length) || '/';
    const l = localeOf(u);
    return l === DEFAULT_LOCALE ? p : p.slice(l.length + 1) || '/';
  };
  const KAALCHAKRA_PATHS = new Set(LOCALE_CODES.map((l) => localePath(l, '/kaalchakra')));
  const ARTICLE = new RegExp(`^/(${CATEGORIES.join('|')})/[^/#?]+$`);
  const report = audit(heads, {
    expectLang: (u) => LOCALES[localeOf(u)].htmlLang,
    noCanonical: (u) => isPrintPath(localPath(u)),
    contentPage: (u) => {
      const p = localPath(u);
      return /^\/(archive\/[a-z]+\/[^/]+|sources\/[^/]+|learn\/[^/]+|debates\/[^/]+|[a-z-]+\/[^/]+)$/.test(p) && !p.endsWith('/print');
    },
    linkProblems: (h) => {
      const path = h.url.slice(SITE_URL.length);
      const prefix = path.slice(0, path.length - localPath(h.url).length);
      const problems: string[] = [];
      const record = /^\/archive\/([a-z]+)\/[^/]+$/.exec(localPath(h.url));
      if (record) {
        if (!h.links.includes(`${prefix}/archive/${record[1]}`)) problems.push("no link to its type's A to Z listing");
        if (!h.links.some((l) => l.startsWith(`${prefix}/kaalchakra`))) problems.push('no link to the Kaalchakra');
        if (!h.links.some((l) => l !== path && /\/archive\/[^/]+\/[^/#?]+$/.test(l))) problems.push('no link to another record');
      }
      if (ARTICLE.test(localPath(h.url)) && !h.links.some((l) => l !== path && ARTICLE.test(l.slice(prefix.length)))) problems.push('no related reading');
      // A Kaalchakra deep link must be in the form the Kaalchakra itself writes, or loading it rewrites the address,
      // which a crawler records as a redirect.
      for (const l of h.links) {
        const at = l.indexOf('?');
        if (at < 0 || !KAALCHAKRA_PATHS.has(l.slice(0, at))) continue;
        const query = l.slice(at + 1).split('#')[0];
        if (!isCanonicalQuery(query)) problems.push(`Kaalchakra link not in canonical form: ${l}`);
      }
      return problems;
    },
  });

  const show = (label: string, list: AuditProblem[], n = 5) => {
    console.log(`${label}: ${list.length}`);
    for (const x of list.slice(0, n)) console.log(`  ${x.url.slice(SITE_URL.length) || '/'}  ${x.problem}`);
  };
  console.log(`seo-audit: ${report.pages} pages in ${fromExport ? 'out/' : '.next'}, ${report.indexed} indexable and their own canonical`);
  show('errors', report.errors, 20);
  console.log(`duplicate titles: ${report.duplicateTitles.length} titles on ${report.duplicateTitles.reduce((n, d) => n + d.urls.length, 0)} pages`);
  for (const d of report.duplicateTitles.slice(0, 5)) console.log(`  ${d.urls.length} x "${d.title}"`);
  console.log(`duplicate descriptions: ${report.duplicateDescriptions.length} descriptions on ${report.duplicateDescriptions.reduce((n, d) => n + d.urls.length, 0)} pages`);
  for (const d of report.duplicateDescriptions.slice(0, 5)) console.log(`  ${d.urls.length} x "${d.description.slice(0, 80)}"`);
  show('titles under 50 characters', report.titleShort);
  show('titles over 65 characters', report.titleLong);
  show('descriptions under 120 characters', report.descriptionShort);
  show('descriptions over 160 characters', report.descriptionLong);
  if (jsonFile) fs.writeFileSync(jsonFile, `${JSON.stringify(report, null, 2)}\n`);
  if (strict && report.errors.length) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.log(`error: seo-audit: ${(error as Error).message}`);
  process.exitCode = 1;
}
