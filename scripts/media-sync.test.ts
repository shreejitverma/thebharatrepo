import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readLock, servedPicture, writeLock, type MediaLock } from '../src/lib/content/media';
import { directoryStore, s3Store, signedHeaders, type MediaStore } from './media-store';
import { commonsFile, makeVariants, pictureName, syncPictures, wantedPictures, type EmbeddedCredit, type Wanted } from './media-sync';

const credit: EmbeddedCredit = { creator: 'Zoë Ñandú', license: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:X.jpg', title: 'X.jpg', ai: false };
const picture: Wanted = { key: 'commons:File:A b.jpg', file: commonsFile('File:A b.jpg'), credit, zoom: false };
let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-sync-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A photograph-like original: noise over a gradient, so it has a size worth compressing. */
async function original(width: number, height: number, file = picture.file) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = ((i / 3) % width) / (width / 200) + ((i * 7919) % 23);
  const target = path.join(dir, 'originals', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  await sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg().toFile(target);
  return fs.readFileSync(target);
}

async function sync(store: MediaStore | null, lock: MediaLock, more: Partial<Parameters<typeof syncPictures>[0]> = {}) {
  const saves: number[] = [];
  const result = await syncPictures({ wanted: [picture], originals: path.join(dir, 'originals'), store, lock, save: (l) => saves.push(Object.keys(l.pictures).length), dryRun: false, today: '2027-01-01', ...more });
  return { result, saves };
}

describe('the sizes of a picture', () => {
  it('are fixed widths in AVIF and WebP, upright, never enlarged, with the credit inside', async () => {
    const sideways = await sharp(await original(1200, 800)).withMetadata({ orientation: 6 }).toBuffer();
    const { variants, widths, height } = await makeVariants(sideways, credit, false);
    // Orientation 6 is a quarter turn: 1200 by 800 is shown 800 wide and 1200 high.
    expect(widths).toEqual([320, 640, 800]);
    expect(height).toBe(1200);
    expect(variants.map((v) => `${v.format} ${v.width}x${v.height}`)).toEqual(['avif 320x480', 'avif 640x960', 'avif 800x1200', 'webp 320x480', 'webp 640x960', 'webp 800x1200']);
    for (const v of variants) {
      const meta = await sharp(v.body).metadata();
      expect([meta.width, meta.height, meta.orientation ?? 1]).toEqual([v.width, v.height, 1]);
      expect(meta.xmp?.toString('utf8')).toContain('Zoë Ñandú');
      expect(meta.xmp?.toString('utf8')).toContain('CC BY-SA 4.0. Resized and converted.');
      expect(meta.exif?.toString('latin1')).toContain('Zoe Nandu');
    }
  }, 30_000);

  it('have one name for one original, settings and credit, and another when any of them changes', () => {
    const name = pictureName('a'.repeat(64), credit, false);
    expect(name).toMatch(/^[0-9a-f]{16}$/);
    expect(pictureName('a'.repeat(64), { ...credit }, false)).toBe(name);
    expect(new Set([name, pictureName('b'.repeat(64), credit, false), pictureName('a'.repeat(64), { ...credit, license: 'CC0' }, false), pictureName('a'.repeat(64), credit, true)]).size).toBe(4);
  });

  it('say when they were made by a model', async () => {
    const { variants } = await makeVariants(await original(400, 300), { ...credit, ai: true }, false);
    expect((await sharp(variants[0].body).metadata()).xmp?.toString('utf8')).toContain('digitalsourcetype/trainedAlgorithmicMedia');
  });
});

describe('media-sync', () => {
  it('uploads what is new, verifies it, records it, and then has nothing to do', async () => {
    await original(1200, 800);
    const store = directoryStore(path.join(dir, 'bucket'));
    const lock: MediaLock = { version: 1, pictures: {} };
    const first = await sync(store, lock);
    expect(first.result).toMatchObject({ uploaded: [picture.key], missing: [], problems: [] });
    expect(first.saves).toEqual([1]);
    const entry = lock.pictures[picture.key];
    expect(entry).toMatchObject({ widths: [320, 640, 960], height: 640, verified: '2027-01-01' });
    expect([...(await store.list('v1/'))].sort()).toEqual(['avif', 'webp'].flatMap((f) => [320, 640, 960].map((w) => `v1/${entry.name}/${w}.${f}`)).sort());
    expect(await store.get(`v1/${entry.name}/320.avif`)).toMatchObject({ type: 'image/avif', cacheControl: 'public, max-age=31536000, immutable' });
    const second = await sync(store, lock);
    expect(second.result).toMatchObject({ uploaded: [], current: [picture.key] });
    expect(second.saves).toEqual([]);
  }, 30_000);

  it('writes nothing in a dry run', async () => {
    await original(700, 500);
    const lock: MediaLock = { version: 1, pictures: {} };
    const { result, saves } = await sync(directoryStore(path.join(dir, 'bucket')), lock, { dryRun: true });
    expect(result.uploaded).toEqual([picture.key]);
    expect(result.bytes).toBeGreaterThan(1000);
    expect([saves, lock.pictures, fs.existsSync(path.join(dir, 'bucket'))]).toEqual([[], {}, false]);
  });

  it('finishes an upload that was interrupted, and keeps the files an earlier run made', async () => {
    await original(700, 500);
    const store = directoryStore(path.join(dir, 'bucket'));
    const lock: MediaLock = { version: 1, pictures: {} };
    await sync(store, lock);
    const { name } = lock.pictures[picture.key];
    fs.rmSync(path.join(dir, 'bucket', 'v1', name, '640.webp'));
    const kept = fs.statSync(path.join(dir, 'bucket', 'v1', name, '320.avif')).mtimeMs;
    const { result } = await sync(store, lock);
    expect(result).toMatchObject({ uploaded: [picture.key], problems: [] });
    expect(fs.statSync(path.join(dir, 'bucket', 'v1', name, '320.avif')).mtimeMs).toBe(kept);
  }, 30_000);

  it('does not record a picture whose files come back different, mislabelled or not at all', async () => {
    await original(700, 500);
    const good = directoryStore(path.join(dir, 'bucket'));
    const faults: [RegExp, Partial<MediaStore>][] = [
      [/came back different/, { get: async (key) => ((o) => o && { ...o, body: Buffer.concat([o.body, Buffer.from('x')]) })(await good.get(key)) }],
      [/is stored as "text\/plain"/, { get: async (key) => ((o) => o && { ...o, type: 'text/plain' })(await good.get(key)) }],
      [/not in the store after the upload/, { get: async () => null }],
      [/no room/, { put: async () => { throw new Error('no room'); } }],
    ];
    for (const [message, fault] of faults) {
      const lock: MediaLock = { version: 1, pictures: {} };
      const store: MediaStore = { ...good, list: async () => new Set(), put: async () => undefined, ...fault };
      if (!fault.put) await sync(good, { version: 1, pictures: {} });
      const { result } = await sync(store, lock);
      expect(result.problems.join()).toMatch(message);
      expect(lock.pictures).toEqual({});
    }
  }, 60_000);

  it('leaves a picture as it is when its original is not there, and refuses an original that is not the recorded one', async () => {
    const lock: MediaLock = { version: 1, pictures: {} };
    expect((await sync(null, lock, { dryRun: true })).result.missing).toEqual(['commons:File:A b.jpg: no commons/A_b.jpg in the folder of originals']);
    const body = await original(400, 300);
    const store = directoryStore(path.join(dir, 'bucket'));
    await sync(store, lock);
    fs.rmSync(path.join(dir, 'originals', picture.file));
    expect((await sync(store, lock)).result).toMatchObject({ current: [picture.key], missing: [], warnings: [] });
    expect((await sync(store, lock, { wanted: [{ ...picture, credit: { ...credit, license: 'CC0' } }] })).result.warnings.join()).toMatch(/keeps its earlier sizes/);
    fs.writeFileSync(path.join(dir, 'originals', picture.file), body);
    expect((await sync(store, lock, { wanted: [{ ...picture, sha256: '0'.repeat(64) }] })).result.problems.join()).toMatch(/is not the file its record describes/);
  }, 30_000);

  it('knows every verified picture of the content, each with a credit', () => {
    const wanted = wantedPictures();
    expect(wanted.length).toBeGreaterThan(300);
    for (const w of wanted) {
      expect(w.credit.creator.length, w.key).toBeGreaterThan(1);
      expect(w.credit.license, w.key).not.toBe('unknown');
      expect(w.file, w.key).not.toMatch(/\.\.\//);
    }
    expect(new Set(wanted.map((w) => w.file)).size).toBe(wanted.length);
  }, 30_000);
});

describe('the lock file', () => {
  it('survives a round trip, one picture a line, and refuses what a page could not use', () => {
    const file = path.join(dir, 'lock.json');
    const entry = { name: '0123456789abcdef', original: 'a'.repeat(64), widths: [320, 640], height: 480, bytes: { avif: [1, 2], webp: [3, 4] }, verified: '2027-01-01' };
    writeLock({ version: 1, pictures: { b: entry, a: entry } }, file);
    expect(readLock(file).pictures).toEqual({ a: entry, b: entry });
    expect(fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('    "'))).toHaveLength(2);
    expect(() => writeLock({ version: 1, pictures: { a: { ...entry, widths: [640, 320] } } }, file)).toThrow(/ascend/);
    expect(() => writeLock({ version: 1, pictures: { a: { ...entry, bytes: { avif: [1], webp: [3, 4] } } } }, file)).toThrow(/one entry for each width/);
    expect(readLock(path.join(dir, 'none.json'))).toEqual({ version: 1, pictures: {} });
    expect(servedPicture('a', { on: true, lock: readLock(file), base: 'https://m.test' })?.src).toBe('https://m.test/v1/0123456789abcdef/640.webp');
  });
});

describe('the S3 store', () => {
  it('signs requests as AWS documents it', () => {
    const keys = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z') };
    // The worked examples of https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
    const get = signedHeaders({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), headers: { Range: 'bytes=0-9' } }, keys);
    expect(get.authorization).toMatch(/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
    const list = signedHeaders({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J') }, keys);
    expect(list.authorization).toMatch(/Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
  });

  it('syncs to a server that speaks the protocol, page by page, retries a fault, and never writes a name twice', async () => {
    const objects = new Map<string, { body: Buffer; headers: http.IncomingHttpHeaders }>();
    let faults = 1;
    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const chunks: Buffer[] = [];
      request.on('data', (c: Buffer) => chunks.push(c)).on('end', () => {
        const body = Buffer.concat(chunks);
        const expected = signedHeaders(
          { method: request.method ?? '', url: new URL(request.url ?? '/', `http://${request.headers.host}`), body, headers: Object.fromEntries(['content-type', 'cache-control', 'if-none-match'].flatMap((h) => (request.headers[h] ? [[h, String(request.headers[h])]] : []))) },
          { accessKeyId: 'id', secretAccessKey: 'secret', now: new Date('2027-01-01T00:00:00Z') },
        );
        if (request.headers.authorization !== expected.authorization) return response.writeHead(403).end('SignatureDoesNotMatch');
        const key = decodeURIComponent(url.pathname.slice('/pictures/'.length));
        if (request.method === 'GET' && !key) {
          const keys = [...objects.keys()].filter((k) => k.startsWith(url.searchParams.get('prefix') ?? '')).sort();
          const from = Number(url.searchParams.get('continuation-token') ?? 0);
          const more = from + 2 < keys.length ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : '';
          return response.writeHead(200).end(`<ListBucketResult>${keys.slice(from, from + 2).map((k) => `<Contents><Key>${k}</Key></Contents>`).join('')}${more}</ListBucketResult>`);
        }
        if (request.method === 'PUT') {
          if (faults-- > 0) return response.writeHead(503).end('SlowDown');
          if (objects.has(key) && request.headers['if-none-match'] === '*') return response.writeHead(412).end();
          objects.set(key, { body, headers: request.headers });
          return response.writeHead(200).end();
        }
        const found = objects.get(key);
        if (!found) return response.writeHead(404).end();
        return response.writeHead(200, { 'content-type': found.headers['content-type'], 'cache-control': found.headers['cache-control'] }).end(found.body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
    try {
      const { port } = server.address() as { port: number };
      const store = s3Store({ endpoint: `http://localhost:${port}`, bucket: 'pictures', accessKeyId: 'id', secretAccessKey: 'secret', now: () => new Date('2027-01-01T00:00:00Z') });
      await original(700, 500);
      const lock: MediaLock = { version: 1, pictures: {} };
      expect((await sync(store, lock)).result).toMatchObject({ uploaded: [picture.key], problems: [] });
      expect((await store.list('v1/')).size).toBe(6);
      expect((await sync(store, lock)).result.current).toEqual([picture.key]);
      const [key] = objects.keys();
      await expect(store.put(key, { body: Buffer.from('other'), type: 'image/avif', cacheControl: 'x' })).rejects.toThrow(/never written twice/);
      expect(await store.get('v1/none/320.avif')).toBeNull();
      const stranger = s3Store({ endpoint: `http://localhost:${port}`, bucket: 'pictures', accessKeyId: 'id', secretAccessKey: 'wrong', now: () => new Date('2027-01-01T00:00:00Z') });
      await expect(stranger.list('v1/')).rejects.toThrow(/403/);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }, 30_000);
});
