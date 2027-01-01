/**
 * Finished HTML on its way from a server component to the client component that writes it into the page
 * (src/components/PrintedMarkup.tsx), without passing through the component's props: props are sent to the browser as
 * data, beside the HTML they already became. Next.js runs the two kinds of component in one process, each with its own
 * copy of this module, so the HTML waits on the global object, under a key made from its content.
 *
 * Server only in effect: a browser never prints, and finds nothing.
 */

import { createHash } from 'node:crypto';

const PRINTED = Symbol.for('thebharatrepo.printed-markup');
type Holder = { [PRINTED]?: Map<string, string> };

/** Keeps the HTML for the render that follows, and returns its key. The same HTML has the same key, so a rebuild keeps it once. */
export function print(html: string): string {
  const key = createHash('sha256').update(html).digest('hex').slice(0, 16);
  const holder = globalThis as Holder;
  (holder[PRINTED] ??= new Map()).set(key, html);
  return key;
}
