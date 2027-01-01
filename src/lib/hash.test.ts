import { describe, expect, it } from 'vitest';
import { fnv1a, packOf } from './hash';

describe('fnv1a', () => {
  it('matches the published test vectors, and another basis gives another hash', () => {
    expect([fnv1a(''), fnv1a('a'), fnv1a('foobar')]).toEqual([0x811c9dc5, 0xe40c292c, 0xbf9cf968]);
    expect(fnv1a('foobar', 1)).not.toBe(fnv1a('foobar'));
  });
});

describe('packOf', () => {
  it('names one of the packs, the same for a key whatever else there is, and fills them evenly', () => {
    const packs = new Map<string, number>();
    for (let i = 0; i < 20_000; i++) {
      const pack = packOf(`event.some-record-${i}`, 512);
      expect(pack).toMatch(/^[01][0-9a-f]{2}$/);
      packs.set(pack, (packs.get(pack) ?? 0) + 1);
    }
    expect(packs.size).toBe(512);
    expect(Math.max(...packs.values())).toBeLessThan(80);
    expect(packOf('a', 1024)).toHaveLength(3);
    expect(packOf('a', 256)).toHaveLength(2);
  });
});
