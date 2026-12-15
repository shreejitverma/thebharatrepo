/**
 * fetch() for the site's outbound bot (scripts/content-verify-sources.ts): every request names the bot in its
 * User-Agent and, when a signing key is configured, carries Web Bot Auth signature headers (./signatures.ts).
 *
 * Redirects are followed here, not by fetch: a signature covers the authority and path it was made for, so each hop
 * is signed afresh for its own address instead of replaying the first hop's headers to another host.
 */

import { REPO_URL, SITE_URL } from '../content/site-url';
import { DIRECTORY_PATH, signRequest, signerFromJwk, type SignOptions, type Signer } from './signatures';

/** Where receiving sites can read what the bot is and how to reach its operator. */
export const BOT_INFO_URL = `${REPO_URL}/blob/main/docs/web-bot-auth.md`;
export const USER_AGENT = `TheBharatRepoSourceVerifier/1.1 (+${BOT_INFO_URL}; checks the identifiers cited by ${SITE_URL})`;
/** The Signature-Agent value: the well-known key directory, which names the site's domain (draft section 4.5). */
export const SIGNATURE_AGENT = `${SITE_URL}${DIRECTORY_PATH}`;

const MAX_REDIRECTS = 10;

export interface BotFetchOptions {
  /** The private JWK (WEB_BOT_AUTH_PRIVATE_KEY), or undefined to send unsigned requests. */
  privateKey?: string;
  /** Signature-Agent form: "dictionary" (draft, default) or "string" (Cloudflare's documented form). */
  form?: SignOptions['form'];
  /** Thumbprints of the published keys; signing with any other key is refused, since nobody could verify it. */
  publishedKeyids?: readonly string[];
  fetch?: typeof fetch;
}

export interface BotFetch {
  (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }): Promise<Response>;
  /** The keyid requests are signed with, or null when they go out unsigned. */
  readonly keyid: string | null;
}

export async function createBotFetch(options: BotFetchOptions = {}): Promise<BotFetch> {
  const doFetch = options.fetch ?? fetch;
  let signer: Signer | null = null;
  if (options.privateKey) {
    signer = await signerFromJwk(options.privateKey);
    if (options.publishedKeyids && !options.publishedKeyids.includes(signer.keyid)) {
      throw new Error(`the signing key ${signer.keyid} is not in the published key directory (src/lib/webbotauth/public-keys.json); add its public half first (docs/web-bot-auth.md)`);
    }
  }
  const botFetch = async (url: string, init: { headers?: Record<string, string>; signal?: AbortSignal } = {}) => {
    let target = new URL(url);
    for (let hop = 0; ; hop++) {
      const headers: Record<string, string> = { ...init.headers, 'User-Agent': USER_AGENT };
      if (signer) Object.assign(headers, await signRequest('GET', target, { signer, signatureAgent: SIGNATURE_AGENT, form: options.form }));
      const response = await doFetch(target, { method: 'GET', headers, redirect: 'manual', signal: init.signal });
      const location = response.headers.get('location');
      if (response.status < 300 || response.status > 399 || !location) return response;
      if (hop >= MAX_REDIRECTS) throw new Error(`more than ${MAX_REDIRECTS} redirects from ${url}`);
      await response.body?.cancel();
      const next = new URL(location, target);
      if (next.protocol !== 'https:' && next.protocol !== 'http:') throw new Error(`redirect to ${next.protocol} from ${target.href}`);
      target = next;
    }
  };
  return Object.assign(botFetch, { keyid: signer?.keyid ?? null });
}
