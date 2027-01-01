/** One picture of the media host for the monitor to ask for, once the site uses it: the first in the lock file, in its smallest size. */

import lock from '../../../content/media.lock.json';
import { MEDIA_BASE_URL, objectKey } from '../content/media-address';
import { SWITCHES } from '../hosting/switches';

const [first] = Object.values(lock.pictures as Record<string, { name: string; widths: number[] }>);

export const PICTURE_TO_CHECK: string | null = SWITCHES.pictures && first ? `${MEDIA_BASE_URL}/${objectKey(first.name, first.widths[0], 'avif')}` : null;
