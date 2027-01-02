import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { headersFile } from '../src/lib/hosting/cloudflare';
import { inspectUpload, FULL_PAGE_SEGMENT, pageHeaderProblems, payloadLinks, removeUnprefetchedSegments, removeUnrequestedPayloadCopies } from './build-cloudflare';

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

/** An RSC payload as Next.js writes it: a module row, a text row (no newline after it, and text that looks like rows), then the page. */
function payload(...links: { href: string; prefetch?: false; className?: string }[]): string {
  const text = 'राम\n9:["$","$L2",null,{"href":"/archive/text/in-the-text"}]\n';
  const elements = links.map(({ href, className, prefetch }) => ['$', '$L2', null, { ...(className ? { className } : {}), href, ...(prefetch === false ? { prefetch } : {}), children: ['$', 'b', null, { children: href }] }]);
  return `1:"$Sreact.fragment"\n2:I[39756,["/_next/static/chunks/a.js"],""]\n:HL["/_next/static/chunks/a.css","style"]\n5:X\n3:T${Buffer.byteLength(text).toString(16)},${text}0:${JSON.stringify({ b: 'build', t: { t: elements } })}\n`;
}

describe('payloadLinks', () => {
  it('reads each client link with whether it prefetches, whatever the order of its props, and nothing inside text rows', () => {
    expect(payloadLinks(Buffer.from(payload({ href: '/archive/person/rama', prefetch: false }, { className: 'btn', href: '/history' })))).toEqual([
      { href: '/archive/person/rama', prefetch: false },
      { href: '/history', prefetch: true },
    ]);
  });
});

describe('removeUnprefetchedSegments', () => {
  function siteFixture(articlePayload: string): string {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-cloudflare-'));
    const page = (route: string, text: string): Record<string, string> => ({
      [`${route}.html`]: '<!DOCTYPE html>',
      [`${route}.txt`]: text,
      [`${route}/__next._tree.txt`]: 'tree',
      [`${route}/__next.$d$lang.txt`]: 'layout',
      [`${route}/__next.$d$lang.x.__PAGE__.txt`]: 'page segment',
    });
    const files: Record<string, string> = {
      'robots.txt': 'User-agent: *',
      ...page('history', payload({ href: '/history/maurya-empire' })),
      ...page('history/maurya-empire', articlePayload),
      ...page('archive', payload({ href: '/archive/person/rama', prefetch: false })),
      ...page('archive/person/rama', payload({ href: '/sources/a-source', prefetch: false }, { href: '/history' })),
      ...page('hi/archive/person/rama', payload({ href: '/hi/sources/a-source', prefetch: false })),
      ...page('hi/sources/a-source', payload({ href: '/hi/archive/person/rama', prefetch: false })),
    };
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
    return dir;
  }

  it('removes the segments of archive and source pages in every language, and nothing else', () => {
    const out = siteFixture(payload({ href: '/archive/person/rama', prefetch: false }, { href: '/history' }));
    const before = listFiles(out);
    const segments = before.filter((f) => path.basename(f).startsWith('__next.') && /^(hi.)?(archive|sources)/.test(f));
    expect(segments).toHaveLength(12);
    expect(removeUnprefetchedSegments(out)).toBe(12);
    expect(listFiles(out)).toEqual(before.filter((f) => !segments.includes(f)));
    // A page's own directory goes once it is empty; one with pages below it stays.
    expect(fs.existsSync(path.join(out, 'archive', 'person', 'rama'))).toBe(false);
    expect(fs.existsSync(path.join(out, 'archive', 'person', 'rama.txt'))).toBe(true);
    expect(removeUnprefetchedSegments(out)).toBe(0);
  });

  it('fails, removing nothing, while a page still prefetches one of them', () => {
    const out = siteFixture(payload({ className: 'card', href: '/hi/archive/person/rama#dates' }));
    const before = listFiles(out);
    expect(() => removeUnprefetchedSegments(out)).toThrow(/\/hi\/archive\/person\/rama#dates in history\/maurya-empire\.txt/);
    expect(listFiles(out)).toEqual(before);
  });

  it('fails when it can read no link at all, as after a change of the payload format', () => {
    const out = siteFixture('');
    for (const f of listFiles(out)) if (f.endsWith('.txt')) fs.writeFileSync(path.join(out, f), '0:{"b":"build"}\n');
    expect(() => removeUnprefetchedSegments(out)).toThrow(/no longer reads what Next\.js writes/);
  });
});

describe('the Link headers of static pages', () => {
  it('are checked against the files: a page names its Markdown exactly where that exists', () => {
    const out = exportFixture('');
    const headers = headersFile({ staticPages: true, agentsWorker: false, languageWorkers: [] });
    expect(pageHeaderProblems(out, headers).sort()).toEqual(['/: its Link header would name /home.md, and /home.md does not exist', '/history/maurya-empire: its Link header would name /history/maurya-empire.md, and /history/maurya-empire.md does not exist']);
    fs.writeFileSync(path.join(out, 'home.md'), '#');
    fs.writeFileSync(path.join(out, 'history', 'maurya-empire.md'), '#');
    expect(pageHeaderProblems(out, headers)).toEqual([]);
    fs.writeFileSync(path.join(out, 'history', 'timeline.json'), '{}');
    expect(pageHeaderProblems(out, headers)).toEqual(['/history/timeline.json is not a page, and its Link header would name /history/timeline.json.md']);
    fs.rmSync(path.join(out, 'history', 'timeline.json'));
    fs.writeFileSync(path.join(out, 'history', 'feed.xml'), '');
    expect(pageHeaderProblems(out, headers)).toEqual([]);
    fs.writeFileSync(path.join(out, 'about.html'), '');
    fs.writeFileSync(path.join(out, 'about.md'), '#');
    expect(pageHeaderProblems(out, headers)).toEqual(['/about: its Link header would name no Markdown, and /about.md exists']);
  });
});

it('checks oversized files in the actual upload including the private agents archive', () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-upload-'));
  fs.mkdirSync(path.join(dir, 'agents'));
  const archive = path.join(dir, 'agents/archive.json');
  fs.writeFileSync(archive, '');
  fs.truncateSync(archive, 25 * 1024 * 1024 + 1);
  const upload = inspectUpload('agents', { dir, without: [] });
  expect(upload.files).toBe(1);
  expect(upload.oversize).toEqual([{ level: 'error', message: expect.stringContaining('agents: agents/archive.json') }]);
});
