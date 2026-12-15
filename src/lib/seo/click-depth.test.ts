import { describe, expect, it } from 'vitest';
import { clickDepths, followedLinks, linkTarget } from './click-depth';

const SITE = 'https://www.example.org';

describe('click depth', () => {
  it('follows same-site paths, drops fragments, and skips other sites and query strings', () => {
    expect(linkTarget('/archive/event', SITE)).toBe('/archive/event');
    expect(linkTarget('/archive#event', SITE)).toBe('/archive');
    expect(linkTarget(`${SITE}/sources`, SITE)).toBe('/sources');
    expect(linkTarget(`${SITE}`, SITE)).toBe('/');
    expect(linkTarget('/learn/', SITE)).toBe('/learn');
    expect(linkTarget('/kaalchakra?id=person.ashoka&view=river', SITE)).toBeNull();
    expect(linkTarget('https://www.wikidata.org/wiki/Q8589', SITE)).toBeNull();
    expect(linkTarget('//cdn.example.org/x', SITE)).toBeNull();
    expect(linkTarget('#sources', SITE)).toBeNull();
  });

  it('reads the static <a href> links of a page, honouring rel and robots nofollow', () => {
    const html = '<a href="/a">A</a><a class="x" href="/b#top">B</a><a href="/a">again</a><a rel="nofollow" href="/print">P</a><a href="/q?x=1">Q</a><link href="/c">';
    expect(followedLinks(html, SITE)).toEqual(['/a', '/b']);
    expect(followedLinks(`<meta name="robots" content="noindex, nofollow"/>${html}`, SITE)).toEqual([]);
    expect(followedLinks(`<meta name="robots" content="noindex, follow"/>${html}`, SITE)).toEqual(['/a', '/b']);
  });

  it('counts the fewest clicks from the start page and leaves out pages that were not built or not reached', () => {
    const site: Record<string, string[]> = {
      '/': ['/archive', '/archive/event'],
      '/archive': ['/archive/event/x'],
      '/archive/event': ['/archive/event/page/2', '/archive/event/x', '/missing'],
      '/archive/event/page/2': ['/archive/event/y'],
      '/archive/event/x': ['/'],
      '/archive/event/y': [],
      '/orphan': [],
    };
    const depths = clickDepths('/', (p) => site[p]);
    expect(Object.fromEntries(depths)).toEqual({ '/': 0, '/archive': 1, '/archive/event': 1, '/archive/event/x': 2, '/archive/event/page/2': 2, '/archive/event/y': 3 });
    expect(clickDepths('/nowhere', (p) => site[p]).size).toBe(0);
  });
});
