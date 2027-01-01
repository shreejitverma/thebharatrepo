/**
 * The site's Worker when the agent endpoints are a Worker of their own (`agentsWorker` in src/lib/hosting/switches.ts): the same as
 * worker.ts, but it hands their addresses to that Worker and holds none of their code or data.
 */

import { boundEndpoints } from '../src/lib/hosting/agents-binding';
import { siteWorker } from './serve';

function logError(error: unknown, where: string): void {
  console.error(`worker: ${where} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
}

const worker = siteWorker(boundEndpoints(logError), logError);

export default worker;
