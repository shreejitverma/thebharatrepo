import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ContentGraph, ContentProblem } from './load';
import type { TranslationRecord } from './translations';

const FIX = (name: string) => path.join(__dirname, '__fixtures__', name);

/** Loads a fixture archive; the loader reads content relative to the working directory. */
async function load(name: string) {
  const cwd = process.cwd();
  process.chdir(FIX(name));
  vi.resetModules();
  try {
    const { readContentRecords, assembleContent } = await import('./load');
    const translations = await import('./translations');
    const { records, errors } = readContentRecords();
    return { records, readErrors: [...errors], assembleContent, ...translations };
  } finally {
    process.chdir(cwd);
  }
}

const messages = (problems: ContentProblem[]) => problems.map((p) => `${p.file}: ${p.message}`);

describe('translation files', () => {
  it('loads one translation of each kind and applies it to the graph in that language', async () => {
    const { records, readErrors, assembleContent, localizeGraph, langAttr } = await load('i18n');
    expect(messages(readErrors)).toEqual([]);
    const g = assembleContent(records, readErrors);
    expect(messages(g.errors)).toEqual([]);
    expect(messages(g.warnings)).toEqual([]);
    const set = g.translations.get('hi')!;
    expect([set.entities.size, set.sources.size, set.learningPaths.size, set.articles.size]).toEqual([1, 1, 1, 1]);

    const hi = localizeGraph(g, 'hi');
    const e = hi.entities.get('person.someone')!;
    expect(e.names.en).toBe('कोई व्यक्ति');
    // The English name stays searchable, and names in other scripts are untouched.
    expect(e.names.alternates).toEqual(['Someone']);
    expect(e.names.iast).toBe('Kaścit');
    expect(e.summary).toMatch(/^परीक्षणों में/);
    expect(e.summaries?.teen).toMatch(/^एक काल्पनिक व्यक्ति/);
    expect(e.claims[0].text).toBe('इस काल्पनिक व्यक्ति का नाम एक अभिलेख में आता है।');
    // Facts are never part of a translation: grade, sources and datings are the English record's.
    expect(e.claims[0].grade).toBe('A');
    expect(e.claims[0].sources).toEqual(['src.doe-2001-a-book']);
    expect(e.datings).toEqual(g.entities.get('person.someone')!.datings);

    expect(hi.sources.get('src.doe-2001-a-book')!.note).toBe('दूसरा संस्करण, नई भूमिका के साथ।');
    expect(hi.sources.get('src.doe-2001-a-book')!.title).toBe('A Book About Things');
    const lp = hi.learningPaths[0];
    expect(lp.title).toBe('एक काल्पनिक पथ');
    expect(lp.steps.map((s) => s.entity ?? s.article)).toEqual(['person.someone', 'history/fixture']);
    expect(lp.quiz[0].choices.map((c) => [c.text, c.correct])).toEqual([['एक अभिलेख से', true], ['अनुमान से', false]]);
    const a = hi.articles[0];
    expect(a.title).toBe('काल्पनिक लेख');
    expect(a.body).toContain('साम्राज्य बड़ा था [@src.doe-2001-a-book, p. 12]');
    // The entity's article list points at the translated article.
    expect(hi.articlesByEntity.get('person.someone')![0].title).toBe('काल्पनिक लेख');

    for (const key of ['person.someone', 'src.doe-2001-a-book', 'learn.a-path', 'history/fixture']) {
      expect([key, hi.state(key), hi.lang(key), langAttr(hi, key)]).toEqual([key, 'translated', 'hi', undefined]);
    }
    expect(hi.translationReview('person.someone')).toMatchObject({ status: 'draft', author: 'test' });
  });

  it('returns the source graph unchanged for English', async () => {
    const { records, assembleContent, localizeGraph, langAttr } = await load('i18n');
    const g = assembleContent(records);
    const en = localizeGraph(g, 'en');
    expect(en.entities).toBe(g.entities);
    expect(en.state('person.someone')).toBe('source');
    expect(langAttr(en, 'person.someone')).toBeUndefined();
    expect(en.translationReview('person.someone')).toBeUndefined();
  });

  it('falls back to English, marked as English, where there is no translation', async () => {
    const { records, assembleContent, localizeGraph, langAttr } = await load('i18n');
    const g = assembleContent({ ...records, translations: [] });
    const hi = localizeGraph(g, 'hi');
    expect(hi.entities.get('person.someone')!.names.en).toBe('Someone');
    expect([hi.state('person.someone'), langAttr(hi, 'person.someone')]).toEqual(['fallback', 'en']);
    expect(hi.state('history/fixture')).toBe('fallback');
    // The source has a note, so it too is untranslated; a source without one has nothing to translate.
    expect(hi.state('src.doe-2001-a-book')).toBe('fallback');
    const noNote = assembleContent({ ...records, translations: [], sources: records.sources.map((s) => ({ ...s, data: { ...s.data, note: undefined } })) });
    expect(localizeGraph(noNote, 'hi').state('src.doe-2001-a-book')).toBe('translated');
  });

  it('rejects files that are misplaced, misnamed, in an unknown language or carry facts', async () => {
    const { readErrors } = await load('i18n-bad');
    const got = messages(readErrors);
    const has = (re: RegExp) => expect(got.filter((m) => re.test(m)), `${re} in\n${got.join('\n')}`).toHaveLength(1);
    has(/i18n\/xx: not a translation directory/);
    has(/i18n\/en: not a translation directory/);
    has(/i18n\/hi\/debates: unexpected entry; a language directory holds entities, sources, learning, articles/);
    has(/entities\/person\/someone-else\.yaml: id person\.someone must match path/);
    has(/entities\/person\/someone\.yaml: basis: basis is the 16-digit digest/);
    has(/entities\/person\/someone\.yaml: .*Unrecognized key.*grade/);
    has(/articles\/nonsense\/fixture\.md: article translations sit at i18n\/hi\/articles\/<category>\/<slug>\.md/);
    has(/sources\/notes\.txt: unexpected file/);
    expect(got).toHaveLength(8);
  });
});

describe('translation checks', () => {
  /** The fixture's translations with one of them changed, assembled against the fixture archive. */
  async function withChange(kind: TranslationRecord['kind'], change: (data: Record<string, unknown>) => void, english?: (records: Awaited<ReturnType<typeof load>>['records']) => void) {
    const { records, assembleContent, localizeGraph } = await load('i18n');
    const translations = structuredClone(records.translations!);
    change(translations.find((r) => r.kind === kind)!.data as unknown as Record<string, unknown>);
    const next = structuredClone({ ...records, translations });
    english?.(next);
    const g: ContentGraph = assembleContent(next);
    return { g, errors: messages(g.errors), warnings: messages(g.warnings), hi: localizeGraph(g, 'hi') };
  }

  it('rejects a current translation that drops, adds or reorders text', async () => {
    const dropped = await withChange('entities', (d) => delete d.claims);
    expect(dropped.errors).toEqual(['content/i18n/hi/entities/person/someone.yaml: claims: missing; the English record has this text']);
    expect(dropped.hi.state('person.someone')).toBe('fallback');

    const extra = await withChange('entities', (d) => (d.claims = [...(d.claims as string[]), 'एक और दावा जो अंग्रेज़ी में नहीं है।']));
    expect(extra.errors).toEqual(['content/i18n/hi/entities/person/someone.yaml: claims: has 2 entries, the English record has 1; lists are matched by position']);

    const invented = await withChange('entities', (d) => (d.debate = 'विद्वानों में मतभेद है।'));
    expect(invented.errors).toEqual(['content/i18n/hi/entities/person/someone.yaml: debate: the English record has no such text to translate']);

    const quiz = await withChange('learning', (d) => (d.quiz as { choices: unknown[] }[])[0].choices.pop());
    expect(quiz.errors).toEqual(['content/i18n/hi/learning/a-path.yaml: quiz[0].choices: has 1 entries, the English record has 2; lists are matched by position']);
  });

  it('rejects text left in English', async () => {
    const { errors } = await withChange('entities', (d) => (d.summary = 'A fixture person used to exercise the content loader in tests.'));
    expect(errors).toEqual(['content/i18n/hi/entities/person/someone.yaml: summary: still the English text; translate it into हिन्दी']);
  });

  it('rejects an article translation that drops, adds or moves a citation to another locator', async () => {
    const dropped = await withChange('articles', (d) => (d.inlineCitations = [{ id: 'src.doe-2001-a-book', locator: 'p. 12' }]));
    expect(dropped.errors).toEqual(['content/i18n/hi/articles/history/fixture.md: citation [src.doe-2001-a-book] of the English article is missing']);

    const moved = await withChange('articles', (d) => (d.inlineCitations = [{ id: 'src.doe-2001-a-book', locator: 'p. 13' }, { id: 'src.doe-2001-a-book' }]));
    expect(moved.errors).toEqual([
      'content/i18n/hi/articles/history/fixture.md: citation [src.doe-2001-a-book, p. 12] of the English article is missing',
      'content/i18n/hi/articles/history/fixture.md: citation [src.doe-2001-a-book, p. 13] is not in the English article',
    ]);

    const link = await withChange('articles', (d) => (d.links = ['/archive/person/someone']));
    expect(link.errors).toEqual(['content/i18n/hi/articles/history/fixture.md: link [/archive/person/someone] is not in the English article']);
  });

  it('rejects a translation of a record that does not exist, a duplicate, and a note for a source without one', async () => {
    const unknown = await withChange('entities', (d) => (d.id = 'person.nobody'));
    expect(unknown.errors).toEqual(['content/i18n/hi/entities/person/someone.yaml: translates unknown entity person.nobody']);

    const { records, assembleContent } = await load('i18n');
    const twice = assembleContent({ ...records, translations: [...records.translations!, { ...records.translations!.find((r) => r.kind === 'sources')!, file: 'staging/x/i18n/hi/sources/doe-2001-a-book.yaml' } as TranslationRecord] });
    expect(messages(twice.errors)).toEqual(['staging/x/i18n/hi/sources/doe-2001-a-book.yaml: duplicate translation of src.doe-2001-a-book (also content/i18n/hi/sources/doe-2001-a-book.yaml)']);

    const noNote = assembleContent({ ...records, sources: records.sources.map((s) => ({ ...s, data: { ...s.data, note: undefined } })) });
    expect(messages(noNote.errors)).toEqual(["content/i18n/hi/sources/doe-2001-a-book.yaml: src.doe-2001-a-book has no note; a source's bibliographic fields are not translated"]);
  });

  it('keeps a stale translation that still fits, with a warning and the stale state, and never fails the build for it', async () => {
    const { errors, warnings, hi } = await withChange('entities', () => undefined, (r) => (r.entities[0].data.summary = 'A fixture person whose English summary was corrected after it was translated.'));
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^content\/i18n\/hi\/entities\/person\/someone\.yaml: stale translation: the English text changed after it was made \(basis a2dcd0483fc3c094, now [a-f0-9]{16}\)/);
    expect(hi.state('person.someone')).toBe('stale');
    expect(hi.entities.get('person.someone')!.names.en).toBe('कोई व्यक्ति');
  });

  it('sets aside a stale translation that no longer fits, so an English edit is never blocked by a translation', async () => {
    const { errors, warnings, hi } = await withChange('entities', () => undefined, (r) => r.entities[0].data.claims.push({ text: 'A second claim added to the English record later.', grade: 'B', sources: ['src.doe-2001-a-book'] }));
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/stale translation not used: the English text changed .* and no longer fits \(claims: has 1 entries, the English record has 2/);
    expect(hi.state('person.someone')).toBe('fallback');
    expect(hi.entities.get('person.someone')!.names.en).toBe('Someone');
  });
});

describe('basis digest', () => {
  it('changes with any translatable text and with nothing else', async () => {
    const { records, basisOf, entityText } = await load('i18n');
    const e = records.entities[0].data;
    const basis = basisOf(entityText(e));
    expect(basis).toBe('a2dcd0483fc3c094');
    expect(basisOf(entityText({ ...e, summary: `${e.summary} More.` }))).not.toBe(basis);
    expect(basisOf(entityText({ ...e, claims: [{ ...e.claims[0], text: 'Another claim text entirely.' }] }))).not.toBe(basis);
    // Facts and bookkeeping are not text: regrading a claim or reviewing the record leaves translations current.
    expect(basisOf(entityText({ ...e, claims: [{ ...e.claims[0], grade: 'B' }], tags: ['x'], review: { ...e.review, status: 'machine-checked' }, wikidata: 'Q1' }))).toBe(basis);
  });

  it('counts the label and note of a route as text, as for an extent, and nothing else of the route', async () => {
    const { records, basisOf, entityText, applyEntityTranslation, shapeProblems, EntityTranslationSchema } = await load('i18n');
    const e = records.entities[0].data;
    const route = { label: 'The north road', kind: 'trade' as const, path: [[72, 33], [85, 25]] as [number, number][], grade: 'C' as const, sources: ['src.doe-2001-a-book'], note: 'Drawn through the recorded stops.' };
    const withRoute = { ...e, routes: [route, { ...route, label: 'The south road', note: undefined }] };
    expect(entityText(withRoute).routes).toEqual([{ label: 'The north road', note: 'Drawn through the recorded stops.' }, { label: 'The south road' }]);
    // Adding a route is new text to translate; redrawing, regrading or re-sourcing one is not.
    const basis = basisOf(entityText(withRoute));
    expect(basis).not.toBe(basisOf(entityText(e)));
    expect(basisOf(entityText({ ...withRoute, routes: withRoute.routes.map((r) => ({ ...r, kind: 'pilgrimage' as const, grade: 'B' as const, path: [[70, 30], [80, 20]] as [number, number][] })) }))).toBe(basis);

    const base = { id: e.id, basis, name: 'कोई व्यक्ति', summary: 'परीक्षणों में सामग्री लोडर को परखने के लिए बना एक काल्पनिक व्यक्ति।', review: { status: 'draft' as const } };
    const translation = EntityTranslationSchema.parse({ ...base, routes: [{ label: 'उत्तर का मार्ग', note: 'दर्ज पड़ावों से होकर खींचा गया।' }, { label: 'दक्षिण का मार्ग' }] });
    const hi = applyEntityTranslation(withRoute, translation);
    expect(hi.routes?.map((r) => [r.label, r.note])).toEqual([['उत्तर का मार्ग', 'दर्ज पड़ावों से होकर खींचा गया।'], ['दक्षिण का मार्ग', undefined]]);
    expect(hi.routes?.[0]).toMatchObject({ kind: 'trade', path: route.path, grade: 'C', sources: route.sources });
    // A translation fits only with one entry per route, each with the text that route has.
    expect(shapeProblems(entityText(withRoute).routes, translation.routes, 'routes')).toEqual([]);
    expect(shapeProblems(entityText(withRoute).routes, [{ label: 'उत्तर का मार्ग' }], 'routes')).toEqual(['routes: has 1 entries, the English record has 2; lists are matched by position']);
    expect(shapeProblems(entityText(withRoute).routes, undefined, 'routes')).toEqual(['routes: missing; the English record has this text']);
    // A translation cannot carry a route's facts.
    expect(EntityTranslationSchema.safeParse({ ...base, routes: [{ label: 'उत्तर का मार्ग', kind: 'trade' }] }).success).toBe(false);
  });
});
