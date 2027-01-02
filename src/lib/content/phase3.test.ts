import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DebateSchema, LearningPathSchema, QuizQuestionSchema, EntitySchema } from './schema';
import { detectScript, nativeLang, romanisedLang } from './script';
import { LEVEL_ATTRIBUTE, LEVEL_STORAGE_KEY, READING_LEVEL_BOOT_SCRIPT, parseLevel, resolveLevel, shownLevel } from '../reading-level';

// Tests here parse the whole corpus (about 1,700 entities and growing), which takes seconds on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

const FIX = (name: string) => path.join(__dirname, '__fixtures__', name);

async function inFixture<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const cwd = process.cwd();
  process.chdir(FIX(name));
  vi.resetModules();
  try {
    return await fn();
  } finally {
    process.chdir(cwd);
  }
}

const evidence = { text: 'A line of evidence that is long enough.', grade: 'C', sources: [{ id: 'src.a-2000-b', locator: 'p. 1' }] };
const position = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  label: `Position ${id}`,
  lens: 'scholarship',
  statement: 'A steelmanned statement of the position, long enough to pass the schema.',
  grade: 'C',
  proponents: [{ name: 'Jane Doe' }],
  evidence: [evidence],
  ...extra,
});
const debate = (extra: Record<string, unknown> = {}) => ({
  id: 'debate.a-question',
  title: 'A question',
  question: 'When did it happen?',
  summary: 'A fixture summary of a contested question.',
  positions: [position('one'), position('two')],
  whatWouldChangeThis: ['A dated inscription would settle the question.'],
  relatedEntities: ['person.someone'],
  review: { status: 'draft' },
  ...extra,
});

describe('debate schema', () => {
  it('accepts a well-formed debate and defaults published to false', () => {
    const r = DebateSchema.safeParse(debate());
    expect(r.success).toBe(true);
    expect(r.data?.published).toBe(false);
  });
  it('needs at least two positions', () => {
    expect(DebateSchema.safeParse(debate({ positions: [position('one')] })).success).toBe(false);
  });
  it('needs named proponents and cited evidence on every position', () => {
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { proponents: [] })] })).success).toBe(false);
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { evidence: [] })] })).success).toBe(false);
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { evidence: [{ ...evidence, sources: [] }] })] })).success).toBe(false);
  });
  it('requires a locator on every evidence citation', () => {
    const bare = { ...evidence, sources: ['src.a-2000-b'] };
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { evidence: [bare] })] })).success).toBe(false);
  });
  it('refuses publication without owner approval', () => {
    expect(DebateSchema.safeParse(debate({ published: true })).success).toBe(false);
    expect(DebateSchema.safeParse(debate({ published: true, approval: { by: 'Owner', date: '2026-11-21' } })).success).toBe(true);
  });
  it('keeps grade D for tradition positions only', () => {
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { lens: 'tradition', grade: 'C' })] })).success).toBe(false);
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { lens: 'tradition', grade: 'D' })] })).success).toBe(true);
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { grade: 'D' })] })).success).toBe(false);
  });
  it('rejects duplicate position ids, a question without a question mark, and inverted ranges', () => {
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('one')] })).success).toBe(false);
    expect(DebateSchema.safeParse(debate({ question: 'When did it happen' })).success).toBe(false);
    const inverted = { earliest: '200 BCE', latest: '300 BCE', precision: 'decade', circa: true };
    expect(DebateSchema.safeParse(debate({ positions: [position('one'), position('two', { range: inverted })] })).success).toBe(false);
  });
});

const choice = (text: string, correct = false) => ({ text, correct, explanation: `Why "${text}" is ${correct ? 'right' : 'wrong'}.` });
const question = (extra: Record<string, unknown> = {}) => ({
  id: 'q1',
  question: 'Which inscription names five Greek kings?',
  choices: [choice('Rock Edict XIII', true), choice('The Lumbini pillar')],
  sources: [{ id: 'src.a-2000-b', locator: 'Rock Edict XIII' }],
  ...extra,
});

describe('quiz schema', () => {
  it('accepts a fair question with one correct, explained, cited answer', () => {
    expect(QuizQuestionSchema.safeParse(question()).success).toBe(true);
  });
  it('needs exactly one correct choice', () => {
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('A', true), choice('B', true)] })).success).toBe(false);
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('A'), choice('B')] })).success).toBe(false);
  });
  it('needs a cited source for the correct answer and an explanation for every choice', () => {
    expect(QuizQuestionSchema.safeParse(question({ sources: [] })).success).toBe(false);
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('A', true), { text: 'B', explanation: '' }] })).success).toBe(false);
  });
  it('rejects trick questions', () => {
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('A', true), choice('All of the above')] })).success).toBe(false);
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('A', true), choice('none of these')] })).success).toBe(false);
    expect(QuizQuestionSchema.safeParse(question({ question: 'Which of these is NOT an edict?' })).success).toBe(false);
    expect(QuizQuestionSchema.safeParse(question({ choices: [choice('Same', true), choice('same')] })).success).toBe(false);
  });
});

describe('learning path schema', () => {
  const lp = (extra: Record<string, unknown> = {}) => ({
    id: 'learn.a-path',
    title: 'A path',
    level: 'teen',
    audience: 'Ages 13 to 17',
    summary: 'A fixture learning path summary.',
    goals: ['Explain how the fixture is dated.'],
    steps: [
      { entity: 'person.someone', note: 'Look at how the person is dated.' },
      { article: 'history/fixture', note: 'Read the article for context.' },
    ],
    quiz: [question()],
    review: { status: 'draft' },
    ...extra,
  });
  it('accepts a path of entity and article steps', () => {
    expect(LearningPathSchema.safeParse(lp()).success).toBe(true);
  });
  it('needs each step to reference exactly one entity or article', () => {
    expect(LearningPathSchema.safeParse(lp({ steps: [{ note: 'A step with no reference at all.' }, { entity: 'person.someone', note: 'Look at how the person is dated.' }] })).success).toBe(false);
    expect(
      LearningPathSchema.safeParse(lp({ steps: [{ entity: 'person.someone', article: 'history/fixture', note: 'A step with two references.' }, { article: 'history/fixture', note: 'Read it.' }] })).success,
    ).toBe(false);
  });
  it('accepts an optional focus range and rejects an inverted one', () => {
    expect(LearningPathSchema.safeParse(lp({ focus: { earliest: '324 BCE', latest: '232 BCE', precision: 'decade', circa: true } })).success).toBe(true);
    expect(LearningPathSchema.safeParse(lp({ focus: { earliest: '232 BCE', latest: '324 BCE', precision: 'decade', circa: true } })).success).toBe(false);
  });
  it('rejects unknown levels, malformed article references and repeated steps', () => {
    expect(LearningPathSchema.safeParse(lp({ level: 'expert' })).success).toBe(false);
    expect(LearningPathSchema.safeParse(lp({ steps: [{ article: 'fixture', note: 'Read the article for context.' }, { entity: 'person.someone', note: 'Look at how the person is dated.' }] })).success).toBe(false);
    const step = { entity: 'person.someone', note: 'Look at how the person is dated.' };
    expect(LearningPathSchema.safeParse(lp({ steps: [step, step] })).success).toBe(false);
  });
  it('rejects a quiz whose correct answer always sits in the same slot', () => {
    const at = (id: string, slot: number) => {
      const choices = [choice(`Wrong one for ${id}`), choice(`Wrong two for ${id}`)];
      choices.splice(slot, 0, choice(`Right for ${id}`, true));
      return question({ id, choices });
    };
    const first = LearningPathSchema.safeParse(lp({ quiz: [at('q1', 0), at('q2', 0), at('q3', 0)] }));
    expect(first.success).toBe(false);
    expect(first.error?.issues.map((i) => i.message)).toContain('every correct answer is choice 1; vary where the correct answer sits');
    expect(LearningPathSchema.safeParse(lp({ quiz: [at('q1', 2), at('q2', 2), at('q3', 2)] })).success).toBe(false);
    // Any slot is fine for the correct answer, first, middle or last, as long as the quiz varies it.
    expect(LearningPathSchema.safeParse(lp({ quiz: [at('q1', 1), at('q2', 2), at('q3', 0)] })).success).toBe(true);
    // Too few questions to give a pattern away.
    expect(LearningPathSchema.safeParse(lp({ quiz: [at('q1', 0), at('q2', 0)] })).success).toBe(true);
  });
});

describe('the seed learning path', () => {
  it('varies where the correct answer sits and keeps each explanation with its choice', async () => {
    const fs = await import('node:fs');
    const YAML = (await import('yaml')).default;
    const raw = YAML.parse(fs.readFileSync(path.join(process.cwd(), 'content/learning/how-we-date-ashoka.yaml'), 'utf8'));
    const p = LearningPathSchema.parse(raw);
    expect(p.quiz.map((q) => q.choices.findIndex((c) => c.correct))).toEqual([1, 2, 0, 2, 1]);
    const right = (id: string) => p.quiz.find((q) => q.id === id)!.choices.find((c) => c.correct)!;
    expect(right('edict-xiii').text).toBe('Major Rock Edict XIII');
    expect(right('edict-xiii').explanation).toContain('Antiochus II');
    expect(right('lumbini').explanation).toContain('Shakyamuni was born here');
  });
});

describe('loader: debates and learning paths', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('loads published and unpublished debates and learning paths without errors', async () => {
    await inFixture('phase3', async () => {
      const { loadContentUncached } = await import('./load');
      const g = loadContentUncached();
      expect(g.errors).toEqual([]);
      expect(g.debates.map((d) => [d.id, d.published])).toEqual([
        ['debate.approved-one', true],
        ['debate.draft-one', false],
      ]);
      expect(g.learningPaths.map((p) => p.id)).toEqual(['learn.a-path']);
    });
  });

  it('excludes unpublished debates from build output, links and search', async () => {
    await inFixture('phase3', async () => {
      vi.stubEnv('DEBATES_PREVIEW', '');
      const { loadContentUncached } = await import('./load');
      const { visibleDebates, debatesForEntity, debateSearchHrefs, debatePlacement } = await import('./debates');
      const g = loadContentUncached();
      expect(visibleDebates(g.debates).map((d) => d.slug)).toEqual(['approved-one']);
      expect(debatesForEntity(g, 'person.someone').map((d) => d.slug)).toEqual(['approved-one']);
      expect(debateSearchHrefs(g)).toEqual(['/debates/approved-one']);
      // Placement in time comes from the scholarship positions' ranges.
      expect(debatePlacement(g, g.debates[0])).toMatchObject({ range: { earliest: -299, latest: -249 }, lens: 'scholarship' });

      // The static params Next.js builds from: drafts produce no page.
      const page = await import('../../app/[lang]/debates/[slug]/page');
      expect(page.generateStaticParams()).toEqual([{ slug: 'approved-one' }]);
    });
  });

  it('renders drafts only in a preview build, and never indexes them', async () => {
    await inFixture('phase3', async () => {
      vi.stubEnv('DEBATES_PREVIEW', '1');
      const { loadContentUncached } = await import('./load');
      const { visibleDebates, debateSearchHrefs } = await import('./debates');
      const g = loadContentUncached();
      expect(visibleDebates(g.debates).map((d) => d.slug)).toEqual(['approved-one', 'draft-one']);
      expect(debateSearchHrefs(g)).toEqual(['/debates/approved-one']);
      const page = await import('../../app/[lang]/debates/[slug]/page');
      expect(page.generateStaticParams()).toEqual([{ slug: 'approved-one' }, { slug: 'draft-one' }]);
    });
  });

  it('keeps the e2e fixture draft, loaded beside the real content, out of every public output', async () => {
    // The same content roots `npm run build:e2e` and the Playwright preview server use.
    vi.stubEnv('DEBATES_PREVIEW', '');
    vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
    vi.resetModules();
    const { loadContentUncached } = await import('./load');
    const { publishedDebates, visibleDebates, debatesForEntity, debateSearchHrefs } = await import('./debates');
    const g = loadContentUncached();
    expect(g.errors).toEqual([]);
    const fixture = g.debates.find((d) => d.id === 'debate.e2e-unpublished-fixture');
    expect(fixture).toMatchObject({ published: false, file: 'e2e/fixtures/content/debates/e2e-unpublished-fixture.yaml' });
    expect(publishedDebates(g.debates).length).toBeGreaterThan(0);
    expect(visibleDebates(g.debates).map((d) => d.id)).toEqual(publishedDebates(g.debates).map((d) => d.id));
    const buddha = debatesForEntity(g, 'person.gautama-buddha').map((d) => d.id);
    expect(buddha).toContain('debate.date-of-the-buddha');
    expect(buddha).not.toContain(fixture!.id);
    expect(debateSearchHrefs(g)).not.toContain('/debates/e2e-unpublished-fixture');
    const page = await import('../../app/[lang]/debates/[slug]/page');
    expect(page.generateStaticParams()).not.toContainEqual({ slug: 'e2e-unpublished-fixture' });
    // The draft file is also kept out of every traced server bundle, from whichever content root it comes.
    const config = (await import('../../../next.config')).default;
    expect(config.outputFileTracingExcludes?.['*']).toContain('e2e/fixtures/content/debates/e2e-unpublished-fixture.yaml');
    // It loads the whole real corpus inside the test (about 2 s locally at 1,688 entities, over 5 s on CI runners),
    // so it gets a timeout that scales with the corpus instead of vitest's 5 s default.
  }, 30_000);

  it('publishes the never-translated e2e fixture entity and article only in a build that loads the fixture root, never in the open data export', async () => {
    // The English-fallback subjects of e2e/i18n.spec.ts (e2e/i18n-samples.ts): the entity once every real entity is
    // translated, the article always.
    const FIXTURE_ENTITY = 'event.e2e-untranslated-fixture';
    const FIXTURE_ARTICLE = 'science/e2e-untranslated-fixture';
    const ref = (a: { category: string; slug: string }) => `${a.category}/${a.slug}`;
    vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
    vi.resetModules();
    const { loadContentUncached } = await import('./load');
    const { localizeGraph } = await import('./translations');
    const { loadPublicContent } = await import('../../../scripts/data-export');
    const g = loadContentUncached();
    expect(g.errors).toEqual([]);
    expect(g.entities.get(FIXTURE_ENTITY)?.names.en).toMatch(/^Test fixture: /);
    // The fixture root's articles are read beside the real ones, under the fixture root, not in _content/.
    const article = g.articles.find((a) => ref(a) === FIXTURE_ARTICLE);
    expect(article).toMatchObject({ title: expect.stringMatching(/^Test fixture: /), file: `e2e/fixtures/content/_content/${FIXTURE_ARTICLE}.md` });
    const page = await import('../../app/[lang]/[category]/[slug]/page');
    expect(page.generateStaticParams()).toContainEqual({ category: 'science', slug: 'e2e-untranslated-fixture' });
    // No language translates them, so every language other than English shows them in the English fallback.
    expect(localizeGraph(g, 'hi').state(FIXTURE_ENTITY)).toBe('fallback');
    expect(localizeGraph(g, 'hi').state(FIXTURE_ARTICLE)).toBe('fallback');
    // The export reads the real content only, whatever CONTENT_ROOTS says, so even the e2e build never exports them.
    const exported = loadPublicContent();
    expect(exported.entities.has(FIXTURE_ENTITY)).toBe(false);
    expect(exported.articles.map(ref)).not.toContain(FIXTURE_ARTICLE);
    // A build that does not load the fixture root reads none of its articles.
    vi.unstubAllEnvs();
    vi.resetModules();
    const real = (await import('./load')).loadContentUncached();
    expect(real.articles.filter((a) => a.file.startsWith('e2e/'))).toEqual([]);
    expect(real.articles).toHaveLength(g.articles.length - 1);
    // It loads the whole corpus several times (with the fixture root, for the static params, for the export and without
    // the fixture root): about 9 s locally, and several times that on CI runners with every test file in parallel.
  }, 120_000);

  it('never loads the e2e fixture content in a deployment build', async () => {
    const fs = await import('node:fs');
    const { CONTENT_DIR, assertFixturesNotDeployed, contentRoots } = await import('./load');
    // The deployment builds with `npm run build`, which names no content root, so it reads content/ alone.
    expect(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).buildCommand).toBe('npm run build');
    expect(JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts.build).not.toContain('CONTENT_ROOTS');
    expect(contentRoots({})).toEqual([CONTENT_DIR]);
    // Allowed: the e2e build in CI and locally. Refused: a Vercel build that names the fixture root, in any form.
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content', CI: 'true', NODE_ENV: 'production' })).not.toThrow();
    expect(() => assertFixturesNotDeployed({ VERCEL: '1' })).not.toThrow();
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content', VERCEL: '1' })).toThrow(/must never be deployed/);
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content/', VERCEL_ENV: 'preview' })).toThrow(/must never be deployed/);
    // The same for Cloudflare (src/lib/hosting/target.ts): the export for the end-to-end tests is allowed, a deployment build is not.
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content', BUILD_TARGET: 'cloudflare', CI: 'true', NODE_ENV: 'production' })).not.toThrow();
    expect(() => assertFixturesNotDeployed({ DEPLOY_TARGET: 'cloudflare' })).not.toThrow();
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content', DEPLOY_TARGET: 'cloudflare' })).toThrow(/must never be deployed: unset CONTENT_ROOTS for a Cloudflare build \(`npm run build:cloudflare`\)/);
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:e2e/fixtures/content', WORKERS_CI: '1' })).toThrow(/must never be deployed/);
    // Nor is any other root: an invented archive (scripts/synthetic-archive.ts), a staging batch.
    for (const host of [{ DEPLOY_TARGET: 'cloudflare' }, { VERCEL: '1' }]) expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:../synthetic', ...host })).toThrow(/only content\/ is ever deployed/);
    expect(() => assertFixturesNotDeployed({ CONTENT_ROOTS: 'content:../synthetic', BUILD_TARGET: 'cloudflare' })).not.toThrow();
    // Next.js evaluates next.config.ts on every build, so loading it is what stops such a build.
    vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
    vi.stubEnv('SITE_SWITCHES', undefined);
    vi.stubEnv('VERCEL', '1');
    vi.resetModules();
    await expect(import('../../../next.config')).rejects.toThrow(/must never be deployed/);
    vi.unstubAllEnvs();
    vi.stubEnv('CONTENT_ROOTS', 'content:e2e/fixtures/content');
    vi.stubEnv('SITE_SWITCHES', undefined);
    vi.stubEnv('DEPLOY_TARGET', 'cloudflare');
    vi.resetModules();
    await expect(import('../../../next.config')).rejects.toThrow(/must never be deployed/);
  });

  it('lets an article link a published debate and rejects a link to a draft', async () => {
    await inFixture('phase3', async () => {
      const { readContentRecords, assembleContent } = await import('./load');
      const { records, errors } = readContentRecords();
      const article = records.articles[0] as { body: string };
      article.body += '\n\nSee [the approved debate](/debates/approved-one) and [the draft](/debates/draft-one).';
      const msgs = assembleContent(records, errors).errors.map((e) => e.message);
      expect(msgs).toEqual(['link /debates/draft-one does not reach a published debate; a draft debate is never linked']);
    });
  });

  it('refuses a preview build that would be deployed, through the real next.config', async () => {
    const { assertPreviewNotDeployed } = await import('./debates');
    // Allowed: the owner's local preview build and dev server, CI's preview dev server, and any build without the flag.
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', NODE_ENV: 'production' })).not.toThrow();
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', NODE_ENV: 'development', CI: 'true' })).not.toThrow();
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', NODE_ENV: 'production', CI: 'false' })).not.toThrow();
    expect(() => assertPreviewNotDeployed({ NODE_ENV: 'production', VERCEL: '1' })).not.toThrow();
    // Refused: a Vercel build, whatever its environment, and a production build in CI.
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', VERCEL: '1', NODE_ENV: 'development' })).toThrow(/must never be deployed/);
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toThrow(/must never be deployed/);
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', CI: 'true', NODE_ENV: 'production' })).toThrow(/must never be deployed/);
    // A Cloudflare deployment build is refused like a Vercel one; a local export is a local build.
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', DEPLOY_TARGET: 'cloudflare', NODE_ENV: 'production' })).toThrow(/must never be deployed/);
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', WORKERS_CI: '1' })).toThrow(/must never be deployed/);
    expect(() => assertPreviewNotDeployed({ DEBATES_PREVIEW: '1', BUILD_TARGET: 'cloudflare', NODE_ENV: 'production' })).not.toThrow();
    // Next.js evaluates next.config.ts on every build, so loading it is what stops a deployed preview build.
    vi.stubEnv('DEBATES_PREVIEW', '1');
    vi.stubEnv('SITE_SWITCHES', undefined);
    vi.stubEnv('VERCEL', '1');
    vi.resetModules();
    await expect(import('../../../next.config')).rejects.toThrow(/must never be deployed/);
  });

  it('resolves learning path steps and search documents', async () => {
    await inFixture('phase3', async () => {
      const { loadContentUncached } = await import('./load');
      const { resolveSteps, pathsForEntity, learningSearchHrefs, summaryAtLevel } = await import('./learning');
      const g = loadContentUncached();
      const p = g.learningPaths[0];
      expect(resolveSteps(g, p).map((s) => [s.kind, s.href])).toEqual([
        ['entity', '/archive/person/someone'],
        ['article', '/history/fixture'],
      ]);
      expect(pathsForEntity(g, 'person.someone').map((x) => x.id)).toEqual(['learn.a-path']);
      expect(learningSearchHrefs(g)).toEqual(['/learn/a-path']);
      expect(summaryAtLevel(g.entities.get('person.someone')!, 'teen')).toContain('teenage readers');
    });
  });

  it('reports unknown references, missing level summaries, bad ids and stray files', async () => {
    await inFixture('phase3-bad', async () => {
      const { loadContentUncached } = await import('./load');
      const g = loadContentUncached();
      const msgs = g.errors.map((e) => `${path.basename(e.file)}: ${e.message}`);
      expect(msgs).toContain('broken.yaml: positions[0].evidence[0]: unknown source src.nobody-1999-nothing');
      expect(msgs).toContain('broken.yaml: relatedEntities: unknown entity person.ghost');
      expect(msgs).toContain('broken.yaml: relatedArticles: unknown article history/missing');
      expect(msgs).toContain('misnamed.yaml: positions: a debate needs at least two positions');
      expect(msgs).toContain('teen-gap.yaml: steps[0]: person.plain has no teen summary; every entity on a teen path needs one');
      expect(msgs).toContain('teen-gap.yaml: steps[1]: unknown entity person.nobody');
      expect(msgs).toContain('teen-gap.yaml: quiz[0] (q1): unknown source src.nobody-1999-nothing');
      expect(msgs.filter((m) => m.startsWith('notes.txt: unexpected file'))).toHaveLength(1);
      // The broken debate still loads (it is schema-valid), so content:validate reports it rather than dropping it.
      expect(g.debates.map((d) => d.id)).toEqual(['debate.broken']);
    });
  });
});

describe('native script and IAST language tags', () => {
  it('detects the dominant script', () => {
    expect(detectScript('अशोक')).toBe('Deva');
    expect(detectScript('இராஜராஜ சோழன்')).toBe('Taml');
    expect(detectScript('ಬಸವಣ್ಣ')).toBe('Knda');
    expect(detectScript('玄奘')).toBe('Hani');
    expect(detectScript('Aśoka')).toBeNull();
  });
  it('tags Devanagari as Sanskrit before 1200 CE and Hindi after, unless overridden', () => {
    expect(nativeLang('अशोक', { anchorYear: -260 })).toBe('sa-Deva');
    expect(nativeLang('कबीर', { anchorYear: 1450 })).toBe('hi');
    expect(nativeLang('शिवाजी', { anchorYear: 1650, override: 'mr' })).toBe('mr');
    expect(nativeLang('अशोक')).toBe('sa-Deva');
  });
  it('tells Persian from Arabic and tags other Indic scripts', () => {
    expect(nativeLang('علاء الدین خلجی')).toBe('fa');
    expect(nativeLang('أبو الريحان البيروني')).toBe('ar');
    expect(nativeLang('ଜୟଦେବ')).toBe('or');
    expect(nativeLang('Latin only')).toBe('und');
  });
  it('tags romanised names with the Latin script subtag of the native language', () => {
    expect(romanisedLang('sa-Deva')).toBe('sa-Latn');
    expect(romanisedLang('ta')).toBe('ta-Latn');
    expect(romanisedLang('und')).toBe('sa-Latn');
    expect(romanisedLang(undefined)).toBe('sa-Latn');
  });
  it('accepts a valid nativeLang override on entities and rejects a malformed one', () => {
    const e = {
      id: 'person.x',
      type: 'person',
      kind: 'person',
      summary: 'A fixture person used to test the name language override.',
      datings: [{ method: 'epigraphic', grade: 'A', range: { earliest: 1600, latest: 1650, precision: 'year', circa: true }, sources: ['src.a-2000-b'] }],
      review: { status: 'draft' },
    };
    expect(EntitySchema.safeParse({ ...e, names: { en: 'X', native: 'शिवाजी', nativeLang: 'mr' } }).success).toBe(true);
    expect(EntitySchema.safeParse({ ...e, names: { en: 'X', native: 'शिवाजी', nativeLang: 'Marathi' } }).success).toBe(false);
  });
});

describe('reading level', () => {
  it('parses and resolves levels with URL first, then storage, then adult', () => {
    expect(parseLevel('teen')).toBe('teen');
    expect(parseLevel('expert')).toBeNull();
    expect(parseLevel(null)).toBeNull();
    expect(resolveLevel('?level=kids', 'teen')).toBe('kids');
    expect(resolveLevel('?level=bogus', 'teen')).toBe('teen');
    expect(resolveLevel('', null)).toBe('adult');
  });
  it('falls back from simpler to fuller text, never the other way', () => {
    expect(shownLevel('kids', ['adult', 'teen'])).toBe('teen');
    expect(shownLevel('kids', ['adult'])).toBe('adult');
    expect(shownLevel('teen', ['adult', 'kids'])).toBe('adult');
    expect(shownLevel('adult', ['adult', 'teen', 'kids'])).toBe('adult');
  });

  function runBoot(search: string, storage: { getItem: (k: string) => string | null }) {
    const attrs = new Map<string, string>();
    const doc = { documentElement: { setAttribute: (k: string, v: string) => attrs.set(k, v) } };
    new Function('location', 'localStorage', 'document', READING_LEVEL_BOOT_SCRIPT)({ search }, storage, doc);
    return attrs.get(LEVEL_ATTRIBUTE);
  }

  it('boot script applies the URL level, then the stored level, and survives blocked storage', () => {
    const stored = (v: string | null) => ({ getItem: (k: string) => (k === LEVEL_STORAGE_KEY ? v : null) });
    expect(runBoot('?level=kids', stored('teen'))).toBe('kids');
    expect(runBoot('', stored('teen'))).toBe('teen');
    expect(runBoot('', stored('adult'))).toBeUndefined();
    expect(runBoot('?level=nonsense', stored('nonsense'))).toBeUndefined();
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(runBoot('', blocked)).toBeUndefined();
    expect(runBoot('?level=teen', blocked)).toBe('teen');
  });
});

describe('source locators', () => {
  it('binds an abbreviation to its number with a no-break space', async () => {
    const { bindLocator } = await import('../../components/SourceCitation');
    expect(bindLocator('pp. 163-167')).toBe('pp.\u00a0163-167');
    expect(bindLocator('p. 4, fig. 2')).toBe('p.\u00a04, fig.\u00a02');
    expect(bindLocator('Rock Edict XIII')).toBe('Rock Edict XIII');
    expect(bindLocator('Rummindei pillar inscription')).toBe('Rummindei pillar inscription');
  });
});

describe('placing debates and learning paths in time', () => {
  const r = (earliest: number, latest: number) => ({ earliest, latest, precision: 'decade' as const, circa: true });
  it('spans scholarly datings and never mixes in traditional ones', async () => {
    const { datingsSpan, placementLabel } = await import('./debates');
    const span = datingsSpan([
      { method: 'traditional-puranic', range: r(-3101, -3101) },
      { method: 'epigraphic', range: r(-268, -232) },
      { method: 'textual-internal', range: r(-300, -250) },
    ]);
    expect(span).toEqual({ range: { earliest: -300, latest: -232, precision: 'decade', circa: true }, lens: 'scholarship' });
    const traditional = datingsSpan([{ method: 'traditional-puranic', range: r(-3101, -3101) }]);
    expect(traditional?.lens).toBe('tradition');
    expect(placementLabel(traditional!)).toMatch(/\(tradition\)$/);
    expect(placementLabel(span!)).not.toMatch(/tradition/);
    expect(datingsSpan([])).toBeNull();
  });
  it('prefers scholarship placements when combining several', async () => {
    const { spanOf } = await import('./debates');
    const s = { range: r(-300, -250), lens: 'scholarship' as const };
    const t = { range: r(-3101, -3101), lens: 'tradition' as const };
    expect(spanOf([t, s, null])).toEqual(s);
    expect(spanOf([t, null])?.lens).toBe('tradition');
    expect(spanOf([null])).toBeNull();
  });
});
