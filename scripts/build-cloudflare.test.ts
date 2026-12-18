import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FULL_PAGE_SEGMENT, removeUnrequestedPayloadCopies } from './build-cloudflare';

let dir: string | null = null;

/** A small export: two pages with their payloads and segment files, and the client code. */
function exportFixture(clientCode: string): string {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-cloudflare-'));
  const files: Record<string, string> = {
    'index.html': '<!DOCTYPE html>',
    'index.txt': 'page payload',
    [FULL_PAGE_SEGMENT]: 'page payload',
    '__next._tree.txt': 'tree',
    'history/maurya-empire.html': '<!DOCTYPE html>',
    'history/maurya-empire.txt': 'article payload',
    [`history/maurya-empire/${FULL_PAGE_SEGMENT}`]: 'article payload',
    'history/maurya-empire/__next._tree.txt': 'tree',
    'history/maurya-empire/__next.$d$lang.txt': 'layout',
    'history/maurya-empire/__next.$d$lang.$d$category.$d$slug.__PAGE__.txt': 'page segment',
    '_next/static/chunks/router.js': clientCode,
  };
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  return dir;
}

function listFiles(root: string): string[] {
  return (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(root, f)).isFile()).sort();
}

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('removeUnrequestedPayloadCopies', () => {
  it('removes only the whole-page segment copies, and is a no-op when run again', () => {
    const out = exportFixture('let r=t.pathname,l="/_tree";');
    expect(removeUnrequestedPayloadCopies(out)).toBe(2);
    const left = listFiles(out);
    expect(left.filter((f) => f.endsWith(FULL_PAGE_SEGMENT))).toEqual([]);
    // Every file the router asks for is still there: the page payloads, the route tree and the segments.
    expect(left).toEqual(
      [
        '__next._tree.txt',
        '_next/static/chunks/router.js',
        'history/maurya-empire.html',
        'history/maurya-empire.txt',
        'history/maurya-empire/__next.$d$lang.$d$category.$d$slug.__PAGE__.txt',
        'history/maurya-empire/__next.$d$lang.txt',
        'history/maurya-empire/__next._tree.txt',
        'index.html',
        'index.txt',
      ].map((f) => f.split('/').join(path.sep)),
    );
    expect(removeUnrequestedPayloadCopies(out)).toBe(0);
  });

  it('fails, removing nothing, once the client code names the "_full" segment', () => {
    const out = exportFixture('let u={segment:"/_full"};');
    expect(() => removeUnrequestedPayloadCopies(out)).toThrow(/names the "_full" RSC segment/);
    expect(listFiles(out).filter((f) => f.endsWith(FULL_PAGE_SEGMENT))).toHaveLength(2);
  });

  it('is not tripped by identifiers that merely end in "_full"', () => {
    const out = exportFixture('var is_full=!0,buffer_full=1;');
    expect(removeUnrequestedPayloadCopies(out)).toBe(2);
  });
});
