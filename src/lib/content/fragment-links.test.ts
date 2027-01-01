import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { correctionDays, correctionHrefs, correctionStarts } from './corrections';
import { SOURCE_FRAGMENT_SCRIPT, correctionFragmentScript } from './fragment-links';
import { loadContentUncached } from './load';

/** Runs an inline script on a page, as the browser would on load, and returns where it goes, or null when it stays. */
function visit(script: string, url: string): string | null {
  const { pathname, search, hash } = new URL(url, 'http://x');
  let to: string | null = null;
  vm.runInNewContext(script, { location: { pathname, search, hash, replace: (t: string) => (to = t) }, addEventListener: () => {} });
  return to;
}

describe('links from before the bibliography and the corrections log had pages', () => {
  it("takes a source's fragment to the source's page, in the page's language, with the query kept", () => {
    expect(visit(SOURCE_FRAGMENT_SCRIPT, '/sources#src.thapar-2012-asoka')).toBe('/sources/thapar-2012-asoka');
    expect(visit(SOURCE_FRAGMENT_SCRIPT, '/hi/sources?utm=x#src.thapar-2012-asoka')).toBe('/hi/sources/thapar-2012-asoka?utm=x');
  });

  it('leaves every other fragment of the bibliography alone', () => {
    for (const hash of ['', '#book', '#main', '#src.', '#src.A/../x', '#src.a%2Fb']) expect(visit(SOURCE_FRAGMENT_SCRIPT, `/sources${hash}`), hash).toBeNull();
  });

  it('takes the fragment of every correction in the log to the page that holds it, from the log or from another page of its day', () => {
    const { corrections } = loadContentUncached();
    const days = correctionDays(corrections);
    for (const base of ['/corrections', '/hi/corrections']) {
      const script = correctionFragmentScript(base, correctionStarts(days));
      for (const [anchor, href] of correctionHrefs(corrections)) expect(visit(script, `${base}#${anchor}`)).toBe(href.replace('/corrections', base));
    }
    for (const day of days) {
      const script = correctionFragmentScript('/corrections', correctionStarts([day]));
      for (const page of day.pages) {
        const { anchor } = page[page.length - 1];
        const href = correctionHrefs(corrections).get(anchor)!;
        expect(visit(script, href)).toBeNull();
        if (day.pages.length > 1) expect(visit(script, `/corrections/${day.date}/page/99#${anchor}`)).toBe(href);
      }
    }
  });

  it('stays where it is for a day the log does not have and for any other fragment', () => {
    const script = correctionFragmentScript('/corrections', { '2026-11-21': [] });
    for (const hash of ['', '#main', '#day-2026-11-21', '#correction-2020-01-01-x-abc123', '#correction-']) expect(visit(script, `/corrections${hash}`), hash).toBeNull();
    expect(visit(script, '/corrections#correction-2026-11-21-x-abc123')).toBe('/corrections/2026-11-21#correction-2026-11-21-x-abc123');
  });

  it('cannot be closed by its own data', () => {
    expect(correctionFragmentScript('/corrections', { '2026-11-21': ['</script>'] })).not.toContain('</script');
  });
});
