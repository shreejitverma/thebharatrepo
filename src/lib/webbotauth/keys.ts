/**
 * The bot's published public keys (./public-keys.json, written by scripts/web-bot-auth-keygen.ts and committed), and
 * the bot fetch configured from the environment. Private keys live only in secrets: WEB_BOT_AUTH_PRIVATE_KEY on the
 * machine or CI job that runs the bot, and the same name as a Worker secret for signing the directory response.
 * docs/web-bot-auth.md is the owner's runbook.
 */

import { directoryJson, type KeyList } from './directory';
import { createBotFetch, type BotFetch } from './fetch';
import type { Ed25519Jwk } from './signatures';
import list from './public-keys.json';

export const PUBLIC_KEYS: KeyList = { keys: list.keys as Ed25519Jwk[] };

/** The directory file's text, or null when no key is valid at `now` (seconds). */
export function publishedDirectory(now?: number): Promise<string | null> {
  return directoryJson(PUBLIC_KEYS, now);
}

/** Thumbprints of the keys in the directory now. */
export async function publishedKeyids(now?: number): Promise<string[]> {
  const json = await publishedDirectory(now);
  return json ? (JSON.parse(json) as KeyList).keys.map((k) => k.kid!) : [];
}

/**
 * The bot fetch from the environment: signed with WEB_BOT_AUTH_PRIVATE_KEY when it is set (the key must be one the
 * directory publishes), unsigned otherwise. WEB_BOT_AUTH_SIGNATURE_AGENT_FORM=string sends the earlier Signature-Agent
 * form Cloudflare's verifier documents. Logs one line saying which, never the key.
 */
export async function botFetchFromEnv(env: Readonly<Record<string, string | undefined>>, log: (line: string) => void): Promise<BotFetch> {
  const privateKey = env.WEB_BOT_AUTH_PRIVATE_KEY?.trim() || undefined;
  const formValue = env.WEB_BOT_AUTH_SIGNATURE_AGENT_FORM;
  if (formValue !== undefined && formValue !== 'dictionary' && formValue !== 'string') throw new Error('WEB_BOT_AUTH_SIGNATURE_AGENT_FORM must be "dictionary" or "string"');
  const botFetch = await createBotFetch({ privateKey, form: formValue, publishedKeyids: privateKey ? await publishedKeyids() : undefined });
  log(botFetch.keyid ? `web bot auth: signing requests with key ${botFetch.keyid}` : 'web bot auth: WEB_BOT_AUTH_PRIVATE_KEY is not set; requests go out unsigned');
  return botFetch;
}
