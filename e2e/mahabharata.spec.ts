import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * The Mahabharata surfaces over the fictional Fixture epic of e2e/fixtures/content, whose entities list the
 * mahabharata corpus second: the /mahabharata hub, a tree with a father in law beside a begetter and a divine father,
 * the line of descent on person pages and in the tree's focus view, and the war view. Needs the end-to-end build,
 * which loads the fixture root: `npm run build:e2e` (or `npm run build:cloudflare:e2e` with E2E_TARGET=cloudflare).
 * The expected names, locators and days are the ones the fixture files write.
 *
 * The build also holds the real Mahabharata, which grows, so every assertion is scoped to the fixture's own records
 * (a house by its name, a war by its heading) or holds whatever real records exist. The real records cite the corpus's
 * default telling (mbh-ce), so on these pages the fixture's tellings are other tellings: each fixture statement is
 * named "As told in" its telling, and each fixture line in a tree is numbered (src/lib/epics/corpus.ts).
 *
 * Every landmark here is matched by its tag and attributes, never by a named role query (docs/testing/firefox-axe-crash.md).
 */

/**
 * The traces of this file keep the screencast, the calls, the network and the console, but no snapshot of the page at each
 * step. A snapshot reads the scroll position of every element, and in WebKit each read in a list whose layout is skipped
 * (content-visibility, on the tree of all houses) lays it out again: 2 to 6 s a snapshot in CI, several for every step.
 * The page's own script reads no such thing from every element, so a reader does not wait for it.
 */
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } });

const f = (name: string) => `person.fixture-${name}`;

/** The label of every telling the end-to-end build registers: the real registry and the fixture root's. */
function registeredTellingLabels(): string[] {
  return ['content/tellings.yaml', 'e2e/fixtures/content/tellings.yaml'].flatMap((file) => (parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')) as { label: string }[]).map((row) => row.label));
}

async function axeClean(page: Page, include: string) {
  const results = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
}

const node = (page: Page, id: string) => page.locator(`.tree__node[data-id="${id}"]`);
/**
 * The drawing is read in after the page: what is counted in one go waits for it. Not with expect(), which on every look
 * that finds nothing yet describes the whole page for its error message: on a tree's 13,000 elements that held WebKit's
 * main thread, and with it the drawing, for longer than the 5 s expect() waits.
 */
const drawn = (page: Page) => page.locator('.tree__frame[data-live] .tree__svg').waitFor();

test.describe('hub', () => {
  test('gathers the corpus, its war, texts, tellings and debates, and leaves out what has nothing to show', async ({ page }) => {
    await page.goto('/mahabharata');
    await expect(page.locator('h1')).toHaveText('The Mahabharata');
    await expect(page.locator('#story')).toHaveText('The story, parvan by parvan');
    await expect(page.locator('.hub__books > li')).toHaveCount(18);
    await expect(page.locator('.hub__books > li').first()).toContainText('Book of the Beginning');
    // The fixture orders its events in its own corpus, so none of them is an episode of a parvan; the note stands in for
    // the lists while no real event is one either.
    await expect(page.locator('.hub__episodes a[href*="/fixture-"]')).toHaveCount(0);
    const note = page.locator('#story ~ p.muted');
    if (await page.locator('.hub__episodes').count()) await expect(note).toHaveCount(0);
    else await expect(note).toHaveText('Episodes are added parvan by parvan.');
    await expect(page.locator('.hub__house h3', { hasText: 'Fixture Lunar house (test fixture)' })).toHaveCount(1);
    await expect(page.locator('a[href="/mahabharata/tree"]')).toBeVisible();
    await expect(page.locator('a[href="/mahabharata/lineages/compare/fixture-lunar"]')).toBeVisible();
    // The card counts the days of every war: the fixture's one, and the real war's once its days are entered.
    await expect(page.locator('#war ~ .hub__cards a[href="/mahabharata/war"] p')).toHaveText(/^[1-9]\d* days?$/);
    for (const text of ['mahabharata', 'harivamsha', 'bhagavad-gita']) await expect(page.locator(`#texts ~ .hub__cards a[href="/archive/text/${text}"]`)).toBeVisible();
    // The fixture's tellings are listed among the registry's Mahabharata rows, and every telling listed is a registered one.
    const listed = await page.locator('.hub__tellings > li > .hub__telling-name').allTextContents();
    expect(listed).toEqual(expect.arrayContaining(['Fixture epic, main telling (test fixture)', 'Fixture epic, a regional variant (test fixture)']));
    const registered = new Set(registeredTellingLabels());
    for (const label of listed) expect(registered).toContain(label);
    await expect(page.locator('a[href="/debates/date-of-the-mahabharata-war"]')).toBeVisible();
    await expect(page.locator('a[href="/debates/dwarka-underwater-findings"]')).toBeVisible();
    // Two wheel clusters name this hub: the real cluster.mahabharata, first in the registry and gathering the real
    // persons, and the fixture's. The hub links one, the first that gathers something.
    await expect(page.locator('a[href^="/kaalchakra?id="]')).toHaveAttribute('href', '/kaalchakra?id=cluster.mahabharata');
    // The menu lists exactly the sections the page has, in order. The hub has no route, so no route section; a
    // learning section shows only while a path steps on the epic, and then it lists one.
    await expect(page.locator('#route')).toHaveCount(0);
    if (await page.locator('#learning').count()) await expect(page.locator('#learning ~ * a').first()).toBeVisible();
    const sections = await page.locator('section.hub__section > h2[id]').evaluateAll((hs) => hs.map((h) => `#${h.id}`));
    await expect(page.locator('.hub__nav a')).toHaveCount(sections.length);
    expect(await page.locator('.hub__nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(sections);
    expect(await page.locator('.hub__nav a').allTextContents()).toEqual(expect.arrayContaining(['The story, parvan by parvan', 'Characters by house', 'Family trees', 'Lineages', 'The war', 'The texts', 'Tellings', 'Debates']));
    // A hub with content is indexed, and names its other language.
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('link[rel="alternate"][hreflang="hi"]')).toHaveAttribute('href', /\/hi\/mahabharata$/);
    await axeClean(page, 'main');
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata');
    await expect(page.locator('h1')).toHaveText('महाभारत');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('#story')).toHaveText('कथा, पर्व दर पर्व');
    await expect(page.locator('.hub__books > li').first()).toContainText('आदि पर्व');
    await expect(page.locator('a[href="/hi/mahabharata/war"]')).toBeVisible();
    await expect(page.locator('a[href="/hi/mahabharata/tree"]')).toBeVisible();
    await axeClean(page, 'main');
  });
});

test.describe('names on the Hindi pages', () => {
  /** Text and accessible names in Latin script that no `lang` marks as another language, without the catalogued citations. */
  const unmarked = (page: Page, scope: string) =>
    page.locator(scope).first().evaluate((root) => {
      const latin = /[A-Za-z]{3,}/;
      const skip = '.cite__source, .hub__editions, .source-citation__title, .source-citation__meta, .source-record, code, script, style';
      const ours = (el: Element) => !el.closest(skip) && el.closest('[lang]')?.getAttribute('lang') === 'hi';
      // A locator of the appendices reads "App.I.4" in every language.
      const words = (text: string) => text.replace(/App\.\s?I+/g, '');
      const found: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent ?? '';
        if (latin.test(words(text)) && ours(walker.currentNode.parentElement!)) found.push(text.trim());
      }
      return found;
    });

  test('are Hindi for houses, tellings and the figures only a lineage names, and English only where marked', async ({ page }) => {
    for (const path of ['/hi/mahabharata', '/hi/mahabharata/lineages', '/hi/mahabharata/lineages/nagas-mbh-ce-chief-serpents', '/hi/mahabharata/lineages/compare/lunar', '/hi/mahabharata/war', '/hi/ramayana']) {
      await page.goto(path);
      const found = await unmarked(page, 'main');
      // The site's own name stands above the title of a hub, and a sentence may name a person of the fixture, none of whom has a Hindi name.
      expect(found.filter((text) => text !== 'The Bharat Repo' && !/Fixture|Test fixture/.test(text)), path).toEqual([]);
    }
  });

  test('stand in the filter, the headings, the title, the structured data and the accessible names', async ({ page }) => {
    const KURU = 'हस्तिनापुर का कुरु कुल, कौरव और पांडव';
    const TELLING = 'महाभारत, समीक्षित संस्करण';
    await page.goto('/hi/mahabharata');
    await expect(page.locator('#characters ~ .telling-filter label').first()).toContainText(TELLING);
    await expect(page.locator('h3#house-kuru a')).toHaveText(KURU);
    await expect(page.locator('h3#house-kuru a')).not.toHaveAttribute('lang', /./);
    await expect(page.locator('.hub__telling-name').filter({ hasText: new RegExp(`^${TELLING}$`) })).toHaveCount(1);
    // A house and a telling of the fixture have no Hindi: they stay English and say so.
    await expect(page.locator('h3#house-fixture-lunar a')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.telling-filter span[lang="en"]', { hasText: 'Fixture epic, main telling (test fixture)' }).first()).toBeVisible();

    await page.goto('/hi/mahabharata/tree/kuru');
    await expect(page).toHaveTitle(new RegExp(`^${KURU}`));
    await expect(page.locator('h1')).toHaveText(KURU);
    await expect(page.locator('.tree__houses li', { hasText: KURU })).toHaveCount(1);
    const data = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(data.join(' ')).toContain(KURU);
    await drawn(page);
    const names = await page.locator('.tree__edges .is-variant title, .tree-list summary[title]').evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? e.textContent ?? ''));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).not.toMatch(/critical edition|star passages/);
  });
});

test.describe('two fathers in the tree', () => {
  test('draws the begetter and the divine father as secondary lines, keyed and named', async ({ page }) => {
    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(page.locator('h1')).toHaveText('Fixture Lunar house (test fixture)');
    // Fixture Garen: the main line from Fixture Calen (his father in law) and Fixture Elin, his begetter Fixture Hesh beside it.
    const begetter = page.locator('.tree__edges .tree__edge--begetter');
    await expect(begetter).toHaveCount(1);
    // The fixture's tellings are not the Mahabharata's default, so each line names the telling that states it.
    const main = 'As told in Fixture epic, main telling (test fixture)';
    await expect(begetter.locator('title')).toHaveText(`Fixture Garen, child of Fixture Hesh, as begetter; ${main}`);
    // Fixture Jorun's sons Fixture Ivar, Fixture Kesh and Fixture Osha, whom a character's word brings into this tree.
    await expect(page.locator('.tree__edges .tree__edge--divine')).toHaveCount(3);
    await expect(page.locator('.tree__edges .tree__edge--birth title', { hasText: `Fixture Garen, child of Fixture Calen, by law; Fixture Elin; ${main}` })).toHaveCount(1);
    // A line of another telling is numbered, in the order of the key, and the key names the telling of each number:
    // the lines of the fixture's main telling 1, the one line of its regional variant alone 2.
    const edges = page.locator('.tree__edges .tree__edge');
    await expect(page.locator('.tree__edges .tree__edge:not(.is-variant)')).toHaveCount(0);
    await expect(page.locator('.tree__marks .tree__badge[data-t="fixture-variant"] text')).toHaveText(['2']);
    const mainBadges = page.locator('.tree__marks .tree__badge[data-t="fixture-main"] text');
    await expect(mainBadges).toHaveCount((await edges.count()) - 1);
    expect(new Set(await mainBadges.allTextContents())).toEqual(new Set(['1']));
    const legend = page.locator('.tree__legend');
    await expect(legend).toContainText('Begotten by one who is not the father in law');
    await expect(legend).toContainText('Divine parentage, a boon or an emanation');
    await expect(legend.locator('.tree__badges li')).toHaveText([/^1\s*Fixture epic, main telling \(test fixture\)$/, /^2\s*Fixture epic, a regional variant \(test fixture\)$/]);
    // The list is the accessible form: every parent with how the bond holds.
    await expect(page.locator('.tree-list li[data-id="person.fixture-garen"] > .tree-list__links')).toContainText('Fixture Hesh (as begetter)');
    await expect(page.locator('.tree-list li[data-id="person.fixture-ivar"] > .tree-list__links')).toContainText('Fixture Jorun (by divine parentage)');
    await axeClean(page, '.tree');
  });

  test('opens where the begetter line is stated', async ({ page }) => {
    await page.goto('/mahabharata/tree/fixture-lunar');
    await drawn(page);
    await page.locator('.tree__edge--begetter .tree__edge-hit').dispatchEvent('click', { clientX: 10, clientY: 10, bubbles: true });
    const pop = page.locator('.tree__pop');
    await expect(pop).toBeVisible();
    await expect(pop).toContainText('As told in Fixture epic, main telling (test fixture)');
    await expect(pop).toContainText('1.1.23');
  });

  test('opens each place a line is stated, and its note, on a line of its own', async ({ page }) => {
    // The variant telling makes Fixture Kesh the child of Fixture Elin at two places, with a note (fixture-kesh.yaml).
    await page.goto('/mahabharata/tree/fixture-lunar');
    await drawn(page);
    const line = page.locator('.tree__edges .tree__edge', { has: page.locator('title', { hasText: 'Fixture Kesh, child of Fixture Elin' }) });
    await line.locator('.tree__edge-hit').dispatchEvent('click', { clientX: 10, clientY: 10, bubbles: true });
    const pop = page.locator('.tree__pop .cite__pop');
    await expect(pop).toContainText('1.1.39');
    /** Where the first letter of each of the three is drawn. */
    const starts = await pop.evaluate((el) => {
      const letters: { node: Node; at: number }[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) for (let at = 0; at < node.textContent!.length; at++) letters.push({ node, at });
      const text = el.textContent!;
      const first = text.indexOf('As told in');
      return [first, text.indexOf('As told in', first + 1), text.indexOf('The variant telling makes all three brothers')].map((i) => {
        const range = document.createRange();
        range.setStart(letters[i].node, letters[i].at);
        range.setEnd(letters[i].node, letters[i].at + 1);
        const { left, top } = range.getBoundingClientRect();
        return { left: Math.round(left), top };
      });
    });
    const [place, second, note] = starts;
    expect([second.left, note.left]).toEqual([place.left, place.left]);
    expect(second.top).toBeGreaterThan(place.top);
    expect(note.top).toBeGreaterThan(second.top);
  });

  test('keeps its zoom and Fit buttons off the drawing at every width, at first and after Fit', async ({ page }) => {
    /** The boxes drawn in the frame that lie under a tool: what a box shows is cut at the edge of its frame. */
    const covered = () =>
      page.evaluate(() => {
        const frame = document.querySelector('.tree__frame')!.getBoundingClientRect();
        const tools = [...document.querySelectorAll('.tree__tool')].map((t) => t.getBoundingClientRect());
        return [...document.querySelectorAll<SVGGElement>('.tree__node')].flatMap((n) => {
          const r = n.querySelector('rect')!.getBoundingClientRect();
          const [left, right, top, bottom] = [Math.max(r.left, frame.left), Math.min(r.right, frame.right), Math.max(r.top, frame.top), Math.min(r.bottom, frame.bottom)];
          return tools.some((t) => left < t.right && right > t.left && top < t.bottom && bottom > t.top) ? [n.dataset.name] : [];
        });
      });
    for (const width of [360, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/mahabharata/tree', '/hi/mahabharata/tree/fixture-lunar']) {
        await page.goto(path);
        await drawn(page);
        expect(await covered(), `${path} at ${width} px`).toEqual([]);
        await page.locator('.tree__tool').last().click();
        expect(await covered(), `${path} at ${width} px, fitted`).toEqual([]);
        // They sit above the frame, so no box can come under them wherever the drawing is panned.
        const tools = (await page.locator('.tree__tools').boundingBox())!;
        const frame = (await page.locator('.tree__frame').boundingBox())!;
        expect(tools.y + tools.height).toBeLessThanOrEqual(frame.y);
      }
    }
  });

  test('gives the child of two fathers a clear line to each, in the whole tree and in the tree of the house', async ({ page }) => {
    // Fixture Brea: Fixture Jorun says that Fixture Belan and, a row lower, his son Fixture Calen are both her fathers.
    for (const path of ['/mahabharata/tree', '/mahabharata/tree/fixture-lunar']) {
      await page.goto(path);
      const lines = page.locator('.tree__edges .tree__edge--spoken', { has: page.locator('title', { hasText: /^Fixture Brea, child of / }) });
      await expect(lines.locator('title')).toHaveText([/child of Fixture Belan; as Fixture Jorun tells it/, /child of Fixture Calen; as Fixture Jorun tells it/]);
      const crossed = await lines.evaluateAll((edges) => {
        const boxes = [...document.querySelectorAll<SVGGElement>('.tree__node')].map((n) => ({ name: n.dataset.name, box: n.querySelector('rect')!.getBBox() }));
        return edges.flatMap((e) => {
          const line = e.querySelector<SVGPathElement>('.tree__edge-line')!;
          const length = line.getTotalLength();
          const points = Array.from({ length: Math.ceil(length / 3) }, (_, i) => line.getPointAtLength(i * 3));
          return boxes.filter(({ box }) => points.some((p) => p.x > box.x + 1 && p.x < box.x + box.width - 1 && p.y > box.y + 1 && p.y < box.y + box.height - 1)).map(({ name }) => name);
        });
      });
      expect(crossed, path).toEqual([]);
    }
    await expect(page.locator('.tree-list li[data-id="person.fixture-brea"] > .tree-list__links')).toHaveText(/Fixture Belan.*as Fixture Jorun tells it[\s\S]*Fixture Calen.*as Fixture Jorun tells it/);
  });

  test('draws what only a character tells on a line of its own, with the teller', async ({ page }) => {
    // Fixture Osha: only the god Fixture Jorun says Fixture Calen, of the Lunar house, is his father in law.
    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(node(page, f('osha'))).toHaveCount(1);
    const line = page.locator('.tree__edges .tree__edge--spoken', { has: page.locator('title', { hasText: 'Fixture Osha, child of Fixture Calen' }) });
    await expect(line).toHaveCount(1);
    await expect(line.locator('title')).toHaveText('Fixture Osha, child of Fixture Calen, by law; as Fixture Jorun tells it; As told in Fixture epic, main telling (test fixture)');
    await expect(page.locator('.tree__legend')).toContainText('Told by a character, not by the narrator');
    await expect(page.locator('.tree-list li[data-id="person.fixture-osha"] > .tree-list__links')).toContainText('as Fixture Jorun tells it');
    await drawn(page);
    await line.locator('.tree__edge-hit').dispatchEvent('click', { clientX: 10, clientY: 10, bubbles: true });
    await expect(page.locator('.tree__pop')).toContainText('as Fixture Jorun tells it');
    await expect(page.locator('.tree__pop')).toContainText('1.1.64');
    // The character's word makes him no member of the house.
    await page.goto('/mahabharata');
    const house = page.locator('.hub__house', { has: page.locator('h3', { hasText: 'Fixture Lunar house (test fixture)' }) });
    await expect(house.locator('a', { hasText: 'Fixture Calen' })).toHaveCount(1);
    await expect(house.locator('a', { hasText: 'Fixture Osha' })).toHaveCount(0);
  });

  test('marks every spoken line of the whole tree and names its teller, whatever the archive holds', async ({ page }) => {
    for (const path of ['/mahabharata/tree', '/ramayana/tree']) {
      await page.goto(path);
      await drawn(page);
      const titles = await page.locator('.tree__edges .tree__edge--spoken title').allTextContents();
      // The fixture gives the Mahabharata's tree one at least.
      if (path.startsWith('/mahabharata')) expect(titles.length).toBeGreaterThan(0);
      for (const title of titles) expect(title).toMatch(/[;,] as .+ tells? it/);
      await expect(page.locator('.tree__marks use')).toHaveCount(titles.length);
      // The narrator's lines name no teller.
      for (const title of await page.locator('.tree__edges .tree__edge:not(.tree__edge--spoken) title').allTextContents()) expect(title).not.toMatch(/tells? it/);
    }
  });

  test('keys the lines in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata/tree/fixture-lunar');
    await expect(page.locator('.tree__legend')).toContainText('विधिक पिता से भिन्न जनक से उत्पन्न');
    await axeClean(page, '.tree');
  });
});

test.describe('the page of a tree and the file of its drawing', () => {
  const PATH = '/mahabharata/tree/fixture-lunar';

  for (const path of ['/mahabharata/tree', '/hi/mahabharata/tree']) {
    test(`offscreen drawing and list keep focus, keyboard citations and print at ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 823 });
      await page.goto(`${path}#focus=${f('garen')}`);
      await drawn(page);
      const canvas = page.locator('.tree__canvas');
      const list = page.locator('.tree-list');
      for (const block of [canvas, list]) await expect(block).toHaveCSS('content-visibility', 'auto');
      await expect(node(page, f('garen'))).toHaveAttribute('data-focus', 'true');
      await page.locator('.tree .telling-filter input[value="all"]').check();
      const svg = canvas.locator('svg');
      const start = await svg.getAttribute('viewBox');
      await page.locator('.tree__frame').press('ArrowRight');
      expect(await svg.getAttribute('viewBox')).not.toBe(start);

      const cite = list.locator('li[data-id="person.fixture-garen"] > .tree-list__links .cite').first();
      const summary = cite.locator('summary');
      await summary.focus();
      await expect(summary).toBeInViewport();
      await summary.press('Enter');
      await expect(cite.locator('.cite__sources a[href*="/sources/"]').first()).toBeVisible();

      await page.emulateMedia({ media: 'print' });
      for (const block of [canvas, list]) await expect(block).toHaveCSS('content-visibility', 'visible');
    });
  }

  test('without script: every person and bond listed, linked and cited, and the drawing in the frame', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    const page = await context.newPage();
    const response = await page.goto(PATH);
    const html = await response!.text();
    // The drawing itself is a file, which says who and what the list must have.
    const drawing = await (await context.request.get('/mahabharata/drawings/fixture-lunar.svg')).text();
    const people = [...drawing.matchAll(/class="tree__node" data-id="([^"]+)"/g)].map((m) => m[1]);
    const lines = [...drawing.matchAll(/ data-e="([^"]+)"/g)].map((m) => m[1]);
    expect(people.length).toBeGreaterThan(10);
    expect(lines.length).toBeGreaterThan(10);
    for (const id of people) expect(html, id).toMatch(new RegExp(`<li data-id="${id}"><a href="/archive/person/`));
    for (const id of lines) expect(html, id).toContain(` id="cite-${id}"`);
    await expect(page.locator('.tree-list')).toBeVisible();
    await expect(page.locator('.tree__reading, .tree__tools').first()).toBeHidden();
    // A citation opens by itself, and its source is given in full on the page.
    const cite = page.locator('.tree-list li[data-id="person.fixture-garen"] > .tree-list__links .cite').first();
    await cite.locator('summary').click();
    await expect(cite).toContainText('As told in Fixture epic, main telling (test fixture)');
    await expect(cite).toContainText('[1]');
    await expect(page.locator('.tree__sources li').first().locator('a[href^="/sources/"]')).toBeVisible();
    await expect(page.frameLocator('.tree__still').locator('.tree__node').first()).toBeVisible();
    await context.close();
  });

  test('an open citation of the list has its sources in full', async ({ page }) => {
    await page.goto(PATH);
    await drawn(page);
    const cite = page.locator('.tree-list li[data-id="person.fixture-garen"] > .tree-list__links .cite').first();
    await cite.locator('summary').click();
    await expect(cite.locator('.cite__sources a[href^="/sources/"]')).toHaveCount(1);
    await cite.locator('summary').click();
    await cite.locator('summary').click();
    await expect(cite.locator('.cite__sources')).toHaveCount(1);
    await axeClean(page, '.tree');
  });

  test('has its list and its drawing when a link inside the site leads to it, and after going back', async ({ page }) => {
    // The list is in the page within half a second, but on a page of some 10,000 elements Playwright's expect can hold
    // Firefox's main thread for 1 to 5 s, so the two looks at the list have 20 s.
    await page.goto(PATH);
    await page.locator('.tree-page__nav a').first().click();
    await expect(page).toHaveURL(/\/mahabharata\/tree$/);
    await expect(page.locator('.tree-list li[data-id="person.fixture-garen"] > a')).toBeVisible({ timeout: 20_000 });
    await drawn(page);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
    await expect(page.locator('.tree-list li[data-id="person.fixture-garen"] > a')).toBeVisible({ timeout: 20_000 });
    await drawn(page);
  });

  test('says so when the drawing cannot be read, and reads it when asked again', async ({ page }) => {
    await page.route('**/drawings/*.svg', (route) => route.abort());
    await page.goto(PATH);
    await expect(page.locator('.tree__reading')).toContainText('The drawing could not be read');
    await expect(page.locator('.tree-list')).toBeVisible();
    await page.unroute('**/drawings/*.svg');
    await page.locator('.tree__reading button').click();
    await drawn(page);
    await expect(page.locator('.tree__reading')).toHaveCount(0);
  });
});

test.describe('qualifiers', () => {
  // Fixture Ivar is "son of Fixture Elin and the sky god"; Fixture Garen has no qualifier.
  const QUALIFIER = 'son of Fixture Elin and the sky god';

  test('tell the persons of a hub, a tree and its list apart, the whole of each in the accessible name', async ({ page }) => {
    await page.goto('/mahabharata');
    // The fixture's persons are in none of the tellings shown first.
    await page.locator('section[aria-labelledby="characters"] .telling-filter label', { hasText: 'All tellings' }).click();
    const card = page.locator('.hub__people a[href="/archive/person/fixture-ivar"]');
    await expect(card).toHaveAccessibleName(`Fixture Ivar, ${QUALIFIER}`);
    await expect(card.locator('.qualifier')).toBeVisible();
    await expect(page.locator('.hub__people a[href="/archive/person/fixture-garen"]')).toHaveText('Fixture Garen');

    await page.goto('/mahabharata/tree/fixture-lunar');
    await expect(node(page, f('ivar')).locator('title')).toHaveText(`Fixture Ivar, ${QUALIFIER}`);
    await expect(node(page, f('ivar')).locator('.tree__qualifier')).toHaveText(['son of Fixture Elin and', 'the sky god']);
    await expect(node(page, f('garen')).locator('.tree__qualifier')).toHaveCount(0);
    await expect(page.locator('.tree-list li[data-id="person.fixture-ivar"] > a')).toHaveAccessibleName(`Fixture Ivar, ${QUALIFIER}`);
    // The focus view names the person without it.
    await page.evaluate((id) => (window.location.hash = `#focus=${id}`), f('ivar'));
    await expect(page.locator('.tree__focus h2')).toHaveText('Line of descent of Fixture Ivar');
  });

  test('stay inside their boxes in every tree, in both languages, whatever the archive holds', async ({ page }) => {
    for (const path of ['/mahabharata/tree', '/hi/mahabharata/tree', '/ramayana/tree', '/hi/ramayana/tree']) {
      await page.goto(path);
      await drawn(page);
      await page.evaluate(() => document.fonts.ready);
      // Every box: one the telling shown first hides has no size to measure.
      await page.locator('.tree .telling-filter input[value="all"]').evaluate((all: HTMLInputElement) => all.click());
      const { qualified, outside } = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll<SVGGElement>('.tree__node')];
        return {
          qualified: nodes.filter((n) => n.querySelector('.tree__qualifier')).length,
          outside: nodes.flatMap((n) => {
            const box = n.querySelector('rect')!.getBBox();
            const text = n.querySelector('text')!.getBBox();
            return text.x < box.x + 2 || text.x + text.width > box.x + box.width - 2 || text.y < box.y || text.y + text.height > box.y + box.height ? [n.dataset.name] : [];
          }),
        };
      });
      expect(outside, path).toEqual([]);
      if (path.endsWith('/mahabharata/tree')) expect(qualified, path).toBeGreaterThan(0);
    }
  });

  test('are legible in a fitted tree and in the small drawing of a person on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/mahabharata/tree');
    await drawn(page);
    /** The size of the small text on the screen: its font size by the scale of the drawing. */
    const size = (selector: string) =>
      page.locator(selector).first().evaluate((el) => {
        const svg = (el as SVGTSpanElement).ownerSVGElement!;
        return parseFloat(getComputedStyle(el).fontSize) * svg.getScreenCTM()!.a;
      });
    expect(await size('.tree__qualifier')).toBeGreaterThanOrEqual(10.5);
    await page.goto('/archive/person/fixture-ivar');
    const focus = '.family-mini__svg--narrow .family-mini__box--focus';
    await expect(page.locator(`${focus} .family-mini__qualifier`).first()).toBeVisible();
    await expect(page.locator(`${focus} title`)).toHaveText(`Fixture Ivar, ${QUALIFIER}`);
    expect(await size(`${focus} .family-mini__qualifier`)).toBeGreaterThanOrEqual(10.5);
    // The drawing is decoration to assistive technology; the link of a relative beside it says the same.
    await page.goto('/archive/person/fixture-garen');
    await expect(page.locator('section.family .kin a[href="/archive/person/fixture-ivar"]').first()).toHaveAttribute('title', QUALIFIER);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});

test.describe('line of descent', () => {
  test('climbs each recitation to its root, side by side, the begetter beside the father in law', async ({ page }) => {
    await page.goto('/archive/person/fixture-calen');
    const ladder = page.locator('section.family #ancestry');
    await expect(ladder.locator('h3')).toHaveText('Line of descent');
    const paths = ladder.locator('.ladder__path');
    await expect(paths).toHaveCount(2);
    await expect(paths.nth(0).locator('.ladder__name')).toHaveText(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Beshan', 'Fixture Dovan', 'Fixture Amun']);
    await expect(paths.nth(1).locator('.ladder__name')).toHaveText(['Fixture Calen', 'Fixture Belan', 'Fixture Orun', 'Fixture Besh', 'Fixture Amun']);
    // Side by side: the two recitations start on one line.
    const [a, b] = [await paths.nth(0).boundingBox(), await paths.nth(1).boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    expect(b!.x).toBeGreaterThan(a!.x);
    // A name-only member links to its line on the lineage page.
    await expect(paths.nth(0).locator('a.ladder__name', { hasText: 'Fixture Amun' })).toHaveAttribute('href', '/mahabharata/lineages/fixture-lunar-prose#member-fixture-amun');
    await axeClean(page, 'section.family');

    await page.goto('/archive/person/fixture-garen');
    const garen = page.locator('#ancestry .ladder__path');
    await expect(garen).toHaveCount(1);
    await expect(garen.locator('.ladder__step').nth(1)).toContainText('Fixture Calen');
    await expect(garen.locator('.ladder__step').nth(1).locator('.ladder__beside')).toHaveText('begotten by Fixture Hesh');
    await expect(garen.locator('.ladder__step').last()).toContainText('root of the recitation');
  });

  test('stays readable on a phone, the recitations scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/archive/person/fixture-calen');
    const scroller = page.locator('#ancestry .ladder__paths');
    await expect(scroller).toHaveAttribute('tabindex', '0');
    const { client, scroll } = await scroller.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth }));
    expect(scroll).toBeGreaterThan(client);
    // The page itself does not scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('is shown in the focus view of the tree', async ({ page }) => {
    await page.goto(`/mahabharata/tree/fixture-lunar#focus=${f('garen')}`);
    await expect(node(page, f('garen'))).toHaveAttribute('data-focus', 'true');
    const focus = page.locator('.tree__focus');
    await expect(focus.locator('h2')).toHaveText('Line of descent of Fixture Garen');
    await expect(focus.locator('.ladder__path')).toHaveCount(1);
    await expect(focus.locator('.ladder__step').nth(1).locator('.ladder__beside')).toHaveText('begotten by Fixture Hesh');
    await expect(focus.locator('a', { hasText: 'Open the page of Fixture Garen' })).toHaveAttribute('href', '/archive/person/fixture-garen');
    await axeClean(page, '.tree__focus');
    // Another focus replaces it; closing it leaves the drawing.
    await page.evaluate(() => (window.location.hash = '#focus=person.fixture-calen'));
    await expect(focus.locator('h2')).toHaveText('Line of descent of Fixture Calen');
    await expect(focus.locator('.ladder__path')).toHaveCount(2);
    await focus.getByRole('button', { name: 'Close the line of descent' }).click();
    await expect(focus).toHaveCount(0);
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/archive/person/fixture-calen');
    await expect(page.locator('#ancestry h3')).toHaveText('वंश-रेखा');
    await axeClean(page, 'section.family');
  });
});

test.describe('war', () => {
  test('gives the days in order with their commanders, formations, dead and the fate of each warrior', async ({ page }) => {
    await page.goto('/mahabharata/war');
    await expect(page.locator('h1')).toHaveText('The war, day by day');
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    // The fixture's war, among the real war once its days are entered.
    const war = page.locator('section.war', { has: page.locator('h2', { hasText: 'Fixture War' }) });
    await expect(war).toHaveCount(1);
    const day = war.locator('article#fixture-war-day-01');
    await expect(day.locator('h3')).toContainText('Day 1');
    await expect(day.locator('.war-day__note')).toHaveText('Both commanders are named before the first charge.');
    const lunar = day.locator('.war-side', { has: page.locator('h4', { hasText: 'Fixture Lunar host' }) });
    await expect(lunar.locator('dd').first()).toHaveText('Fixture Garen');
    await expect(lunar).toContainText('Fixture wedge');
    await expect(day.locator('.war-side', { hasText: 'Fixture rival host' })).toContainText('Fixture crescent');
    const fallen = day.locator('.war-day__fallen > ul > li');
    await expect(fallen).toHaveCount(2);
    await expect(fallen.nth(0)).toContainText(/Fixture Osha\s*slain by Fixture Kesh/);
    await expect(fallen.nth(1)).toContainText(/Fixture Tovan\s*slain by Fixture Ivar/);
    // Each death opens where it is told.
    await fallen.nth(1).locator('details.cite summary').click();
    await expect(fallen.nth(1).locator('.cite__pop')).toContainText('1.1.83');
    const fate = (name: string) => war.locator('.war-fate', { has: page.locator('.war-fate__name', { hasText: name }) });
    await expect(war.locator('.war-fate')).toHaveCount(5);
    // The fixture's tellings are not the Mahabharata's default, so a death names the telling that tells it.
    await expect(fate('Fixture Tovan').locator('.war-fate__end')).toHaveText('Fell on Day 1, slain by Fixture Ivar As told in Fixture epic, main telling (test fixture)');
    await expect(fate('Fixture Tovan')).toContainText('Led the Fixture rival host on Day 1');
    await expect(fate('Fixture Ivar')).toContainText('Slew Fixture Tovan on Day 1');
    await expect(fate('Fixture Garen').locator('.war-fate__end')).toHaveText('No death in the war is recorded.');
    await war.locator('.war__jump a', { hasText: 'Day 1' }).click();
    await expect(page).toHaveURL(/#fixture-war-day-01$/);
    await axeClean(page, 'main');
  });

  test('gives the order of battle: each side with its strength, commanders and other kings, and who joined neither', async ({ page }) => {
    await page.goto('/mahabharata/war');
    const order = page.locator('section.war', { has: page.locator('h2', { hasText: 'Fixture War' }) }).locator('.war-order');
    const lunar = order.locator('.war-order__side', { has: page.locator('h4', { hasText: 'Fixture Lunar host' }) });
    // Each telling's own total, and never one added up.
    await expect(lunar.locator('.war-order__total')).toHaveCount(2);
    await expect(lunar.locator('.war-order__total').first()).toContainText('2 akshauhinis');
    await expect(lunar.locator('.war-order__total').last()).toContainText(/3 akshauhinis\s*As told in Fixture epic, a regional variant/);
    const leader = (name: string) => lunar.locator('.war-leader', { has: page.locator('.war-leader__name', { hasText: name }) });
    await expect(leader('Fixture Garen')).toContainText('Commands the host');
    await expect(leader('Fixture Kesh')).toContainText(/Commands a division[\s\S]*Brings 1 akshauhini/);
    // A king without a record is a name, behind the disclosure of everyone else on the side; his place opens there.
    await expect(leader('Fixture Sumar')).toBeHidden();
    await lunar.locator('.war-order__more > summary').click();
    await expect(leader('Fixture Sumar')).toBeVisible();
    await expect(leader('Fixture Sumar').locator('a.war-leader__name')).toHaveCount(0);
    await leader('Fixture Sumar').locator('details.cite summary').click();
    await expect(leader('Fixture Sumar').locator('.cite__pop')).toContainText('1.1.65');
    await expect(order.locator('.war-order__apart a[href="/archive/person/fixture-hesh"]')).toBeVisible();
    await axeClean(page, '.war-order');
  });

  test('fits a phone, its order of battle opened', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/mahabharata/war');
    for (const summary of await page.locator('.war-order__more > summary').all()) await summary.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/mahabharata/war');
    await expect(page.locator('h1')).toHaveText('युद्ध, दिन प्रतिदिन');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('article#fixture-war-day-01 h3')).toContainText('दिन 1');
    await expect(page.locator('#war-fixture-war-order')).toHaveText('दोनों पक्षों की सेनाएँ');
    await expect(page.locator('article#fixture-war-day-01 h4', { hasText: 'फिक्स्चर चंद्र पक्ष' })).toHaveCount(1);
    await axeClean(page, 'main');
  });

  test('shows the notes of each order of battle in Hindi where they are translated, else in English and marked so', async ({ page, request }) => {
    // The fixture's notes are never translated; the real war's are while the export lists them (a note added in English
    // sets the whole translation aside until it is updated).
    const exported = await request.get('/data/translations/hi/order-of-battle.json');
    const translated: { id: string; unit?: string }[] = exported.ok() ? (await exported.json()).translations : [];
    await page.goto('/hi/mahabharata/war');
    const orders = page.locator('.war-order');
    expect(await orders.count()).toBeGreaterThan(0);
    for (const order of await orders.all()) {
      const war = (await order.getAttribute('aria-labelledby'))!.replace(/^war-(.*)-order$/, 'event.$1');
      const t = translated.find((x) => x.id === war);
      const notes = order.locator('.war-leader__note');
      await expect(order.locator('.war-leader__note[lang="en"]')).toHaveCount(t ? 0 : await notes.count());
      if (t?.unit) await expect(order.locator('.war-order__unit')).toContainText(t.unit);
      // The Markdown page of a war with a record in the archive has the same notes, in English and in Hindi.
      if (!t) continue;
      const markdown = await (await request.get(`/archive/${war.replace('.', '/')}.md`)).text();
      expect(markdown).toContain('## Order of battle');
      if (t.unit) expect(markdown).toContain(`- हिंदी: ${t.unit}`);
    }
    await expect(page.locator('#war-fixture-war-order ~ .war-order__unit > p span[lang="en"]')).toHaveText('One akshauhini of the Fixture epic is a hundred invented chariots.');
  });
});

test.describe('source page', () => {
  test('lists each record that cites an edition once, with its statements counted and every place, and folds by type without script', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/sources/fixture-epic-edition');
    const record = (path: string) => page.locator('.cited-by__compact > li', { has: page.locator(`> a[href="/archive/${path}"]`) });
    await expect(record('person/fixture-osha')).toHaveCount(1);
    await expect(record('person/fixture-osha')).toContainText(/\d+ bonds \(.+\) at .*1\.1\.68/);
    await expect(record('event/fixture-war-day-01')).toContainText(/2 battle formations at 1\.1\.87; 1\.1\.88/);
    const people = page.locator('details.cited-by__group', { has: page.locator('summary', { hasText: 'People' }) });
    const open = (await people.getAttribute('open')) !== null;
    await people.locator('summary').click();
    if (open) await expect(record('person/fixture-osha')).toBeHidden();
    else await expect(record('person/fixture-osha')).toBeVisible();
    await context.close();
  });

  test('is in Hindi', async ({ page }) => {
    await page.goto('/hi/sources/fixture-epic-edition');
    await expect(page.locator('.cited-by__compact > li', { hasText: 'Fixture Osha' })).toContainText('उद्धृत स्थल');
    await axeClean(page, '.cited-by');
  });
});

test.describe('names in search', () => {
  const results = (page: Page) => page.locator('.search-results > li');

  test('a shared name lists everyone who bears it, each told apart by its qualifier', async ({ page }) => {
    await page.goto('/search?q=Fixture+Prince&kind=person');
    for (const slug of ['ivar', 'garen', 'kesh']) await expect(results(page).locator(`a[href="/archive/person/fixture-${slug}"]`)).toHaveCount(1);
    await expect(results(page).filter({ has: page.locator('a[href="/archive/person/fixture-ivar"]') }).locator('.search-result__qualifier')).toHaveText('son of Fixture Elin and the sky god');
    await axeClean(page, '.search-results');
  });

  test('a name only a lineage gives opens its line on the lineage page', async ({ page }) => {
    await page.goto('/search?q=Fixture+Dovan');
    const first = results(page).first();
    await expect(first.locator('.search-result__kind')).toHaveText('Names in lineages');
    await expect(first.locator('.search-result__excerpt')).toHaveText('Named in a lineage of Fixture Lunar house (test fixture). The archive has no record of this figure.');
    await first.locator('a').click();
    await expect(page).toHaveURL(/\/mahabharata\/lineages\/fixture-lunar-prose#member-fixture-dovan$/);
    await expect(page.locator('#member-fixture-dovan')).toBeVisible();
  });

  test('a search for a house does not return every name its lineages give', async ({ page }) => {
    await page.goto('/search?q=%22Fixture+Lunar+house%22&kind=lineage-name');
    await expect(page.locator('.search-status')).toContainText('0 results');
  });

  test('a page shows its qualifier and the names it shares', async ({ page }) => {
    await page.goto('/archive/person/fixture-ivar');
    await expect(page.locator('.entity-qualifier')).toHaveText('son of Fixture Elin and the sky god');
    await expect(page.locator('.entity-shared')).toHaveText('Names shared with others: Fixture Prince');
  });
});
