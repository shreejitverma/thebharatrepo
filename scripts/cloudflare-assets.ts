/**
 * The files each Worker of a build is uploaded with (src/lib/hosting/deployments.ts), laid out from the finished export in out/. The
 * site's Worker serves out/ itself; the agents' and a language's are directories beside the configurations, filled with
 * copies that share their blocks with the originals where the disk can do that.
 */

import fs from 'node:fs';
import path from 'node:path';
import { AGENT_INDEX_PATH } from '../src/lib/agents/agent-search';
import { BOT_KEY_DIRECTORY_PATH } from '../src/lib/agents/endpoints';
import { agentArchiveFiles } from '../src/lib/mcp/agent-files';
import { languageAssets } from '../src/lib/hosting/language-binding';

/** Cloudflare reads these from an assets directory as configuration, so they are not files of the site. */
const CONFIGURATION = new Set(['_redirects', '_headers', '.assetsignore']);

export function walk(dir: string, visit: (file: string, size: number) => void): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, visit);
    else visit(p, fs.statSync(p).size);
  }
}

/** The path of a page or file of out/ that belongs to a language with a prefix: hi.html, hi.txt, hi/... */
export function languageOf(file: string, locales: readonly string[]): string | null {
  const first = file.split('/')[0];
  return locales.find((locale) => first === locale || first === `${locale}.html` || first === `${locale}.txt`) ?? null;
}

/** Every file Wrangler uploads from a directory of assets; `without` names the languages another Worker serves. */
export function walkAssets(dir: string, visit: (file: string, size: number) => void, without: readonly string[] = []): void {
  walk(dir, (absolute, size) => {
    const file = path.relative(dir, absolute).split(path.sep).join('/');
    if (CONFIGURATION.has(file) || languageOf(file, without)) return;
    visit(file, size);
  });
}

function copy(from: string, to: string): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
}

function emptied(dir: string): string {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** What the agent endpoints read of the export through their assets binding (cloudflare/endpoints.ts): pages as Markdown, the page index and the key directory. */
export function isAgentAsset(file: string): boolean {
  return file.endsWith('.md') || file === 'llms.txt' || file === AGENT_INDEX_PATH.slice(1) || file === BOT_KEY_DIRECTORY_PATH.slice(1);
}

/**
 * The files the agent endpoints read, made from the open data (src/lib/mcp/agent-files.ts) and written where the Worker that answers them has its
 * assets: the site's own, or with `agentsWorker` on a directory for theirs, beside copies of what they read of the export.
 */
export function layOutAgentAssets(outDir: string, buildDir: string, ownWorker: boolean): void {
  const dir = ownWorker ? emptied(path.join(buildDir, 'agents-assets')) : outDir;
  // What an earlier layout of the same export left.
  for (const name of ['archive.json', 'records', 'translations']) fs.rmSync(path.join(outDir, 'agents', name), { recursive: true, force: true });
  for (const [file, text] of agentArchiveFiles((name) => fs.readFileSync(path.join(outDir, 'data', name), 'utf8'))) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  if (!ownWorker) return;
  walkAssets(outDir, (file) => {
    if (isAgentAsset(file)) copy(path.join(outDir, file), path.join(dir, file));
  });
  // The endpoints' own answers have the site's headers from the site's Worker; a file passed through as it is (the key directory) has its type from here.
  fs.copyFileSync(path.join(outDir, '_headers'), path.join(dir, '_headers'));
}

/**
 * A language's pages and payloads, at the addresses they have, with what they need to stand alone: the 404 page, and the scripts and styles of
 * this build. A browser asks for those at /_next/static, which the site's Worker serves. When the two are of different builds, for
 * the minutes of a deploy or after one of them was rolled back, the site's Worker misses an older file and asks the
 * language's Worker for it (src/lib/hosting/worker.ts), which still has it.
 */
export function layOutLanguageAssets(outDir: string, buildDir: string, locale: string): string {
  const dir = emptied(path.join(buildDir, languageAssets(locale)));
  walkAssets(outDir, (file) => {
    if (languageOf(file, [locale]) || file.startsWith('_next/static/') || file === '404.html') copy(path.join(outDir, file), path.join(dir, file));
  });
  for (const name of ['_headers', '_redirects']) fs.copyFileSync(path.join(outDir, name), path.join(dir, name));
  return dir;
}

/** Tells Wrangler which files of out/ other Workers serve, so that the site's does not hold them too. */
export function writeAssetsIgnore(outDir: string, languages: readonly string[]): void {
  const file = path.join(outDir, '.assetsignore');
  fs.rmSync(file, { force: true });
  if (languages.length) fs.writeFileSync(file, `# Served by Workers of their own (src/lib/hosting/deployments.ts).\n${languages.flatMap((l) => [`/${l}/`, `/${l}.html`, `/${l}.txt`]).join('\n')}\n`);
}
