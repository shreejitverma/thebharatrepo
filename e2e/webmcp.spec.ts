import { expect, test, type Page } from '@playwright/test';

/**
 * WebMCP (src/lib/agents/webmcp.ts, src/components/WebMcp.tsx): with a stub `document.modelContext` installed before
 * the page's scripts run, as a WebMCP browser or the Agent Readiness scanner provides it, the page registers its tools
 * on load and they work; without one, the tools' module is never fetched.
 */

const ENTITY = '/archive/artifact/ashoka-major-rock-edict-xiii';

async function stubModelContext(page: Page) {
  await page.addInitScript(() => {
    const tools = new Map<string, { execute: (input: unknown) => Promise<unknown>; annotations?: { readOnlyHint?: boolean } }>();
    const w = window as unknown as { __webmcp: typeof tools };
    w.__webmcp = tools;
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        async registerTool(tool: { name: string; execute: (input: unknown) => Promise<unknown> }, options?: { signal?: AbortSignal }) {
          if (tools.has(tool.name)) throw new DOMException(`duplicate tool ${tool.name}`, 'InvalidStateError');
          tools.set(tool.name, tool);
          options?.signal?.addEventListener('abort', () => tools.delete(tool.name));
        },
      },
    });
  });
}

const toolNames = (page: Page) => page.evaluate(() => [...(window as unknown as { __webmcp: Map<string, unknown> }).__webmcp.keys()].sort());

function callTool(page: Page, name: string, input: Record<string, unknown> = {}) {
  return page.evaluate(
    async ([n, i]) => {
      const tool = (window as unknown as { __webmcp: Map<string, { execute: (input: unknown) => Promise<{ structuredContent?: unknown }> }> }).__webmcp.get(n as string)!;
      return (await tool.execute(i)).structuredContent as Record<string, unknown>;
    },
    [name, input] as const,
  );
}

test('registers read-only tools on load that search, cite and open entries', async ({ page }) => {
  await stubModelContext(page);
  await page.goto(ENTITY);
  await expect.poll(() => toolNames(page), { timeout: 15_000 }).toEqual(['get_page_citation', 'open_entry', 'search_archive']);
  const readOnly = await page.evaluate(() => [...(window as unknown as { __webmcp: Map<string, { annotations?: { readOnlyHint?: boolean } }> }).__webmcp.values()].every((t) => t.annotations?.readOnlyHint === true));
  expect(readOnly).toBe(true);

  const cite = await callTool(page, 'get_page_citation');
  expect(cite.url).toBe(`https://www.thebharatrepo.com${ENTITY}`);
  expect(String(cite.markdownUrl)).toMatch(new RegExp(`${ENTITY}\\.md$`));
  expect(cite.license).toBe('CC BY-SA 4.0');

  const search = await callTool(page, 'search_archive', { query: 'ashoka', limit: 3 });
  const results = search.results as { url: string; title: string }[];
  expect(results.length).toBeGreaterThan(0);
  expect(results.length).toBeLessThanOrEqual(3);

  await callTool(page, 'open_entry', { id: 'person.ashoka' });
  await page.waitForURL('**/archive/person/ashoka');
});

test('exposes the header search form as a declarative tool', async ({ page }) => {
  await page.goto('/');
  const form = page.locator('form.search-bar');
  await expect(form).toHaveAttribute('toolname', 'search_site');
  await expect(form).toHaveAttribute('tooldescription', /Search The Bharat Repo/);
  await expect(form.locator('input[name="q"]')).toHaveAttribute('toolparamdescription', /Words to search for/);
});

test('fetches nothing extra in a browser without WebMCP', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (r) => r.resourceType() === 'script' && scripts.push(r.url()));
  await page.goto(ENTITY);
  await page.waitForLoadState('networkidle');
  // The tools' module imports the Pagefind loader; neither is requested on a page that does not search.
  expect(scripts.filter((u) => u.includes('pagefind'))).toEqual([]);
  expect(await page.evaluate(() => 'modelContext' in document)).toBe(false);
});
