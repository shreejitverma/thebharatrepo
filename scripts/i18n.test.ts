import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { afterEach, beforeEach, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
let out: string;

beforeEach(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-i18n-'));
});

afterEach(() => {
  fs.rmSync(out, { recursive: true, force: true });
});

/** The command as an editor runs it, over the archive and the end-to-end fixtures, which have no Hindi. */
const i18n = (...args: string[]) =>
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/i18n.ts', ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, CONTENT_ROOTS: 'content:e2e/fixtures/content' } });

const missing = (kind: string) => {
  const lines = i18n('status', 'hi', '--missing', kind, '--limit', '1000').split('\n');
  const from = lines.findIndex((line) => line.startsWith(`  missing ${kind}[`)) + 1;
  const to = lines.findIndex((line, i) => i >= from && !line.startsWith('    '));
  return lines.slice(from, to).map((line) => line.trim());
};

const read = (file: string) => YAML.parse(fs.readFileSync(path.join(out, 'i18n/hi', file), 'utf8'));

it('scaffolds an order of battle, not its war, from the id the status lists as missing', () => {
  const ids = missing('orders-of-battle');
  expect(ids).toContain('order-of-battle:event.fixture-war');
  i18n('scaffold', 'hi', ...ids, '--out', out);
  expect(read('orders-of-battle/fixture-war.yaml').id).toBe('event.fixture-war');
  expect(fs.existsSync(path.join(out, 'i18n/hi/entities'))).toBe(false);
});

it('scaffolds a row of every registry from the ids the status lists as missing', () => {
  const ids = missing('labels');
  i18n('scaffold', 'hi', ...ids, '--out', out);
  const rows = (file: string) => (read(file) as { id: string }[]).map((row) => row.id);
  expect(rows('houses.yaml')).toContain('house.fixture-lunar');
  expect(rows('tellings.yaml')).toContain('fixture-main');
  expect(rows('clusters.yaml')).toContain('fixture-epic');
});
