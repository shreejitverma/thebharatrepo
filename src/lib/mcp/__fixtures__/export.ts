/**
 * An open data export on disk, served as the Worker's static assets are: the MCP, A2A and search tests read it through
 * the Worker's own loader (archiveLoader), so they load what production loads, when production loads it.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Assets } from '../../hosting/worker';
import { SITE_URL } from '../../content/site-url';
import type { Archive, ArchiveExport, Lang, VerifiedIdentifiers } from '../archive';
import { agentArchiveFiles } from '../agent-files';
import { archiveLoader } from '../worker';

/** Every file the agent endpoints read, made from an export as the build makes them, under its site path ("/agents/archive.json"); read now: the directory may then go. */
export function exportFiles(dir: string): Record<string, string> {
  return Object.fromEntries([...agentArchiveFiles((file) => fs.readFileSync(path.join(dir, file), 'utf8'))].map(([file, text]) => [`/${file}`, text]));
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

/** Read the complete public records independently of the Worker's slim projection. */
export function publicArchive(read: (file: string) => string): ArchiveExport & Record<string, unknown> {
  const archive = JSON.parse(read('archive.json'));
  if (archive.entityFiles) {
    archive.entities = archive.entityFiles.flatMap(({ file }: { file: string }) => JSON.parse(read(file)).entities)
      .sort((a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : 1);
  }
  return archive;
}
