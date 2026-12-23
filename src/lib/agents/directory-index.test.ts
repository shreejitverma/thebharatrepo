import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALE_CODES } from '@/i18n/locales';
import { AGENT_FILE_ROOTS } from './pages';
import { HOME_MARKDOWN_PATH } from './discovery';

describe('public files never shadow a page', () => {
  // Vercel's static layer serves public/index.<ext> as the directory index of /, so a generated public/index.md
  // replaced the home page with plain Markdown for every browser (6 Dec 2026).
  it('writes no public file named index.*', () => {
    for (const root of AGENT_FILE_ROOTS) expect(root, root).not.toMatch(/^index\./);
    expect(HOME_MARKDOWN_PATH).not.toMatch(/\/index\.[a-z]+$/);
  });

  it('publishes no file that is the directory index of a home page, tracked or generated', () => {
    const homes: string[] = LOCALE_CODES.map((l) => (l === DEFAULT_LOCALE ? '.' : l));
    const published = fs.readdirSync(path.join(process.cwd(), 'public'), { recursive: true, encoding: 'utf8' });
    expect(published.filter((f) => /^index\./.test(path.basename(f)) && homes.includes(path.dirname(f)))).toEqual([]);
  });
});
