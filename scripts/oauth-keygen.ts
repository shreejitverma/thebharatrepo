/**
 * Generates the OAuth provider's signing key (src/lib/oauth/provider.ts): an Ed25519 private JWK, printed to standard
 * output so it goes straight into the Worker secret and never touches the disk or the repository:
 *
 *   npx tsx scripts/oauth-keygen.ts | npx wrangler secret put OAUTH_SIGNING_KEY
 *
 * Rotation (docs/deploy/cloudflare.md, "Secrets and owner steps"): before replacing the secret, copy the current key's public part into
 * OAUTH_PREVIOUS_KEYS (a JSON array of public JWKs) so tokens it signed stay valid until they expire (30 days for
 * refresh tokens and identity assertions), then remove it. `--public` prints the public JWK of a private one read from
 * standard input, for that step:
 *
 *   npx tsx scripts/oauth-keygen.ts --public < private.jwk
 */

import { generatePrivateJwk, importSigningKey } from '../src/lib/oauth/jwt';

async function main() {
  if (process.argv.includes('--public')) {
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    const { publicJwk } = await importSigningKey(input.trim());
    process.stdout.write(`${JSON.stringify(publicJwk)}\n`);
    return;
  }
  const jwk = await generatePrivateJwk();
  process.stdout.write(`${JSON.stringify(jwk)}\n`);
  process.stderr.write(`oauth-keygen: new Ed25519 signing key, kid ${jwk.kid}. Pipe this output into \`npx wrangler secret put OAUTH_SIGNING_KEY\`; do not save it in the repository.\n`);
}

main().catch((error: Error) => {
  process.stderr.write(`error: oauth-keygen: ${error.message}\n`);
  process.exitCode = 1;
});
