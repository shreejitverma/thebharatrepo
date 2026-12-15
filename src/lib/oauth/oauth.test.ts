/**
 * The OAuth provider end to end, as an agent drives it: metadata, dynamic registration, the authorization code flow
 * with PKCE, refresh, auth.md's anonymous registration and JWT-bearer exchange, and the token's use at /mcp.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import {
  AGENT_CLAIM_PATH, AGENT_IDENTITY_PATH, JWKS_PATH, MCP_PATH, MCP_PROTECTED_RESOURCE_PATH, OAUTH_AUTHORIZE_PATH, OAUTH_METADATA_PATH,
  OAUTH_REGISTER_PATH, OAUTH_TOKEN_PATH, PROTECTED_RESOURCE_PATH, READ_SCOPE,
} from '../agents/endpoints';
import { rateLimitKey, tooManyRequests, withinLimit } from '../agents/rate-limit';
import type { Assets } from '../hosting/worker';
import { guarded } from '../mcp/worker';
import { base64url, generatePrivateJwk, importSigningKey, sha256, sign, verify } from './jwt';
import { acceptableRedirect, authenticate, createOAuthEndpoints, type OAuthEnv } from './provider';

const ORIGIN = 'https://www.thebharatrepo.com';
const NO_ASSETS: Assets = { fetch: async () => new Response(null, { status: 404 }) };
const endpoints = createOAuthEndpoints();
let env: OAuthEnv;

beforeAll(async () => {
  env = { OAUTH_SIGNING_KEY: JSON.stringify(await generatePrivateJwk()) };
});

async function call(path: string, init: RequestInit & { query?: Record<string, string> } = {}, e: OAuthEnv = env): Promise<Response> {
  const url = new URL(`${ORIGIN}${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  return (await endpoints[path](new Request(url, init), NO_ASSETS, e as Record<string, unknown>))!;
}

const form = (fields: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const jsonBody = (value: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { verifier, challenge: base64url(await sha256(verifier)) };
}

async function register(redirect = 'http://127.0.0.1:8976/callback') {
  const res = await call(OAUTH_REGISTER_PATH, jsonBody({ client_name: 'Test agent', redirect_uris: [redirect], token_endpoint_auth_method: 'client_secret_basic' }));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

async function authorize(clientId: string, challenge: string, extra: Record<string, string> = {}) {
  const res = await call(OAUTH_AUTHORIZE_PATH, { query: { response_type: 'code', client_id: clientId, redirect_uri: 'http://127.0.0.1:8976/callback', code_challenge: challenge, code_challenge_method: 'S256', state: 's1', ...extra } });
  return { res, location: res.headers.get('location') ? new URL(res.headers.get('location')!) : null };
}

describe('JWS', () => {
  it('signs and verifies, and refuses a tampered, mistyped, foreign or expired token', async () => {
    const key = await importSigningKey(env.OAUTH_SIGNING_KEY!);
    const other = await importSigningKey(JSON.stringify(await generatePrivateJwk()));
    const keys = [{ kid: key.kid, publicJwk: key.publicJwk, publicKey: (await crypto.subtle.importKey('jwk', key.publicJwk, { name: 'Ed25519' }, false, ['verify'])) as CryptoKey }];
    const token = await sign({ a: 1, exp: 2000 }, key, 'x+jwt');
    expect(await verify(token, keys, 'x+jwt', 1000)).toEqual({ a: 1, exp: 2000 });
    expect(await verify(token, keys, 'y+jwt', 1000)).toBeNull();
    expect(await verify(token, keys, 'x+jwt', 2000)).toBeNull();
    const [h, , s] = token.split('.');
    expect(await verify(`${h}.${base64url(new TextEncoder().encode('{"a":2}'))}.${s}`, keys, 'x+jwt', 1000)).toBeNull();
    expect(await verify(await sign({ a: 1 }, other, 'x+jwt'), keys, 'x+jwt', 1000)).toBeNull();
    expect(await verify('not.a.token', keys, 'x+jwt', 1000)).toBeNull();
  });
});

describe('metadata', () => {
  it('publishes RFC 8414 metadata with the auth.md agent_auth block', async () => {
    const res = await call(OAUTH_METADATA_PATH);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const m = (await res.json()) as Record<string, unknown> & { agent_auth: Record<string, unknown> };
    expect(m).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}${OAUTH_AUTHORIZE_PATH}`,
      token_endpoint: `${ORIGIN}${OAUTH_TOKEN_PATH}`,
      registration_endpoint: `${ORIGIN}${OAUTH_REGISTER_PATH}`,
      jwks_uri: `${ORIGIN}${JWKS_PATH}`,
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [READ_SCOPE],
    });
    expect(m.grant_types_supported).toEqual(expect.arrayContaining(['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer']));
    expect(m.agent_auth).toMatchObject({ skill: `${ORIGIN}/auth.md`, register_uri: `${ORIGIN}${AGENT_IDENTITY_PATH}`, claim_uri: `${ORIGIN}${AGENT_CLAIM_PATH}`, identity_types_supported: ['anonymous'] });
    expect((m.agent_auth.anonymous as { credential_types_supported: string[] }).credential_types_supported.length).toBeGreaterThan(0);
  });

  it('publishes RFC 9728 metadata for the site and for the MCP endpoint, naming this issuer', async () => {
    for (const [path, resource] of [[PROTECTED_RESOURCE_PATH, `${ORIGIN}/`], [MCP_PROTECTED_RESOURCE_PATH, `${ORIGIN}${MCP_PATH}`]]) {
      const m = (await (await call(path)).json()) as Record<string, unknown>;
      expect(m).toMatchObject({ resource, authorization_servers: [ORIGIN], scopes_supported: [READ_SCOPE], bearer_methods_supported: ['header'] });
    }
  });

  it('publishes the public signing key, and nothing private', async () => {
    const { keys } = (await (await call(JWKS_PATH)).json()) as { keys: Record<string, unknown>[] };
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519', alg: 'EdDSA', use: 'sig' });
    expect(keys[0]).not.toHaveProperty('d');
  });

  it('answers 503 on every endpoint while no signing key is configured', async () => {
    for (const path of Object.keys(endpoints)) {
      const res = await call(path, {}, {});
      expect(res.status, path).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('temporarily_unavailable');
    }
  });
});

describe('authorization code flow', () => {
  it('registers a public client, approves at once, and exchanges the code with PKCE for tokens', async () => {
    const { res, body } = await register();
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ client_name: 'Test agent', token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'] });
    const clientId = body.client_id as string;

    const { verifier, challenge } = await pkce();
    const { res: auth, location } = await authorize(clientId, challenge);
    expect(auth.status).toBe(302);
    expect(location!.origin + location!.pathname).toBe('http://127.0.0.1:8976/callback');
    expect(location!.searchParams.get('state')).toBe('s1');
    expect(location!.searchParams.get('iss')).toBe(ORIGIN);
    const code = location!.searchParams.get('code')!;

    const bad = await call(OAUTH_TOKEN_PATH, form({ grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'http://127.0.0.1:8976/callback', code_verifier: (await pkce()).verifier }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe('invalid_grant');

    const ok = await call(OAUTH_TOKEN_PATH, form({ grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'http://127.0.0.1:8976/callback', code_verifier: verifier }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const tokens = (await ok.json()) as Record<string, string | number>;
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: READ_SCOPE });

    const caller = await authenticate(new Request(`${ORIGIN}${MCP_PATH}`, { headers: { Authorization: `Bearer ${tokens.access_token}` } }), env as Record<string, unknown>);
    expect(caller).toMatchObject({ kind: 'agent', name: 'Test agent' });

    const refreshed = await call(OAUTH_TOKEN_PATH, form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token as string, client_id: clientId }));
    expect(refreshed.status).toBe(200);
    expect(((await refreshed.json()) as Record<string, string>).access_token).toBeTruthy();
  });

  it('makes codes single-use when a KV namespace is bound', async () => {
    const store = new Map<string, string>();
    const kvEnv: OAuthEnv = { ...env, OAUTH_KV: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) } };
    const clientId = (await register()).body.client_id as string;
    const { verifier, challenge } = await pkce();
    const code = (await authorize(clientId, challenge)).location!.searchParams.get('code')!;
    const exchange = () => call(OAUTH_TOKEN_PATH, form({ grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'http://127.0.0.1:8976/callback', code_verifier: verifier }), kvEnv);
    expect((await exchange()).status).toBe(200);
    expect((await exchange()).status).toBe(400);
  });

  it('refuses bad registrations and bad authorization requests', async () => {
    for (const uri of ['http://evil.example/cb', 'javascript:alert(1)', 'https://x.example/cb#frag', 'not a url']) {
      expect(acceptableRedirect(uri), uri).toBe(false);
      expect((await register(uri)).res.status).toBe(400);
    }
    for (const uri of ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3000/cb', 'cursor://anysphere.cursor-retrieval/oauth/callback']) expect(acceptableRedirect(uri), uri).toBe(true);

    const clientId = (await register()).body.client_id as string;
    expect((await call(OAUTH_AUTHORIZE_PATH, { query: { response_type: 'code', client_id: 'forged', code_challenge: 'x', code_challenge_method: 'S256' } })).status).toBe(400);
    const elsewhere = await call(OAUTH_AUTHORIZE_PATH, { query: { response_type: 'code', client_id: clientId, redirect_uri: 'https://evil.example/cb', code_challenge: (await pkce()).challenge, code_challenge_method: 'S256' } });
    expect(elsewhere.status).toBe(400);
    expect(elsewhere.headers.get('location')).toBeNull();
    const plain = await authorize(clientId, 'short', { code_challenge_method: 'plain' });
    expect(plain.location!.searchParams.get('error')).toBe('invalid_request');
    const scope = await authorize(clientId, (await pkce()).challenge, { scope: 'archive:write' });
    expect(scope.location!.searchParams.get('error')).toBe('invalid_scope');
    const target = await authorize(clientId, (await pkce()).challenge, { resource: 'https://example.com/api' });
    expect(target.location!.searchParams.get('error')).toBe('invalid_target');
    const unsupported = await call(OAUTH_TOKEN_PATH, form({ grant_type: 'password', username: 'a', password: 'b' }));
    expect(((await unsupported.json()) as { error: string }).error).toBe('unsupported_grant_type');
  });
});

describe('auth.md anonymous registration', () => {
  it('issues an identity assertion that exchanges for an access token with the JWT-bearer grant', async () => {
    const res = await call(AGENT_IDENTITY_PATH, jsonBody({ type: 'anonymous' }));
    expect(res.status).toBe(200);
    const reg = (await res.json()) as Record<string, unknown>;
    expect(reg).toMatchObject({ registration_type: 'anonymous', pre_claim_scopes: [READ_SCOPE], post_claim_scopes: [READ_SCOPE] });
    expect(String(reg.registration_id)).toMatch(/^reg_/);
    const token = await call(OAUTH_TOKEN_PATH, form({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: reg.identity_assertion as string, resource: `${ORIGIN}${MCP_PATH}` }));
    expect(token.status).toBe(200);
    const { access_token } = (await token.json()) as { access_token: string };
    const caller = await authenticate(new Request(`${ORIGIN}${MCP_PATH}`, { headers: { Authorization: `Bearer ${access_token}` } }), env as Record<string, unknown>);
    expect(caller).toMatchObject({ kind: 'agent', id: reg.registration_id });
  });

  it('refuses the methods it does not offer, and the claim ceremony', async () => {
    expect(((await (await call(AGENT_IDENTITY_PATH, jsonBody({ type: 'service_auth', login_hint: 'a@b.c' }))).json()) as { error: string }).error).toBe('service_auth_not_enabled');
    expect(((await (await call(AGENT_IDENTITY_PATH, jsonBody({ type: 'identity_assertion' }))).json()) as { error: string }).error).toBe('issuer_not_enabled');
    const claim = await call(AGENT_CLAIM_PATH, jsonBody({ claim_token: 'x' }));
    expect(claim.status).toBe(400);
    expect(((await claim.json()) as { error_description: string }).error_description).toContain('no user accounts');
  });
});

describe('tokens at the MCP endpoint', () => {
  it('treats no token as anonymous, and refuses a bad one with a pointer to the resource metadata', async () => {
    expect(await authenticate(new Request(`${ORIGIN}${MCP_PATH}`), env as Record<string, unknown>)).toEqual({ kind: 'anonymous' });
    const bad = await authenticate(new Request(`${ORIGIN}${MCP_PATH}`, { headers: { Authorization: 'Bearer nope' } }), env as Record<string, unknown>);
    expect(bad.kind).toBe('invalid');
    if (bad.kind !== 'invalid') return;
    expect(bad.response.status).toBe(401);
    expect(bad.response.headers.get('www-authenticate')).toContain(`resource_metadata="${ORIGIN}${MCP_PROTECTED_RESOURCE_PATH}"`);
    // Unconfigured: no token can be valid, so the header is ignored rather than refused.
    expect(await authenticate(new Request(`${ORIGIN}${MCP_PATH}`, { headers: { Authorization: 'Bearer nope' } }), {})).toEqual({ kind: 'anonymous' });
  });

  it('refuses a token issued for another origin', async () => {
    const reg = (await (await call(AGENT_IDENTITY_PATH, jsonBody({ type: 'anonymous' }))).json()) as { identity_assertion: string };
    const token = (await (await call(OAUTH_TOKEN_PATH, form({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: reg.identity_assertion }))).json()) as { access_token: string };
    const caller = await authenticate(new Request(`https://evil.example${MCP_PATH}`, { headers: { Authorization: `Bearer ${token.access_token}` } }), env as Record<string, unknown>);
    expect(caller.kind).toBe('invalid');
  });
});

describe('rate limits', () => {
  it('keys anonymous callers by address and agents by client, and fails open', async () => {
    const seen: string[] = [];
    const limiter = (allow: boolean) => ({ limit: async ({ key }: { key: string }) => (seen.push(key), { success: allow }) });
    const req = new Request(`${ORIGIN}${MCP_PATH}`, { headers: { 'cf-connecting-ip': '203.0.113.9' } });
    expect(await withinLimit({ AGENT_RATE_LIMIT: limiter(true) }, rateLimitKey(req, null))).toBe(true);
    expect(await withinLimit({ AGENT_RATE_LIMIT_REGISTERED: limiter(false) }, rateLimitKey(req, 'client_x'))).toBe(false);
    expect(seen).toEqual(['ip:203.0.113.9', 'client:client_x']);
    expect(await withinLimit({}, rateLimitKey(req, null))).toBe(true);
    const broken = { AGENT_RATE_LIMIT: { limit: async () => Promise.reject(new Error('down')) } };
    expect(await withinLimit(broken, rateLimitKey(req, null))).toBe(true);
    const res = tooManyRequests(rateLimitKey(req, null), ORIGIN);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
  });

  it('guards an endpoint: 401 for a bad token, 429 over the limit, the endpoint otherwise', async () => {
    const inner = async () => new Response('ok');
    const guard = guarded(inner, () => {}, true);
    const strict = async (...args: Parameters<typeof guard>) => (await guard(...args))!;
    const over = { ...env, AGENT_RATE_LIMIT: { limit: async () => ({ success: false }) } } as Record<string, unknown>;
    expect((await strict(new Request(`${ORIGIN}${MCP_PATH}`, { method: 'POST', headers: { Authorization: 'Bearer nope' } }), NO_ASSETS, env as Record<string, unknown>)).status).toBe(401);
    expect((await strict(new Request(`${ORIGIN}${MCP_PATH}`, { method: 'POST' }), NO_ASSETS, over)).status).toBe(429);
    expect((await strict(new Request(`${ORIGIN}${MCP_PATH}`, { method: 'OPTIONS' }), NO_ASSETS, over)).status).toBe(200);
    expect(await (await strict(new Request(`${ORIGIN}${MCP_PATH}`, { method: 'POST' }), NO_ASSETS, env as Record<string, unknown>)).text()).toBe('ok');
  });
});
