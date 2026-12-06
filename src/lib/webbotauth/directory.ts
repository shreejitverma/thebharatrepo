/**
 * The key directory of the site's outbound bot: a JWK Set at /.well-known/http-message-signatures-directory, served
 * as application/http-message-signatures-directory+json (draft-ietf-webbotauth-httpsig-protocol-01, section 5.5).
 *
 * The public keys are committed in ./public-keys.json (scripts/web-bot-auth-keygen.ts adds them); the private keys
 * never are. scripts/build-agent-files.ts writes the directory as a static file from that list, leaving out expired
 * keys, and only when a key remains, so both hosts serve it.
 *
 * A directory response may also carry one signature per key proving possession (appendix B, RECOMMENDED by the
 * draft, and required by Cloudflare's verifier): covering "@authority";req and content-digest, tag
 * http-message-signatures-directory. A static file cannot do that, because the signature depends on the Host the
 * request names, so signedDirectoryResponse() builds the signed response for the Cloudflare Worker.
 *
 * No node imports: the Worker bundles this file.
 */

import {
  DIRECTORY_MEDIA_TYPE, DIRECTORY_TAG, base64, parseEd25519Jwk, publicJwk, signatureBase, signatureParams, signerFromJwk,
  type Component, type Ed25519Jwk,
} from './signatures';

export interface KeyList {
  keys: Ed25519Jwk[];
}

/**
 * The directory's JSON: the keys valid at `now` (seconds), public members only, each kid its thumbprint. Null when no
 * key is valid, so nothing is published. Throws on a key that is malformed or carries a private member.
 */
export async function directoryJson(list: KeyList, now = Math.floor(Date.now() / 1000)): Promise<string | null> {
  const keys: Ed25519Jwk[] = [];
  for (const raw of list.keys) {
    if ('d' in raw) throw new Error('a public key list must not hold a private key ("d")');
    const jwk = await publicJwk(parseEd25519Jwk(raw));
    if (raw.kid !== undefined && raw.kid !== jwk.kid) throw new Error(`key ${raw.kid} has a kid that is not its thumbprint (${jwk.kid})`);
    if (jwk.exp !== undefined && jwk.exp <= now) continue;
    keys.push(jwk);
  }
  return keys.length ? JSON.stringify({ keys }) : null;
}

/** RFC 9530 Content-Digest of a body: sha-256=:<base64>:. */
export async function contentDigest(body: string): Promise<string> {
  return `sha-256=:${base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))))}:`;
}

/** Seconds a directory response signature stays valid: a week (appendix C.8 advises long lifetimes). */
export const DIRECTORY_SIGNATURE_LIFETIME = 7 * 24 * 60 * 60;

/**
 * The signature headers of a directory response, one signature per private key, labelled binding, binding2, ...
 * `privateKeys` is a private JWK, a JSON array of them, or a {"keys": [...]} set, as text or parsed.
 */
export async function directorySignatureHeaders(
  directory: string,
  privateKeys: string | object,
  authority: string,
  created = Math.floor(Date.now() / 1000),
  lifetime = DIRECTORY_SIGNATURE_LIFETIME,
): Promise<Record<string, string>> {
  const parsed: unknown = typeof privateKeys === 'string' ? JSON.parse(privateKeys) : privateKeys;
  const list = Array.isArray(parsed) ? parsed : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as KeyList).keys) ? (parsed as KeyList).keys : [parsed];
  const digest = await contentDigest(directory);
  const inputs: string[] = [];
  const signatures: string[] = [];
  for (const [i, jwk] of list.entries()) {
    const signer = await signerFromJwk(jwk as object);
    const label = i === 0 ? 'binding' : `binding${i + 1}`;
    const components: Component[] = [
      { id: '"@authority";req', value: authority.toLowerCase() },
      { id: '"content-digest"', value: digest },
    ];
    const params = signatureParams(components, [
      ['created', created],
      ['expires', created + lifetime],
      ['keyid', signer.keyid],
      ['tag', DIRECTORY_TAG],
    ]);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, signer.key, new TextEncoder().encode(signatureBase(components, params))));
    inputs.push(`${label}=${params}`);
    signatures.push(`${label}=:${base64(sig)}:`);
  }
  return { 'Content-Digest': digest, 'Signature-Input': inputs.join(', '), Signature: signatures.join(', ') };
}

/**
 * The directory as a signed response, for the Worker: `directoryJson` is the published file's exact text,
 * `privateJwk` the WEB_BOT_AUTH_PRIVATE_KEY secret (one key, or a list during a rotation), `authority` the request's
 * Host. no-transform keeps Cloudflare from compressing the body, which would break the Content-Digest it signs.
 */
export async function signedDirectoryResponse(directoryJson: string, privateJwk: string, authority: string): Promise<Response> {
  const headers = await directorySignatureHeaders(directoryJson, privateJwk, authority);
  return new Response(directoryJson, {
    status: 200,
    headers: {
      'Content-Type': DIRECTORY_MEDIA_TYPE,
      'Cache-Control': 'public, max-age=3600, no-transform',
      'Access-Control-Allow-Origin': '*',
      ...headers,
    },
  });
}
