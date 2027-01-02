import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KC_ITEMS_URL, kcNamesUrl, kcSearchUrl, kcEntryPackUrl } from '../src/lib/content/public-data';
import { packOf } from '../src/lib/hash';
import { RECORD_PACKS } from '../src/lib/mcp/archive';
import { layOutAgentAssets, layOutLanguageAssets, walkAssets, writeAssetsIgnore } from './cloudflare-assets';

const dirs: string[] = [];
function exported(): { out: string; build: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudflare-assets-'));
  dirs.push(root);
  const out = path.join(root, 'out');
  for (const file of ['index.html', 'index.txt', 'hi.html', 'hi.txt', 'hi/history.html', 'hi/history/x.txt', 'history.html', 'hindi.html', '404.html', '_headers', '_redirects', '_next/static/chunks/a.js', 'archive/person/ashoka.html', 'archive/person/ashoka.md', 'data/archive.json', 'data/entities/person.json', 'data/kaalchakra.json', 'data/translations/hi/person.json', 'agents/index.json', 'llms.txt']) {
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    fs.writeFileSync(path.join(out, file), file);
  }
  const person = { id: 'person.ashoka', type: 'person', kind: 'person', names: { en: 'Ashoka' }, aliases: [], summary: 'A king.', tags: [], datings: [], claims: [{ grade: 'A', text: 'A claim.', sources: ['src.x'] }], relations: [] };
  const archive = { schemaVersion: 7, license: 'CC', entities: [person], sources: [{ id: 'src.x', type: 'book', title: 'X', authors: [], editors: [] }], articles: [], debates: [], learningPaths: [], tellings: [], lineages: [], houses: [], translationFiles: [{ language: 'hi', records: 'person', file: 'translations/hi/person.json', count: 1, bytes: 1, sha256: '' }] };
  fs.writeFileSync(path.join(out, 'data/archive.json'), JSON.stringify(archive));
  fs.writeFileSync(path.join(out, 'data/translations/hi/person.json'), JSON.stringify({ schemaVersion: 7, language: 'hi', records: 'person', translations: [{ id: 'person.ashoka', name: 'अशोक', summary: 'राजा।' }] }));
  return { out, build: path.join(root, 'build') };
}
const files = (dir: string, without: string[] = []) => {
  const list: string[] = [];
  walkAssets(dir, (file) => list.push(file), without);
  return list.sort();
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the files of each Worker', () => {
  it('keeps the entire Hindi wheel and English fallback on the same Worker across rollbacks', () => {
    const { out, build } = exported();
    const paths = [KC_ITEMS_URL, kcNamesUrl('hi')!, kcSearchUrl('hi'), kcEntryPackUrl('x', 'hi'), kcEntryPackUrl('x')].map((url) => url.slice(1));
    for (const file of paths) {
      fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
      fs.writeFileSync(path.join(out, file), 'generation');
    }
    const hindi = files(layOutLanguageAssets(out, build, 'hi'));
    expect(files(out, ['hi'])).toEqual(expect.arrayContaining(paths));
    expect(hindi.filter((file) => paths.includes(file))).toEqual([]);
  });

  it('split by language are every file once, but for the scripts and the 404 page, which each Worker has', () => {
    const { out, build } = exported();
    const all = files(out);
    const hindi = files(layOutLanguageAssets(out, build, 'hi'));
    const site = files(out, ['hi']);
    expect(hindi).toEqual(['404.html', '_next/static/chunks/a.js', 'hi.html', 'hi.txt', 'hi/history.html', 'hi/history/x.txt']);
    expect(site).toContain('hindi.html');
    expect(site).toContain('history.html');
    expect([...new Set([...site, ...hindi])].sort()).toEqual(all);
    expect(site.filter((f) => hindi.includes(f))).toEqual(['404.html', '_next/static/chunks/a.js']);
    for (const name of ['_headers', '_redirects']) expect(fs.existsSync(path.join(build, 'languages', 'hi', name))).toBe(true);
  });

  it('tell Wrangler to leave another Worker\'s files out of the site, only while there is one', () => {
    const { out } = exported();
    writeAssetsIgnore(out, ['hi']);
    // Let Git apply the whole ignore file, including any later negation.
    const root = path.dirname(out);
    execFileSync('git', ['init', '--quiet', root]);
    const actual = execFileSync('git', ['ls-files', '--others', '--exclude-per-directory=.assetsignore'], { cwd: out, encoding: 'utf8' })
      .trim().split('\n').filter((file) => !['_headers', '_redirects', '.assetsignore'].includes(file)).sort();
    expect(actual).toEqual(files(out, ['hi']));
    expect(files(out)).not.toContain('.assetsignore');
    writeAssetsIgnore(out, []);
    expect(fs.existsSync(path.join(out, '.assetsignore'))).toBe(false);
  });

  it('of the agents are what their endpoints read, beside the site or in a Worker of their own', () => {
    const { out, build } = exported();
    const made = ['agents/archive.json', 'agents/translations/hi/person.json'];
    layOutAgentAssets(out, build, false);
    const site = files(out);
    for (const file of made) expect(site).toContain(file);
    expect(site.filter((f) => f.startsWith('agents/records/'))).toHaveLength(RECORD_PACKS);

    layOutAgentAssets(out, build, true);
    const own = files(path.join(build, 'agents-assets'));
    expect(own.filter((f) => !f.startsWith('agents/records/'))).toEqual(['agents/archive.json', 'agents/index.json', 'agents/translations/hi/person.json', 'archive/person/ashoka.md', 'llms.txt']);
    expect(own.filter((f) => f.startsWith('agents/records/'))).toHaveLength(RECORD_PACKS);
    // And the site no longer carries them.
    expect(files(out).filter((f) => f.startsWith('agents/'))).toEqual(['agents/index.json']);
    const pack = JSON.parse(fs.readFileSync(path.join(build, 'agents-assets', 'agents', 'records', `${packOf('person.ashoka', RECORD_PACKS)}.json`), 'utf8'));
    expect(pack['person.ashoka']).toMatchObject({ entity: { claims: [{ text: 'A claim.' }] }, translated: { hi: { name: 'अशोक' } } });
  });
});
