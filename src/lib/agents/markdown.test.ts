import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { buildCitationIndex } from '../content/references';
import { articleMarkdown, debateMarkdown, entityMarkdown, escapeMarkdown, learningMarkdown, renderMarkdownPages, sourceMarkdown, type MarkdownContext } from './markdown';
import { EDITION, epicGraph } from '../content/__fixtures__/fixture-epic';
import { fixtureGraph } from './__fixtures__/graph';

const SITE = 'https://www.thebharatrepo.com';

function context(): MarkdownContext {
  const graph = fixtureGraph();
  const pages = renderMarkdownPages({ graph, citedBy: buildCitationIndex(graph) });
  return { graph, citedBy: buildCitationIndex(graph), markdownPaths: new Set([...pages.keys()].map((p) => p.replace(/\.md$/, ''))) };
}

/** The YAML frontmatter and the body of a Markdown page. */
function parse(md: string) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(md);
  expect(m, 'a Markdown page starts with YAML frontmatter').not.toBeNull();
  return { meta: YAML.parse(m![1]) as Record<string, string>, body: m![2] };
}

function expectFooter(body: string, path: string, title: string) {
  expect(body).toContain(`- Canonical page: ${SITE}${path}`);
  expect(body).toContain('- Licence: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)');
  expect(body).toContain(`- Cite as: The Bharat Repo, "${title}", ${SITE}${path}.`);
}

describe('Markdown renditions', () => {
  it('writes one page per entity, article, source, learning path and published debate, and never a draft debate', () => {
    const graph = fixtureGraph();
    const pages = renderMarkdownPages({ graph, citedBy: buildCitationIndex(graph) });
    expect([...pages.keys()].sort()).toEqual([
      '/archive/event/thing.md',
      '/archive/person/someone.md',
      '/debates/approved-one.md',
      '/history/fixture.md',
      '/learn/a-path.md',
      '/sources/doe-2001-a-book.md',
    ]);
    const draft = graph.debates.find((d) => !d.published)!;
    expect(() => debateMarkdown({ graph, citedBy: new Map(), markdownPaths: new Set() }, draft)).toThrow('unpublished');
    for (const text of pages.values()) expect(text).not.toContain('draft-one');
  });

  it('renders an entity with its datings, grades, claims, relations, sources and licence', () => {
    const ctx = context();
    const { meta, body } = parse(entityMarkdown(ctx, ctx.graph.entities.get('event.thing')!));
    expect(meta).toEqual({ title: 'A thing <happened>', url: `${SITE}/archive/event/thing`, kind: 'Events', type: 'event', id: 'event.thing', license: 'CC BY-SA 4.0' });
    // Content text is escaped, so it reads as text and never as HTML or Markdown syntax.
    expect(body).toContain('# A thing \\<happened\\>');
    expect(body).toContain('- Primary date: 1947 to 1948 CE');
    expect(body).toContain('- Place: Pataliputra (latitude 25.61, longitude 85.14)');
    expect(body).toContain('## When, and how we know');
    expect(body).toContain('- **1947 to 1948 CE**. Contemporary documents, grade A (directly attested), Scholarship lens. Sources: [1, p. 7]');
    expect(body).toContain('## Key claims\n\n- The thing happened in public, as the book records. Evidence: grade B (strong scholarly consensus). Sources: [1]');
    // Relations link to the other record's Markdown rendition.
    expect(body).toContain(`### Related to\n\n- [Someone](${SITE}/archive/person/someone.md), c. 268 to 233 BCE. A fixture relation`);
    // One numbered entry per cited work, with its identifiers (linked only when verified) and its source record.
    expect(body).toContain(`## Sources\n\n1. Jane Doe. (2001). A Book About Things. Test Press. ISBN \`9780000000002\` (unverified, not linked). Source record: ${SITE}/sources/doe-2001-a-book.md`);
    expect(body).toContain('- Review status: draft, identifiers machine-verified, awaiting editor review.');
    expectFooter(body, '/archive/event/thing', 'A thing <happened>');
  });

  it('lists an entity\'s other reading levels, inbound relations, debates, learning paths and articles', () => {
    const ctx = context();
    const { body } = parse(entityMarkdown(ctx, ctx.graph.entities.get('person.someone')!));
    expect(body).toContain('Kaścit · कश्चित्');
    expect(body).toContain('- Teen: A fixture person, explained for teenage readers of the tests.');
    expect(body).toContain(`- [A thing \\<happened\\>](${SITE}/archive/event/thing.md), 1947 to 1948 CE. A fixture relation`);
    expect(body).toContain(`## Debates\n\n- [An approved debate](${SITE}/debates/approved-one.md): When did the fixture person live?`);
    expect(body).toContain(`## Learning paths\n\n- [A fixture path](${SITE}/learn/a-path.md), Teen level`);
    expect(body).toContain(`## Articles\n\n- [Fixture article](${SITE}/history/fixture.md)`);
  });

  it('renders an article with its citations numbered as on the page and a references list', () => {
    const ctx = context();
    const { meta, body } = parse(articleMarkdown(ctx, ctx.graph.articles[0]));
    expect(meta).toMatchObject({ title: 'Fixture article', url: `${SITE}/history/fixture`, category: 'History', published: '2026-01-01' });
    expect(body).toContain('The empire was large \\[1, p. 12\\]. It was also old \\[1\\].');
    expect(body).not.toContain('@src.');
    expect(body).toContain('- **c. 322 to 185 BCE**. Scholarly consensus, grade B (strong scholarly consensus), Scholarship lens. Sources: [1]');
    expect(body).toContain(`## In the archive\n\n- [Someone](${SITE}/archive/person/someone.md), c. 268 to 233 BCE`);
    expect(body).toMatch(/## Sources\n\n1\. Jane Doe\. \(2001\)\. A Book About Things\. .* Cited at: p\. 12\./);
    expectFooter(body, '/history/fixture', 'Fixture article');
  });

  it('rewrites internal article links to absolute URLs, the Markdown rendition where there is one', () => {
    const ctx = context();
    const article = { ...ctx.graph.articles[0], body: 'See [someone](/archive/person/someone), [the debate](/debates/approved-one#early) and [the method](/methodology#grades).' };
    const { body } = parse(articleMarkdown(ctx, article));
    expect(body).toContain(`See [someone](${SITE}/archive/person/someone.md), [the debate](${SITE}/debates/approved-one.md) and [the method](${SITE}/methodology#grades).`);
  });

  it('renders a source with everything that cites it', () => {
    const ctx = context();
    const { meta, body } = parse(sourceMarkdown(ctx, ctx.graph.sources.get('src.doe-2001-a-book')!));
    expect(meta).toMatchObject({ title: 'A Book About Things', type: 'book', id: 'src.doe-2001-a-book' });
    expect(body).toContain('- Authors: Jane Doe\n- Year: 2001\n- Publisher: Test Press');
    expect(body).toContain('- ISBN: `9780000000002` (not linked: only a source\'s verified identifiers are linked)');
    expect(body).toContain(`### Articles (1)\n\n- [Fixture article](${SITE}/history/fixture.md): cited 2 times in the text and for its dating, at p. 12`);
    expect(body).toContain(`- [A thing \\<happened\\>](${SITE}/archive/event/thing.md), Events\n  - Dating 1947 to 1948 CE, Contemporary documents, grade A, cited at p. 7\n  - Claim: The thing happened in public, as the book records. Grade B`);
    expect(body).toContain(`### Learning-path quizzes (1)\n\n- [A fixture path](${SITE}/learn/a-path.md)\n  - How is the fixture person dated?, cited at p. 4`);
    expect(body).toContain(`### Debates (1)\n\n- [An approved debate](${SITE}/debates/approved-one.md)\n  - Early dating, cited at p. 4\n  - Traditional dating, cited at p. 9`);
    expectFooter(body, '/sources/doe-2001-a-book', 'A Book About Things');
  });

  it('lists on a source the bonds, births and formations that cite it, each with its telling and place', () => {
    const graph = epicGraph();
    const { body } = parse(sourceMarkdown({ graph, citedBy: buildCitationIndex(graph), markdownPaths: new Set() }, graph.sources.get(EDITION)!));
    expect(body).toMatch(/- \[Fixture Osha\]\(\S+\), People\n(?: {2}- .*\n)* {2}- Bond: slain by \[Fixture Kesh\]\(\S+\), as told in Fixture epic, main telling \(test fixture\), cited at 1\.1\.68\n/);
    // A bond only foretold, and by whom, is never listed as plainly stated.
    expect(body).toMatch(/Bond: slain by \[Fixture Tovan\]\(\S+\) \(foretold, as \[Fixture Hesh\]\(\S+\) says\), as told in/);
    expect(body).toMatch(/Bond: child of \[[^\]]+\]\(\S+\) \(father, by law\), as told in/);
    expect(body).toMatch(/Birth: born from a pot, as told in/);
    expect(body).toContain('Battle formation: Fixture wedge, cited at 1.1.87');
  });

  it('renders a learning path with its steps, quiz, answers and explanations', () => {
    const ctx = context();
    const { meta, body } = parse(learningMarkdown(ctx, ctx.graph.learningPaths[0]));
    expect(meta).toMatchObject({ title: 'A fixture path', level: 'Teen', id: 'learn.a-path' });
    expect(body).toContain('- Audience: Ages 13 to 17');
    expect(body).toContain(`1. [Someone](${SITE}/archive/person/someone.md): Look at how the fixture person is dated by an inscription.`);
    expect(body).toContain(`2. [Fixture article](${SITE}/history/fixture.md): Read the fixture article`);
    expect(body).toContain('### Question 1\n\nHow is the fixture person dated?\n\n- A. By an inscription\n- B. By a guess\n\nAnswer: A. Sources: [1, p. 4]');
    expect(body).toContain('- A is correct: The dating method is epigraphic.\n- B is wrong: Every dating cites a source.');
    expectFooter(body, '/learn/a-path', 'A fixture path');
  });

  it('renders a published debate with every position, its proponents, evidence and what would change it', () => {
    const ctx = context();
    const debate = ctx.graph.debates.find((d) => d.published)!;
    const { meta, body } = parse(debateMarkdown(ctx, debate));
    expect(meta).toMatchObject({ title: 'An approved debate', question: 'When did the fixture person live?', id: 'debate.approved-one' });
    expect(body).toContain('**When did the fixture person live?**');
    expect(body).toContain('### Early dating\n\nScholarship lens, grade C (reasoned estimate, debated), proposes c. 300 to 250 BCE.');
    expect(body).toContain('### Traditional dating\n\nTradition lens, grade D (traditional reckoning).');
    expect(body).toContain('- Jane Doe. Statement: [1, p. 4]');
    expect(body).toContain('- The tradition counts back from a later king. Evidence: grade D (traditional reckoning). Sources: [1, p. 9]');
    expect(body).toContain('## What would change this\n\n- A dated inscription naming the fixture person would settle it.');
    expect(body).toContain(`## Related records\n\n- [Someone](${SITE}/archive/person/someone.md)`);
    expect(body).toContain(`## Related articles\n\n- [Fixture article](${SITE}/history/fixture.md)`);
    expectFooter(body, '/debates/approved-one', 'An approved debate');
  });

  it('escapes Markdown and HTML syntax in content text', () => {
    expect(escapeMarkdown('a *b* _c_ [d](e) <f> `g` \\h')).toBe('a \\*b\\* \\_c\\_ \\[d\\](e) \\<f\\> \\`g\\` \\\\h');
  });
});
