import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const FIXTURE = path.join(__dirname, '__fixtures__', 'phase3');

/** A writable copy of the phase3 fixture as the working directory, with the loader modules freshly evaluated. */
async function inCopy<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const cwd = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-watch-'));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  process.chdir(dir);
  vi.resetModules();
  try {
    return await fn(dir);
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function until(check: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

const draftTitle = (g: { debates: { slug: string; title: string }[] }) => g.debates.find((d) => d.slug === 'draft-one')?.title;

describe('content graph cache', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('under next dev, reuses the graph and its indexes across calls and rebuilds them after a content edit', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await inCopy(async (dir) => {
      const { loadContent, contentRoots, articlesDir } = await import('./load');
      const { watchContent } = await import('./watch');
      const { getIndex, getCitationIndex } = await import('./site');
      const watch = watchContent([...contentRoots(), articlesDir()!]);
      try {
        const first = loadContent();
        expect(loadContent()).toBe(first);
        const index = getIndex();
        const cited = getCitationIndex();
        expect(getIndex()).toBe(index);
        expect(getCitationIndex()).toBe(cited);
        expect(draftTitle(first)).toBe('A draft debate');

        const file = path.join(dir, 'content', 'debates', 'draft-one.yaml');
        const before = watch.generation;
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('title: A draft debate', 'title: An edited draft debate'));
        await until(() => watch.generation !== before);

        const second = loadContent();
        expect(second).not.toBe(first);
        expect(draftTitle(second)).toBe('An edited draft debate');
        expect(loadContent()).toBe(second);
        expect(getIndex()).not.toBe(index);
        expect(getCitationIndex()).not.toBe(cited);
      } finally {
        watch.close();
      }
    });
  });

  it('outside next dev, loads once per process', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await inCopy(async (dir) => {
      const { loadContent } = await import('./load');
      const first = loadContent();
      const file = path.join(dir, 'content', 'debates', 'draft-one.yaml');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('title: A draft debate', 'title: An edited draft debate'));
      expect(loadContent()).toBe(first);
      expect(draftTitle(loadContent())).toBe('A draft debate');
    });
  });
});
