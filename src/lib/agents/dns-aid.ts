/**
 * DNS for AI Discovery (DNS-AID): the DNS records that point agents at the site's agent interfaces, for the owner to
 * publish in the Cloudflare zone (scripts/dns-aid.ts prints them; docs/deploy/cloudflare.md, "DNS-AID"). Nothing in
 * this repository changes DNS.
 *
 * Sources (read 2026-12-06):
 * - draft-mozleywilliams-dawn-dnsaid-00: ServiceMode SVCB (RFC 9460) at _index._agents.<domain> for the organization's
 *   index, TXT at the same name as the fallback with the same key names, DNSSEC-signed zones.
 * - draft-blwm-dawn-common-discovery-parameters-00 and draft-mk-dnsop-svcb-well-known-01: the keys proto, path,
 *   desc-ref and well-known. None has an IANA code point yet, so SVCB carries them as private-use keyNNNNN.
 * - The DNS-AID reference implementation (github.com/dns-aid/dns-aid-core, docs/rfc/iana-considerations.md) places
 *   its private-use keys at 65400 (cap: a descriptor URI), 65402 (bap: the agent protocol) and 65409 (well-known);
 *   these records use the same numbers, so its resolver reads them.
 * - Cloudflare's Agent Readiness scan queries SVCB, then HTTPS, at _index._agents, _a2a._agents and _mcp._agents,
 *   and TXT at _index._agents, on www.<domain> and then <domain>; ARD reads TXT at _catalog._agents.
 *
 * The target of every record is www.thebharatrepo.com, the host that serves the interfaces; alpn is what that host
 * negotiates (HTTP/3 and HTTP/2), not the agent protocol, which is the separate proto key.
 */

import { A2A_PATH, AGENT_CARD_PATH, AI_CATALOG_PATH, MCP_PATH, SERVER_CARD_PATH, SERVER_CARD_WELL_KNOWN_PATH, catalogId } from './endpoints';

export const PRIVATE_USE_KEYS = { cap: 65400, proto: 65402, wellKnown: 65409 } as const;

export interface DnsRecord {
  name: string;
  ttl: number;
  type: 'SVCB' | 'TXT';
  /** SVCB: priority. */
  priority?: number;
  /** SVCB: target host. */
  target?: string;
  /** SVCB: SvcParams in presentation format. TXT: the strings. */
  value: string[];
  comment: string;
}

const TTL = 3600;

/** The suffix after /.well-known/ of a well-known path, as the well-known key carries it. */
function wellKnown(path: string): string {
  if (!path.startsWith('/.well-known/')) throw new Error(`${path} is not a well-known path`);
  return path.slice('/.well-known/'.length);
}

export function dnsAidRecords(zone = 'thebharatrepo.com', host = 'www.thebharatrepo.com'): DnsRecord[] {
  const origin = `https://${host}`;
  const svcb = (label: string, params: string[], comment: string): DnsRecord => ({
    name: `${label}._agents.${zone}.`,
    ttl: TTL,
    type: 'SVCB',
    priority: 1,
    target: `${host}.`,
    value: ['alpn="h3,h2"', 'port=443', ...params],
    comment,
  });
  const txt = (name: string, strings: string[], comment: string): DnsRecord => ({ name, ttl: TTL, type: 'TXT', value: strings.map((s) => `"${s}"`), comment });
  return [
    svcb('_index', [`key${PRIVATE_USE_KEYS.wellKnown}="${wellKnown(AI_CATALOG_PATH)}"`], 'The organization index: the AI Catalog, which lists every interface.'),
    txt(`_index._agents.${zone}.`, [`well-known=${wellKnown(AI_CATALOG_PATH)}`, `url=${origin}${AI_CATALOG_PATH}`], 'TXT fallback of the index, with the draft key names.'),
    svcb('_mcp', [`key${PRIVATE_USE_KEYS.proto}="mcp"`, `key${PRIVATE_USE_KEYS.cap}="${origin}${SERVER_CARD_PATH}"`, `key${PRIVATE_USE_KEYS.wellKnown}="${wellKnown(SERVER_CARD_WELL_KNOWN_PATH)}"`], 'The MCP server: protocol, Server Card, well-known card.'),
    txt(`_mcp._agents.${zone}.`, ['proto=mcp', `path=${MCP_PATH}`, `well-known=${wellKnown(SERVER_CARD_WELL_KNOWN_PATH)}`, `desc-ref=${catalogId('mcp', 'archive')}`], 'TXT fallback of the MCP record.'),
    svcb('_a2a', [`key${PRIVATE_USE_KEYS.proto}="a2a"`, `key${PRIVATE_USE_KEYS.wellKnown}="${wellKnown(AGENT_CARD_PATH)}"`], 'The A2A agent: protocol and its Agent Card.'),
    txt(`_a2a._agents.${zone}.`, ['proto=a2a', `path=${A2A_PATH}`, `well-known=${wellKnown(AGENT_CARD_PATH)}`, `desc-ref=${catalogId('a2a', 'archive')}`], 'TXT fallback of the A2A record.'),
    txt(`_catalog._agents.${zone}.`, [`url=${origin}${AI_CATALOG_PATH}`], 'ARD: where the AI Catalog is.'),
  ];
}

/** One record as a zone-file line. */
export function zoneLine(r: DnsRecord): string {
  const rdata = r.type === 'SVCB' ? `${r.priority} ${r.target} ${r.value.join(' ')}` : r.value.join(' ');
  return `${r.name} ${r.ttl} IN ${r.type} ${rdata}`;
}

/** The fields Cloudflare's DNS dashboard asks for, with the record name relative to the zone. */
export function cloudflareFields(r: DnsRecord, zone = 'thebharatrepo.com') {
  const name = r.name.replace(new RegExp(`\\.${zone.replace(/\./g, '\\.')}\\.$`), '');
  return r.type === 'SVCB'
    ? { type: r.type, name, ttl: r.ttl, priority: r.priority!, target: r.target!.replace(/\.$/, ''), value: r.value.join(' ') }
    : { type: r.type, name, ttl: r.ttl, content: r.value.join(' ') };
}
