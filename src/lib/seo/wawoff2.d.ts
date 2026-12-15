declare module 'wawoff2' {
  /** Decodes a WOFF2 font into the TrueType or OpenType font it compresses. */
  export function decompress(woff2: Uint8Array): Promise<Uint8Array>;
  export function compress(sfnt: Uint8Array): Promise<Uint8Array>;
}
