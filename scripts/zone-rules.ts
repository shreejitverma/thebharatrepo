/**
 * Prints the two URL rewrite rules to create in the Cloudflare zone before `staticPages` is switched on
 * (src/lib/hosting/zone-rules.ts; docs/deploy/cloudflare.md, "Every page a static asset"). It changes nothing.
 *
 *   npx tsx scripts/zone-rules.ts
 */

import { markdownRewriteRules } from '../src/lib/hosting/zone-rules';

console.log('Cloudflare dashboard, thebharatrepo.com, Rules, Overview, Create rule, URL Rewrite Rule. One rule for each block.\n');
for (const rule of markdownRewriteRules()) {
  console.log(`Rule name:             ${rule.name}`);
  console.log('When incoming requests match: Custom filter expression, Edit expression');
  console.log(rule.expression);
  console.log(`Path:                  Rewrite to, ${rule.path.type === 'static' ? 'Static' : 'Dynamic'}`);
  console.log(rule.path.value);
  console.log('Query:                 Preserve\n');
}
