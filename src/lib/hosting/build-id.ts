/**
 * The build id of the export, made from what the browser runs and not drawn at random.
 *
 * Next.js writes an id into every page and payload, and its router compares the two: a page whose code is older than a payload it fetched loads
 * that page in full. Left alone the id is random, so two builds of the same content differed in every page, payload and
 * segment file, 25,259 of 51,661 files on 2027-01-01, and each deploy uploaded them all and emptied Cloudflare's cache of them.
 *
 * The id only has to change when the client code does. So the export is built with a placeholder, and
 * scripts/build-cloudflare.ts replaces it with a hash of the shipped scripts and styles: a deploy of new content changes
 * the pages it is about, and the router still notices new code.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** As long as a real id, so that replacing it moves nothing: a payload's rows can carry their length. */
export const BUILD_ID_PLACEHOLDER = 'build-id-of-the-export';

function files(dir: string, visit: (file: string) => void): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, visit);
    else visit(p);
  }
}

/** A hash of every file under _next/static but the ones in the build id's own directory. */
export function clientCodeId(outDir: string): string {
  const root = path.join(outDir, '_next', 'static');
  const hash = createHash('sha256');
  const names: string[] = [];
  files(root, (file) => names.push(path.relative(root, file).split(path.sep).join('/')));
  // The manifests of the Pages Router, which this site does not have, are in a directory named after the id; no page asks for them.
  const code = names.filter((name) => !name.startsWith(`${BUILD_ID_PLACEHOLDER}/`)).sort();
  if (!code.some((name) => name.endsWith('.js'))) throw new Error(`no script under ${root}: this is not an export with client code`);
  for (const name of code) hash.update(`${name}\0`).update(fs.readFileSync(path.join(root, name))).update('\0');
  return hash.digest('hex').slice(0, BUILD_ID_PLACEHOLDER.length);
}

/**
 * Puts the id in place of the placeholder in every page and payload, and returns it with the number of files changed: 0 when it was done
 * before. A page with any other id means the export was not built with the placeholder, and fails.
 */
export function stampBuildId(outDir: string): { id: string; changed: number } {
  const manifests = path.join(outDir, '_next', 'static', BUILD_ID_PLACEHOLDER);
  const fresh = fs.existsSync(manifests);
  const id = clientCodeId(outDir);
  let changed = 0;
  files(outDir, (file) => {
    if (!file.endsWith('.html') && !file.endsWith('.txt')) return;
    const text = fs.readFileSync(file, 'utf8');
    if (!text.includes(BUILD_ID_PLACEHOLDER)) return;
    fs.writeFileSync(file, text.replaceAll(BUILD_ID_PLACEHOLDER, id));
    changed += 1;
  });
  if (fresh) {
    if (!changed) throw new Error(`no page holds the build id placeholder; next.config.ts must set generateBuildId for the export (${BUILD_ID_PLACEHOLDER})`);
    fs.rmSync(manifests, { recursive: true });
  }
  return { id, changed };
}
