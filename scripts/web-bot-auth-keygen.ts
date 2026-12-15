/**
 * Manages the Web Bot Auth keys of the site's outbound bot (docs/web-bot-auth.md). The owner runs it; nothing in the
 * build or CI does.
 *
 *   npx tsx scripts/web-bot-auth-keygen.ts new [--out <file>] [--days <n>]
 *       Generates an Ed25519 key pair. The PRIVATE key is written to <file> (default
 *       ~/.config/thebharatrepo/web-bot-auth-<kid>.jwk, mode 0600, never inside the repository); the PUBLIC key is
 *       added to src/lib/webbotauth/public-keys.json, valid from now for <n> days (default 365). Prints the commands
 *       that store the private key as a GitHub Actions secret and a Cloudflare Worker secret.
 *   npx tsx scripts/web-bot-auth-keygen.ts retire <kid> [--days <n>]
 *       Rotation: keeps the old key published for <n> more days (default 7) so verifiers that cached the directory
 *       still accept its last signatures, then the build drops it.
 *   npx tsx scripts/web-bot-auth-keygen.ts prune
 *       Removes expired keys from public-keys.json (the build already leaves them out of the directory).
 *
 * The private key is never printed or logged.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../src/lib/content/load';
import { generateEd25519Jwk, parseEd25519Jwk, type Ed25519Jwk } from '../src/lib/webbotauth/signatures';

const KEYS_FILE = path.join(ROOT, 'src', 'lib', 'webbotauth', 'public-keys.json');
const DAY = 24 * 60 * 60;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}

function days(args: string[], fallback: number): number {
  const value = flag(args, '--days');
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 3650) throw new Error('--days must be a whole number from 1 to 3650');
  return n;
}

function readKeys(): Ed25519Jwk[] {
  const list = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')) as { keys: Ed25519Jwk[] };
  for (const k of list.keys) {
    if ('d' in k) throw new Error(`${path.relative(ROOT, KEYS_FILE)} holds a private key; remove it and treat that key as compromised`);
    parseEd25519Jwk(k);
  }
  return list.keys;
}

function writeKeys(keys: Ed25519Jwk[]): void {
  fs.writeFileSync(KEYS_FILE, `${JSON.stringify({ keys }, null, 2)}\n`);
}

const now = () => Math.floor(Date.now() / 1000);

async function create(args: string[]) {
  const validity = days(args, 365);
  const { privateJwk, publicJwk } = await generateEd25519Jwk();
  const out = path.resolve(flag(args, '--out') ?? path.join(os.homedir(), '.config', 'thebharatrepo', `web-bot-auth-${publicJwk.kid}.jwk`));
  const inside = path.relative(ROOT, out);
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) throw new Error(`refusing to write a private key inside the repository (${inside}); choose a path outside it`);
  if (fs.existsSync(out)) throw new Error(`${out} exists; refusing to overwrite a key`);
  const nbf = now();
  const exp = nbf + validity * DAY;
  fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
  fs.writeFileSync(out, `${JSON.stringify({ ...privateJwk, nbf, exp })}\n`, { mode: 0o600, flag: 'wx' });
  writeKeys([...readKeys(), { ...publicJwk, nbf, exp }]);
  console.log(`web-bot-auth: new key ${publicJwk.kid}, valid until ${new Date(exp * 1000).toISOString().slice(0, 10)}`);
  console.log(`  private key: ${out} (mode 0600; keep it out of the repository and back it up in a password manager)`);
  console.log(`  public key:  added to ${path.relative(ROOT, KEYS_FILE)}; commit it and deploy, so the directory publishes it before the bot signs with it`);
  console.log('');
  console.log('Then store the private key where the bot and the Worker run:');
  console.log(`  gh secret set WEB_BOT_AUTH_PRIVATE_KEY < '${out}'`);
  console.log(`  npx wrangler secret put WEB_BOT_AUTH_PRIVATE_KEY < '${out}'`);
  console.log(`  export WEB_BOT_AUTH_PRIVATE_KEY="$(cat '${out}')"   # for a local npm run content:verify-sources`);
  console.log('During a rotation the Worker secret holds both private keys as {"keys": [old, new]} (docs/web-bot-auth.md).');
}

function retire(args: string[]) {
  const kid = args[0];
  if (!kid || kid.startsWith('--')) throw new Error('retire needs the kid of the key to retire');
  const keys = readKeys();
  const key = keys.find((k) => k.kid === kid);
  if (!key) throw new Error(`no published key ${kid}; published: ${keys.map((k) => k.kid).join(', ') || 'none'}`);
  const exp = now() + days(args.slice(1), 7) * DAY;
  key.exp = Math.min(key.exp ?? exp, exp);
  writeKeys(keys);
  console.log(`web-bot-auth: key ${kid} stays published until ${new Date(key.exp * 1000).toISOString()}; commit and deploy. Stop signing with it now.`);
}

function prune() {
  const keys = readKeys();
  const kept = keys.filter((k) => k.exp === undefined || k.exp > now());
  writeKeys(kept);
  console.log(`web-bot-auth: removed ${keys.length - kept.length} expired key(s); ${kept.length} left`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'new') return create(args);
  if (command === 'retire') return retire(args);
  if (command === 'prune') return prune();
  throw new Error('usage: web-bot-auth-keygen.ts new [--out <file>] [--days <n>] | retire <kid> [--days <n>] | prune');
}

main().catch((error: Error) => {
  console.log(`error: web-bot-auth-keygen: ${error.message}`);
  process.exitCode = 1;
});
