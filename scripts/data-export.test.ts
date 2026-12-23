import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { add, commit, init } from 'isomorphic-git';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assembleContent, readContentRecords } from '../src/lib/content/load';
import { readManifest } from '../src/lib/content/open-data';
import { NO_GIT_NOTE, SHALLOW_NOTE, contentCommitDate, contentFileDates, type ContentCommitDate } from './content-commit-date';
import { verifyDataExport, writeDataExport } from './data-export';

const fixture = path.join(__dirname, '../src/lib/content/__fixtures__/ok');
const known: ContentCommitDate = { date: '2026-11-21T18:00:00.000Z', note: null };
const unknown: ContentCommitDate = { date: null, note: SHALLOW_NOTE };
const DATA_FILES = ['archive.json', 'entities.csv', 'datings.csv', 'schema.json'];
let temp: string;

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-export-'));
});

afterEach(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

function fixtureGraph() {
  const { records, errors } = readContentRecords([path.join(fixture, 'content')], path.join(fixture, '_content'));
  for (const article of records.articles) article.file = `_content/${article.category}/${article.slug}.md`;
  const graph = assembleContent(records, errors);
  expect(graph.errors).toEqual([]);
  return graph;
}

function contents(file: string) {
  return fs.readFileSync(path.join(temp, file), 'utf8');
}

function snapshot(dir = temp) {
  return Object.fromEntries(fs.readdirSync(dir).sort().map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]));
}

function csvRows(file: string) {
  const [header, ...rows] = contents(file).trimEnd().split('\r\n');
  const columns = header.split(',');
  // The fixture's datings hold no commas or quotes before the sources column, the last one.
  return rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row.split(',')[i]])));
}

function replaceArchive(update: (archive: ReturnType<typeof JSON.parse>) => void) {
  const archive = JSON.parse(contents('archive.json'));
  update(archive);
  const bytes = JSON.stringify(archive);
  fs.writeFileSync(path.join(temp, 'archive.json'), bytes);
  const manifest = JSON.parse(contents('manifest.json'));
  manifest.sha256['archive.json'] = createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(path.join(temp, 'manifest.json'), JSON.stringify(manifest));
}

describe('translations in the export', () => {
  const i18n = path.join(__dirname, '../src/lib/content/__fixtures__/i18n');

  function translatedGraph() {
    const { records, errors } = readContentRecords([path.join(i18n, 'content')], path.join(i18n, '_content'));
    for (const article of records.articles) article.file = `_content/${article.category}/${article.slug}.md`;
    const graph = assembleContent(records, errors);
    expect(graph.errors).toEqual([]);
    return graph;
  }

  it('carries every usable translation by language, article translations without their body, and round-trips', () => {
    const graph = translatedGraph();
    writeDataExport(temp, graph, known);
    const { translations } = JSON.parse(contents('archive.json'));
    expect(Object.keys(translations)).toEqual(['hi']);
    expect(translations.hi.entities).toEqual([expect.objectContaining({ id: 'person.someone', name: 'कोई व्यक्ति', basis: 'a2dcd0483fc3c094', claims: ['इस काल्पनिक व्यक्ति का नाम एक अभिलेख में आता है।'] })]);
    expect(translations.hi.sources).toEqual([expect.objectContaining({ id: 'src.doe-2001-a-book', note: 'दूसरा संस्करण, नई भूमिका के साथ।' })]);
    expect(translations.hi.learningPaths[0]).toMatchObject({ id: 'learn.a-path', title: 'एक काल्पनिक पथ' });
    expect(translations.hi.articles).toEqual([{ ref: 'history/fixture', basis: '3386a49712479879', title: 'काल्पनिक लेख', summary: expect.stringContaining('काल्पनिक लेख'), review: expect.objectContaining({ status: 'draft' }) }]);
    // A translation holds text only: no field of the export repeats a fact of the English record.
    expect(Object.keys(translations.hi.entities[0]).sort()).toEqual(['basis', 'claims', 'id', 'name', 'review', 'summaries', 'summary']);
    expect(JSON.parse(contents('schema.json')).properties.translations.type).toBe('object');
    expect(() => verifyDataExport(temp, graph, known)).not.toThrow();
  });

  it('is an empty object when nothing is translated, and rejects a translation of a record that is not in the archive', () => {
    writeDataExport(temp, fixtureGraph(), known);
    expect(JSON.parse(contents('archive.json')).translations).toEqual({});

    const graph = translatedGraph();
    writeDataExport(temp, graph, known);
    replaceArchive((archive) => {
      archive.translations.hi.entities[0].id = 'person.nobody';
    });
    expect(() => verifyDataExport(temp, graph, known)).toThrow(/translates unknown entity person\.nobody/);
  });
});

describe('open data export', () => {
  it('writes a JSON and CSV export, schema and checksummed manifest that verify', () => {
    const graph = fixtureGraph();
    graph.entities.get('event.thing')!.names.en = 'Thing, "quoted"';
    const manifest = writeDataExport(temp, graph, known);
    expect(manifest.counts).toEqual({ entities: 2, sources: 1, articles: 1, corrections: 0, datings: 3, debates: 0, learningPaths: 0 });
    expect(fs.readdirSync(temp).sort()).toEqual([...DATA_FILES, 'manifest.json'].sort());

    const archive = JSON.parse(contents('archive.json'));
    expect(archive).toMatchObject({ schemaVersion: 6, license: 'CC BY-SA 4.0', corrections: [] });
    expect(archive.entities.map((e: { id: string }) => e.id)).toEqual(['event.thing', 'person.someone']);
    expect(archive.articles[0]).not.toHaveProperty('body');
    expect(archive.articles[0].inlineCitations).toEqual([{ id: 'src.doe-2001-a-book', locator: 'p. 12' }, { id: 'src.doe-2001-a-book' }]);
    expect(contents('entities.csv')).toContain('"Thing, ""quoted"""');
    expect(JSON.parse(contents('schema.json')).properties.entities.items.type).toBe('object');

    expect(readManifest(temp)).toEqual(manifest);
    expect(manifest).toMatchObject({ contentCommitDate: known.date, contentCommitDateNote: null });
    for (const name of DATA_FILES) {
      expect(createHash('sha256').update(contents(name)).digest('hex')).toBe(manifest.sha256[name as keyof typeof manifest.sha256]);
    }
    expect(verifyDataExport(temp, graph, known)).toEqual(manifest);
  });

  it('exports published debates and learning paths, never a draft debate, and still round-trips', () => {
    const phase3 = path.join(__dirname, '../src/lib/content/__fixtures__/phase3');
    const { records, errors } = readContentRecords([path.join(phase3, 'content')], path.join(phase3, '_content'));
    for (const article of records.articles) article.file = `_content/${article.category}/${article.slug}.md`;
    const graph = assembleContent(records, errors);
    expect(graph.errors).toEqual([]);
    expect(graph.debates.map((d) => [d.id, d.published])).toEqual([['debate.approved-one', true], ['debate.draft-one', false]]);

    const manifest = writeDataExport(temp, graph, known);
    expect(manifest.counts).toMatchObject({ debates: 1, learningPaths: 1 });
    const archive = JSON.parse(contents('archive.json'));
    expect(archive.debates.map((d: { id: string }) => d.id)).toEqual(['debate.approved-one']);
    expect(archive.debates[0]).not.toHaveProperty('file');
    expect(archive.learningPaths.map((p: { id: string }) => p.id)).toEqual(['learn.a-path']);
    for (const text of Object.values(snapshot())) expect(text).not.toContain('draft-one');
    expect(verifyDataExport(temp, graph, known)).toEqual(manifest);

    // A draft cannot be smuggled in: the archive schema itself rejects an unpublished debate.
    replaceArchive((a) => {
      a.debates[0].published = false;
    });
    expect(() => verifyDataExport(temp, graph, known)).toThrow(/published/);
  });

  it('writes archive.json without padding, to stay under the 25 MiB Cloudflare allows a file, and the small JSON files indented', () => {
    writeDataExport(temp, fixtureGraph(), known);
    const bytes = contents('archive.json');
    expect(bytes).toBe(`${JSON.stringify(JSON.parse(bytes))}\n`);
    for (const file of ['schema.json', 'manifest.json']) {
      expect(contents(file)).toBe(`${JSON.stringify(JSON.parse(contents(file)), null, 2)}\n`);
    }
  });

  it('is byte-stable: a rerun rewrites identical files, and only the manifest depends on the commit date', () => {
    const graph = fixtureGraph();
    writeDataExport(temp, graph, known);
    const first = snapshot();
    writeDataExport(temp, fixtureGraph(), known);
    expect(snapshot()).toEqual(first);

    writeDataExport(temp, graph, unknown);
    const shallow = snapshot();
    for (const name of DATA_FILES) expect(shallow[name]).toBe(first[name]);
    expect(JSON.parse(shallow['manifest.json'])).toMatchObject({ contentCommitDate: null, contentCommitDateNote: SHALLOW_NOTE });
    expect(verifyDataExport(temp, graph, unknown).contentCommitDate).toBeNull();
  });

  it('marks the primary dating by the shared ranking rule, not by authoring order', () => {
    const graph = fixtureGraph();
    graph.entities.get('person.someone')!.datings.reverse();
    writeDataExport(temp, graph, known);
    const someone = csvRows('datings.csv').filter((row) => row.entityId === 'person.someone');
    expect(someone.map(({ ordinal, method, primary }) => [ordinal, method, primary])).toEqual([
      ['1', 'traditional-puranic', 'false'],
      ['2', 'epigraphic', 'true'],
    ]);
    const entity = csvRows('entities.csv').find((row) => row.id === 'person.someone')!;
    expect(entity.primaryDate).not.toContain('tradition');
  });

  it('leaves files owned by other build steps alone and removes only its retired files', () => {
    const kaalchakra = '[{"id":"event.thing"}]';
    fs.writeFileSync(path.join(temp, 'kaalchakra.json'), kaalchakra);
    fs.writeFileSync(path.join(temp, 'index.html'), '<!doctype html>');
    const graph = fixtureGraph();
    writeDataExport(temp, graph, known);
    expect(contents('kaalchakra.json')).toBe(kaalchakra);
    expect(fs.existsSync(path.join(temp, 'index.html'))).toBe(false);
    expect(verifyDataExport(temp, graph, known).counts.entities).toBe(2);
  });

  it('stages the real export where git ignores it, so a killed export leaves nothing to commit', () => {
    const repoRoot = path.join(__dirname, '..');
    const mkdtemp = vi.spyOn(fs, 'mkdtempSync');
    // Stop the export at its first staged file, as a kill would; only the staging directory exists by then.
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
      throw new Error('killed');
    });
    try {
      expect(() => writeDataExport(path.join(repoRoot, 'public', 'data'), fixtureGraph(), known)).toThrow('killed');
      const staging = mkdtemp.mock.results[0].value as string;
      expect(fs.existsSync(staging)).toBe(false);
      // git check-ignore exits 0 only for an ignored path, and throws here otherwise.
      for (const name of DATA_FILES) execFileSync('git', ['check-ignore', '--quiet', '--no-index', path.relative(repoRoot, path.join(staging, name))], { cwd: repoRoot, stdio: 'pipe' });
    } finally {
      mkdtemp.mockRestore();
      write.mockRestore();
    }
  });

  it('exports extents and routes with their sources, describes them in the schema, and round-trips them', () => {
    const graph = fixtureGraph();
    const thing = graph.entities.get('event.thing')!;
    thing.extents = [{ label: 'Core', polygon: [[70, 20], [80, 20], [80, 30]], grade: 'C', sources: [{ id: 'src.doe-2001-a-book', locator: 'plate 2' }] }];
    thing.routes = [
      { label: 'Uttarapatha', kind: 'trade', from: -299, to: 200, path: [[72.8, 33.7], [77.7, 27.5], [85.1, 25.6]], grade: 'C', sources: ['src.doe-2001-a-book'], note: 'Approximate.' },
      { label: 'Yatra', kind: 'pilgrimage', path: [[73.9, 18.7], [75.3, 17.7]], grade: 'B', sources: ['src.doe-2001-a-book'] },
    ];
    const manifest = writeDataExport(temp, graph, known);

    const exported = JSON.parse(contents('archive.json')).entities.find((e: { id: string }) => e.id === 'event.thing');
    expect(exported.extents).toEqual(thing.extents);
    expect(exported.routes).toEqual(thing.routes);
    const entitySchema = JSON.parse(contents('schema.json')).properties.entities.items;
    const routeSchema = entitySchema.properties.routes.items;
    expect(routeSchema.required).toEqual(expect.arrayContaining(['label', 'kind', 'path', 'grade', 'sources']));
    expect(routeSchema.properties.kind.enum).toEqual(['trade', 'pilgrimage', 'journey']);
    expect(routeSchema.properties.path).toMatchObject({ type: 'array', minItems: 2, maxItems: 200 });
    expect(entitySchema.properties.extents.items.properties.polygon).toMatchObject({ type: 'array', minItems: 3, maxItems: 400 });
    expect(verifyDataExport(temp, graph, known)).toEqual(manifest);

    // A re-imported route is held to the same rules as authored content.
    replaceArchive((archive) => {
      archive.entities.find((e: { id: string }) => e.id === 'event.thing').routes[0].from = undefined;
    });
    expect(() => verifyDataExport(temp, graph, known)).toThrow('give both from and to, or neither');
    writeDataExport(temp, graph, known);
    replaceArchive((archive) => {
      archive.entities.find((e: { id: string }) => e.id === 'event.thing').routes[1].sources = ['src.missing'];
    });
    expect(() => verifyDataExport(temp, graph, known)).toThrow('routes[1]: unknown source src.missing');
  });

  it('rejects changed bytes and missing files before import', () => {
    const graph = fixtureGraph();
    writeDataExport(temp, graph, known);
    fs.appendFileSync(path.join(temp, 'entities.csv'), 'unexpected');
    expect(() => verifyDataExport(temp, graph, known)).toThrow('entities.csv does not match the manifest SHA-256');
    writeDataExport(temp, graph, known);
    fs.rmSync(path.join(temp, 'datings.csv'));
    expect(() => verifyDataExport(temp, graph, known)).toThrow('datings.csv is missing');
  });

  it('applies Zod refinements and loader cross-reference checks even when checksums match', () => {
    const graph = fixtureGraph();
    writeDataExport(temp, graph, known);
    replaceArchive((archive) => { archive.entities[0].datings[0].grade = 'D'; });
    expect(() => verifyDataExport(temp, graph, known)).toThrow('grade D is reserved');

    writeDataExport(temp, graph, known);
    replaceArchive((archive) => { archive.articles[0].inlineCitations[0].id = 'src.missing'; });
    expect(() => verifyDataExport(temp, graph, known)).toThrow('body: unknown source src.missing');
  });

  it('rejects a self-consistent export that differs from the current content or commit date', () => {
    const changed = fixtureGraph();
    changed.entities.get('event.thing')!.names.en = 'A different title';
    writeDataExport(temp, changed, known);
    expect(() => verifyDataExport(temp, fixtureGraph(), known)).toThrow('differs from the current validated content');
    expect(() => verifyDataExport(temp, changed, { date: '2026-11-22T18:00:00.000Z', note: null })).toThrow('manifest.json differs');
    expect(() => verifyDataExport(temp, changed, unknown)).toThrow('manifest.json differs');
  });
});

describe('content commit date', () => {
  const author = { name: 'Test Author', email: 'author@example.invalid', timezoneOffset: 0 };
  let repo: string;

  async function commitFile(file: string, text: string, timestamp: number) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
    await add({ fs, dir: repo, filepath: file });
    await commit({ fs, dir: repo, message: `Change ${file}`, author: { ...author, timestamp }, committer: { ...author, timestamp } });
  }

  function shallowClone(depth: number) {
    const target = path.join(temp, `depth-${depth}`);
    execFileSync('git', ['clone', '--quiet', `--depth=${depth}`, `file://${repo}`, target], { stdio: 'pipe' });
    return target;
  }

  /** History, oldest first: content at t=10, content at t=100, then two documentation-only commits. */
  beforeEach(async () => {
    repo = path.join(temp, 'repo');
    await init({ fs, dir: repo, defaultBranch: 'main' });
    await commitFile('content/record.yaml', 'id: event.record\n', 10);
    await commitFile('content/record.yaml', 'id: event.record-renamed\n', 100);
    await commitFile('README.md', '# Readme\n', 200);
    await commitFile('README.md', '# Readme, edited\n', 300);
  });

  it('uses the committer time of the last content change and skips documentation-only commits', async () => {
    expect(await contentCommitDate(repo)).toEqual({ date: '1970-01-01T00:01:40.000Z', note: null });
  });

  it('finds the change in a shallow clone deep enough to hold the change and its parent', async () => {
    expect(await contentCommitDate(shallowClone(4))).toEqual({ date: '1970-01-01T00:01:40.000Z', note: null });
  });

  it('reports an unknown date, never a wrong one, when a shallow clone ends before the change', async () => {
    for (const depth of [1, 2, 3]) expect(await contentCommitDate(shallowClone(depth))).toEqual({ date: null, note: SHALLOW_NOTE });
  });

  it('reports an unknown date without git metadata and fails loudly on a broken repository', async () => {
    const bare = path.join(temp, 'no-git');
    fs.mkdirSync(bare);
    expect(await contentCommitDate(bare)).toEqual({ date: null, note: NO_GIT_NOTE });
    fs.writeFileSync(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/missing\n');
    await expect(contentCommitDate(repo)).rejects.toThrow('Cannot read the date of the last content change');
  });

  describe('per file', () => {
    const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

    /** Adds, after the history above: a second content file at t=400, an article at t=500, then an unrelated commit. */
    beforeEach(async () => {
      await commitFile('content/sub/other.yaml', 'id: event.other\n', 400);
      await commitFile('_content/history/a.md', '# A\n', 500);
      await commitFile('README.md', '# Readme, edited again\n', 600);
    });

    it('dates every content file by its last change, ignoring other files', async () => {
      const { dates, note } = await contentFileDates(repo);
      expect(note).toBeNull();
      expect(Object.fromEntries(dates)).toEqual({
        'content/record.yaml': iso(100),
        'content/sub/other.yaml': iso(400),
        '_content/history/a.md': iso(500),
      });
    });

    it('dates only the files changed within a shallow clone, and says why the rest are missing', async () => {
      // Depth 3 holds t=400 to t=600: t=400 is the shallow boundary, so its change cannot be told from an earlier one.
      const { dates, note } = await contentFileDates(shallowClone(3));
      expect(Object.fromEntries(dates)).toEqual({ '_content/history/a.md': iso(500) });
      expect(note).toBe(SHALLOW_NOTE);
      expect(Object.fromEntries((await contentFileDates(shallowClone(4))).dates)).toEqual({ 'content/sub/other.yaml': iso(400), '_content/history/a.md': iso(500) });
    });

    it('dates nothing without git metadata and fails loudly on a broken repository', async () => {
      const bare = path.join(temp, 'no-git-files');
      fs.mkdirSync(bare);
      expect(await contentFileDates(bare)).toEqual({ dates: new Map(), note: NO_GIT_NOTE });
      fs.writeFileSync(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/missing\n');
      await expect(contentFileDates(repo)).rejects.toThrow('Cannot read the dates of content changes');
    });
  });
});
