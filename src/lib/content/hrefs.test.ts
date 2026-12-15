import { describe, expect, it } from 'vitest';
import { KAALCHAKRA_PARAMS, WIN_DECIMALS, entityHref, focusWindow, formatWindow, isPrintPath, kaalchakraFocusHref, kaalchakraHref, kaalchakraQuery, linkRel, roundWindowEdge, sourceHref } from './hrefs';

describe('page paths', () => {
  it('maps an entity and a source to their pages', () => {
    expect(entityHref('person.ashoka')).toBe('/archive/person/ashoka');
    expect(sourceHref('src.thapar-2012')).toBe('/sources/thapar-2012');
  });

  it('marks links to printable pages, and only those, nofollow', () => {
    for (const href of ['/learn/a-path/print', '/hi/learn/a-path/print', '/learn/a-path/print?x=1', '/learn/a-path/print#quiz']) {
      expect(isPrintPath(href), href).toBe(true);
      expect(linkRel(href), href).toBe('nofollow');
    }
    for (const href of ['/learn/a-path', '/learn/printing-press', '/history/print-culture', '/archive/text/print', '/learn']) {
      expect(isPrintPath(href), href).toBe(false);
      expect(linkRel(href), href).toBeUndefined();
    }
  });
});

describe('Kaalchakra URLs', () => {
  it('keeps id, view and win first, the order the server links have always used', () => {
    expect(KAALCHAKRA_PARAMS.slice(0, 3)).toEqual(['id', 'view', 'win']);
    expect(new Set(KAALCHAKRA_PARAMS).size).toBe(KAALCHAKRA_PARAMS.length);
  });

  it('writes parameters in the canonical order whatever order they are given in, and leaves out empty ones', () => {
    const query = kaalchakraQuery({ region: 'ganga', t: '-268', q: 'a b', kinds: 'site,event', win: '0.10000,0.20000', view: 'river', lens: 'tradition', id: 'site.sanchi', cal: '', level: undefined });
    expect(query).toBe('id=site.sanchi&view=river&win=0.10000,0.20000&lens=tradition&kinds=site,event&q=a+b&t=-268&region=ganga');
    expect(kaalchakraQuery({})).toBe('');
  });

  it('encodes values as URLSearchParams does, except for literal commas', () => {
    expect(kaalchakraQuery({ q: 'a&b=c, d%2C' })).toBe('q=a%26b%3Dc,+d%252C');
    expect(new URLSearchParams(kaalchakraQuery({ q: 'a&b=c, d%2C' })).get('q')).toBe('a&b=c, d%2C');
  });

  it('rounds a window deterministically to WIN_DECIMALS', () => {
    expect(WIN_DECIMALS).toBe(5);
    expect(formatWindow({ start: 0.123454999, end: 0.5 })).toBe('0.12345,0.50000');
    expect(formatWindow({ start: 0.1234567, end: 1 })).toBe('0.12346,1.00000');
    expect(formatWindow({ start: -0, end: 0.00001 })).toBe('0.00000,0.00001');
    expect(Object.is(roundWindowEdge(-0.000001), 0)).toBe(true);
    // Rounding a written edge again changes nothing, so a window survives any number of round trips.
    for (let i = 0; i <= 1000; i++) {
      const u = i / 997;
      const once = roundWindowEdge(u);
      expect(roundWindowEdge(once)).toBe(once);
      expect(roundWindowEdge(Number(once.toFixed(WIN_DECIMALS)))).toBe(once);
    }
  });

  it("opens a page's place as a River window inside the axis", () => {
    expect(focusWindow(0.5)).toEqual({ start: 0.48, end: 0.52 });
    expect(focusWindow(0.01)).toEqual({ start: 0, end: 0.03 });
    expect(focusWindow(0.995)).toEqual({ start: 0.975, end: 1 });
  });

  it('builds the links the pages render, unchanged from before the shared serializer', () => {
    const u = 0.83456789;
    const legacy = (id?: string) => `/kaalchakra?${id ? `id=${encodeURIComponent(id)}&` : ''}view=river&win=${Math.max(0, u - 0.02).toFixed(5)},${Math.min(1, u + 0.02).toFixed(5)}`;
    expect(kaalchakraFocusHref(u)).toBe(legacy());
    expect(kaalchakraFocusHref(u, 'person.ashoka')).toBe(legacy('person.ashoka'));
    expect(kaalchakraHref({ id: 'person.ashoka', view: 'map' })).toBe('/kaalchakra?id=person.ashoka&view=map');
    expect(kaalchakraHref({ id: 'person.ashoka' })).toBe('/kaalchakra?id=person.ashoka');
    expect(kaalchakraHref()).toBe('/kaalchakra');
  });
});
