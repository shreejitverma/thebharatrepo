/**
 * Compact JWS (RFC 7515) with Ed25519 ("EdDSA", RFC 8037) over WebCrypto, for the OAuth provider's tokens
 * (./provider.ts). No node imports: it runs in the Cloudflare Worker and in Node 26 alike.
 *
 * Keys are JWKs (RFC 7517). A key's id is its RFC 7638 thumbprint, so the same key always has the same `kid`.
 */

export interface Ed25519PrivateJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  d: string;
  kid?: string;
}

export interface Ed25519PublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  kid: string;
  alg: 'EdDSA';
  use: 'sig';
}

export interface SigningKey {
  kid: string;
  privateKey: CryptoKey;
  publicJwk: Ed25519PublicJwk;
}

export interface VerifyingKey {
  kid: string;
  publicKey: CryptoKey;
  publicJwk: Ed25519PublicJwk;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

/** RFC 7638 thumbprint of an Ed25519 key: SHA-256 over {"crv","kty","x"} in that order, base64url. */
export async function thumbprint(jwk: { crv: string; kty: string; x: string }): Promise<string> {
  return base64url(await sha256(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x })));
}

function isEd25519(jwk: unknown): jwk is { kty: 'OKP'; crv: 'Ed25519'; x: string } {
  const k = jwk as Record<string, unknown>;
  return !!k && k.kty === 'OKP' && k.crv === 'Ed25519' && typeof k.x === 'string';
}

/** The signing key from its private JWK, as JSON text (the OAUTH_SIGNING_KEY secret). Throws on anything else. */
export async function importSigningKey(json: string): Promise<SigningKey> {
  const jwk = JSON.parse(json) as Ed25519PrivateJwk;
  if (!isEd25519(jwk) || typeof jwk.d !== 'string') throw new Error('the signing key must be an Ed25519 private JWK (kty OKP, crv Ed25519, x, d)');
  const kid = await thumbprint(jwk);
  const privateKey = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d }, { name: 'Ed25519' }, false, ['sign']);
  return { kid, privateKey, publicJwk: { kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid, alg: 'EdDSA', use: 'sig' } };
}

export async function importVerifyingKey(jwk: unknown): Promise<VerifyingKey> {
  if (!isEd25519(jwk)) throw new Error('a verifying key must be an Ed25519 public JWK');
  const kid = await thumbprint(jwk);
  const publicKey = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, { name: 'Ed25519' }, false, ['verify']);
  return { kid, publicKey, publicJwk: { kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid, alg: 'EdDSA', use: 'sig' } };
}

/** A new Ed25519 key pair as a private JWK with its thumbprint as `kid` (scripts/oauth-keygen.ts, and tests). */
export async function generatePrivateJwk(): Promise<Ed25519PrivateJwk & { kid: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as Ed25519PrivateJwk;
  return { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d, kid: await thumbprint(jwk) };
}

export async function sign(payload: Record<string, unknown>, key: SigningKey, typ: string): Promise<string> {
  const header = base64url(encoder.encode(JSON.stringify({ alg: 'EdDSA', typ, kid: key.kid })));
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key.privateKey, encoder.encode(`${header}.${body}`)));
  return `${header}.${body}.${base64url(signature)}`;
}

/**
 * The payload of a token this provider signed, or null: a wrong shape, type, key, signature, or an expired token.
 * `now` is in seconds.
 */
export async function verify(token: string, keys: readonly VerifyingKey[], typ: string, now: number): Promise<Record<string, unknown> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(decoder.decode(fromBase64url(parts[0]))) as Record<string, unknown>;
    if (header.alg !== 'EdDSA' || header.typ !== typ) return null;
    const key = keys.find((k) => k.kid === header.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key.publicKey, fromBase64url(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const payload = JSON.parse(decoder.decode(fromBase64url(parts[1]))) as Record<string, unknown>;
    if (typeof payload.exp === 'number' && payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
