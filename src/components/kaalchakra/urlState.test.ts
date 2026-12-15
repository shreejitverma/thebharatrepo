import { describe, expect, it } from 'vitest';
import { KINDS } from '@/lib/content/labels';
import { PRESENT_YEAR } from '@/lib/time';
import { kaalchakraFocusHref, kaalchakraHref } from '@/lib/content/hrefs';
import { DEFAULT, hrefFor, isCanonicalQuery, parseState, serialise as serialiseWith, type State } from './urlState';

const items = new Map([
  ['site.sanchi', { place: { name: 'Sanchi', lat: 23.48, lon: 77.74 } }],
  ['event.mitanni-treaty', { place: { name: 'Hattusa', lat: 40.02, lon: 34.62 } }],
  ['text.rigveda', {}],
  ['event.paramartha-in-china', { place: { name: 'Guangzhou', lat: 23.13, lon: 113.26 } }],
  ['event.round-table-conferences', { place: { name: 'London', lat: 51.51, lon: -0.13 } }],
  // Placed in the default region, with a route that runs west out of it to Hattusa.
  [
    'event.west-road',
    {
      place: { name: 'Delhi', lat: 28.6, lon: 77.2 },
      routes: [{ label: 'west road', kind: 'trade' as const, path: [[77.2, 28.6], [51.39, 35.69], [34.62, 40.02]] as [number, number][], grade: 'C' as const, lens: 'scholarship' as const }],
    },
  ],
]);

const parse = (q: string) => parseState(q, items);
const serialise = (s: State) => serialiseWith(s, items);

describe('parseState', () => {
  it('returns the defaults for an empty query', () => {
    expect(parse('')).toEqual(DEFAULT);
  });
  it('reads the documented deep link', () => {
    const s = parse('view=map&t=-268&zoom=century&lens=scholarship&kinds=site,event&region=ganga');
    expect(s).toMatchObject({ view: 'map', t: -268, zoom: 'century', lens: 'scholarship', kinds: ['site', 'event'], region: { preset: 'ganga' } });
  });
  it('reads every view', () => {
    for (const v of ['wheel', 'river', 'list', 'map'] as const) expect(parse(`view=${v}`).view).toBe(v);
    expect(parse('view=globe').view).toBe('wheel');
  });
  it('treats t=0 as 1 BCE and a missing or empty t as all time', () => {
    expect(parse('view=map&t=0').t).toBe(0);
    expect(parse('view=map').t).toBeNull();
    expect(parse('view=map&t=').t).toBeNull();
    expect(parse('view=map&t=soon').t).toBeNull();
  });
  it('clamps t to the axis and rounds it', () => {
    expect(parse('t=99999').t).toBe(PRESENT_YEAR);
    expect(parse('t=-268.6').t).toBe(-269);
  });
  it('falls back on unknown values instead of throwing', () => {
    const s = parse('lens=x&zoom=fortnight&kinds=nope&cal=mayan&level=phd&region=atlantis&win=2,1&id=site.nowhere');
    expect(s).toEqual(DEFAULT);
  });
  it('keeps known kinds in canonical order and drops unknown ones', () => {
    expect(parse('kinds=event,bogus,site').kinds).toEqual(['site', 'event']);
  });
  it('reads a free map view and clamps it', () => {
    expect(parse('view=map&region=78.5,22,40').region).toEqual({ lon: 78.5, lat: 22, span: 40 });
    expect(parse('view=map&region=78.5,22,0.001').region).toMatchObject({ span: 1.5 });
  });
  it('frames a deep-linked selection outside the default region, unless a region is given', () => {
    expect(parse('view=map&id=site.sanchi').region).toEqual({ preset: 'subcontinent' });
    expect(parse('view=map&id=event.mitanni-treaty').region).toEqual({ preset: 'wide' });
    expect(parse('view=map&id=event.mitanni-treaty&region=south').region).toEqual({ preset: 'south' });
    expect(parse('view=map&id=text.rigveda').region).toEqual({ preset: 'subcontinent' });
  });
  it('frames a place east of the wide region on a view centred on it, and a place beyond the map on the default region', () => {
    expect(parse('view=map&id=event.paramartha-in-china').region).toEqual({ lon: 113.26, lat: 23.13, span: 84 });
    expect(parse('view=map&id=event.round-table-conferences').region).toEqual({ preset: 'subcontinent' });
  });
  it('frames the route of a deep-linked selection, not only its place, and leaves that region out of the link', () => {
    expect(parse('view=map&id=event.west-road').region).toEqual({ preset: 'wide' });
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'event.west-road', region: { preset: 'wide' } })).get('region')).toBeNull();
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'event.west-road' })).get('region')).toBe('subcontinent');
  });
  it('frames only the routes the lens draws: a grade C route is scholarship, so the tradition lens frames the place alone', () => {
    expect(parse('view=map&lens=scholarship&id=event.west-road').region).toEqual({ preset: 'wide' });
    expect(parse('view=map&lens=tradition&id=event.west-road').region).toEqual({ preset: 'subcontinent' });
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', lens: 'tradition', sel: 'event.west-road' })).get('region')).toBeNull();
  });
  it('reads the River window and the selection', () => {
    expect(parse('view=river&win=0.25000,0.50000&id=text.rigveda')).toMatchObject({ win: { start: 0.25, end: 0.5 }, sel: 'text.rigveda' });
  });
});

describe('serialise', () => {
  it('writes nothing for the defaults', () => {
    expect(serialise(DEFAULT)).toBe('');
    expect(hrefFor('/kaalchakra', serialise(DEFAULT))).toBe('/kaalchakra');
  });
  it('writes map parameters only in the Map view', () => {
    const s: State = { ...DEFAULT, t: -268, zoom: 'decade', region: { preset: 'south' } };
    expect(serialise(s)).toBe('');
    expect(serialise({ ...s, view: 'map' })).toBe('view=map&t=-268&zoom=decade&region=south');
  });
  it('omits the default zoom and region, and zoom when there is no moment', () => {
    expect(serialise({ ...DEFAULT, view: 'map', t: 1000 })).toBe('view=map&t=1000');
    expect(serialise({ ...DEFAULT, view: 'map', zoom: 'era' })).toBe('view=map');
  });
  it('writes a free view as lon, lat, span', () => {
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', region: { lon: 78.5, lat: 22, span: 40 } })).get('region')).toBe('78.50,22.00,40.0');
  });
  it('writes the River window only in the River view', () => {
    const s: State = { ...DEFAULT, win: { start: 0.25, end: 0.5 } };
    expect(serialise(s)).toBe('');
    expect(serialise({ ...s, view: 'river' })).toBe('view=river&win=0.25000,0.50000');
  });
  it('round-trips every field', () => {
    const states: State[] = [
      { ...DEFAULT, view: 'map', lens: 'tradition', cal: 'kali', kinds: ['site', 'event'], q: 'ashoka edict', sel: 'site.sanchi', level: 'kids', t: -268, zoom: 'millennium', region: { preset: 'ganga' } },
      { ...DEFAULT, view: 'map', t: 0, region: { lon: 80.25, lat: 13.5, span: 12.5 } },
      { ...DEFAULT, view: 'river', lens: 'scholarship', win: { start: 0.4, end: 0.6 }, sel: 'text.rigveda' },
      { ...DEFAULT, view: 'list', kinds: KINDS.slice(0, 3) as State['kinds'], level: 'teen' },
    ];
    for (const s of states) expect(parse(serialise(s))).toEqual(s);
  });
  it('writes the region whenever a link would otherwise reopen on a different one', () => {
    // Hattusa lies outside the subcontinent, so a link naming it with no region opens on the wide view.
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'event.mitanni-treaty' })).get('region')).toBe('subcontinent');
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'event.mitanni-treaty', region: { preset: 'wide' } })).get('region')).toBeNull();
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'site.sanchi' })).get('region')).toBeNull();
    // A place east of the wide region opens on a view centred on it, which a link leaves out; a place beyond the map opens on the default.
    const guangzhou = { ...DEFAULT, view: 'map' as const, sel: 'event.paramartha-in-china' };
    expect(new URLSearchParams(serialise({ ...guangzhou, region: { lon: 113.26, lat: 23.13, span: 84 } })).get('region')).toBeNull();
    expect(new URLSearchParams(serialise({ ...guangzhou, region: { preset: 'wide' } })).get('region')).toBe('wide');
    expect(parse(serialise({ ...guangzhou, region: { lon: 113.26, lat: 23.13, span: 84 } })).region).toEqual({ lon: 113.26, lat: 23.13, span: 84 });
    expect(new URLSearchParams(serialise({ ...DEFAULT, view: 'map', sel: 'event.round-table-conferences' })).get('region')).toBeNull();
  });
  it('round-trips the region with a selection outside the default region', () => {
    const states: State[] = [
      { ...DEFAULT, view: 'map', sel: 'event.mitanni-treaty' },
      { ...DEFAULT, view: 'map', sel: 'event.mitanni-treaty', region: { preset: 'wide' } },
      { ...DEFAULT, view: 'map', sel: 'event.mitanni-treaty', region: { preset: 'ganga' } },
      { ...DEFAULT, view: 'map', sel: 'site.sanchi', region: { preset: 'wide' } },
    ];
    for (const s of states) expect(parse(serialise(s))).toEqual(s);
  });
  it('is stable: serialising a parsed query gives the same query', () => {
    const q = 'view=map&lens=scholarship&kinds=site,event&t=-268&region=ganga';
    expect(serialise(parse(q))).toBe(q);
  });
  it('writes every parameter in the one canonical order, with literal commas', () => {
    const s: State = { ...DEFAULT, view: 'map', lens: 'tradition', cal: 'kali', kinds: ['site', 'event'], q: 'ashoka edict', sel: 'site.sanchi', level: 'kids', t: -268, zoom: 'millennium', region: { lon: 78.5, lat: 22, span: 40 } };
    expect(serialise(s)).toBe('id=site.sanchi&view=map&lens=tradition&cal=kali&kinds=site,event&q=ashoka+edict&level=kids&t=-268&zoom=millennium&region=78.50,22.00,40.0');
    expect(serialise({ ...DEFAULT, view: 'river', sel: 'text.rigveda', win: { start: 0.25, end: 0.5 }, lens: 'scholarship' })).toBe('id=text.rigveda&view=river&win=0.25000,0.50000&lens=scholarship');
  });
});

describe('canonical URLs', () => {
  it('reads a link in any parameter order or encoding as the same state, and writes it back in canonical form', () => {
    const canonical = 'id=text.rigveda&view=river&win=0.25000,0.50000&lens=scholarship';
    for (const legacy of [
      'view=river&lens=scholarship&id=text.rigveda&win=0.25000%2C0.50000',
      'win=0.25,0.5&lens=scholarship&view=river&id=text.rigveda',
      'lens=scholarship&win=0.250000001,0.4999999999&id=text.rigveda&view=river',
    ]) {
      expect(parse(legacy)).toEqual(parse(canonical));
      expect(serialise(parse(legacy)), legacy).toBe(canonical);
      expect(isCanonicalQuery(legacy), legacy).toBe(false);
    }
    expect(isCanonicalQuery(canonical)).toBe(true);
    expect(serialise(parse('view=list&id=text.rigveda'))).toBe('id=text.rigveda&view=list');
  });
  it('rounds the River window to the decimals it is written with, so a parsed window serialises to its own link', () => {
    expect(parse('view=river&win=0.1234567,0.5').win).toEqual({ start: 0.12346, end: 0.5 });
    expect(parse('view=river&win=-0.000001,0.5').win).toEqual({ start: 0, end: 0.5 });
    expect(Object.is(parse('view=river&win=-0.000001,0.5').win.start, 0)).toBe(true);
    expect(serialise({ ...DEFAULT, view: 'river', win: { start: 1 / 3, end: 2 / 3 } })).toBe('view=river&win=0.33333,0.66667');
    expect(serialise({ ...DEFAULT, view: 'river', win: { start: -0, end: 0.5 } })).toBe('view=river&win=0.00000,0.50000');
  });
  it('leaves out a River window that rounds to the whole axis, as it leaves out the whole axis itself', () => {
    const written = serialise({ ...DEFAULT, view: 'river', win: { start: 0.000003, end: 0.999999 } });
    expect(written).toBe('view=river');
    expect(isCanonicalQuery(written)).toBe(true);
    expect(serialise({ ...DEFAULT, view: 'river', win: { start: 0.000003, end: 0.5 } })).toBe('view=river&win=0.00000,0.50000');
  });
  it('treats a server deep link as canonical: the Kaalchakra leaves it as it is on load', () => {
    // The links the archive, article, debate and learning pages render (hrefs.ts), across the whole axis and its edges.
    const us = [0, 1e-7, 0.00001, 0.019999, 0.02, 0.5, 0.123456789, 0.98, 0.99999, 1, ...Array.from({ length: 500 }, (_, i) => (i * 7919) % 1000 / 1000 + i / 1e7)];
    for (const u of us) {
      for (const id of [undefined, 'text.rigveda']) {
        const href = kaalchakraFocusHref(u, id);
        const query = href.slice('/kaalchakra?'.length);
        expect(isCanonicalQuery(query), href).toBe(true);
        expect(serialise(parse(query)), href).toBe(query);
      }
    }
    for (const href of [kaalchakraHref({ id: 'site.sanchi' }), kaalchakraHref({ id: 'site.sanchi', view: 'map' }), kaalchakraHref({ id: 'event.mitanni-treaty', view: 'map' }), kaalchakraHref({ view: 'list' })]) {
      const query = href.slice('/kaalchakra?'.length);
      expect(isCanonicalQuery(query), href).toBe(true);
      expect(serialise(parse(query)), href).toBe(query);
    }
  });
  it('treats a link the client would rewrite as not canonical', () => {
    for (const q of ['view=wheel', 'id=text.rigveda&view=river&win=0.25,0.5', 'id=text.rigveda&view=list&t=-268', 'view=map&zoom=century', 'id=x&view=list&lens=both']) {
      expect(isCanonicalQuery(q), q).toBe(false);
    }
  });
});
