import { describe, expect, it } from 'vitest';
import { PRIVATE_USE_KEYS, cloudflareFields, dnsAidRecords, zoneLine } from './dns-aid';

describe('DNS-AID records', () => {
  const records = dnsAidRecords();

  it('publishes ServiceMode SVCB at the names the scan queries, each with alpn and a target, and TXT fallbacks', () => {
    const svcb = records.filter((r) => r.type === 'SVCB');
    expect(svcb.map((r) => r.name)).toEqual(['_index._agents.thebharatrepo.com.', '_mcp._agents.thebharatrepo.com.', '_a2a._agents.thebharatrepo.com.']);
    for (const r of svcb) {
      expect(r.priority).toBeGreaterThan(0);
      expect(r.target).toBe('www.thebharatrepo.com.');
      expect(r.value).toContain('alpn="h3,h2"');
      expect(r.value).toContain('port=443');
    }
    for (const name of svcb.map((r) => r.name)) expect(records.some((r) => r.type === 'TXT' && r.name === name), name).toBe(true);
    expect(records.some((r) => r.name === '_catalog._agents.thebharatrepo.com.' && r.type === 'TXT')).toBe(true);
  });

  it('uses only registered keys or private-use keyNNNNN in SVCB, and keeps each TXT string within 255 octets', () => {
    for (const n of Object.values(PRIVATE_USE_KEYS)) expect(n >= 65280 && n <= 65534).toBe(true);
    for (const r of records.filter((x) => x.type === 'SVCB')) {
      for (const param of r.value) expect(param, param).toMatch(/^(alpn|port|key\d{5})=/);
    }
    for (const r of records.filter((x) => x.type === 'TXT')) for (const s of r.value) expect(new TextEncoder().encode(s.slice(1, -1)).length).toBeLessThanOrEqual(255);
  });

  it('writes zone-file lines and dashboard fields', () => {
    expect(zoneLine(records[0])).toBe('_index._agents.thebharatrepo.com. 3600 IN SVCB 1 www.thebharatrepo.com. alpn="h3,h2" port=443 key65409="ai-catalog.json"');
    expect(cloudflareFields(records[0])).toEqual({ type: 'SVCB', name: '_index._agents', ttl: 3600, priority: 1, target: 'www.thebharatrepo.com', value: 'alpn="h3,h2" port=443 key65409="ai-catalog.json"' });
  });
});
