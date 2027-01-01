/**
 * Uploads the Cloudflare build with Wrangler, after checking that it is one that may be deployed. The only way a
 * build reaches Cloudflare: CI runs it (.github/workflows/ci.yml), and so does a manual deploy (docs/deploy/cloudflare.md).
 *
 *   npm run deploy:cloudflare -- production           wrangler deploy: the new version takes the Worker's traffic
 *   npm run deploy:cloudflare -- preview <alias>      wrangler versions upload: a version with its own preview
 *                                                     address (<alias>-thebharatrepo.<subdomain>.workers.dev) that
 *                                                     takes no traffic
 *   npm run deploy:cloudflare -- check                the checks and a Wrangler dry run; nothing is uploaded and no
 *                                                     credentials are needed
 *
 * The checks, which are the Cloudflare half of the deploy guards (the Vercel half is in next.config.ts):
 *   - build/cloudflare/build.json says the build was made with DEPLOY_TARGET=cloudflare (`npm run build:cloudflare`),
 *     so never with the e2e fixture content or the debates preview;
 *   - it was made from the commit that is checked out;
 *   - out/ still holds exactly the files that build counted;
 *   - with `staticPages` on (src/lib/hosting/switches.ts), the live zone already rewrites a request for Markdown.
 *
 * Credentials come from the environment, never from a file: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { BUILD_DIR, OUT_DIR, STAMP_FILE, WRANGLER_FILE, headCommit, walkAssets, type BuildStamp } from './build-cloudflare';

const USAGE = 'usage: tsx scripts/cloudflare-deploy.ts production | preview <alias> | check';
/** A preview alias becomes a DNS label in front of the Worker's name. */
const ALIAS = /^[a-z](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

function fail(message: string): never {
  throw new Error(message);
}

/** Why a build must not be deployed, or null when it may: the stamp it left, the commit checked out, and the files now in out/. */
export function refusal(stamp: BuildStamp | null, head: string | null, files: number): string | null {
  if (!stamp) return 'there is no Cloudflare build to deploy: run `npm run build:cloudflare` first';
  if (!stamp.deployable) return `this build must not be deployed: ${stamp.reason ?? 'no reason recorded'}. Run \`npm run build:cloudflare\`.`;
  if (stamp.commit && head && stamp.commit !== head) return `the build was made from ${stamp.commit.slice(0, 12)} and the checkout is at ${head.slice(0, 12)}: run \`npm run build:cloudflare\` again`;
  if (files !== stamp.files) return `out/ holds ${files} files and the build counted ${stamp.files}: it changed after the build, so run \`npm run build:cloudflare\` again`;
  return null;
}

/** The build stamp, after every check that the output it describes may be deployed. */
function deployableBuild(): BuildStamp {
  const stamp = fs.existsSync(STAMP_FILE) ? (JSON.parse(fs.readFileSync(STAMP_FILE, 'utf8')) as BuildStamp) : null;
  let files = 0;
  if (stamp && fs.existsSync(OUT_DIR)) {
    walkAssets(() => {
      files += 1;
    });
  }
  const reason = refusal(stamp, headCommit(), files);
  if (reason || !stamp) fail(reason ?? 'no build');
  for (const file of [path.join(BUILD_DIR, 'routes.json'), WRANGLER_FILE]) if (!fs.existsSync(file)) fail(`${path.relative(ROOT, file)} is missing: run \`npm run build:cloudflare\` again`);
  return stamp;
}

/**
 * Why pages must not become static assets yet, or null when they may: the zone's rules must already answer a request for Markdown. Without
 * them an agent would get HTML. The answer of a page asked for as Markdown tells which of the two gave it: the Worker
 * names the .md file it negotiated in Content-Location, and a request the zone rewrote asked for that file itself.
 */
export function markdownRuleProblem(answer: { status: number; contentType: string; contentLocation: string | null }): string | null {
  if (answer.status !== 200 || !answer.contentType.startsWith('text/markdown')) return `answered ${answer.status} ${answer.contentType || 'without a type'} to a request for Markdown`;
  if (answer.contentLocation) return 'is still negotiated by the Worker, so the zone has no rewrite rule for it';
  return null;
}

async function checkMarkdownRules(site: string): Promise<void> {
  for (const page of ['/', '/archive/person/ashoka', '/history/maurya-empire']) {
    const response = await fetch(`${site}${page}`, { headers: { Accept: 'text/markdown' }, redirect: 'manual' });
    await response.body?.cancel();
    const problem = markdownRuleProblem({ status: response.status, contentType: response.headers.get('content-type') ?? '', contentLocation: response.headers.get('content-location') });
    if (problem) fail(`staticPages is on, but ${site}${page} ${problem}. Create the two rules that \`npx tsx scripts/zone-rules.ts\` prints, or turn the switch off (docs/deploy/cloudflare.md, "Every page a static asset")`);
  }
}

function wrangler(args: string[]): void {
  const bin = path.join(ROOT, 'node_modules', '.bin', 'wrangler');
  console.log(`cloudflare-deploy: wrangler ${args.join(' ')}`);
  const result = spawnSync(bin, [...args, '--config', WRANGLER_FILE], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  if (result.error) fail(`wrangler did not start: ${result.error.message}`);
  if (result.status !== 0) fail(`wrangler exited with ${result.status ?? `signal ${result.signal}`}`);
}

async function main() {
  const [mode, alias, ...rest] = process.argv.slice(2);
  if (!['production', 'preview', 'check'].includes(mode) || rest.length || (mode === 'preview') !== (alias !== undefined)) fail(USAGE);
  if (mode === 'preview' && !ALIAS.test(alias)) fail(`preview alias ${JSON.stringify(alias)} must be lower-case letters, digits and hyphens, starting with a letter, at most 40 characters`);

  const stamp = deployableBuild();
  const message = `${stamp.commit?.slice(0, 12) ?? 'unknown commit'}, ${stamp.files} files`;
  if (mode === 'check') {
    wrangler(['deploy', '--dry-run', '--outdir', path.join('build', 'cloudflare', 'bundle')]);
    console.log(`cloudflare-deploy: the build may be deployed (${message}); nothing was uploaded`);
    return;
  }
  // Without these Wrangler would open a browser to log in, which hangs a job and is never what a deploy wants.
  const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((name) => !process.env[name]);
  if (missing.length) fail(`${missing.join(' and ')} must be set in the environment (docs/deploy/cloudflare.md, "One-time setup")`);
  if (mode === 'production' && stamp.switches.includes('staticPages')) await checkMarkdownRules(SITE_URL);
  if (mode === 'production') wrangler(['deploy', '--message', message]);
  else wrangler(['versions', 'upload', '--preview-alias', alias, '--message', message]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((error: Error) => {
    console.log(`error: cloudflare-deploy: ${error.message}`);
    process.exitCode = 1;
  });
}
