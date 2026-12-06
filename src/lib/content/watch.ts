/**
 * Change tracking for the content graph under `next dev`.
 *
 * The dev server keeps server modules loaded across requests, so the graph can stay cached there as in a build,
 * provided it is rebuilt after a content file changes. A watcher per content directory counts changes; the cache
 * stores the count it was built at and rebuilds when the count moves.
 *
 * The watchers live on globalThis, keyed by the directories, so a dev server that re-evaluates this module (an
 * edit to the loader code) reuses them instead of leaking a new set each time.
 */

import fs from 'node:fs';

export interface ContentWatch {
  /** The watched directories, joined: a different set (a content root created or removed) needs new watchers. */
  readonly key: string;
  /** Bumped on every change event under any watched directory. */
  generation: number;
  /** False once a watcher could not start or failed: changes may then go unseen, so callers must not cache. */
  healthy: boolean;
  close(): void;
}

const STORE = Symbol.for('thebharatrepo.contentWatch');
type Store = { [STORE]?: ContentWatch };

function start(dirs: string[], key: string): ContentWatch {
  const watchers: fs.FSWatcher[] = [];
  const state: ContentWatch = {
    key,
    generation: 0,
    healthy: true,
    close: () => watchers.forEach((w) => w.close()),
  };
  const fail = (dir: string, e: unknown) => {
    if (!state.healthy) return;
    state.healthy = false;
    console.warn(`content: cannot watch ${dir} (${(e as Error).message}); the content graph is rebuilt on every call instead of cached`);
  };
  for (const dir of dirs) {
    try {
      // Not persistent: the watchers never keep a process alive on their own.
      const w = fs.watch(dir, { recursive: true, persistent: false }, () => {
        state.generation++;
      });
      w.on('error', (e) => fail(dir, e));
      watchers.push(w);
    } catch (e) {
      fail(dir, e);
    }
  }
  return state;
}

/** The watch over `dirs` (those that exist), started on first use and shared by every caller in the process. */
export function watchContent(dirs: readonly string[]): ContentWatch {
  const existing = dirs.filter((d) => fs.existsSync(d));
  const key = existing.join('\0');
  const store = globalThis as Store;
  let watch = store[STORE];
  if (watch?.key !== key) {
    watch?.close();
    watch = start(existing, key);
    store[STORE] = watch;
  }
  return watch;
}
