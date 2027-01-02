/**
 * Prints what has to exist in the Cloudflare zone for two of the switches (src/lib/hosting/switches.ts): the two URL rewrite rules of `staticPages`,
 * and the routes of each language that `languageWorkers` can name (src/lib/hosting/zone-rules.ts; docs/deploy/cloudflare.md). It changes nothing.
 *
 *   npx tsx scripts/zone-rules.ts
 */

import { DEFAULT_LOCALE, LOCALE_CODES } from '../src/i18n/locales';
import { languageRoutes, markdownRewriteRules } from '../src/lib/hosting/zone-rules';

console.log('Cloudflare dashboard, thebharatrepo.com, Rules, Overview, Create rule, URL Rewrite Rule. One rule for each block.\n');
for (const rule of markdownRewriteRules()) {
  console.log(`Rule name:             ${rule.name}`);
  console.log('When incoming requests match: Custom filter expression, Edit expression');
  console.log(rule.expression);
  console.log(`Path:                  Rewrite to, ${rule.path.type === 'static' ? 'Static' : 'Dynamic'}`);
  console.log(rule.path.value);
  console.log('Query:                 Preserve\n');
}

for (const locale of LOCALE_CODES.filter((l) => l !== DEFAULT_LOCALE)) {
  console.log(`For languageWorkers: ['${locale}'], after the Worker thebharatrepo-${locale} exists: Workers & Pages, thebharatrepo-${locale}, Settings, Domains & Routes, Add, Route, zone thebharatrepo.com:`);
  for (const route of languageRoutes(locale)) console.log(`  ${route}`);
}
