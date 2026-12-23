/**
 * An open data export on disk, served as the Worker's static assets are: the MCP, A2A and search tests read it through
 * the Worker's own loader (archiveLoader), so they load what production loads, when production loads it.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Assets } from '../../hosting/worker';
import { SITE_URL } from '../../content/site-url';
import type { Archive, Lang, VerifiedIdentifiers } from '../archive';
import { archiveLoader } from '../worker';

/** Every JSON file of an export under its site path ("/data/archive.json"), read now: the directory may then go. */
export function exportFiles(dir: string): Record<string, string> {
  return Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.json'))
      .map((name) => [`/data/${name.split(path.sep).join('/')}`, fs.readFileSync(path.join(dir, name), 'utf8')]),
  );
}

/** Static assets over a map of site paths, which may change between requests; `fetched` lists the paths asked for. */
export function fakeAssets(files: Record<string, string>): Assets & { fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    async fetch(request: Request) {
      const p = new URL(request.url).pathname;
      fetched.push(p);
      return p in files ? new Response(files[p], { status: 200 }) : new Response('not found', { status: 404 });
    },
  };
}

/** The archive of an export as an isolate of the Worker holds it, by language (ToolContext.archive). */
export function isolateArchive(files: Record<string, string>, verifiedIdentifiers: VerifiedIdentifiers = {}): ((lang?: Lang) => Promise<Archive>) & { fetched: string[] } {
  const assets = fakeAssets(files);
  const load = archiveLoader({ verifiedIdentifiers });
  return Object.assign((lang?: Lang) => load(new Request(SITE_URL), assets, lang), { fetched: assets.fetched });
}
