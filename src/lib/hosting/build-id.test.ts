import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILD_ID_PLACEHOLDER, clientCodeId, stampBuildId } from './build-id';

const dirs: string[] = [];
function exported(code: string, content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-id-'));
  dirs.push(dir);
  const files: Record<string, string> = {
    '_next/static/chunks/a.js': code,
    [`_next/static/${BUILD_ID_PLACEHOLDER}/_buildManifest.js`]: 'self.x={}',
    'index.html': `<p>${content}</p><script>"b":"${BUILD_ID_PLACEHOLDER}"</script>`,
    'index.txt': `0:{"b":"${BUILD_ID_PLACEHOLDER}"}\n`,
    'robots.txt': 'User-agent: *',
  };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), 'utf8');

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the build id', () => {
  it('follows the client code: new content keeps it, new code changes it', () => {
    const [first, content, code] = [exported('run(1)', 'old'), exported('run(1)', 'new'), exported('run(2)', 'old')].map((dir) => stampBuildId(dir).id);
    expect(first).toMatch(new RegExp(`^[0-9a-f]{${BUILD_ID_PLACEHOLDER.length}}$`));
    expect(content).toBe(first);
    expect(code).not.toBe(first);
  });

  it('takes the place of the placeholder everywhere, without moving a byte, once', () => {
    const dir = exported('run(1)', 'x');
    const before = read(dir, 'index.txt').length;
    const { id, changed } = stampBuildId(dir);
    expect(changed).toBe(2);
    expect(read(dir, 'index.html')).toContain(`"b":"${id}"`);
    expect(read(dir, 'index.txt')).toHaveLength(before);
    expect(fs.existsSync(path.join(dir, '_next', 'static', BUILD_ID_PLACEHOLDER))).toBe(false);
    expect(stampBuildId(dir)).toEqual({ id, changed: 0 });
    expect(clientCodeId(dir)).toBe(id);
  });

  it('fails on an export whose pages have an id of their own', () => {
    const dir = exported('run(1)', 'x');
    for (const file of ['index.html', 'index.txt']) fs.writeFileSync(path.join(dir, file), 'random');
    expect(() => stampBuildId(dir)).toThrow(/generateBuildId/);
  });
});
