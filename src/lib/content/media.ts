/**
 * Pictures served from the site's own host (an R2 bucket behind media.thebharatrepo.com), in a few fixed widths, as AVIF and
 * WebP. docs/media.md is the guide.
 *
 * - The original stays on the owner's disk. scripts/media-sync.ts makes the sizes from it, uploads the ones that are new, checks
 *   them, and writes what it checked to content/media.lock.json. The build reads that file and asks no network.
 * - Every size is at `<base>/v1/<name>/<width>.<format>`, where the name is a hash of the original, the encoder settings and
 *   the credit written into the file. What is at a name never changes, so it is cached for a year, and an older deployment always finds its pictures.
 * - The browser chooses the format from <picture>, never the server from the Accept header.
 *
 * A picture is one of two things: the `image` of an entity, which is a Wikimedia Commons file (key "commons:File:..."), or a
 * record of its own in content/media/<slug>.yaml (key "media.<slug>"), which a plate will name.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { switches } from '../hosting/switches';

/** Where the pictures are served from: one setting. Connecting the hostname to the bucket is the owner's step. */
export const MEDIA_BASE_URL = 'https://media.thebharatrepo.com';

/** The base address of this build's pictures; a test build may point it at a local copy. */
export function mediaBaseUrl(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const override = env.MEDIA_BASE_URL;
  if (!override) return MEDIA_BASE_URL;
  if (env.DEPLOY_TARGET || env.VERCEL) throw new Error('MEDIA_BASE_URL is for local and test builds; a deployment uses the address in src/lib/content/media.ts');
  return override.replace(/\/$/, '');
}

export const FORMATS = ['avif', 'webp'] as const;
export type PictureFormat = (typeof FORMATS)[number];
export const MEDIA_TYPES: Readonly<Record<PictureFormat, string>> = { avif: 'image/avif', webp: 'image/webp' };
/** Path prefix of every object. A change to the meaning of a name would be v2, beside it. */
export const MEDIA_VERSION = 'v1';
export const LOCK_FILE = 'content/media.lock.json';
export const MEDIA_DIR = 'media';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (min: number) => z.string().trim().min(min);

/**
 * A picture with a record of its own. Nothing here is optional that a reader, a rights holder or a reviewer needs: the
 * text that replaces the picture in both languages, who made it, where it is, under what licence; and, for a
 * picture made for this site, the description sheet it was drawn from, how it was made and who approved it.
 */
export const MediaSchema = z
  .strictObject({
    id: z.string().regex(/^media\.[a-z0-9]+(?:-[a-z0-9]+)*$/),
    kind: z.enum(['photograph', 'scan', 'made']),
    /** The original, in the folder given to media-sync (never in this repository), and the hash that shows it is the same file. */
    original: z.strictObject({ file: z.string().regex(/^(?!.*\.\.)[^/\\][^\\]*\.(?:jpe?g|png|tiff?|webp|avif)$/i, 'a path inside the folder of originals, ending in an image extension'), sha256: z.string().regex(/^[0-9a-f]{64}$/) }),
    title: text(3),
    alt: z.strictObject({ en: text(20), hi: text(20) }),
    credit: z.strictObject({
      creator: text(2),
      holder: text(2).optional(),
      place: text(2).optional(),
      /** When the thing shown, or the picture, was made, in words. */
      date: text(2).optional(),
      source: z.url({ protocol: /^https$/ }).optional(),
      license: text(2),
      licenseUrl: z.url({ protocol: /^https$/ }),
      checked: z.string().regex(ISO_DATE),
    }),
    made: z
      .strictObject({
        /** The description sheet: every feature with its verse, or marked as the artist's choice. */
        sheet: z.string().regex(/^plate\.[a-z0-9-]+$/),
        method: z.enum(['hand-drawn', 'ai-generated', 'ai-assisted']),
        by: text(2),
        approvedBy: text(2),
        approvedOn: z.string().regex(ISO_DATE),
      })
      .optional(),
    /** True for a picture that can be opened larger: it gets one more width. */
    zoom: z.boolean().default(false),
  })
  .superRefine((m, ctx) => {
    if (m.kind === 'made' && !m.made) ctx.addIssue({ code: 'custom', path: ['made'], message: 'a picture made for this site needs its description sheet, how it was made and who approved it' });
    if (m.kind !== 'made' && m.made) ctx.addIssue({ code: 'custom', path: ['made'], message: `a ${m.kind} was not made for this site; remove made, or set kind: made` });
    if (m.kind !== 'made' && !(m.credit.holder && m.credit.source)) ctx.addIssue({ code: 'custom', path: ['credit'], message: 'a photograph or scan needs its holding institution and its source page' });
  });
export type MediaRecord = z.infer<typeof MediaSchema>;

export interface MediaProblem { file: string; message: string }

/** The records of content/media in every content root, and what is wrong with them. */
export function loadMedia(roots: readonly string[]): { records: Map<string, MediaRecord>; problems: MediaProblem[] } {
  const records = new Map<string, MediaRecord>();
  const problems: MediaProblem[] = [];
  for (const root of roots) {
    const dir = path.join(root, MEDIA_DIR);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.relative(process.cwd(), path.join(dir, name));
      if (!name.endsWith('.yaml')) {
        problems.push({ file, message: 'content/media holds one .yaml file for each picture; pictures themselves are never committed' });
        continue;
      }
      const parsed = MediaSchema.safeParse(parse(fs.readFileSync(path.join(dir, name), 'utf8')));
      if (!parsed.success) {
        problems.push(...parsed.error.issues.map((issue) => ({ file, message: `${issue.path.join('.') || 'record'}: ${issue.message}` })));
        continue;
      }
      if (parsed.data.id !== `media.${name.slice(0, -'.yaml'.length)}`) problems.push({ file, message: `id ${parsed.data.id} must be media.${name.slice(0, -'.yaml'.length)}, after its file` });
      if (records.has(parsed.data.id)) problems.push({ file, message: `${parsed.data.id} is in two content roots` });
      records.set(parsed.data.id, parsed.data);
    }
  }
  return { records, problems };
}

/* ---------- The lock file ---------- */

const LockedPictureSchema = z.strictObject({
  /** The directory of its sizes: the first 16 characters of the hash described above. */
  name: z.string().regex(/^[0-9a-f]{16}$/),
  /** SHA-256 of the original the sizes were made from. */
  original: z.string().regex(/^[0-9a-f]{64}$/),
  /** Every width made, ascending. The widest gives the picture its proportions. */
  widths: z.array(z.number().int().positive()).min(1),
  /** The height of the widest. */
  height: z.number().int().positive(),
  /** Size in bytes of each width, by format. */
  bytes: z.strictObject({ avif: z.array(z.number().int().positive()), webp: z.array(z.number().int().positive()) }),
  /** The day every size was read back from the store and was what had been made. */
  verified: z.string().regex(ISO_DATE),
});
export type LockedPicture = z.infer<typeof LockedPictureSchema>;
export const MediaLockSchema = z.strictObject({ version: z.literal(1), pictures: z.record(z.string(), LockedPictureSchema) }).superRefine((lock, ctx) => {
  for (const [key, p] of Object.entries(lock.pictures)) {
    if (p.widths.some((w, i) => i > 0 && w <= p.widths[i - 1])) ctx.addIssue({ code: 'custom', path: ['pictures', key], message: 'widths must ascend' });
    for (const format of FORMATS) if (p.bytes[format].length !== p.widths.length) ctx.addIssue({ code: 'custom', path: ['pictures', key], message: `bytes.${format} must have one entry for each width` });
  }
});
export type MediaLock = z.infer<typeof MediaLockSchema>;

export function readLock(file = path.join(process.cwd(), LOCK_FILE)): MediaLock {
  if (!fs.existsSync(file)) return { version: 1, pictures: {} };
  return MediaLockSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/** One picture a line, in key order, so that a sync that adds a picture changes one line. */
export function writeLock(lock: MediaLock, file = path.join(process.cwd(), LOCK_FILE)): void {
  const keys = Object.keys(lock.pictures).sort();
  const lines = keys.map((key) => `    ${JSON.stringify(key)}: ${JSON.stringify(lock.pictures[key])}`);
  const body = `{\n  "version": 1,\n  "pictures": {${lines.length ? `\n${lines.join(',\n')}\n  ` : ''}}\n}\n`;
  MediaLockSchema.parse(JSON.parse(body));
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, body);
  fs.renameSync(temporary, file);
}

export function objectKey(name: string, width: number, format: PictureFormat): string {
  return `${MEDIA_VERSION}/${name}/${width}.${format}`;
}

/* ---------- What a page needs ---------- */

/** A picture as a page shows it: the addresses for <picture>, and the size that keeps its place while it loads. */
export interface ServedPicture {
  sources: { type: string; srcSet: string }[];
  /** For a browser that reads neither source, and for structured data and feeds, which take one address. */
  src: string;
  width: number;
  height: number;
}

let cached: MediaLock | undefined;

/**
 * The picture of a key from the site's own host, or null while `pictures` is switched off (src/lib/hosting/switches.ts) or the last sync
 * did not verify it. The caller then shows what it showed before, so a page never names a file that is not there.
 */
export function servedPicture(key: string, { on = switches().pictures, lock = (cached ??= readLock()), base = mediaBaseUrl() }: { on?: boolean; lock?: MediaLock; base?: string } = {}): ServedPicture | null {
  if (!on) return null;
  const picture = Object.hasOwn(lock.pictures, key) ? lock.pictures[key] : undefined;
  if (!picture) return null;
  const url = (width: number, format: PictureFormat) => `${base}/${objectKey(picture.name, width, format)}`;
  const widest = picture.widths[picture.widths.length - 1];
  return {
    sources: FORMATS.map((format) => ({ type: MEDIA_TYPES[format], srcSet: picture.widths.map((w) => `${url(w, format)} ${w}w`).join(', ') })),
    src: url(widest, 'webp'),
    width: widest,
    height: picture.height,
  };
}

export const commonsKey = (file: string) => `commons:${file}`;
