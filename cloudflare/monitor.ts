/**
 * The monitor (wrangler.monitor.jsonc): looks at the live site every five minutes, on Cloudflare's clock, and has GitHub run the deep
 * check and mail its result when something is wrong. All of its logic is in src/lib/monitor/, where it is unit tested.
 */

import { PICTURE_TO_CHECK } from '../src/lib/monitor/picture';
import { run, type MonitorEnv } from '../src/lib/monitor/run';
import { productionChecks } from '../src/lib/monitor/checks';
import { SITE_URL } from '../src/lib/content/site-url';

const monitor = {
  async scheduled(event: { scheduledTime: number }, env: MonitorEnv): Promise<void> {
    const report = await run({ checks: productionChecks(SITE_URL, PICTURE_TO_CHECK), env, at: new Date(event.scheduledTime) });
    for (const line of report.log) console.log(line);
    // A run that could tell nobody must show as an error in Cloudflare's own figures.
    if (report.undelivered) throw new Error(`monitor: ${report.undelivered}`);
  },
  /** It has no address; Cloudflare requires nothing here, and a stray request learns nothing. */
  fetch: () => new Response(null, { status: 404 }),
};

export default monitor;
