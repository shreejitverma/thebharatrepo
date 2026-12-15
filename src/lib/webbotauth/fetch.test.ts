import { describe, expect, it } from 'vitest';
import { SIGNATURE_AGENT, USER_AGENT, createBotFetch } from './fetch';
import { botFetchFromEnv, publishedKeyids } from './keys';
import { generateEd25519Jwk, verifySignature, type Ed25519Jwk } from './signatures';

/** A fake network: records each request and answers from a table of redirects, else 200. */
function fakeNetwork(redirects: Record<string, string> = {}) {
  const seen: { url: string; headers: Headers; redirect?: string }[] = [];
  const fake = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, headers: new Headers(init?.headers), redirect: init?.redirect });
    const to = redirects[url];
    return to ? new Response(null, { status: 302, headers: { Location: to } }) : new Response('ok', { status: 200 });
  }) as typeof fetch;
  return { fake, seen };
}

describe('the bot fetch', () => {
  it('names the bot and sends no signature when no key is configured', async () => {
    const { fake, seen } = fakeNetwork();
    const f = await createBotFetch({ fetch: fake });
    expect(f.keyid).toBeNull();
    expect((await f('https://api.crossref.org/works/x', { headers: { Accept: 'application/json' } })).status).toBe(200);
    expect(seen[0].headers.get('user-agent')).toBe(USER_AGENT);
    expect(seen[0].headers.get('accept')).toBe('application/json');
    expect(seen[0].headers.has('signature')).toBe(false);
    expect(USER_AGENT).toMatch(/^TheBharatRepoSourceVerifier\/\S+ \(\+https:\/\//);
  });

  it('signs each redirect hop for its own address and never lets fetch replay the headers', async () => {
    const { privateJwk, publicJwk } = await generateEd25519Jwk();
    const { fake, seen } = fakeNetwork({ 'https://doi.org/10.1/x': 'https://publisher.example/article/x', 'https://publisher.example/article/x': '/final' });
    const f = await createBotFetch({ fetch: fake, privateKey: JSON.stringify(privateJwk), publishedKeyids: [publicJwk.kid!] });
    expect(f.keyid).toBe(publicJwk.kid);
    expect((await f('https://doi.org/10.1/x')).status).toBe(200);
    expect(seen.map((s) => s.url)).toEqual(['https://doi.org/10.1/x', 'https://publisher.example/article/x', 'https://publisher.example/final']);
    for (const hop of seen) {
      expect(hop.redirect).toBe('manual');
      expect(hop.headers.get('signature-agent')).toBe(`sig1="${SIGNATURE_AGENT}"`);
      expect(await verifySignature({ method: 'GET', url: hop.url, headers: hop.headers, publicJwk: publicJwk as Ed25519Jwk })).toBeNull();
    }
  });

  it('stops after ten redirects', async () => {
    const loop = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`https://a.test/${i}`, `https://a.test/${i + 1}`]));
    const { fake } = fakeNetwork(loop);
    const f = await createBotFetch({ fetch: fake });
    await expect(f('https://a.test/0')).rejects.toThrow(/redirects/);
  });

  it('refuses to sign with a key the directory does not publish', async () => {
    const { privateJwk } = await generateEd25519Jwk();
    await expect(createBotFetch({ privateKey: JSON.stringify(privateJwk), publishedKeyids: [] })).rejects.toThrow(/not in the published key directory/);
  });

  it('reads the environment and logs which mode it is in, never the key', async () => {
    const lines: string[] = [];
    const f = await botFetchFromEnv({}, (l) => lines.push(l));
    expect(f.keyid).toBeNull();
    expect(lines).toEqual(['web bot auth: WEB_BOT_AUTH_PRIVATE_KEY is not set; requests go out unsigned']);
    await expect(botFetchFromEnv({ WEB_BOT_AUTH_SIGNATURE_AGENT_FORM: 'list' }, () => {})).rejects.toThrow(/dictionary/);
    const { privateJwk } = await generateEd25519Jwk();
    // No key is published yet in a fresh checkout, so a configured key is refused rather than used unverifiably.
    if ((await publishedKeyids()).length === 0) {
      const err = await botFetchFromEnv({ WEB_BOT_AUTH_PRIVATE_KEY: JSON.stringify(privateJwk) }, () => {}).catch((e: Error) => e);
      expect(String(err)).toMatch(/not in the published key directory/);
      expect(String(err)).not.toContain(privateJwk.d!);
    }
  });
});
