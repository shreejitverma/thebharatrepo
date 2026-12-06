/**
 * Prints the DNS-AID records to publish for the site (src/lib/agents/dns-aid.ts): zone-file lines, then the fields to
 * type into Cloudflare's DNS dashboard, then commands to check them once published. It changes nothing.
 *
 *   npx tsx scripts/dns-aid.ts            # thebharatrepo.com, records pointing at www.thebharatrepo.com
 *   npx tsx scripts/dns-aid.ts --json     # the records as JSON
 *
 * Publish them in the zone thebharatrepo.com with DNSSEC on (docs/deploy/cloudflare.md, "DNS-AID").
 */

import { cloudflareFields, dnsAidRecords, zoneLine } from '../src/lib/agents/dns-aid';

const records = dnsAidRecords();

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(records, null, 2)}\n`);
} else {
  const out: string[] = ['; DNS-AID records for thebharatrepo.com (zone file format)', ''];
  for (const r of records) out.push(`; ${r.comment}`, zoneLine(r), '');
  out.push('; Cloudflare dashboard (DNS, Records, Add record), one per record:', '');
  for (const r of records) {
    const f = cloudflareFields(r);
    out.push('type' in f && f.type === 'SVCB' && 'target' in f
      ? `;   SVCB  name ${f.name}  TTL ${f.ttl}  priority ${f.priority}  target ${f.target}  value ${f.value}`
      : `;   TXT   name ${f.name}  TTL ${f.ttl}  content ${'content' in f ? f.content : ''}`);
  }
  out.push('', '; Check once published (the AD flag means the answer was DNSSEC-validated):', '');
  for (const name of [...new Set(records.map((r) => r.name))]) {
    for (const type of [...new Set(records.filter((r) => r.name === name).map((r) => r.type))]) {
      out.push(`;   curl -s -H 'accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=${name.slice(0, -1)}&type=${type}&do=1'`);
    }
  }
  process.stdout.write(`${out.join('\n')}\n`);
}
