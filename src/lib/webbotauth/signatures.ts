/**
 * Web Bot Auth: HTTP Message Signatures (RFC 9421) for the site's outbound bot, as profiled by the IETF webbotauth
 * working group (draft-ietf-webbotauth-httpsig-protocol-01, read 2026-12-06). A signed request carries three headers:
 *
 *   Signature-Agent: sig1="https://www.thebharatrepo.com/.well-known/http-message-signatures-directory"
 *   Signature-Input: sig1=("@authority" "@method" "@path" "signature-agent";key="sig1");created=...;keyid="...";
 *                    alg="ed25519";expires=...;nonce="...";tag="web-bot-auth"
 *   Signature:       sig1=:<base64 Ed25519 signature over the signature base>:
 *
 * The keyid is the JWK SHA-256 thumbprint of the public key (RFC 7638; RFC 8037 appendix A.3 for Ed25519), which is
 * also the key's `kid` in the directory (./directory.ts), so a verifier picks the key by matching the two.
 *
 * Signature-Agent has two forms. The working group draft makes it a Structured Fields Dictionary keyed by the
 * signature label (the default here); Cloudflare's verifier documentation (developers.cloudflare.com/bots/reference/
 * bot-verification/web-bot-auth/, read 2026-12-06) still asks for the earlier bare String and says it rejects the
 * dictionary. `form: 'string'` sends the earlier one, covering "signature-agent" without a key parameter.
 *
 * WebCrypto only (Ed25519), no node imports: the same code runs in Node and in the Cloudflare Worker.
 */

export const WEB_BOT_AUTH_TAG = 'web-bot-auth';
export const DIRECTORY_TAG = 'http-message-signatures-directory';
export const DIRECTORY_PATH = '/.well-known/http-message-signatures-directory';
export const DIRECTORY_MEDIA_TYPE = 'application/http-message-signatures-directory+json';

/** An Ed25519 key as a JSON Web Key (RFC 8037). `d` is present only in a private key. */
export interface Ed25519Jwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  d?: string;
  kid?: string;
  use?: string;
  alg?: string;
  nbf?: number;
  exp?: number;
}

/* ---------- Encodings ---------- */

export function base64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function base64url(bytes: Uint8Array): string {
  return base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const utf8 = (s: string) => new TextEncoder().encode(s);

/* ---------- Keys ---------- */

/** Parses and checks an Ed25519 JWK, public or private. Throws with a message that never includes `d`. */
export function parseEd25519Jwk(input: string | object): Ed25519Jwk {
  let value: unknown = input;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch {
      throw new Error('the key is not valid JSON (expected an Ed25519 JWK)');
    }
  }
  const jwk = value as Partial<Ed25519Jwk>;
  if (typeof jwk !== 'object' || jwk === null || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') throw new Error('the key is not an Ed25519 JWK (kty "OKP", crv "Ed25519")');
  if (typeof jwk.x !== 'string' || fromBase64(jwk.x).length !== 32) throw new Error('the key has no valid public part "x" (32 bytes, base64url)');
  if (jwk.d !== undefined && (typeof jwk.d !== 'string' || fromBase64(jwk.d).length !== 32)) throw new Error('the key has an invalid private part "d"');
  return jwk as Ed25519Jwk;
}

/** The public half of a key: kty, crv and x, with kid set to the thumbprint and the use and validity window kept. */
export async function publicJwk(jwk: Ed25519Jwk): Promise<Ed25519Jwk> {
  const out: Ed25519Jwk = { kty: 'OKP', crv: 'Ed25519', kid: await jwkThumbprint(jwk), x: jwk.x, use: 'sig' };
  if (jwk.nbf !== undefined) out.nbf = jwk.nbf;
  if (jwk.exp !== undefined) out.exp = jwk.exp;
  return out;
}

/** RFC 7638 JWK SHA-256 thumbprint of an OKP key: the members crv, kty, x in that order, no whitespace. */
export async function jwkThumbprint(jwk: Pick<Ed25519Jwk, 'crv' | 'kty' | 'x'>): Promise<string> {
  const canonical = `{"crv":${JSON.stringify(jwk.crv)},"kty":${JSON.stringify(jwk.kty)},"x":${JSON.stringify(jwk.x)}}`;
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(canonical))));
}

/** A key ready to sign with: the WebCrypto private key and its keyid. */
export interface Signer {
  keyid: string;
  key: CryptoKey;
}

export async function signerFromJwk(input: string | object): Promise<Signer> {
  const jwk = parseEd25519Jwk(input);
  if (!jwk.d) throw new Error('the key has no private part "d": a signer needs the private JWK');
  const key = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d }, { name: 'Ed25519' }, false, ['sign']);
  return { keyid: await jwkThumbprint(jwk), key };
}

export async function verifierKey(jwk: Ed25519Jwk): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, { name: 'Ed25519' }, false, ['verify']);
}

/** A fresh Ed25519 key pair as JWKs (private with d, public with kid), for the keygen script and the tests. */
export async function generateEd25519Jwk(): Promise<{ privateJwk: Ed25519Jwk; publicJwk: Ed25519Jwk }> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const priv = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as Ed25519Jwk;
  const kid = await jwkThumbprint(priv);
  const privateJwk: Ed25519Jwk = { kty: 'OKP', crv: 'Ed25519', kid, x: priv.x, d: priv.d };
  return { privateJwk, publicJwk: await publicJwk(privateJwk) };
}

/* ---------- RFC 9421 signature base ---------- */

/** A covered component: its identifier as serialized in the inner list (with any parameters) and its value. */
export interface Component {
  /** As written in Signature-Input and the signature base, such as `"@authority"` or `"signature-agent";key="sig1"`. */
  id: string;
  value: string;
}

/** Serializes the signature parameters (RFC 9421 section 2.3) in the order given. */
export function signatureParams(components: readonly Component[], params: readonly [string, string | number][]): string {
  const list = `(${components.map((c) => c.id).join(' ')})`;
  return list + params.map(([k, v]) => `;${k}=${typeof v === 'number' ? v : JSON.stringify(v)}`).join('');
}

/** The signature base (RFC 9421 section 2.5): one line per component, then @signature-params, joined by LF with no trailing LF. */
export function signatureBase(components: readonly Component[], params: string): string {
  for (const c of components) if (/[\r\n]/.test(c.value) || !/^[\x20-\x7e]*$/.test(c.value)) throw new Error(`component ${c.id} has a value that is not printable ASCII`);
  return [...components.map((c) => `${c.id}: ${c.value}`), `"@signature-params": ${params}`].join('\n');
}

/** RFC 9421 section 2.2.3: the host and, when not the scheme's default, the port, in lower case. */
export function authorityOf(url: URL): string {
  return url.host.toLowerCase();
}

/* ---------- Signing a request ---------- */

export interface SignOptions {
  signer: Signer;
  /** The URL of the key directory, sent in Signature-Agent. */
  signatureAgent: string;
  /** "dictionary" (the working group draft, default) or "string" (the earlier form Cloudflare's verifier documents). */
  form?: 'dictionary' | 'string';
  label?: string;
  /** Seconds since the epoch. Default now. */
  created?: number;
  /** Seconds the signature stays valid. Default 60, as Cloudflare suggests; the draft recommends at most 24 hours. */
  lifetime?: number;
  /** Default 64 random bytes in base64. */
  nonce?: string;
  /** Also cover @method and @path, narrowing the signature to this request (default true). */
  narrow?: boolean;
}

export interface SignedHeaders {
  'Signature-Agent': string;
  'Signature-Input': string;
  Signature: string;
}

export function randomNonce(): string {
  return base64(crypto.getRandomValues(new Uint8Array(64)));
}

/** The Web Bot Auth headers for one request to `url` with `method`. */
export async function signRequest(method: string, url: string | URL, options: SignOptions): Promise<SignedHeaders> {
  const target = new URL(url);
  const label = options.label ?? 'sig1';
  if (!/^[a-z*][a-z0-9_\-.*]*$/.test(label)) throw new Error(`signature label ${label} is not a Structured Fields key`);
  if (!/^https:\/\/[^/\\?#]/i.test(options.signatureAgent)) throw new Error('Signature-Agent must be an https URL');
  const form = options.form ?? 'dictionary';
  const agentHeader = form === 'dictionary' ? `${label}=${JSON.stringify(options.signatureAgent)}` : JSON.stringify(options.signatureAgent);
  const components: Component[] = [{ id: '"@authority"', value: authorityOf(target) }];
  if (options.narrow ?? true) components.push({ id: '"@method"', value: method.toUpperCase() }, { id: '"@path"', value: target.pathname || '/' });
  components.push(form === 'dictionary' ? { id: `"signature-agent";key=${JSON.stringify(label)}`, value: JSON.stringify(options.signatureAgent) } : { id: '"signature-agent"', value: agentHeader });
  const created = options.created ?? Math.floor(Date.now() / 1000);
  const params = signatureParams(components, [
    ['created', created],
    ['keyid', options.signer.keyid],
    ['alg', 'ed25519'],
    ['expires', created + (options.lifetime ?? 60)],
    ['nonce', options.nonce ?? randomNonce()],
    ['tag', WEB_BOT_AUTH_TAG],
  ]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, options.signer.key, utf8(signatureBase(components, params))));
  return { 'Signature-Agent': agentHeader, 'Signature-Input': `${label}=${params}`, Signature: `${label}=:${base64(signature)}:` };
}

/* ---------- Verifying (tests and debugging) ---------- */

interface ParsedInput {
  components: { name: string; params: Record<string, string | boolean>; id: string }[];
  params: Record<string, string | number>;
  serialized: string;
}

/** Parses one member of Signature-Input: label=("a" "b";key="c");p1=1;p2="x". Enough of RFC 8941 for these headers. */
export function parseSignatureInput(header: string, label: string): ParsedInput | null {
  const start = header.split(/,\s*(?=[a-z*][a-z0-9_\-.*]*=\()/).find((m) => m.startsWith(`${label}=`));
  if (!start) return null;
  const serialized = start.slice(label.length + 1).trim();
  const m = /^\(([^)]*)\)(.*)$/.exec(serialized);
  if (!m) return null;
  const components = [...m[1].matchAll(/"([^"]+)"((?:;[a-z][a-z0-9_\-.*]*(?:=(?:"[^"]*"|[^\s;]+))?)*)/g)].map((c) => {
    const params: Record<string, string | boolean> = {};
    for (const p of c[2].matchAll(/;([a-z][a-z0-9_\-.*]*)(?:=("[^"]*"|[^\s;]+))?/g)) params[p[1]] = p[2] === undefined ? true : p[2].startsWith('"') ? JSON.parse(p[2]) : p[2];
    return { name: c[1], params, id: `"${c[1]}"${c[2]}` };
  });
  const params: Record<string, string | number> = {};
  for (const p of m[2].matchAll(/;([a-z][a-z0-9_\-.*]*)=("[^"]*"|-?\d+)/g)) params[p[1]] = p[2].startsWith('"') ? JSON.parse(p[2]) : Number(p[2]);
  return { components, params, serialized };
}

/** The value of one member of a Structured Fields Dictionary of Strings, serialized: `"https://..."`. */
function dictionaryMember(header: string, key: string): string | null {
  for (const part of header.split(/,\s*/)) {
    const m = /^([a-z*][a-z0-9_\-.*]*)=("(?:[^"\\]|\\.)*")$/.exec(part.trim());
    if (m && m[1] === key) return m[2];
  }
  return null;
}

export interface VerifyInput {
  method: string;
  url: string | URL;
  headers: Headers;
  publicJwk: Ed25519Jwk;
  label?: string;
  /** Seconds since the epoch. Default now. */
  now?: number;
  /** The expected tag. Default web-bot-auth. */
  tag?: string;
  /** For a response signature: the request authority that "@authority";req stands for. */
  requestAuthority?: string;
}

/** Checks a Web Bot Auth or directory signature. Returns null when valid, or why not. */
export async function verifySignature(input: VerifyInput): Promise<string | null> {
  const label = input.label ?? 'sig1';
  const header = input.headers.get('signature-input');
  const sig = input.headers.get('signature');
  if (!header || !sig) return 'Signature or Signature-Input is missing';
  const parsed = parseSignatureInput(header, label);
  if (!parsed) return `Signature-Input has no member ${label}`;
  const sigMatch = new RegExp(`(?:^|,\\s*)${label.replace(/[.*]/g, '\\$&')}=:([A-Za-z0-9+/=]+):`).exec(sig);
  if (!sigMatch) return `Signature has no member ${label}`;
  if (parsed.params.tag !== (input.tag ?? WEB_BOT_AUTH_TAG)) return `tag is ${String(parsed.params.tag)}`;
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (typeof parsed.params.expires === 'number' && parsed.params.expires < now) return 'the signature has expired';
  if (typeof parsed.params.created === 'number' && parsed.params.created > now + 60) return 'the signature was created in the future';
  if (parsed.params.keyid !== (await jwkThumbprint(input.publicJwk))) return 'keyid does not match the key';
  const url = new URL(input.url);
  const components: Component[] = [];
  for (const c of parsed.components) {
    let value: string | null;
    if (c.name === '@authority') value = c.params.req ? (input.requestAuthority ?? null) : authorityOf(url);
    else if (c.name === '@method') value = input.method.toUpperCase();
    else if (c.name === '@path') value = url.pathname || '/';
    else if (c.name === '@target-uri') value = url.href;
    else {
      const field = input.headers.get(c.name);
      value = field === null ? null : typeof c.params.key === 'string' ? dictionaryMember(field, c.params.key) : field.trim();
    }
    if (value === null) return `component ${c.id} is missing from the message`;
    components.push({ id: c.id, value });
  }
  const key = await verifierKey(input.publicJwk);
  const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, fromBase64(sigMatch[1]), utf8(signatureBase(components, parsed.serialized)));
  return ok ? null : 'the signature does not verify';
}
