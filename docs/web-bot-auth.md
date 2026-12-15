# Web Bot Auth for the source verifier

The Bharat Repo runs one bot: the source verifier, `scripts/content-verify-sources.ts` (`npm run content:verify-sources`, `npm run content:check`).
It fetches Crossref, Open Library, Google Books, Wikidata, Wikimedia Commons, archive.org and the pages that sources cite, to check every identifier before it is published.
This document is what the bot sends, how sites can verify it, and the owner's steps for its keys.

## What the bot sends

Every request carries a User-Agent that names the bot and links here:

```
User-Agent: TheBharatRepoSourceVerifier/1.1 (+https://github.com/shreejitverma/thebharatrepo/blob/main/docs/web-bot-auth.md; checks the identifiers cited by https://www.thebharatrepo.com)
```

When `WEB_BOT_AUTH_PRIVATE_KEY` is set, every request is also signed with Web Bot Auth: HTTP Message Signatures (RFC 9421) as profiled by the IETF webbotauth working group, `draft-ietf-webbotauth-httpsig-protocol-01`.
A signed request carries three more headers:

```
Signature-Agent: sig1="https://www.thebharatrepo.com/.well-known/http-message-signatures-directory"
Signature-Input: sig1=("@authority" "@method" "@path" "signature-agent";key="sig1");created=1796573546;keyid="<thumbprint>";alg="ed25519";expires=1796573606;nonce="<64 random bytes, base64>";tag="web-bot-auth"
Signature: sig1=:<Ed25519 signature, base64>:
```

- The key is Ed25519. `keyid` is its JWK SHA-256 thumbprint (RFC 7638, RFC 8037 appendix A.3), which is also its `kid` in the directory.
- The signature covers `@authority` and the `Signature-Agent` member, as the draft requires, and also `@method` and `@path`, which the draft recommends: a captured signature cannot be replayed against another path.
- It is valid for 60 seconds (`expires`), as Cloudflare suggests; each request has a fresh `nonce`.
- Redirects are followed by the bot, not by `fetch`, so every hop is signed for its own address.
- Without the key the requests go out unsigned, and the bot says so once in its log. `--offline` (the build gate) makes no requests and needs no key.

`Signature-Agent` is a Structured Fields Dictionary keyed by the signature label, as the working group draft requires of signers.
Cloudflare's verifier documentation (<https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>, read 2026-12-06) still describes the earlier bare-string form and says it rejects the dictionary.
If a Cloudflare-fronted registry rejects the bot's signatures, set `WEB_BOT_AUTH_SIGNATURE_AGENT_FORM=string`, which sends `Signature-Agent: "https://..."` and covers the whole header.

The code is `src/lib/webbotauth/`: `signatures.ts` (signing, the signature base, verification), `fetch.ts` (the bot's fetch), `directory.ts` (the key directory), `keys.ts` (the committed public keys and the environment).
It uses only WebCrypto, so the same code runs in Node and in the Cloudflare Worker.
The unit tests reproduce the draft's Ed25519 test vectors (appendix E.2) byte for byte, including the signed directory response.

## The key directory

`/.well-known/http-message-signatures-directory` is a JWK Set of the bot's public keys, served as `application/http-message-signatures-directory+json` with open CORS:

```json
{"keys":[{"kty":"OKP","crv":"Ed25519","kid":"<thumbprint>","x":"<public key, base64url>","use":"sig","nbf":1796573529,"exp":1828109529}]}
```

- The public keys are committed in `src/lib/webbotauth/public-keys.json`. The private keys never are.
  That file sits beside the code rather than under `content/` because it is deployment configuration, reviewed like code, not archive content with its own validators and translation tooling.
- `scripts/build-agent-files.ts` writes the directory from that file on every build, leaving out keys whose `exp` has passed, and writes nothing while no key is valid. Both hosts serve it as a static file; its headers come from `discoveryHeaders()` in `src/lib/agents/negotiation.ts` (and so from the generated `_headers` on Cloudflare).
- The draft recommends, and Cloudflare's bot verification requires, that a directory response carry one signature per key proving possession, covering `"@authority";req` and `content-digest` with tag `http-message-signatures-directory`.
  A static file cannot: the signature depends on the host the request names.
  `signedDirectoryResponse()` in `src/lib/webbotauth/directory.ts` builds the signed response, and the Cloudflare Worker serves it when the Worker secret `WEB_BOT_AUTH_PRIVATE_KEY` is set. It sends `Cache-Control: no-transform` so that Cloudflare does not compress the body under its `Content-Digest`.
  On Vercel the directory is served unsigned.

## Owner steps

### 1. Generate a key

```sh
npx tsx scripts/web-bot-auth-keygen.ts new
```

This writes the private key to `~/.config/thebharatrepo/web-bot-auth-<kid>.jwk` (mode 0600; `--out <file>` to choose another place, never inside the repository, which the script refuses) and adds the public key to `src/lib/webbotauth/public-keys.json`, valid for 365 days (`--days <n>`).
Back the private key up in a password manager. Nothing else holds a copy.

### 2. Publish the public key

Commit `src/lib/webbotauth/public-keys.json` and ship it.
Once deployed, `https://www.thebharatrepo.com/.well-known/http-message-signatures-directory` serves the key.
The bot refuses to sign with a key the committed list does not publish, since nobody could verify it.

### 3. Store the private key

```sh
gh secret set WEB_BOT_AUTH_PRIVATE_KEY < ~/.config/thebharatrepo/web-bot-auth-<kid>.jwk       # for a CI job that runs the verifier
npx wrangler secret put WEB_BOT_AUTH_PRIVATE_KEY < ~/.config/thebharatrepo/web-bot-auth-<kid>.jwk   # the Worker signs the directory response
export WEB_BOT_AUTH_PRIVATE_KEY="$(cat ~/.config/thebharatrepo/web-bot-auth-<kid>.jwk)"   # a local npm run content:verify-sources
```

The Wrangler secret needs the Worker to exist (docs/deploy/cloudflare.md, one-time setup).

### 4. Register the bot with Cloudflare (optional)

Sites behind Cloudflare can then recognise the bot as verified.
In the Cloudflare dashboard: Manage Account, Configurations, Bot Submission Form; Verification Method "Request Signature"; Validation Instructions: the directory URL above; and the User-Agent above.
Cloudflare fetches the directory and checks its response signature, so this needs the Worker secret from step 3 and the site served by the Worker.

## Rotation

Rotate once a year, before the key's `exp`, and at once if the private key may have leaked.

1. `npx tsx scripts/web-bot-auth-keygen.ts new`: the directory now publishes both keys.
2. Commit and deploy, so verifiers can see the new key before it is used.
3. Set the Worker secret to both private keys, so the directory response is signed by each key it publishes:
   `{"keys": [<old private JWK>, <new private JWK>]}` (one JSON line). Set the bot's secret to the new key alone.
4. `npx tsx scripts/web-bot-auth-keygen.ts retire <old kid>`: keeps the old key published for 7 more days (`--days <n>`), so verifiers that cached the directory still accept its last signatures. Commit and deploy.
5. After that, `npx tsx scripts/web-bot-auth-keygen.ts prune` removes it from the file (the build already leaves it out), and the Worker secret goes back to the new key alone.

## Revocation

The draft defines no revocation: removing a key from the directory stops verifiers from accepting it once their cached copy expires.
If a private key leaks: remove it from `public-keys.json` (or `retire <kid> --days 1`), deploy, generate a new key, and replace both secrets.
Delete the leaked key file everywhere it was stored.

## Risks and open questions

- The working group draft and Cloudflare's verifier documentation disagree on the form of `Signature-Agent` (above). The draft is the default; the switch exists for Cloudflare.
- The draft says a verifier fetches the `Signature-Agent` URL itself, so the value is the directory's full well-known URL. A verifier that instead appends the well-known path to an origin would not find the keys from this value; none was observed, but none was tested either.
- No registry the bot fetches verifies Web Bot Auth today, as far as is known; signing makes the bot identifiable to those that start to.
- The keys file is read at build time, so a key expiring drops out of the directory at the next build, not at its `exp`. Deploys happen on every push to `main`.
