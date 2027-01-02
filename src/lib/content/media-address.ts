/** The address of a picture on the site's own host (./media.ts). Apart, with no node APIs, because the monitor's Worker needs it too. */

/** Where the pictures are served from: one setting. Connecting the hostname to the bucket is the owner's step (docs/media.md). */
export const MEDIA_BASE_URL = 'https://media.thebharatrepo.com';

export const FORMATS = ['avif', 'webp'] as const;
export type PictureFormat = (typeof FORMATS)[number];

/** Path prefix of every object. A change to the meaning of a name would be v2, beside it. */
export const MEDIA_VERSION = 'v1';

export function objectKey(name: string, width: number, format: PictureFormat): string {
  return `${MEDIA_VERSION}/${name}/${width}.${format}`;
}
