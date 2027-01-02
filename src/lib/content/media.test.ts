import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { switches } from '../hosting/switches';
import Picture from '../../components/Picture';
import { MediaSchema, loadMedia, mediaBaseUrl, readLock, servedPicture, type MediaLock } from './media';

const lock: MediaLock = { version: 1, pictures: { 'commons:File:A.jpg': { name: '0123456789abcdef', original: 'a'.repeat(64), widths: [320, 640, 960], height: 640, bytes: { avif: [1, 2, 3], webp: [1, 2, 3] }, verified: '2027-01-01' } } };
const base = 'https://media.test';

const photograph = {
  id: 'media.sanchi-gate', kind: 'photograph', original: { file: 'sanchi/gate.jpg', sha256: 'a'.repeat(64) }, title: 'The north gate at Sanchi',
  alt: { en: 'A carved stone gateway in front of a low dome', hi: 'एक नीचे गुंबद के सामने नक्काशीदार पत्थर का तोरण' },
  credit: { creator: 'A. Photographer', holder: 'Archaeological Survey of India', source: 'https://example.org/gate', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', checked: '2027-01-01' },
};
const made = { sheet: 'plate.discus-line', method: 'hand-drawn', by: 'A. Draughtsman', approvedBy: 'The owner', approvedOn: '2027-01-01' };
const problem = (record: unknown) => MediaSchema.safeParse(record).error?.issues.map((i) => i.message).join('; ') ?? '';

describe('a picture record', () => {
  it('cannot be written without its text in both languages, its credit and its licence', () => {
    expect(problem(photograph)).toBe('');
    for (const field of ['alt', 'credit', 'title', 'original']) expect(MediaSchema.safeParse({ ...photograph, [field]: undefined }).success, field).toBe(false);
    expect(MediaSchema.safeParse({ ...photograph, alt: { en: photograph.alt.en } }).success).toBe(false);
    for (const field of ['creator', 'license', 'licenseUrl', 'checked']) expect(MediaSchema.safeParse({ ...photograph, credit: { ...photograph.credit, [field]: undefined } }).success, field).toBe(false);
    expect(problem({ ...photograph, credit: { ...photograph.credit, holder: undefined } })).toMatch(/holding institution and its source page/);
    expect(MediaSchema.safeParse({ ...photograph, original: { ...photograph.original, file: '../secret.jpg' } }).success).toBe(false);
  });

  it('of a picture made for the site needs its description sheet and an approval', () => {
    expect(problem({ ...photograph, kind: 'made' })).toMatch(/needs its description sheet/);
    expect(problem({ ...photograph, kind: 'made', made })).toBe('');
    expect(MediaSchema.safeParse({ ...photograph, kind: 'made', made: { ...made, approvedBy: undefined } }).success).toBe(false);
    expect(problem({ ...photograph, made })).toMatch(/was not made for this site/);
  });

  it('is read from content/media, where a picture itself or a misnamed record is a problem', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));
    try {
      fs.mkdirSync(path.join(root, 'media'));
      fs.writeFileSync(path.join(root, 'media', 'sanchi-gate.yaml'), JSON.stringify(photograph));
      expect(loadMedia([root, '/nowhere'])).toMatchObject({ problems: [] });
      expect([...loadMedia([root]).records.keys()]).toEqual(['media.sanchi-gate']);
      fs.writeFileSync(path.join(root, 'media', 'gate.yaml'), JSON.stringify(photograph));
      fs.writeFileSync(path.join(root, 'media', 'gate.jpg'), '');
      expect(loadMedia([root]).problems.map((p) => p.message).join('; ')).toMatch(/never committed.*must be media\.gate/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('a picture on a page', () => {
  it('is served from the media host only when that is switched on and the last sync verified it', () => {
    expect(servedPicture('commons:File:A.jpg', { on: false, lock, base })).toBeNull();
    expect(servedPicture('commons:File:B.jpg', { on: true, lock, base })).toBeNull();
    expect(servedPicture('constructor', { on: true, lock, base })).toBeNull();
    expect(Boolean(servedPicture('commons:File:A.jpg', { lock }))).toBe(switches().pictures);
  });

  it('lets the browser choose format and width, and keeps its place', () => {
    const picture = servedPicture('commons:File:A.jpg', { on: true, lock, base });
    if (!picture) throw new Error('no picture');
    const at = (w: number, f: string) => `https://media.test/v1/0123456789abcdef/${w}.${f}`;
    expect(renderToStaticMarkup(createElement(Picture, { picture, alt: 'A gate', sizes: '320px', lang: 'en' }))).toBe(
      `<picture><source type="image/avif" srcSet="${at(320, 'avif')} 320w, ${at(640, 'avif')} 640w, ${at(960, 'avif')} 960w" sizes="320px"/>` +
        `<source type="image/webp" srcSet="${at(320, 'webp')} 320w, ${at(640, 'webp')} 640w, ${at(960, 'webp')} 960w" sizes="320px"/>` +
        `<img src="${at(960, 'webp')}" alt="A gate" lang="en" width="960" height="640" loading="lazy" decoding="async"/></picture>`,
    );
  });

  it('comes from one address, which only a test build may change', () => {
    expect(mediaBaseUrl({})).toBe('https://media.thebharatrepo.com');
    expect(mediaBaseUrl({ MEDIA_BASE_URL: 'http://localhost:9000/' })).toBe('http://localhost:9000');
    for (const host of ['DEPLOY_TARGET', 'WORKERS_CI', 'CF_PAGES', 'VERCEL', 'VERCEL_ENV']) {
      expect(() => mediaBaseUrl({ MEDIA_BASE_URL: 'http://localhost:9000', [host]: host === 'DEPLOY_TARGET' ? 'cloudflare' : '1' })).toThrow(/local and test builds/);
    }
  });

  it('has a lock file that reads, and no picture is committed to public/ but the share cards', () => {
    expect(readLock().version).toBe(1);
    const rasters = (fs.readdirSync('public', { recursive: true }) as string[]).filter((f) => /\.(?:png|jpe?g|webp|avif|gif|tiff?)$/i.test(f) && !f.startsWith(`og${path.sep}`));
    expect(rasters).toEqual([]);
  });
});
