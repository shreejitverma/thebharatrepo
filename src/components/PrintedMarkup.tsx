'use client';

import { useEffect, useRef } from 'react';

/** What the browser is told the content is: one object, so that React never finds it changed and never writes it. */
const KEPT = { __html: '' };

/** The HTML src/lib/printed-markup.ts keeps under a key. Only where the page is rendered: a browser has the page. */
function printed(key: string): { __html: string } {
  const html = (globalThis as { [k: symbol]: Map<string, string> | undefined })[Symbol.for('thebharatrepo.printed-markup')]?.get(key);
  if (html === undefined) throw new Error(`PrintedMarkup: nothing was printed under ${key}`);
  return { __html: html };
}

/**
 * The element of StaticMarkup. On the server it writes the HTML kept under `of`; in the browser it leaves what the
 * page came with alone, and the page's data holds only the key. A reader who comes by a link inside the site gets the
 * data and no page, so the content is then read from the page itself.
 */
export default function PrintedMarkup({ as, of, attributes }: { as: 'svg' | 'ul' | 'table'; of: string; attributes: Record<string, unknown> }) {
  const ref = useRef<HTMLUListElement>(null);
  // One element type stands for the three, which take the same attributes here.
  const Tag = as as 'ul';
  useEffect(() => {
    const el = ref.current;
    if (!el || el.hasChildNodes()) return;
    const asked = new AbortController();
    const { pathname } = window.location;
    fetch(pathname, { signal: asked.signal })
      .then((r) => r.text())
      .then((page) => {
        const found = new DOMParser().parseFromString(page, 'text/html').querySelector(`[data-printed="${of}"]`);
        // A page of another deploy has other content: load it whole.
        if (found) el.replaceChildren(...found.childNodes);
        else window.location.reload();
      })
      .catch((error: unknown) => {
        // Offline, or the reader has left: the browser's own page says more than an empty list.
        if (!asked.signal.aborted) {
          console.error(error);
          window.location.reload();
        }
      });
    return () => asked.abort();
  }, [of]);
  return <Tag {...attributes} ref={ref} data-printed={of} suppressHydrationWarning dangerouslySetInnerHTML={typeof window === 'undefined' ? printed(of) : KEPT} />;
}
