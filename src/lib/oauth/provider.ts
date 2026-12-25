/**
 * A minimal OAuth 2.1 authorization server for the site's agent interfaces, run by the Cloudflare Worker.
 *
 * Nothing on the site needs a token: the MCP server, the A2A agent and every file answer anonymous requests. A token
 * only says which registered agent is calling, so the Worker can give it a higher rate limit (src/lib/agents/
 * rate-limit.ts) and its requests can be attributed. There are no user accounts, so there is nothing for a person to
 * consent to: authorization is approved automatically, and every token carries the one scope, archive:read.
 *
 *   GET  /.well-known/oauth-authorization-server   RFC 8414 metadata, with auth.md's `agent_auth` block
 *   GET  /.well-known/oauth-protected-resource      RFC 9728 metadata of the site (resource "<origin>/")
 *   GET  /.well-known/oauth-protected-resource/mcp  RFC 9728 metadata of the MCP endpoint (resource "<origin>/mcp")
 *   GET  /.well-known/jwks.json                     the public signing keys
 *   POST /oauth/register                            RFC 7591 dynamic client registration (public clients)
 *   GET  /oauth/authorize                           authorization code with PKCE (S256), approved at once
 *   POST /oauth/token                               authorization_code, refresh_token, and RFC 7523 jwt-bearer
 *   POST /agent/identity                            auth.md anonymous registration: an identity assertion
 *   POST /agent/identity/claim                      auth.md claim: refused, there are no accounts to claim into
 *
 * Stateless: client ids, codes, tokens and identity assertions are Ed25519-signed JWTs (./jwt.ts) under the key in the
 * OAUTH_SIGNING_KEY secret, so no storage is needed. One consequence, stated where it matters: without storage an
 * authorization code cannot be marked used, so within its 60 seconds a stolen code and its PKCE verifier could be
 * redeemed twice. With a KV namespace bound as OAUTH_KV, codes are single-use. The tokens grant nothing an anonymous
 * caller lacks, so the risk is only to rate-limit attribution.
 *
 * Every endpoint answers 503 while OAUTH_SIGNING_KEY is not set (docs/deploy/cloudflare.md, "Secrets and owner steps").
 *
 * The issuer is the request's origin, so the same Worker is correct on www.thebharatrepo.com, a workers.dev preview
 * and localhost; a token is only accepted by the origin that issued it.
 */

import {
  AGENT_CLAIM_PATH, AGENT_IDENTITY_PATH, JWKS_PATH, MCP_PATH, MCP_PROTECTED_RESOURCE_PATH, OAUTH_AUTHORIZE_PATH, OAUTH_METADATA_PATH, OAUTH_REGISTER_PATH,
  OAUTH_TOKEN_PATH, PROTECTED_RESOURCE_PATH, READ_SCOPE,
} from '../agents/endpoints';
import { SITE_NAME } from '../content/site-url';
import type { Assets, Endpoint } from '../hosting/worker';
import { base64url, importSigningKey, importVerifyingKey, sha256, sign, verify, type SigningKey, type VerifyingKey } from './jwt';

/** The Worker bindings the provider reads. */
export interface OAuthEnv {
  /** The current signing key: an Ed25519 private JWK as JSON (scripts/oauth-keygen.ts). */
  OAUTH_SIGNING_KEY?: string;
  /** Earlier public keys still accepted while their tokens live out, as a JSON array of public JWKs. */
  OAUTH_PREVIOUS_KEYS?: string;
  /** Optional KV namespace that makes authorization codes single-use. */
  OAUTH_KV?: { get(key: string): Promise<string | null>; put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> };
}

export const LIFETIMES = {
  code: 60,
  accessToken: 60 * 60,
  refreshToken: 30 * 24 * 60 * 60,
  identityAssertion: 30 * 24 * 60 * 60,
} as const;

const TYP = { client: 'client-id+jwt', code: 'code+jwt', access: 'at+jwt', refresh: 'refresh+jwt', identity: 'agent-identity+jwt' } as const;
const JWT_BEARER = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
const GRANT_TYPES = ['authorization_code', 'refresh_token', JWT_BEARER];
const MAX_BODY = 16 * 1024;

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };
const CORS = { 'Access-Control-Allow-Origin': '*' };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...headers } });
}

function oauthError(status: number, error: string, description: string, headers: Record<string, string> = {}): Response {
  return json(status, { error, error_description: description }, { ...NO_STORE, ...headers });
}

const now = () => Math.floor(Date.now() / 1000);

function randomId(prefix: string): string {
  return `${prefix}_${base64url(crypto.getRandomValues(new Uint8Array(16)))}`;
}

/* ---------- Keys, per isolate ---------- */

interface Keys {
  signing: SigningKey;
  verifying: VerifyingKey[];
}

let cached: { source: string; keys: Promise<Keys> } | null = null;

/** The keys from the environment, imported once per isolate; null when OAUTH_SIGNING_KEY is not set. */
export function keysFrom(env: OAuthEnv): Promise<Keys> | null {
  const secret = env.OAUTH_SIGNING_KEY;
  if (!secret) return null;
  const source = `${secret}\n${env.OAUTH_PREVIOUS_KEYS ?? ''}`;
  if (cached?.source !== source) {
    const keys = (async () => {
      const signing = await importSigningKey(secret);
      const previous = env.OAUTH_PREVIOUS_KEYS ? await Promise.all((JSON.parse(env.OAUTH_PREVIOUS_KEYS) as unknown[]).map(importVerifyingKey)) : [];
      const { kid, publicJwk } = signing;
      const self = await importVerifyingKey(publicJwk);
      return { signing, verifying: [{ ...self, kid }, ...previous.filter((k) => k.kid !== kid)] };
    })();
    cached = { source, keys };
    keys.catch(() => {
      if (cached?.keys === keys) cached = null;
    });
  }
  return cached.keys;
}

/* ---------- Metadata ---------- */

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${OAUTH_AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${OAUTH_TOKEN_PATH}`,
    registration_endpoint: `${origin}${OAUTH_REGISTER_PATH}`,
    jwks_uri: `${origin}${JWKS_PATH}`,
    scopes_supported: [READ_SCOPE],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: GRANT_TYPES,
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/auth.md`,
    // The protected resource, restated for auth.md readers (https://github.com/workos/auth.md, Step 1b).
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    agent_auth: {
      skill: `${origin}/auth.md`,
      register_uri: `${origin}${AGENT_IDENTITY_PATH}`,
      identity_endpoint: `${origin}${AGENT_IDENTITY_PATH}`,
      claim_uri: `${origin}${AGENT_CLAIM_PATH}`,
      claim_endpoint: `${origin}${AGENT_CLAIM_PATH}`,
      identity_types_supported: ['anonymous'],
      anonymous: { credential_types_supported: ['identity_assertion', 'access_token'], scopes: [READ_SCOPE] },
    },
  };
}

export function protectedResourceMetadata(origin: string, resource: string) {
  return {
    resource,
    resource_name: SITE_NAME,
    authorization_servers: [origin],
    scopes_supported: [READ_SCOPE],
    bearer_methods_supported: ['header'],
    resource_documentation: `${origin}/auth.md`,
  };
}

/* ---------- Requests ---------- */

async function readBody(request: Request): Promise<{ form: URLSearchParams } | { json: Record<string, unknown> } | { error: Response }> {
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY) return { error: oauthError(413, 'invalid_request', `request body larger than ${MAX_BODY} bytes`) };
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: oauthError(413, 'invalid_request', `request body larger than ${MAX_BODY} bytes`) };
  const type = request.headers.get('content-type') ?? '';
  if (/^application\/json\b/i.test(type)) {
    try {
      const value = JSON.parse(text || '{}') as unknown;
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('not an object');
      return { json: value as Record<string, unknown> };
    } catch {
      return { error: oauthError(400, 'invalid_request', 'the body is not a JSON object') };
    }
  }
  if (/^application\/x-www-form-urlencoded\b/i.test(type)) return { form: new URLSearchParams(text) };
  return { error: oauthError(415, 'invalid_request', 'send application/x-www-form-urlencoded (token endpoint) or application/json (registration)') };
}

/** RFC 8252: a redirect URI is https, http to a loopback address, or a private-use scheme such as com.example.app:/cb. */
export function acceptableRedirect(uri: string): boolean {
  if (uri.length > 2000) return false;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && !['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:'].includes(url.protocol);
}

interface Client {
  cid: string;
  name: string;
  redirect_uris: string[];
}

async function client(clientId: string | null, keys: Keys, origin: string): Promise<Client | null> {
  if (!clientId) return null;
  const p = await verify(clientId, keys.verifying, TYP.client, now());
  if (!p || p.iss !== origin || typeof p.cid !== 'string' || !Array.isArray(p.redirect_uris)) return null;
  return { cid: p.cid, name: typeof p.name === 'string' ? p.name : 'unnamed agent', redirect_uris: p.redirect_uris as string[] };
}

async function tokenResponse(keys: Keys, origin: string, subject: { sub: string; client: string; name: string; resource: string }, withRefresh: boolean, extra: Record<string, unknown> = {}): Promise<Response> {
  const t = now();
  const access = await sign({ iss: origin, sub: subject.sub, aud: subject.resource, client_id: subject.client, name: subject.name, scope: READ_SCOPE, iat: t, exp: t + LIFETIMES.accessToken, jti: randomId('at') }, keys.signing, TYP.access);
  const refresh = withRefresh
    ? await sign({ iss: origin, sub: subject.sub, aud: `${origin}${OAUTH_TOKEN_PATH}`, client_id: subject.client, name: subject.name, resource: subject.resource, scope: READ_SCOPE, iat: t, exp: t + LIFETIMES.refreshToken, jti: randomId('rt') }, keys.signing, TYP.refresh)
    : undefined;
  return json(200, { access_token: access, token_type: 'Bearer', expires_in: LIFETIMES.accessToken, scope: READ_SCOPE, ...(refresh ? { refresh_token: refresh } : {}), ...extra }, NO_STORE);
}

/** The resource a token is for: the MCP endpoint by default, or the site; anything else is refused. */
function resourceFor(requested: string | null | undefined, origin: string): string | null {
  if (!requested) return `${origin}${MCP_PATH}`;
  const allowed = [`${origin}${MCP_PATH}`, `${origin}/`, origin];
  return allowed.includes(requested) ? (requested === origin ? `${origin}/` : requested) : null;
}

async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return base64url(await sha256(verifier)) === challenge;
}

/* ---------- Endpoints ---------- */

type Handler = (request: Request, origin: string, keys: Keys, env: OAuthEnv) => Promise<Response>;

const handlers: Record<string, Handler> = {
  async [JWKS_PATH](_request, _origin, keys) {
    return json(200, { keys: keys.verifying.map((k) => k.publicJwk) }, { 'Cache-Control': 'public, max-age=3600' });
  },

  async [OAUTH_REGISTER_PATH](request, origin, keys) {
    if (request.method !== 'POST') return oauthError(405, 'invalid_request', 'register with POST', { Allow: 'POST' });
    const body = await readBody(request);
    if ('error' in body) return body.error;
    if (!('json' in body)) return oauthError(400, 'invalid_client_metadata', 'send the client metadata as application/json (RFC 7591)');
    const meta = body.json;
    const uris = meta.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === 'string' && acceptableRedirect(u))) {
      return oauthError(400, 'invalid_redirect_uri', 'redirect_uris must list one to ten URIs: https, http to localhost or a loopback address, or a private-use scheme; no fragments');
    }
    const grants = (meta.grant_types as unknown[] | undefined) ?? ['authorization_code'];
    if (!Array.isArray(grants) || grants.some((g) => !['authorization_code', 'refresh_token'].includes(g as string))) {
      return oauthError(400, 'invalid_client_metadata', 'grant_types may be authorization_code and refresh_token');
    }
    const name = typeof meta.client_name === 'string' && meta.client_name.trim() ? meta.client_name.trim().slice(0, 200) : 'unnamed agent';
    const cid = randomId('client');
    const issued = now();
    const clientId = await sign({ iss: origin, cid, name, redirect_uris: uris, iat: issued }, keys.signing, TYP.client);
    return json(
      201,
      {
        client_id: clientId,
        client_id_issued_at: issued,
        client_name: name,
        redirect_uris: uris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
        scope: READ_SCOPE,
      },
      NO_STORE,
    );
  },

  async [OAUTH_AUTHORIZE_PATH](request, origin, keys) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return oauthError(405, 'invalid_request', 'authorize with GET', { Allow: 'GET' });
    const q = new URL(request.url).searchParams;
    const c = await client(q.get('client_id'), keys, origin);
    // Errors about the client or its redirect URI are shown, never redirected (RFC 6749 4.1.2.1).
    if (!c) return oauthError(400, 'invalid_client', 'unknown client_id: register at the registration endpoint first');
    const redirect = q.get('redirect_uri') ?? (c.redirect_uris.length === 1 ? c.redirect_uris[0] : null);
    if (!redirect || !c.redirect_uris.includes(redirect)) return oauthError(400, 'invalid_request', 'redirect_uri is missing or was not registered for this client');
    const back = (params: Record<string, string>) => {
      const url = new URL(redirect);
      for (const [k, v] of Object.entries({ ...params, ...(q.get('state') !== null ? { state: q.get('state')! } : {}), iss: origin })) url.searchParams.set(k, v);
      return new Response(null, { status: 302, headers: { Location: url.toString(), ...NO_STORE } });
    };
    if (q.get('response_type') !== 'code') return back({ error: 'unsupported_response_type', error_description: 'response_type must be code' });
    const challenge = q.get('code_challenge');
    if (!challenge || q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
      return back({ error: 'invalid_request', error_description: 'PKCE is required: code_challenge with code_challenge_method S256' });
    }
    const scope = q.get('scope');
    if (scope && scope.split(' ').some((s) => s && s !== READ_SCOPE)) return back({ error: 'invalid_scope', error_description: `the only scope is ${READ_SCOPE}` });
    const resource = resourceFor(q.get('resource'), origin);
    if (!resource) return back({ error: 'invalid_target', error_description: `resource must be ${origin}${MCP_PATH}` });
    const t = now();
    const code = await sign({ iss: origin, cid: c.cid, name: c.name, redirect_uri: redirect, code_challenge: challenge, resource, iat: t, exp: t + LIFETIMES.code, jti: randomId('code') }, keys.signing, TYP.code);
    // Approved at once: there are no accounts and the token unlocks nothing anonymous callers lack.
    return back({ code });
  },

  async [OAUTH_TOKEN_PATH](request, origin, keys, env) {
    if (request.method !== 'POST') return oauthError(405, 'invalid_request', 'request tokens with POST', { Allow: 'POST' });
    const body = await readBody(request);
    if ('error' in body) return body.error;
    if (!('form' in body)) return oauthError(400, 'invalid_request', 'send the token request as application/x-www-form-urlencoded');
    const f = body.form;
    const grant = f.get('grant_type');
    const t = now();

    if (grant === 'authorization_code') {
      const c = await client(f.get('client_id'), keys, origin);
      if (!c) return oauthError(401, 'invalid_client', 'unknown client_id');
      const code = await verify(f.get('code') ?? '', keys.verifying, TYP.code, t);
      if (!code || code.iss !== origin || code.cid !== c.cid) return oauthError(400, 'invalid_grant', 'the code is invalid, expired, or for another client');
      if (f.get('redirect_uri') !== code.redirect_uri) return oauthError(400, 'invalid_grant', 'redirect_uri does not match the authorization request');
      if (!(await pkceMatches(f.get('code_verifier') ?? '', code.code_challenge as string))) return oauthError(400, 'invalid_grant', 'code_verifier does not match the code_challenge');
      if (env.OAUTH_KV) {
        const key = `code:${code.jti as string}`;
        if (await env.OAUTH_KV.get(key)) return oauthError(400, 'invalid_grant', 'the code was already used');
        await env.OAUTH_KV.put(key, '1', { expirationTtl: Math.max(60, LIFETIMES.code * 2) });
      }
      return tokenResponse(keys, origin, { sub: c.cid, client: c.cid, name: c.name, resource: code.resource as string }, true);
    }

    if (grant === 'refresh_token') {
      const refresh = await verify(f.get('refresh_token') ?? '', keys.verifying, TYP.refresh, t);
      if (!refresh || refresh.iss !== origin) return oauthError(400, 'invalid_grant', 'the refresh token is invalid or expired');
      const clientId = f.get('client_id');
      if (clientId) {
        const c = await client(clientId, keys, origin);
        if (!c || c.cid !== refresh.client_id) return oauthError(401, 'invalid_client', 'the refresh token belongs to another client');
      }
      return tokenResponse(keys, origin, { sub: refresh.sub as string, client: refresh.client_id as string, name: refresh.name as string, resource: refresh.resource as string }, true);
    }

    if (grant === JWT_BEARER) {
      const assertion = await verify(f.get('assertion') ?? '', keys.verifying, TYP.identity, t);
      if (!assertion || assertion.iss !== origin) return oauthError(400, 'invalid_grant', 'the identity assertion is invalid or expired: register again at the identity endpoint');
      const resource = resourceFor(f.get('resource'), origin);
      if (!resource) return oauthError(400, 'invalid_target', `resource must be ${origin}${MCP_PATH}`);
      return tokenResponse(keys, origin, { sub: assertion.sub as string, client: assertion.sub as string, name: 'anonymous agent', resource }, false);
    }

    return oauthError(400, 'unsupported_grant_type', `grant_type must be one of ${GRANT_TYPES.join(', ')}`);
  },

  async [AGENT_IDENTITY_PATH](request, origin, keys) {
    if (request.method !== 'POST') return oauthError(405, 'invalid_request', 'register with POST', { Allow: 'POST' });
    const body = await readBody(request);
    if ('error' in body) return body.error;
    const type = 'json' in body ? body.json.type : body.form.get('type');
    if (type === 'service_auth') return oauthError(400, 'service_auth_not_enabled', 'this service has no user accounts; register with {"type":"anonymous"}');
    if (type === 'identity_assertion') return oauthError(400, 'issuer_not_enabled', 'this service has no user accounts; register with {"type":"anonymous"}');
    if (type !== 'anonymous') return oauthError(400, 'invalid_request', 'send {"type":"anonymous"}');
    const t = now();
    const registration = randomId('reg');
    const assertion = await sign({ iss: origin, sub: registration, aud: `${origin}${OAUTH_TOKEN_PATH}`, scope: READ_SCOPE, iat: t, exp: t + LIFETIMES.identityAssertion, jti: randomId('ia') }, keys.signing, TYP.identity);
    return json(
      200,
      {
        registration_id: registration,
        registration_type: 'anonymous',
        identity_assertion: assertion,
        assertion_expires: new Date((t + LIFETIMES.identityAssertion) * 1000).toISOString(),
        pre_claim_scopes: [READ_SCOPE],
        post_claim_scopes: [READ_SCOPE],
        token_endpoint: `${origin}${OAUTH_TOKEN_PATH}`,
        grant_type: JWT_BEARER,
      },
      NO_STORE,
    );
  },

  async [AGENT_CLAIM_PATH](request) {
    if (request.method !== 'POST') return oauthError(405, 'invalid_request', 'claim with POST', { Allow: 'POST' });
    return oauthError(400, 'claim_not_supported', 'this service has no user accounts, so there is nothing to claim: an anonymous registration already holds every scope (archive:read)');
  },

  async [OAUTH_METADATA_PATH](_request, origin) {
    return json(200, authorizationServerMetadata(origin), { 'Cache-Control': 'public, max-age=3600' });
  },

  async [PROTECTED_RESOURCE_PATH](_request, origin) {
    return json(200, protectedResourceMetadata(origin, `${origin}/`), { 'Cache-Control': 'public, max-age=3600' });
  },

  async [MCP_PROTECTED_RESOURCE_PATH](_request, origin) {
    return json(200, protectedResourceMetadata(origin, `${origin}${MCP_PATH}`), { 'Cache-Control': 'public, max-age=3600' });
  },
};

const PREFLIGHT = { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };

/** The provider's endpoints, for the Worker (src/lib/hosting/worker.ts). */
export function createOAuthEndpoints(onError: (error: unknown, where: string) => void = () => {}): Record<string, Endpoint> {
  return Object.fromEntries(
    Object.entries(handlers).map(([path, handler]) => [
      path,
      async (request: Request, _assets: Assets, env: Readonly<Record<string, unknown>>) => {
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: PREFLIGHT });
        const loading = keysFrom(env as OAuthEnv);
        if (!loading) return oauthError(503, 'temporarily_unavailable', 'OAuth is not configured on this deployment. Every interface works without a token.', { 'Retry-After': '3600' });
        try {
          return await handler(request, new URL(request.url).origin, await loading, env as OAuthEnv);
        } catch (error) {
          onError(error, `oauth ${path}`);
          return oauthError(500, 'server_error', 'the authorization server failed; try again');
        }
      },
    ]),
  );
}

/** Who is calling a protected interface. */
export type Caller = { kind: 'anonymous' } | { kind: 'agent'; id: string; name: string } | { kind: 'invalid'; response: Response };

/**
 * The caller of /mcp or /a2a from its Authorization header. No header: anonymous, which is always allowed. A bearer
 * token that is not a valid access token for this origin and resource: 401 with the RFC 9728 pointer, so the client
 * can fetch a new one. While OAuth is not configured no token can be valid, and the header is ignored.
 */
export async function authenticate(request: Request, env: Readonly<Record<string, unknown>>, resourcePath: string = MCP_PATH): Promise<Caller> {
  const header = request.headers.get('authorization');
  if (!header) return { kind: 'anonymous' };
  const loading = keysFrom(env as OAuthEnv);
  if (!loading) return { kind: 'anonymous' };
  const origin = new URL(request.url).origin;
  // The MCP endpoint has metadata of its own; any other resource is described by the site's.
  const metadata = resourcePath === MCP_PATH ? `${origin}${MCP_PROTECTED_RESOURCE_PATH}` : `${origin}${PROTECTED_RESOURCE_PATH}`;
  const unauthorized = (description: string) => ({
    kind: 'invalid' as const,
    response: oauthError(401, 'invalid_token', description, { 'WWW-Authenticate': `Bearer error="invalid_token", error_description="${description}", resource_metadata="${metadata}"` }),
  });
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  if (!m) return unauthorized('the Authorization header must be "Bearer <token>"');
  const keys = await loading;
  const p = await verify(m[1], keys.verifying, TYP.access, now());
  if (!p || p.iss !== origin) return unauthorized('the access token is invalid or expired');
  // A token for the MCP endpoint or the site serves every agent interface: they share one limit and one scope.
  const audiences = [`${origin}${resourcePath}`, `${origin}${MCP_PATH}`, `${origin}/`];
  if (!audiences.includes(p.aud as string)) return unauthorized('the access token is for another resource');
  return { kind: 'agent', id: p.client_id as string, name: typeof p.name === 'string' ? p.name : 'agent' };
}
