/** Small hashes that a page and the build compute alike. Client-safe: no node APIs. Not for security. */

const encoder = new TextEncoder();

/** 32-bit FNV-1a of a string's UTF-8 bytes; another `basis` than the standard one gives an independent hash of the same text. */
export function fnv1a(text: string, basis = 0x811c9dc5): number {
  let h = basis;
  for (const byte of encoder.encode(text)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * The pack a key is filed in, of `packs` (a power of two): many small records in one file, found from the key alone. The
 * number of packs is fixed for a kind of record, so a record stays in its pack as others are added and only the packs whose records
 * changed are new files in the next deploy.
 */
export function packOf(key: string, packs: number): string {
  // The high bits are folded in, because the low ones of FNV-1a alone spread short, similar keys less evenly.
  const h = fnv1a(key);
  return ((h ^ (h >>> 16)) & (packs - 1)).toString(16).padStart((packs - 1).toString(16).length, '0');
}
