/**
 * The Worker of one language's pages (`languageWorkers` in src/lib/hosting/switches.ts): the same code as the site's, over the files of that
 * language, and no agent endpoints, which are English and the site's. It answers what no file can: the 404 page, and
 * the Kaalchakra links of merged entities.
 */

import { siteWorker } from './serve';

function logError(error: unknown, where: string): void {
  console.error(`worker: ${where} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
}

// Its own files are all it has: it sends nothing on to another language's Worker, nor to itself.
const worker = siteWorker({}, logError, { languageWorkers: [] });

export default worker;
