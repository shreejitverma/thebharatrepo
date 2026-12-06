import { describe, expect, it } from 'vitest';
import { AGENT_FILE_ROOTS } from './pages';
import { HOME_MARKDOWN_PATH } from './discovery';

describe('generated public files never shadow a page', () => {
  // Vercel's static layer serves public/index.<ext> as the directory index of /, so a generated public/index.md
  // replaced the home page with plain Markdown for every browser (6 Dec 2026).
  it('writes no public file named index.*', () => {
    for (const root of AGENT_FILE_ROOTS) expect(root, root).not.toMatch(/^index\./);
    expect(HOME_MARKDOWN_PATH).not.toMatch(/\/index\.[a-z]+$/);
  });
});
