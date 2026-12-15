/**
 * A small PNG encoder for the Open Graph images (src/lib/seo/og-render.ts), which are opaque, flat colour and
 * anti-aliased text: a few hundred distinct colours. resvg's own encoder writes 32-bit RGBA, 60 to 90 KB per image;
 * an 8-bit palette of the 256 most used colours, every other colour drawn as its nearest, is 25 to 40 KB with no
 * visible change (the nearest colour is within a few levels of the true one). When that is not true, because an
 * image has many colours far apart, the image is written as 24-bit RGB instead, losslessly.
 */

import zlib from 'node:zlib';

/** Largest distance (Euclidean, in 8-bit RGB levels) a colour may move when the palette has no room for it. */
export const MAX_PALETTE_ERROR = 12;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Filters each scanline (PNG filter types 0 to 4) with the type whose output has the smallest sum of absolute values,
 * the usual heuristic, then deflates the whole image.
 */
function idat(rows: Buffer[], bpp: number, filters: readonly number[]): Buffer {
  const out: Buffer[] = [];
  let prev: Buffer = Buffer.alloc(rows[0].length);
  for (const row of rows) {
    let best: Buffer | undefined;
    let bestScore = Infinity;
    for (const type of filters) {
      const f = Buffer.alloc(row.length + 1);
      f[0] = type;
      let score = 0;
      for (let i = 0; i < row.length; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const pred = type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : type === 4 ? paeth(a, b, c) : 0;
        const v = (row[i] - pred) & 0xff;
        f[i + 1] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    out.push(best!);
    prev = row;
  }
  return zlib.deflateSync(Buffer.concat(out), { level: 9, memLevel: 9 });
}

function header(width: number, height: number, colorType: 2 | 3): Buffer {
  const h = Buffer.alloc(13);
  h.writeUInt32BE(width, 0);
  h.writeUInt32BE(height, 4);
  h[8] = 8; // bit depth
  h[9] = colorType;
  return h;
}

/** The palette (most used colours first) and each colour's index in it, or null when some colour would move too far. */
export function paletteOf(rgba: Uint8Array, maxError = MAX_PALETTE_ERROR): { palette: number[]; index: Map<number, number> } | null {
  const counts = new Map<number, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const c = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const colors = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c);
  const palette = colors.slice(0, 256);
  const index = new Map<number, number>();
  for (const [i, c] of palette.entries()) index.set(c, i);
  for (const c of colors.slice(256)) {
    let best = 0;
    let bestDistance = Infinity;
    for (const [i, p] of palette.entries()) {
      const d = (((c >> 16) & 0xff) - ((p >> 16) & 0xff)) ** 2 + (((c >> 8) & 0xff) - ((p >> 8) & 0xff)) ** 2 + ((c & 0xff) - (p & 0xff)) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }
    if (Math.sqrt(bestDistance) > maxError) return null;
    index.set(c, best);
  }
  return { palette, index };
}

/** An opaque image (RGBA pixels, alpha ignored) as a PNG: 8-bit palette when it fits, else 24-bit RGB. */
export function encodePng(rgba: Uint8Array, width: number, height: number): Buffer {
  if (rgba.length !== width * height * 4) throw new Error(`encodePng: ${rgba.length} bytes for ${width} x ${height} RGBA`);
  const indexed = paletteOf(rgba);
  if (indexed) {
    const { palette, index } = indexed;
    const plte = Buffer.alloc(palette.length * 3);
    palette.forEach((p, i) => plte.set([(p >> 16) & 0xff, (p >> 8) & 0xff, p & 0xff], i * 3));
    const rows: Buffer[] = [];
    for (let y = 0; y < height; y++) {
      const row = Buffer.alloc(width);
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        row[x] = index.get((rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2])!;
      }
      rows.push(row);
    }
    // Palette images compress best unfiltered.
    return Buffer.concat([SIGNATURE, chunk('IHDR', header(width, height, 3)), chunk('PLTE', plte), chunk('IDAT', idat(rows, 1, [0])), chunk('IEND', Buffer.alloc(0))]);
  }
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(width * 3);
    for (let x = 0; x < width; x++) row.set(rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3), x * 3);
    rows.push(row);
  }
  return Buffer.concat([SIGNATURE, chunk('IHDR', header(width, height, 2)), chunk('IDAT', idat(rows, 3, [0, 1, 2, 3, 4])), chunk('IEND', Buffer.alloc(0))]);
}
