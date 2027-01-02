/**
 * Uploads the Cloudflare build with Wrangler, after checking that it is one that may be deployed. The only way a
 * build reaches Cloudflare: CI runs it (.github/workflows/ci.yml), and so does a manual deploy (docs/deploy/cloudflare.md).
 *
 *   npm run deploy:cloudflare -- release              what CI runs: each Worker of the build in turn is deployed, checked as a visitor
 *                                                     uses it (scripts/verify-production.sh), and rolled back at once if the check
 *                                                     fails twice; the Workers after it are then not deployed
 *   npm run deploy:cloudflare -- production           the deploys alone, for a first deploy before a hostname is attached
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
 *   - each Worker's assets are still exactly the files that build counted;
 *   - with `staticPages` on (src/lib/hosting/switches.ts), the live zone already rewrites a request for Markdown.
 *
 * Credentials come from the environment, never from a file: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/lib/content/load';
import { SITE_URL } from '../src/lib/content/site-url';
import { switches } from '../src/lib/hosting/switches';
import { BUILD_DIR, STAMP_FILE, assetsOf, headCommit, type BuildStamp } from './build-cloudflare';
import { walkAssets } from './cloudflare-assets';

const USAGE = 'usage: tsx scripts/cloudflare-deploy.ts release | production | preview <alias> | check';
/** A preview alias becomes a DNS label in front of the Worker's name. */
const ALIAS = /^[a-z](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

function fail(message: string): never {
  throw new Error(message);
}

/** Why a build must not be deployed, or null when it may: the stamp it left, the commit checked out, and the files each Worker would be uploaded with now. */
export function refusal(stamp: BuildStamp | null, head: string | null, files: Readonly<Record<string, number>>): string | null {
  if (!stamp) return 'there is no Cloudflare build to deploy: run `npm run build:cloudflare` first';
  if (!stamp.deployable) return `this build must not be deployed: ${stamp.reason ?? 'no reason recorded'}. Run \`npm run build:cloudflare\`.`;
  if (stamp.commit && head && stamp.commit !== head) return `the build was made from ${stamp.commit.slice(0, 12)} and the checkout is at ${head.slice(0, 12)}: run \`npm run build:cloudflare\` again`;
  const changed = stamp.workers.find((w) => w.files !== files[w.id]);
  if (changed) return `the ${changed.id} assets hold ${files[changed.id] ?? 0} files and the build counted ${changed.files}: they changed after the build, so run \`npm run build:cloudflare\` again`;
  return null;
}

/** The build stamp, after every check that the output it describes may be deployed. */
function deployableBuild(): BuildStamp {
  const stamp = fs.existsSync(STAMP_FILE) ? (JSON.parse(fs.readFileSync(STAMP_FILE, 'utf8')) as BuildStamp) : null;
  const files: Record<string, number> = {};
  for (const { id } of stamp?.workers ?? []) {
    const assets = assetsOf(id, switches());
    files[id] = 0;
    if (assets && fs.existsSync(assets.dir)) walkAssets(assets.dir, () => { files[id] += 1; }, assets.without);
  }
  const reason = refusal(stamp, headCommit(), files);
  if (reason || !stamp) fail(reason ?? 'no build');
  for (const file of ['routes.json', ...stamp.workers.map((w) => w.config)]) if (!fs.existsSync(path.join(BUILD_DIR, file))) fail(`build/cloudflare/${file} is missing: run \`npm run build:cloudflare\` again`);
  return stamp;
}

/**
 * Why pages must not become static assets yet, or null when they may: the zone's rules must already answer a request for Markdown. Without
 * them an agent would get HTML. Only a request arriving at the .md path carries its asset marker.
 */
export function markdownRuleProblem(page: string, answer: { status: number; contentType: string; asset: string | null }): string | null {
  if (answer.status !== 200 || !answer.contentType.startsWith('text/markdown')) return `answered ${answer.status} ${answer.contentType || 'without a type'} to a request for Markdown`;
  if (answer.asset !== (page === '/' ? '/home.md' : `${page}.md`)) return 'gave no proof of a zone rewrite';
  return null;
}

async function checkMarkdownRules(site: string): Promise<void> {
  for (const page of ['/', '/archive/person/ashoka', '/history/maurya-empire']) {
    const response = await fetch(`${site}${page}`, { headers: { Accept: 'text/markdown' }, redirect: 'manual' });
    await response.body?.cancel();
    const problem = markdownRuleProblem(page, { status: response.status, contentType: response.headers.get('content-type') ?? '', asset: response.headers.get('x-markdown-asset') });
    if (problem) fail(`staticPages is on, but ${site}${page} ${problem}. Create the two rules that \`npx tsx scripts/zone-rules.ts\` prints, or turn the switch off (docs/deploy/cloudflare.md, "Every page a static asset")`);
  }
}

function run(command: string, args: string[]): number {
  console.log(`cloudflare-deploy: ${path.basename(command)} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  if (result.error) fail(`${path.basename(command)} did not start: ${result.error.message}`);
  return result.status ?? 1;
}

const wrangler = (config: string, args: string[]) => run(path.join(ROOT, 'node_modules', '.bin', 'wrangler'), [...args, '--config', path.join(BUILD_DIR, config)]);

function mustRun(config: string, args: string[]): void {
  const status = wrangler(config, args);
  if (status !== 0) fail(`wrangler exited with ${status}`);
}

export interface ReleaseSteps {
  deploy(worker: BuildStamp['workers'][number]): void;
  /** Whether the live site passes the check of what this Worker serves. */
  healthy(part: string): boolean;
  rollback(worker: BuildStamp['workers'][number]): boolean;
  wait(seconds: number): Promise<void>;
  log(line: string): void;
}

/**
 * Deploys the Workers one at a time, and goes on only from one that works: a bad one is live for the minutes its check takes, and the ones
 * after it are never touched. The site is last and its check is the whole one, since only then are the others in use.
 */
export async function release(workers: BuildStamp['workers'], { deploy, healthy, rollback, wait, log }: ReleaseSteps): Promise<void> {
  for (const worker of workers) {
    deploy(worker);
    // It serves nothing, so there is nothing to check, and no fault of it can reach a reader.
    if (worker.id === 'monitor') continue;
    const part = worker.id === 'site' ? 'all' : worker.id;
    await wait(20);
    if (healthy(part)) continue;
    log(`the first check of ${worker.id} failed; once more in 60 s, in case the deploy was still spreading`);
    await wait(60);
    if (healthy(part)) continue;
    log(`::error title=Production check failed::Rolling ${worker.id} back to its previous version.`);
    const restored = rollback(worker);
    let outcome = restored ? 'and was rolled back' : 'and rollback failed';
    if (!restored) log(`::error title=Rollback failed::${worker.id} could not be rolled back (a first version has nothing before it). See docs/deploy/incident-guide.md.`);
    else {
      await wait(20);
      if (!healthy(part)) {
        outcome = 'and is still failing after rollback';
        log('::error title=Still failing after the rollback::See docs/deploy/incident-guide.md.');
      }
    }
    const left = workers.slice(workers.indexOf(worker) + 1).map((w) => w.id);
    fail(`${worker.id} failed its check ${outcome}${left.length ? `; ${left.join(' and ')} not deployed` : ''}`);
  }
}

async function main() {
  const [mode, alias, ...rest] = process.argv.slice(2);
  if (!['release', 'production', 'preview', 'check'].includes(mode) || rest.length || (mode === 'preview') !== (alias !== undefined)) fail(USAGE);
  if (mode === 'preview' && !ALIAS.test(alias)) fail(`preview alias ${JSON.stringify(alias)} must be lower-case letters, digits and hyphens, starting with a letter, at most 40 characters`);

  const stamp = deployableBuild();
  const message = (files: number) => `${stamp.commit?.slice(0, 12) ?? 'unknown commit'}, ${files} files`;
  if (mode === 'check') {
    for (const { id, config } of stamp.workers) mustRun(config, ['deploy', '--dry-run', '--outdir', path.join(BUILD_DIR, 'bundle', id)]);
    console.log(`cloudflare-deploy: the build may be deployed (${stamp.workers.map((w) => `${w.id}: ${message(w.files)}`).join('; ')}); nothing was uploaded`);
    return;
  }
  // Without these Wrangler would open a browser to log in, which hangs a job and is never what a deploy wants.
  const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((name) => !process.env[name]);
  if (missing.length) fail(`${missing.join(' and ')} must be set in the environment (docs/deploy/cloudflare.md, "One-time setup")`);
  if (mode === 'preview') {
    // A preview takes no traffic, and a version of the site can only call the live versions of the other Workers.
    const site = stamp.workers.find((w) => w.id === 'site');
    if (site) mustRun(site.config, ['versions', 'upload', '--preview-alias', alias, '--message', message(site.files)]);
    return;
  }
  if (stamp.switches.includes('staticPages')) await checkMarkdownRules(SITE_URL);
  const deploy = (worker: BuildStamp['workers'][number]) => mustRun(worker.config, ['deploy', '--message', message(worker.files)]);
  if (mode === 'production') stamp.workers.forEach(deploy);
  else {
    await release(stamp.workers, {
      deploy,
      healthy: (part) => run('bash', ['scripts/verify-production.sh', SITE_URL, ...(part === 'all' ? [] : [part])]) === 0,
      rollback: (worker) => wrangler(worker.config, ['rollback', '--yes', '--message', `verify-production failed for ${stamp.commit?.slice(0, 12) ?? 'a build'}`]) === 0,
      wait: (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000)),
      log: (line) => console.log(line),
    });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((error: Error) => {
    console.log(`error: cloudflare-deploy: ${error.message}`);
    process.exitCode = 1;
  });
}
