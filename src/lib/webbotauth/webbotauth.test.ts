import { describe, expect, it } from 'vitest';
import { contentDigest, directoryJson, directorySignatureHeaders, signedDirectoryResponse } from './directory';
import {
  DIRECTORY_MEDIA_TYPE, DIRECTORY_TAG, generateEd25519Jwk, jwkThumbprint, parseEd25519Jwk, parseSignatureInput, signRequest, signatureBase, signatureParams,
  signerFromJwk, verifySignature, type Component, type Ed25519Jwk,
} from './signatures';
import committed from './public-keys.json';

/**
 * The Ed25519 test key of RFC 9421 appendix B.1.4, which the draft's test vectors use (draft-ietf-webbotauth-httpsig-
 * protocol-01, appendix E.2). A published key: never used for anything but these tests.
 */
const TEST_KEY: Ed25519Jwk = { kty: 'OKP', crv: 'Ed25519', d: 'n4Ni-HpISpVObnQMW0wOhCKROaIKqKtW_2ZYb2p9KcU', x: 'JrQLj5P_89iXES9-vFgrIy29clF9CC_oPPsw3c5D0bs' };
const TEST_PUBLIC: Ed25519Jwk = { kty: 'OKP', crv: 'Ed25519', x: TEST_KEY.x };
const TEST_KEYID = 'poqkLGiymh_W0uP6PZFw-dvez3QJT5SolqXBCW38r0U';

async function sign(base: string): Promise<string> {
  const signer = await signerFromJwk(TEST_KEY);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, signer.key, new TextEncoder().encode(base)));
  return btoa(String.fromCharCode(...sig));
}

describe('keys', () => {
  it('computes the JWK thumbprint the draft uses as keyid', async () => {
    expect(await jwkThumbprint(TEST_KEY)).toBe(TEST_KEYID);
  });

  it('rejects keys that are not Ed25519 JWKs, without echoing the private part', () => {
    expect(() => parseEd25519Jwk('{"kty":"RSA"}')).toThrow(/Ed25519/);
    expect(() => parseEd25519Jwk('not json')).toThrow(/JSON/);
    try {
      parseEd25519Jwk({ ...TEST_KEY, d: 'short' });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain('short');
    }
  });

  it('generates key pairs whose public half has its thumbprint as kid and no private member', async () => {
    const { privateJwk, publicJwk } = await generateEd25519Jwk();
    expect(privateJwk.d).toBeTruthy();
    expect(publicJwk).not.toHaveProperty('d');
    expect(publicJwk.kid).toBe(await jwkThumbprint(publicJwk));
    expect(publicJwk.use).toBe('sig');
  });

  it('commits no private key', () => {
    for (const key of committed.keys as object[]) expect(key).not.toHaveProperty('d');
  });
});

describe('test vectors (draft-ietf-webbotauth-httpsig-protocol-01, appendix E.2)', () => {
  const params = (extra: [string, string | number][]) => [['created', 1735689600], ['keyid', TEST_KEYID], ['alg', 'ed25519'], ...extra, ['tag', 'web-bot-auth']] as [string, string | number][];

  it('E.2.1: Signature-Agent as a dictionary member', async () => {
    const components: Component[] = [
      { id: '"@authority"', value: 'example.com' },
      { id: '"signature-agent";key="sig2"', value: '"https://signature-agent.test"' },
    ];
    const p = signatureParams(components, params([['expires', 4889289600], ['nonce', 'n9p433xm+NJ3ph3upfBIGmsuwHw387YV7Q/F+6BSpGCVjYCqQw6rznNA8PVVLySrAWsv0hQtFioQb6E1YsauiA==']]));
    expect(await sign(signatureBase(components, p))).toBe('CGokAoY/FrPpyuzTe1Fb2kLTAH9Idw6qSFd1+D77r1firsMRCxeuLu5e6O+ek3zQgDMAzjiXtLVfqE00xnABCQ==');

    const headers = new Headers({
      'Signature-Agent': 'sig2="https://signature-agent.test"',
      'Signature-Input': `sig2=${p}`,
      Signature: 'sig2=:CGokAoY/FrPpyuzTe1Fb2kLTAH9Idw6qSFd1+D77r1firsMRCxeuLu5e6O+ek3zQgDMAzjiXtLVfqE00xnABCQ==:',
    });
    expect(await verifySignature({ method: 'GET', url: 'https://example.com/', headers, publicJwk: TEST_PUBLIC, label: 'sig2', now: 1735689600 })).toBeNull();
  });

  it('E.2.2: Signature-Agent as a bare string (the earlier form)', async () => {
    const components: Component[] = [
      { id: '"@authority"', value: 'example.com' },
      { id: '"signature-agent"', value: '"https://signature-agent.test"' },
    ];
    const p = signatureParams(components, params([['expires', 1735693200], ['nonce', 'e8N7S2MFd/qrd6T2R3tdfAuuANngKI7LFtKYI/vowzk4lAZYadIX6wW25MwG7DCT9RUKAJ0qVkU0mEeLElW1qg==']]));
    expect(await sign(signatureBase(components, p))).toBe('jdq0SqOwHdyHr9+r5jw3iYZH6aNGKijYp/EstF4RQTQdi5N5YYKrD+mCT1HA1nZDsi6nJKuHxUi/5Syp3rLWBA==');
  });

  it('E.2.3: the signed directory response', async () => {
    const body = await directoryJson({ keys: [TEST_PUBLIC] }, 1735689600);
    expect(body).toBe('{"keys":[{"kty":"OKP","crv":"Ed25519","kid":"poqkLGiymh_W0uP6PZFw-dvez3QJT5SolqXBCW38r0U","x":"JrQLj5P_89iXES9-vFgrIy29clF9CC_oPPsw3c5D0bs","use":"sig"}]}');
    expect(await contentDigest(body!)).toBe('sha-256=:CADMT2aBdV/rqQr/NIru64ERQkCobVvllA4V0fLFDu0=:');
    const headers = await directorySignatureHeaders(body!, TEST_KEY, 'signature-agent.test', 1735689600, 4889289600 - 1735689600);
    expect(headers['Signature-Input']).toBe(
      'binding=("@authority";req "content-digest");created=1735689600;expires=4889289600;keyid="poqkLGiymh_W0uP6PZFw-dvez3QJT5SolqXBCW38r0U";tag="http-message-signatures-directory"',
    );
    expect(headers.Signature).toBe('binding=:l6P8R67tm3kujAxbHWio7ll01qrEZ0dKD/WWlGhNYEmTnFZM8Wt0VQ9zqGfvo7T/UMkBxsigzChM1Gpz7gOVBg==:');
  });
});

describe('signRequest', () => {
  const AGENT = 'https://www.thebharatrepo.com/.well-known/http-message-signatures-directory';

  it('signs @authority, @method, @path and the Signature-Agent member, and the result verifies', async () => {
    const signer = await signerFromJwk(TEST_KEY);
    const h = await signRequest('get', 'https://api.crossref.org/works/10.1017%2Fabc?mailto=x', { signer, signatureAgent: AGENT, created: 1800000000, nonce: 'bm9uY2U=' });
    expect(h['Signature-Agent']).toBe(`sig1="${AGENT}"`);
    expect(h['Signature-Input']).toBe(
      `sig1=("@authority" "@method" "@path" "signature-agent";key="sig1");created=1800000000;keyid="${TEST_KEYID}";alg="ed25519";expires=1800000060;nonce="bm9uY2U=";tag="web-bot-auth"`,
    );
    expect(h.Signature).toMatch(/^sig1=:[A-Za-z0-9+/]+=*:$/);
    const verify = (url: string, method = 'GET', now = 1800000030) =>
      verifySignature({ method, url, headers: new Headers(h as unknown as Record<string, string>), publicJwk: TEST_PUBLIC, now });
    expect(await verify('https://api.crossref.org/works/10.1017%2Fabc?mailto=x')).toBeNull();
    expect(await verify('https://API.crossref.org:443/works/10.1017%2Fabc')).toBeNull();
    expect(await verify('https://openlibrary.org/works/10.1017%2Fabc')).toBe('the signature does not verify');
    expect(await verify('https://api.crossref.org/other')).toBe('the signature does not verify');
    expect(await verify('https://api.crossref.org/works/10.1017%2Fabc', 'POST')).toBe('the signature does not verify');
    expect(await verify('https://api.crossref.org/works/10.1017%2Fabc', 'GET', 1800000061)).toBe('the signature has expired');
  });

  it('can send the earlier bare-string Signature-Agent, covering the whole header', async () => {
    const signer = await signerFromJwk(TEST_KEY);
    const h = await signRequest('GET', 'https://example.com/a', { signer, signatureAgent: AGENT, form: 'string', narrow: false, created: 1800000000 });
    expect(h['Signature-Agent']).toBe(`"${AGENT}"`);
    expect(parseSignatureInput(h['Signature-Input'], 'sig1')!.components.map((c) => c.id)).toEqual(['"@authority"', '"signature-agent"']);
    expect(await verifySignature({ method: 'GET', url: 'https://example.com/a', headers: new Headers(h as unknown as Record<string, string>), publicJwk: TEST_PUBLIC, now: 1800000001 })).toBeNull();
  });

  it('refuses a Signature-Agent that is not https and a key without its private part', async () => {
    const signer = await signerFromJwk(TEST_KEY);
    await expect(signRequest('GET', 'https://example.com/', { signer, signatureAgent: 'http://x.test' })).rejects.toThrow(/https/);
    await expect(signerFromJwk(TEST_PUBLIC)).rejects.toThrow(/private/);
  });

  it('uses a fresh nonce for each request', async () => {
    const signer = await signerFromJwk(TEST_KEY);
    const a = await signRequest('GET', 'https://example.com/', { signer, signatureAgent: AGENT });
    const b = await signRequest('GET', 'https://example.com/', { signer, signatureAgent: AGENT });
    expect(parseSignatureInput(a['Signature-Input'], 'sig1')!.params.nonce).not.toBe(parseSignatureInput(b['Signature-Input'], 'sig1')!.params.nonce);
  });
});

describe('directory', () => {
  it('publishes only unexpired public keys, kid set to the thumbprint, and nothing when none is left', async () => {
    const { publicJwk: next } = await generateEd25519Jwk();
    const json = await directoryJson({ keys: [{ ...TEST_PUBLIC, exp: 1000 }, { ...next, nbf: 900, exp: 5000 }] }, 2000);
    const keys = JSON.parse(json!).keys as Ed25519Jwk[];
    expect(keys.map((k) => k.kid)).toEqual([next.kid]);
    expect(keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519', use: 'sig', nbf: 900, exp: 5000 });
    expect(await directoryJson({ keys: [{ ...TEST_PUBLIC, exp: 1000 }] }, 2000)).toBeNull();
    expect(await directoryJson({ keys: [] })).toBeNull();
  });

  it('refuses a private key or a wrong kid in the public list', async () => {
    await expect(directoryJson({ keys: [TEST_KEY] })).rejects.toThrow(/private/);
    await expect(directoryJson({ keys: [{ ...TEST_PUBLIC, kid: 'label' }] })).rejects.toThrow(/thumbprint/);
  });

  it('signs a directory response once per key during a rotation, and each signature verifies against the request authority', async () => {
    const { privateJwk: next, publicJwk: nextPublic } = await generateEd25519Jwk();
    const body = (await directoryJson({ keys: [TEST_PUBLIC, nextPublic] }))!;
    const response = await signedDirectoryResponse(body, JSON.stringify({ keys: [TEST_KEY, next] }), 'www.thebharatrepo.com');
    expect(response.headers.get('content-type')).toBe(DIRECTORY_MEDIA_TYPE);
    expect(response.headers.get('cache-control')).toContain('no-transform');
    expect(await response.text()).toBe(body);
    expect(response.headers.get('content-digest')).toBe(await contentDigest(body));
    for (const [label, key] of [['binding', TEST_PUBLIC], ['binding2', nextPublic]] as const) {
      const result = await verifySignature({
        method: 'GET',
        url: 'https://www.thebharatrepo.com/.well-known/http-message-signatures-directory',
        headers: response.headers,
        publicJwk: key,
        label,
        tag: DIRECTORY_TAG,
        requestAuthority: 'www.thebharatrepo.com',
      });
      expect(result).toBeNull();
    }
    const elsewhere = await verifySignature({ method: 'GET', url: 'https://x.test/', headers: response.headers, publicJwk: TEST_PUBLIC, label: 'binding', tag: DIRECTORY_TAG, requestAuthority: 'copy.example' });
    expect(elsewhere).toBe('the signature does not verify');
  });
});
