/**
 * Makes the sizes of every picture from its original, puts the ones that are new in the bucket, reads them back, and records what it
 * verified in content/media.lock.json, the only thing the build looks at. Guide: docs/media.md.
 *
 *   npx tsx scripts/media-sync.ts --originals <folder> --dry-run        what would be made and uploaded; writes nothing
 *   npx tsx scripts/media-sync.ts --originals <folder> --store r2       the bucket; needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *   npx tsx scripts/media-sync.ts --originals <folder> --store <folder> a folder in place of the bucket
 *   ... --fetch          first downloads the Wikimedia Commons originals the folder lacks, one a second
 *   ... --only <text>    only the pictures whose key contains the text
 *
 * The folder of originals holds commons/<file name> for each entity image, and the files content/media/*.yaml name. It is never uploaded: the
 * originals stay on the owner's disk, and in a second place of the owner's choice. A picture whose original is missing keeps
 * the sizes it has; one that has none yet is listed, and its page goes on showing what it shows today.
 *
 * Nothing is ever overwritten or deleted, here or in the bucket: an older version of the site may still name it.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { contentRoots, loadContentUncached } from '../src/lib/content/load';
import { IMMUTABLE } from '../src/lib/hosting/cloudflare';
import { LOCK_FILE, FORMATS, MEDIA_TYPES, MEDIA_VERSION, commonsKey, loadMedia, objectKey, readLock, writeLock, type LockedPicture, type MediaLock, type PictureFormat } from '../src/lib/content/media';
import { verifiedImage } from '../src/lib/content/verification';
import { directoryStore, s3Store, type MediaStore } from './media-store';

/** The widths of every picture, and the one more of a picture that opens larger. The widest a record page shows is 320 CSS pixels, so 960 serves a phone of density 3. */
export const WIDTHS = [320, 640, 960] as const;
export const ZOOM_WIDTH = 1600;
/**
 * Quality to try, best first: the first whose 960-pixel file is within the budget is used for every width, and the last whatever
 * it gives. Measured on seven of the site's Commons pictures: 81 KB on average for AVIF at 50, 130 KB for WebP at 72 (SCALE.md 3.3).
 */
export const ENCODERS: Readonly<Record<PictureFormat, { qualities: readonly number[]; effort: number; budget: number }>> = {
  avif: { qualities: [50, 45, 40], effort: 6, budget: 120_000 },
  webp: { qualities: [72, 66, 60], effort: 5, budget: 180_000 },
};

/** The credit written into every file, so that a copy saved from the page still says whose it is. */
export interface EmbeddedCredit { creator: string; license: string; source: string; title: string; ai: boolean }

export interface Wanted {
  key: string;
  /** Path of the original inside the folder of originals. */
  file: string;
  /** What the record says the original's SHA-256 is, when it says so. */
  sha256?: string;
  credit: EmbeddedCredit;
  zoom: boolean;
}

/** A Commons file name as a file name: "File:" dropped, and "/" cannot occur in one. */
export function commonsFile(title: string): string {
  return path.join('commons', title.replace(/^File:/, '').replace(/ /g, '_'));
}

/** Every picture the content names: the verified image of each entity, and each record of content/media. */
export function wantedPictures(): Wanted[] {
  const g = loadContentUncached();
  if (g.errors.length) throw new Error(`${g.errors.length} content problem(s); run npm run content:validate`);
  const { records, problems } = loadMedia(contentRoots());
  if (problems.length) throw new Error(problems.map((p) => `${p.file}: ${p.message}`).join('\n'));
  const wanted = new Map<string, Wanted>();
  for (const e of g.entities.values()) {
    const image = e.image && verifiedImage(e.image.commons);
    if (!e.image || !image) continue;
    const key = commonsKey(e.image.commons);
    wanted.set(key, { key, file: commonsFile(e.image.commons), credit: { creator: e.image.credit, license: image.license, source: image.pageUrl, title: e.image.commons.replace(/^File:/, ''), ai: false }, zoom: false });
  }
  for (const m of records.values()) {
    wanted.set(m.id, { key: m.id, file: m.original.file, sha256: m.original.sha256, credit: { creator: m.credit.creator, license: `${m.credit.license}, ${m.credit.licenseUrl}`, source: m.credit.source ?? '', title: m.title, ai: m.made ? m.made.method.startsWith('ai-') : false }, zoom: m.zoom });
  }
  return [...wanted.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

/** The directory name of a picture's sizes: everything that decides their bytes, so that a change of any gives a new name. */
export function pictureName(original: string, credit: EmbeddedCredit, zoom: boolean): string {
  return sha256(JSON.stringify({ original, widths: [...WIDTHS, ...(zoom ? [ZOOM_WIDTH] : [])], encoders: ENCODERS, credit: [credit.creator, credit.license, credit.source, credit.title, credit.ai] })).slice(0, 16);
}

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function xmp({ creator, license, source, title, ai }: EmbeddedCredit): string {
  // IPTC's digital source types: how a picture that no camera took says so.
  const made = ai ? '<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>' : '';
  return (
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">' +
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlText(title)}</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>${xmlText(creator)}</rdf:li></rdf:Seq></dc:creator>` +
    `<xmpRights:UsageTerms><rdf:Alt><rdf:li xml:lang="x-default">${xmlText(license)}. Resized and converted.</rdf:li></rdf:Alt></xmpRights:UsageTerms><xmpRights:WebStatement>${xmlText(source)}</xmpRights:WebStatement><photoshop:Credit>${xmlText(creator)}</photoshop:Credit>${made}` +
    '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>'
  );
}

export interface Variant { width: number; height: number; format: PictureFormat; body: Buffer }

/** Every size of a picture, in every format. A picture narrower than a width is never enlarged: its own width is the widest. */
export async function makeVariants(original: Buffer, credit: EmbeddedCredit, zoom: boolean): Promise<{ variants: Variant[]; widths: number[]; height: number; overBudget: string[] }> {
  // rotate() applies the camera's orientation before it is dropped; the colours become sRGB, as a browser without the profile would read them.
  const upright = await sharp(original, { limitInputPixels: 1_000_000_000 }).rotate().toColourspace('srgb').toBuffer({ resolveWithObject: true });
  const full = upright.info.width;
  const targets = [...WIDTHS, ...(zoom ? [ZOOM_WIDTH] : [])];
  const widths = [...new Set(targets.map((w) => Math.min(w, full)))].sort((a, b) => a - b);
  const variants: Variant[] = [];
  const overBudget: string[] = [];
  let height = 0;
  const encode = (width: number, format: PictureFormat, quality: number) =>
    sharp(upright.data, { limitInputPixels: 1_000_000_000 })
      .resize({ width })
      .withExif({ IFD0: { Artist: ascii(credit.creator), Copyright: ascii(`${credit.license}. ${credit.source}`) } })
      .withXmp(xmp(credit))
      .toFormat(format, { quality, effort: ENCODERS[format].effort })
      .toBuffer({ resolveWithObject: true });
  for (const format of FORMATS) {
    const { qualities, budget } = ENCODERS[format];
    const page = Math.min(960, widths[widths.length - 1]);
    let quality = qualities[0];
    for (quality of qualities) if ((await encode(page, format, quality)).info.size <= budget) break;
    for (const width of widths) {
      const { data, info } = await encode(width, format, quality);
      if (width === widths[widths.length - 1]) height = info.height;
      if (width === page && info.size > budget) overBudget.push(`${format} at ${width} px is ${Math.round(info.size / 1000)} KB, over ${budget / 1000} KB, at the lowest quality`);
      variants.push({ width, height: info.height, format, body: data });
    }
  }
  return { variants, widths, height, overBudget };
}

/** EXIF text is ASCII; the XMP beside it has the name as it is written. */
const ascii = (s: string) => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '');

export interface SyncResult { uploaded: string[]; reused: string[]; current: string[]; missing: string[]; problems: string[]; warnings: string[]; bytes: number }

/**
 * Brings the store and the lock up to what is wanted. `save` is called after each picture, so a run that is stopped
 * loses nothing it has verified.
 */
export async function syncPictures({ wanted, originals, store, lock, save, dryRun, today, log = () => undefined }: {
  wanted: readonly Wanted[]; originals: string; store: MediaStore | null; lock: MediaLock; save: (lock: MediaLock) => void; dryRun: boolean; today: string; log?: (line: string) => void;
}): Promise<SyncResult> {
  const result: SyncResult = { uploaded: [], reused: [], current: [], missing: [], problems: [], warnings: [], bytes: 0 };
  const stored = store ? await store.list(`${MEDIA_VERSION}/`) : new Set<string>();
  for (const picture of wanted) {
    const file = path.join(originals, picture.file);
    const locked = Object.hasOwn(lock.pictures, picture.key) ? lock.pictures[picture.key] : undefined;
    const absent = locked && store
      ? locked.widths.flatMap((w) => FORMATS.map((f) => objectKey(locked.name, w, f))).filter((key) => !stored.has(key))
      : [];
    if (absent.length && !dryRun) {
      delete lock.pictures[picture.key];
      save(lock);
    }
    if (!fs.existsSync(file)) {
      if (absent.length) result.problems.push(`${picture.key}: missing ${absent.join(', ')} and no original to repair them`);
      else if (!locked) result.missing.push(`${picture.key}: no ${picture.file} in the folder of originals`);
      else if (locked.name !== pictureName(locked.original, picture.credit, picture.zoom)) result.warnings.push(`${picture.key}: its credit or the encoder settings changed, and ${picture.file} is not in the folder, so it keeps its earlier sizes`);
      else result.current.push(picture.key);
      continue;
    }
    const original = fs.readFileSync(file);
    const digest = sha256(original);
    if (picture.sha256 && picture.sha256 !== digest) {
      result.problems.push(`${picture.key}: ${picture.file} is not the file its record describes (SHA-256 ${digest.slice(0, 12)}..., recorded ${picture.sha256.slice(0, 12)}...)`);
      continue;
    }
    const name = pictureName(digest, picture.credit, picture.zoom);
    if (locked?.name === name && !absent.length) {
      result.current.push(picture.key);
      continue;
    }
    try {
      const { variants, widths, height, overBudget } = await makeVariants(original, picture.credit, picture.zoom);
      result.warnings.push(...overBudget.map((w) => `${picture.key}: ${w}`));
      const fresh = variants.filter((v) => !stored.has(objectKey(name, v.width, v.format)));
      result.bytes += fresh.reduce((n, v) => n + v.body.length, 0);
      (fresh.length ? result.uploaded : result.reused).push(picture.key);
      log(`${dryRun ? 'would upload' : 'uploading'} ${fresh.length} of ${variants.length} files for ${picture.key} (${name})`);
      if (dryRun || !store) continue;
      await Promise.all(fresh.map((v) => store.put(objectKey(name, v.width, v.format), { body: v.body, type: MEDIA_TYPES[v.format], cacheControl: IMMUTABLE })));
      // Read back what the bucket has. Files an earlier run put there were made by the same settings, but perhaps by another release of the
      // encoder, so they are checked for being the picture (format and size) and not for being the same bytes.
      const sizes: Record<PictureFormat, number[]> = { avif: [], webp: [] };
      for (const v of variants) {
        const key = objectKey(name, v.width, v.format);
        const back = await store.get(key);
        if (!back) throw new Error(`${key} is not in the store after the upload`);
        if (back.type !== MEDIA_TYPES[v.format] || back.cacheControl !== IMMUTABLE) throw new Error(`${key} is stored as "${back.type}", "${back.cacheControl}"`);
        if (fresh.includes(v)) {
          if (!back.body.equals(v.body)) throw new Error(`${key} came back different from what was sent`);
        } else {
          const image = sharp(back.body, { failOn: 'warning' });
          const meta = await image.metadata();
          const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta.format;
          if (format !== v.format) throw new Error(`${key} has the wrong image format`);
          if (meta.xmp?.toString() !== xmp(picture.credit) || !meta.exif?.includes(ascii(picture.credit.creator)) ||
              !meta.exif.includes(ascii(`${picture.credit.license}. ${picture.credit.source}`))) throw new Error(`${key} lacks the expected credit`);
          await image.raw().toBuffer();
          if (meta.width !== v.width || meta.height !== v.height) throw new Error(`${key} is ${meta.width} by ${meta.height}, not ${v.width} by ${v.height}`);
        }
        sizes[v.format].push(back.body.length);
      }
      const entry: LockedPicture = { name, original: digest, widths, height, bytes: sizes, verified: today };
      lock.pictures[picture.key] = entry;
      save(lock);
    } catch (error) {
      result.problems.push(`${picture.key}: ${(error as Error).message}`);
    }
  }
  return result;
}

/** Downloads the Commons originals the folder lacks, one a second, as Wikimedia asks of scripts. */
async function fetchOriginals(wanted: readonly Wanted[], originals: string): Promise<void> {
  const absent = wanted.filter((w) => w.key.startsWith('commons:') && !fs.existsSync(path.join(originals, w.file)));
  console.log(`media-sync: ${absent.length} Commons originals to download`);
  for (const [i, w] of absent.entries()) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 1000));
    const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(w.key.slice('commons:File:'.length))}`;
    const response = await fetch(url, { headers: { 'User-Agent': 'media-sync/1.0 (a script that keeps local copies of originals)' } });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.startsWith('image/')) {
      console.log(`  ${w.key}: ${response.status} ${type}`);
      await response.body?.cancel();
      continue;
    }
    const file = path.join(originals, w.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, Buffer.from(await response.arrayBuffer()));
    fs.renameSync(`${file}.part`, file);
    console.log(`  ${w.file}`);
  }
}

export function lockForStore(name?: string): string {
  return name && name !== 'r2' ? path.resolve(name, 'trial-media.lock.json') : path.resolve(LOCK_FILE);
}

function storeFor(name: string): MediaStore {
  if (name !== 'r2') return directoryStore(path.resolve(name));
  const need = (variable: string) => process.env[variable] || (() => { throw new Error(`${variable} must be set in the environment to write to the bucket (docs/media.md)`); })();
  return s3Store({ endpoint: `https://${need('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`, bucket: 'thebharatrepo-media', accessKeyId: need('R2_ACCESS_KEY_ID'), secretAccessKey: need('R2_SECRET_ACCESS_KEY') });
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const originals = value('--originals');
  const store = value('--store');
  const dryRun = args.includes('--dry-run');
  const known = new Set(['--originals', '--store', '--only', '--dry-run', '--fetch']);
  const stray = args.filter((a, i) => (a.startsWith('--') ? !known.has(a) : !['--originals', '--store', '--only'].includes(args[i - 1])));
  if (!originals || stray.length || (!store && !dryRun)) {
    console.log('usage: npx tsx scripts/media-sync.ts --originals <folder> (--dry-run | --store r2 | --store <folder>) [--fetch] [--only <text>]');
    return 2;
  }
  const only = value('--only');
  const wanted = wantedPictures().filter((w) => !only || w.key.includes(only));
  if (args.includes('--fetch') && !dryRun) await fetchOriginals(wanted, originals);
  const file = lockForStore(store);
  const r = await syncPictures({ wanted, originals: path.resolve(originals), store: store ? storeFor(store) : null, lock: readLock(file), save: (lock) => writeLock(lock, file), dryRun, today: new Date().toISOString().slice(0, 10), log: (line) => console.log(`  ${line}`) });
  const list = (what: string, items: string[]) => {
    if (items.length) console.log(`media-sync: ${items.length} ${what}:\n${items.slice(0, 20).map((i) => `  ${i}`).join('\n')}${items.length > 20 ? `\n  ...and ${items.length - 20} more` : ''}`);
  };
  list('without an original, so not served from the media host yet', r.missing);
  list('warning(s)', r.warnings);
  list('problem(s)', r.problems);
  console.log(`media-sync: ${wanted.length} pictures: ${r.current.length} up to date, ${r.uploaded.length} ${dryRun ? 'to upload' : 'uploaded'} (${(r.bytes / 1e6).toFixed(1)} MB), ${r.reused.length} already in the store, ${r.missing.length} without an original, ${r.problems.length} failed${dryRun ? '; nothing was written' : ''}`);
  return r.problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().then(
    (code) => { process.exitCode = code; },
    (error: Error) => {
      console.log(`error: media-sync: ${error.message}`);
      process.exitCode = 1;
    },
  );
}
