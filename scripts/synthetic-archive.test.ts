import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const run = (...args: string[]) => spawnSync('npx', ['tsx', 'scripts/synthetic-archive.ts', ...args], { encoding: 'utf8' });

describe('the invented archive for capacity tests', () => {
  it('is never written inside the repository', () => {
    const result = run('content', '4000');
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/inside the repository/);
  });

  it('is content that validates beside the real one, the same every time', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synthetic-'));
    try {
      const real = (fs.readdirSync('content/entities', { recursive: true }) as string[]).filter((f) => f.endsWith('.yaml')).length;
      for (const name of ['a', 'b']) expect(run(path.join(dir, name), String(real + 200)).stdout).toMatch(/^synthetic-archive: 200 records and \d+ sources/);
      expect(spawnSync('diff', ['-r', path.join(dir, 'a'), path.join(dir, 'b')]).status).toBe(0);
      const report = execFileSync('npx', ['tsx', 'scripts/content-validate.ts'], { encoding: 'utf8', env: { ...process.env, CONTENT_ROOTS: `content:${path.relative(process.cwd(), path.join(dir, 'a'))}` } });
      expect(report).toContain(`content:validate ok: ${real + 200} entities`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
