/** The open data with the switch `entityFiles` on: the entities in a file for each type. The switch is read when the modules load, so they are loaded afresh. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let whole: string;
let split: string;
let data: typeof import('./data-export');
let graph: ReturnType<(typeof import('./data-export'))['loadPublicContent']>;
const commit = { date: '2026-12-01T00:00:00.000Z', note: null } as const;
const read = (dir: string, file: string) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));

async function exporter(entityFiles: boolean) {
  vi.resetModules();
  vi.doMock(import('../src/lib/hosting/switches'), async (original) => {
    const actual = await original();
    return { ...actual, switches: () => ({ ...actual.SWITCHES, entityFiles }) };
  });
  return import('./data-export');
}

beforeAll(async () => {
  whole = fs.mkdtempSync(path.join(os.tmpdir(), 'data-whole-'));
  split = fs.mkdtempSync(path.join(os.tmpdir(), 'data-split-'));
  const before = await exporter(false);
  before.writeDataExport(whole, before.loadPublicContent() as never, commit);
  data = await exporter(true);
  graph = data.loadPublicContent();
  data.writeDataExport(split, graph as never, commit);
}, 120_000);

afterAll(() => {
  vi.doUnmock('../src/lib/hosting/switches');
  for (const dir of [whole, split]) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the open data split by entity type', () => {
  it('holds the same archive, in files that are each within reach of the limit for longer', () => {
    const one = read(whole, 'archive.json');
    const { entityFiles, schemaVersion, ...rest } = read(split, 'archive.json') as { entityFiles: { type: string; file: string; count: number }[]; schemaVersion: number; translationFiles: unknown[] };
    expect([one.schemaVersion, schemaVersion]).toEqual([8, 10]);
    const entities = entityFiles.flatMap(({ file, type, count }) => {
      const own = read(split, file);
      expect(own).toMatchObject({ schemaVersion: 10, type });
      expect(own.entities).toHaveLength(count);
      return own.entities as { id: string }[];
    });
    expect(entities.sort((a, b) => (a.id < b.id ? -1 : 1))).toEqual(one.entities);
    for (const field of Object.keys(one).filter((f) => !['entities', 'schemaVersion', 'translationFiles'].includes(f))) expect((rest as Record<string, unknown>)[field], field).toEqual(one[field]);
    expect('entities' in rest).toBe(false);
    const largest = Math.max(...entityFiles.map(({ file }) => fs.statSync(path.join(split, file)).size));
    expect(largest).toBeLessThan(fs.statSync(path.join(whole, 'archive.json')).size / 2);
  });

  it('round-trips, and a changed or missing entity file is refused', () => {
    expect(data.verifyDataExport(split, graph as never, commit).counts.entities).toBeGreaterThan(3000);
    const file = path.join(split, 'entities', 'cosmology.json');
    const contents = fs.readFileSync(file);
    fs.writeFileSync(file, contents.toString('utf8').replace('"cosmology"', '"cosmologx"'));
    expect(() => data.verifyDataExport(split, graph as never, commit)).toThrow(/entities\/cosmology\.json does not match the manifest/);
    fs.rmSync(file);
    expect(() => data.verifyDataExport(split, graph as never, commit)).toThrow(/entities\/cosmology\.json is missing/);
    fs.writeFileSync(file, contents);
  }, 60_000);

  it('gives the agents exactly the files they had', async () => {
    const { agentArchiveFiles } = await import('../src/lib/mcp/agent-files');
    const from = (dir: string) => agentArchiveFiles((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
    const [a, b] = [from(whole), from(split)];
    expect([...b.keys()]).toEqual([...a.keys()]);
    for (const [name, text] of a) expect(b.get(name) === text, name).toBe(true);
  }, 60_000);

  it('leaves no entity file behind when the switch goes off again', async () => {
    const off = await exporter(false);
    off.writeDataExport(split, off.loadPublicContent() as never, commit);
    expect(fs.readdirSync(split).sort()).toEqual(fs.readdirSync(whole).sort());
  }, 60_000);
});
