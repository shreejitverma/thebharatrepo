/**
 * Bonds, tellings, attestation, locator schemes, lineages and wheel clusters: every validator rule fails on a bad
 * record with a message that says what to fix, and the build derives kinship and aligns recitations as documented.
 * The good records are the fictional family of e2e/fixtures/content (__fixtures__/family.ts).
 */

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT_DIR, E2E_FIXTURE_ROOT, assembleContent, readContentRecords, type ContentRecords } from './load';
import { checkBonds, cycles, deriveKinship, derivedRelations, familyAround, familyInTelling, kinshipOf, type AuthoredBond } from './kinship';
import { alignLineages, checkLineages, lineagesByHouse, type LineageLike } from './lineages';
import { locatorMismatch, parseLocatorScheme } from './locators';
import { checkClusters, clusterItemId, clusterMembership, drawnItems, entryItems } from './clusters';
import { buildKaalchakraIndex } from './kaalchakra';
import { decodeCore, encodeCore, encodeEntryText } from './kaalchakra-files';
import { BondSchema, ClusterSchema, EntitySchema, LineageSchema, SourceSchema, TellingSchema } from './schema';
import { EntityTranslationSchema, applyEntityTranslation, basisOf, entityText, shapeProblems } from './translations';
import en from '../../i18n/messages/en/labels.json';
import hi from '../../i18n/messages/hi/labels.json';
import { BOND_KINDS, KIN_RELATIONS, KIN_TERMS, LINEAGE_LINKS, PARENTAGES, TELLING_FAMILIES } from './labels';
import { FIRST_SOURCE, FIRST_TELLING, HOUSE, SECOND_SOURCE, SECOND_TELLING, familyGraph, familyRecords, p } from './__fixtures__/family';

const issues = (result: { success: boolean; error?: { issues: { message: string }[] } }) => (result.success ? [] : result.error!.issues.map((i) => i.message));

/** The errors of the fixture family after one change to its records. */
function errorsAfter(change: (records: ContentRecords) => void): string[] {
  const records = structuredClone(familyRecords());
  change(records);
  return assembleContent(records, []).errors.map((e) => `${e.file}: ${e.message}`);
}

/** A copy of a record without some of its fields. */
function omit<T extends object, K extends keyof T>(record: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...record };
  for (const key of keys) delete copy[key];
  return copy;
}

const entityOf = (records: ContentRecords, id: string) => records.entities.find((e) => e.data.id === id)!.data;
const fileOf = (name: string) => `e2e/fixtures/content/entities/person/e2e-fixture-${name}.yaml`;

describe('locator schemes', () => {
  const scheme = (source: string) => {
    const parsed = parseLocatorScheme(source);
    if (!parsed.ok) throw new Error(parsed.message);
    return parsed.scheme;
  };

  it('fits references of the declared shape, with quarter-verse letters, ranges and lists', () => {
    const s = scheme('kanda.sarga.verse|App.I.n|kanda.n*');
    for (const locator of ['1.5.12', '2.16.4ab', '2.16.4-9', '2.16.4cd-5ab', '1.1.1, 1.1.3; 6.116.2', 'App.I.8', '2.1034*']) expect(locatorMismatch(s, locator), locator).toBeNull();
  });

  it('names the reference that does not fit', () => {
    const s = scheme('kanda.sarga.verse|App.I.n');
    expect(locatorMismatch(s, 'Balakanda, sarga 1')).toBe('Balakanda');
    expect(locatorMismatch(s, '1.5')).toBe('1.5');
    expect(locatorMismatch(s, '1.5.12; p. 40')).toBe('p. 40');
    expect(locatorMismatch(s, '0.5.12')).toBe('0.5.12');
    expect(locatorMismatch(s, 'App.II.8')).toBe('App.II.8');
    expect(locatorMismatch(s, '1.5.12.3')).toBe('1.5.12.3');
  });

  it('a scheme accepts a whole chapter only when it says so', () => {
    expect(locatorMismatch(scheme('kanda.sarga.verse|kanda.sarga'), '1.5')).toBeNull();
  });

  it('rejects a scheme that is not one, on the source record', () => {
    expect(parseLocatorScheme('kanda.sarga verse')).toEqual({ ok: false, message: 'locatorScheme "kanda.sarga verse": "sarga verse" is neither a lower-case name for a number (verse) nor a capitalised fixed word (App)' });
    expect(parseLocatorScheme('kanda.sarga|App.I')).toEqual({ ok: false, message: 'locatorScheme "kanda.sarga|App.I": "App.I" names no number; a locator must say where in the source' });
    const source = { id: 'src.a-2000-b', type: 'primary-text', title: 'A text', publisher: 'P', url: 'https://example.org/a', locatorScheme: 'Kanda.' };
    expect(issues(SourceSchema.safeParse(source))).toEqual(['locatorScheme "Kanda.": "" is neither a lower-case name for a number (verse) nor a capitalised fixed word (App)']);
  });

  it('every locator citing a source with a scheme must fit it: datings, claims, bonds, attestations and lineages', () => {
    const bad = errorsAfter((r) => {
      const heir = entityOf(r, p('heir'));
      heir.datings[0].sources = [{ id: FIRST_SOURCE, locator: 'chapter 1' }];
      heir.claims[0].sources = [{ id: SECOND_SOURCE, locator: '7.12.1' }];
      heir.bonds![0].sources = [{ id: FIRST_SOURCE, locator: '1.4' }];
      heir.attested![0].locator = 'App.II.1';
      r.lineages![0].source.locator = '1.2.1-9; verse 10';
    });
    expect(bad).toEqual([
      `${fileOf('heir')}: datings[0]: locator "chapter 1" does not fit the locator scheme of ${FIRST_SOURCE} (book.chapter.verse|App.I.n)`,
      `${fileOf('heir')}: claims[0]: locator "7.12.1" does not fit the locator scheme of ${SECOND_SOURCE} (canto.verse)`,
      `${fileOf('heir')}: bonds[0]: locator "1.4" does not fit the locator scheme of ${FIRST_SOURCE} (book.chapter.verse|App.I.n)`,
      `${fileOf('heir')}: attested[0]: locator "App.II.1" does not fit the locator scheme of ${FIRST_SOURCE} (book.chapter.verse|App.I.n)`,
      `e2e/fixtures/content/lineages/e2e-fixture-first-recitation.yaml: source: locator "1.2.1-9; verse 10" does not fit the locator scheme of ${FIRST_SOURCE} (book.chapter.verse|App.I.n): "verse 10"`,
    ]);
  });

  it('a source without a scheme takes any locator, so no existing citation is affected', () => {
    expect(errorsAfter((r) => {
      delete r.sources.find((s) => s.data.id === SECOND_SOURCE)!.data.locatorScheme;
      entityOf(r, p('heir')).claims[0].sources = [{ id: SECOND_SOURCE, locator: 'Canto 7, the duel' }];
    })).toEqual([]);
  });
});

describe('tellings registry', () => {
  it('seeds only tellings whose editions are registered sources', () => {
    const { records, errors } = readContentRecords([CONTENT_DIR], null);
    expect(errors).toEqual([]);
    const registered = new Set(records.sources.map((s) => s.data.id));
    expect(records.tellings!.map((t) => t.data.id)).toContain('valmiki-ce');
    // valmiki-ce names no corpus, so it is the registry's own default; mbh-ce is the default of the mahabharata corpus.
    expect(records.tellings!.filter((t) => t.data.default).map((t) => t.data.id)).toEqual(['valmiki-ce', 'mbh-ce']);
    expect(records.tellings!.find((t) => t.data.id === 'mbh-ce')!.data.corpus).toBe('mahabharata');
    for (const { data } of records.tellings!) for (const edition of data.editions) expect(registered.has(edition), `${data.id}: ${edition}`).toBe(true);
  });

  it('checks the shape of a row', () => {
    const row = { id: 'a-telling', label: 'A telling', family: 'regional', editions: [FIRST_SOURCE] };
    expect(TellingSchema.safeParse(row).success).toBe(true);
    expect(issues(TellingSchema.safeParse({ ...row, editions: [] }))).toEqual(['a telling names at least one registered edition']);
    expect(issues(TellingSchema.safeParse({ ...row, default: false }))).toEqual(['default is true on exactly one telling, and absent on the others']);
    expect(TellingSchema.safeParse({ ...row, family: 'deviation' }).success).toBe(false);
  });

  it('rejects an unknown edition, a duplicate id, a text that is not a text, and a registry without exactly one default', () => {
    const file = 'e2e/fixtures/content/tellings.yaml';
    expect(errorsAfter((r) => void r.tellings![1].data.editions.push('src.nobody-1900-nothing'))).toEqual([`${file}: telling ${SECOND_TELLING}: editions[1]: unknown source src.nobody-1900-nothing`]);
    expect(errorsAfter((r) => void r.tellings!.push({ file, data: { ...r.tellings![1].data } }))).toEqual([`${file}: duplicate telling id ${SECOND_TELLING}`]);
    expect(errorsAfter((r) => void (r.tellings![1].data.text = p('heir')))).toEqual([`${file}: telling ${SECOND_TELLING}: text: ${p('heir')} is not a text entity`]);
    expect(errorsAfter((r) => void (r.tellings![1].data.text = 'text.e2e-fixture-nothing'))).toEqual([`${file}: telling ${SECOND_TELLING}: text: unknown entity text.e2e-fixture-nothing`]);
    expect(errorsAfter((r) => void delete r.tellings![0].data.default)).toEqual([`${file}: no telling is the default; mark exactly one row default: true`]);
    expect(errorsAfter((r) => void (r.tellings![1].data.default = true))).toEqual([`${file}: 2 tellings are marked default (${FIRST_TELLING}, ${SECOND_TELLING}); exactly one is`]);
  });

  it('lists the default telling first', () => {
    const records = familyRecords();
    records.tellings!.reverse();
    expect([...assembleContent(records, []).tellings.keys()]).toEqual([FIRST_TELLING, SECOND_TELLING]);
  });
});

describe('attestation and corpus', () => {
  const base = () => structuredClone(entityOf(familyRecords(), p('heir'))) as Record<string, unknown>;

  it('a claim may name the telling it reports, which must be registered', () => {
    expect(errorsAfter((r) => void (entityOf(r, p('heir')).claims[0].telling = 'no-such-telling'))).toEqual([`${fileOf('heir')}: claims[0]: unknown telling no-such-telling; tellings are registered in content/tellings.yaml`]);
  });

  it('an entity in a corpus must say where it is attested', () => {
    const e = base();
    delete e.attested;
    expect(issues(EntitySchema.safeParse(e))).toEqual([`${p('heir')} belongs to the e2e-fixture-epic, ramayana corpus, so it must say where it is attested: attested [{ telling, source, locator }]`]);
    expect(issues(EntitySchema.safeParse({ ...base(), corpus: ['e2e-fixture-epic', 'e2e-fixture-epic'] }))).toEqual(['corpus e2e-fixture-epic is listed twice']);
  });

  it('an attestation names a registered telling and an existing source, once', () => {
    expect(errorsAfter((r) => void (entityOf(r, p('heir')).attested![0].telling = 'no-such-telling'))).toEqual([`${fileOf('heir')}: attested[0]: unknown telling no-such-telling; tellings are registered in content/tellings.yaml`]);
    expect(errorsAfter((r) => void (entityOf(r, p('heir')).attested![0].source = 'src.nobody-1900-nothing'))).toEqual([`${fileOf('heir')}: attested[0]: unknown source src.nobody-1900-nothing`]);
    expect(errorsAfter((r) => void entityOf(r, p('heir')).attested!.push({ ...entityOf(r, p('heir')).attested![0] }))).toEqual([`${fileOf('heir')}: attested[1]: ${FIRST_TELLING} at ${FIRST_SOURCE}, 1.1.1 is listed twice`]);
  });

  it('a record without the new fields parses to exactly what it did before', () => {
    const e = base();
    for (const key of ['bonds', 'attested', 'corpus']) delete e[key];
    (e.claims as Record<string, unknown>[]).forEach((c) => delete c.telling);
    expect(Object.keys(EntitySchema.parse(e)).sort()).toEqual(['aliases', 'claims', 'datings', 'id', 'kind', 'names', 'relations', 'review', 'summary', 'tags', 'type']);
  });
});

describe('bond schema', () => {
  const bond = { bond: 'child-of', target: p('elder-king'), role: 'father', parentage: 'birth', telling: FIRST_TELLING, sources: [{ id: FIRST_SOURCE, locator: '1.4.1' }] };

  it('a child-of bond says which parent and how; no other bond does', () => {
    expect(BondSchema.safeParse(bond).success).toBe(true);
    expect(issues(BondSchema.safeParse({ ...bond, role: undefined, parentage: undefined }))).toEqual([
      'a child-of bond says which parent the target is: role father or mother',
      'a child-of bond says how it holds: parentage birth, adoptive, foster, divine, boon, emanation, legal, begetter, ritual, unstated',
    ]);
    expect(issues(BondSchema.safeParse({ ...bond, bond: 'spouse-of' }))).toEqual(['role belongs to child-of bonds, not spouse-of', 'parentage belongs to child-of bonds, not spouse-of']);
  });

  it('carries no grade, and cites at least one source with a locator', () => {
    expect(BondSchema.safeParse({ ...bond, grade: 'D' }).success).toBe(false);
    expect(issues(BondSchema.safeParse({ ...bond, sources: [] }))).toEqual(['every bond cites where its telling says so: at least one source with a locator']);
    expect(BondSchema.safeParse({ ...bond, sources: [FIRST_SOURCE] }).success).toBe(false);
    expect(BondSchema.safeParse({ ...bond, sources: [{ id: FIRST_SOURCE }] }).success).toBe(false);
  });

  it('has no inverse kinds to author: parent-of is not a bond', () => {
    expect(BondSchema.safeParse({ ...bond, bond: 'parent-of' }).success).toBe(false);
    expect(BOND_KINDS).toEqual(['child-of', 'spouse-of', 'kin-of', 'incarnation-of', 'ally-of', 'devotee-of', 'minister-of', 'servant-of', 'slain-by', 'cursed-by', 'reborn-as', 'pupil-of', 'charioteer-of', 'sworn-friend-of', 'boon-from', 'purohita-of', 'friend-of']);
  });

  it('a kin-of bond says what the target is to this entity; no other bond does', () => {
    const kin = { bond: 'kin-of', target: p('rival-lord'), relation: 'maternal-uncle', telling: FIRST_TELLING, sources: [{ id: FIRST_SOURCE, locator: '2.2.3' }] };
    expect(BondSchema.safeParse(kin).success).toBe(true);
    expect(issues(BondSchema.safeParse({ ...kin, relation: undefined }))).toEqual([
      'a kin-of bond says what the target is to this entity: relation maternal-uncle, paternal-uncle, maternal-aunt, paternal-aunt, grandparent, grandchild, nephew-niece, cousin, parent-in-law, child-in-law, sibling-in-law, sibling, twin',
    ]);
    expect(BondSchema.safeParse({ ...kin, relation: 'uncle' }).success).toBe(false);
    expect(issues(BondSchema.safeParse({ ...bond, relation: 'sibling' }))).toEqual(['relation belongs to kin-of bonds, not child-of']);
  });

  it('bonds belong on persons', () => {
    const house = structuredClone(entityOf(familyRecords(), HOUSE)) as Record<string, unknown>;
    expect(issues(EntitySchema.safeParse({ ...house, bonds: [bond] }))).toEqual([`bonds join persons, and ${HOUSE} is a polity; use relations for structural links`]);
  });
});

describe('bond rules across records', () => {
  const tellings = new Set(['t1', 't2']);
  const cite = [{ id: 'src.x', locator: '1' }];
  const child = (target: string, role: 'father' | 'mother' = 'father', telling = 't1', parentage: AuthoredBond['parentage'] = 'birth', locator = '1'): AuthoredBond => ({ bond: 'child-of', target, role, parentage, telling, sources: [{ id: 'src.x', locator }] });
  const kin = (target: string, relation: NonNullable<AuthoredBond['relation']>, locator = '9'): AuthoredBond => ({ bond: 'kin-of', target, relation, telling: 't1', sources: [{ id: 'src.x', locator }] });
  const tie = (bond: AuthoredBond['bond'], target: string, telling = 't1'): AuthoredBond => ({ bond, target, telling, sources: cite });
  const person = (id: string, bonds: AuthoredBond[] = [], relations: { kind: string; target: string }[] = []) => ({ id: `person.${id}`, type: 'person', bonds, relations });
  const check = (...entities: ReturnType<typeof person>[]) => checkBonds(entities, tellings).map((x) => `${x.warning ? 'warning: ' : ''}${x.id}: ${x.message}`);

  it('accepts the fixture family', () => {
    expect(familyGraph().errors).toEqual([]);
  });

  it('target exists', () => {
    expect(check(person('a', [child('person.nobody')]))).toEqual(['person.a: bond child-of -> person.nobody (t1): unknown entity person.nobody']);
  });

  it('target is a person', () => {
    expect(check(person('a', [tie('devotee-of', 'site.b')]), { id: 'site.b', type: 'site', bonds: [], relations: [] })).toEqual([
      'person.a: bond devotee-of -> site.b (t1): site.b is a site; a bond joins two persons (a deity is a person tagged deity)',
    ]);
  });

  it('target is not the entity itself', () => {
    expect(check(person('a', [tie('ally-of', 'person.a')]))).toEqual(['person.a: bond ally-of -> person.a (t1) points at the entity itself']);
  });

  it('telling is in the registry', () => {
    expect(check(person('a', [tie('ally-of', 'person.b', 'kamban')]), person('b'))).toEqual(['person.a: bond ally-of -> person.b (kamban): unknown telling kamban; tellings are registered in content/tellings.yaml']);
  });

  it('sources exist', () => {
    expect(errorsAfter((r) => void (entityOf(r, p('heir')).bonds![1].sources = [{ id: 'src.nobody-1900-nothing', locator: '1.1.1' }]))).toEqual([`${fileOf('heir')}: bonds[1]: unknown source src.nobody-1900-nothing`]);
  });

  it('no duplicate of the same bond, target and telling; another telling may repeat it', () => {
    expect(check(person('a', [tie('ally-of', 'person.b'), tie('ally-of', 'person.b')]), person('b'))).toEqual(['person.a: bond ally-of -> person.b (t1) is listed twice; one bond per target, kind, role or relation, and telling (give one bond several sources instead)']);
    expect(check(person('a', [kin('person.b', 'cousin'), kin('person.b', 'cousin', '12')]), person('b'))).toEqual(['person.a: bond kin-of -> person.b (t1, cousin) is listed twice; one bond per target, kind, role or relation, and telling (give one bond several sources instead)']);
    expect(check(person('a', [tie('ally-of', 'person.b'), tie('ally-of', 'person.b', 't2')]), person('b'))).toEqual([]);
  });

  it('a symmetric bond is authored once, on one record, for every telling', () => {
    const message = (kind: string) => `person.b: bond ${kind} -> person.a is also authored on person.a; ${kind} reads the same both ways, so author it once, on one record, for every telling`;
    expect(check(person('a', [tie('spouse-of', 'person.b')]), person('b', [tie('spouse-of', 'person.a')]))).toEqual([message('spouse-of')]);
    expect(check(person('a', [tie('ally-of', 'person.b')]), person('b', [tie('ally-of', 'person.a', 't2')]))).toEqual([message('ally-of')]);
  });

  it('a directed bond is not authored in reverse, except the two that can be mutual', () => {
    expect(check(person('a', [tie('devotee-of', 'person.b')]), person('b', [tie('devotee-of', 'person.a')]))).toEqual([
      'person.b: bond devotee-of -> person.a is authored in reverse on person.a (devotee-of -> person.b); the two cannot both hold, and the inverse is derived, never authored',
    ]);
    expect(check(person('a', [tie('slain-by', 'person.b')]), person('b', [tie('slain-by', 'person.a')]))).toEqual([]);
    expect(check(person('a', [tie('cursed-by', 'person.b')]), person('b', [tie('cursed-by', 'person.a')]))).toEqual([]);
  });

  it('birth descent does not loop within a telling', () => {
    const problems = check(person('a', [child('person.b')]), person('b', [child('person.c')]), person('c', [child('person.a')]));
    expect(problems).toEqual(['person.a: birth descent loops in telling t1: person.a child-of person.b child-of person.c child-of person.a; nobody is their own ancestor']);
  });

  it('birth descent does not loop when the tellings are laid together', () => {
    const problems = check(person('a', [child('person.b', 'father', 't1')]), person('b', [child('person.c', 'father', 't2')]), person('c', [child('person.a', 'father', 't1')]));
    expect(problems).toEqual(['person.a: birth descent loops when the tellings are laid together: person.a child-of person.b child-of person.c child-of person.a; check which telling has the generations reversed']);
  });

  it('a two-person loop is reported once as reverse authoring and once as a loop; adoption alone does not loop', () => {
    expect(check(person('a', [child('person.b')]), person('b', [child('person.a')]))).toEqual([
      'person.b: bond child-of -> person.a is authored in reverse on person.a (child-of -> person.b); the two cannot both hold, and the inverse is derived, never authored',
      'person.a: birth descent loops in telling t1: person.a child-of person.b child-of person.a; nobody is their own ancestor',
    ]);
    expect(check(person('a', [child('person.b')]), person('b', [child('person.c')]), person('c', [child('person.a', 'father', 't1', 'adoptive')]))).toEqual([]);
  });

  it('at most one birth father and one birth mother per telling; other parentages and other tellings stand beside them', () => {
    expect(check(person('a', [child('person.b'), child('person.c')]), person('b'), person('c'))).toEqual([
      'person.a: telling t1 gives person.a two birth fathers, person.b and person.c, at the same place (src.x 1); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage',
    ]);
    expect(check(person('a', [child('person.b', 'mother'), child('person.c', 'mother')]), person('b'), person('c'))).toEqual([
      'person.a: telling t1 gives person.a two birth mothers, person.b and person.c, at the same place (src.x 1); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage',
    ]);
    expect(check(person('a', [child('person.b'), child('person.c', 'father', 't1', 'divine'), child('person.d', 'father', 't1', 'adoptive'), child('person.c', 'father', 't2')]), person('b'), person('c'), person('d'))).toEqual([]);
  });

  it('a text that contradicts itself is recorded: two birth fathers at different places are a warning, not an error', () => {
    expect(check(person('a', [child('person.b', 'father', 't1', 'birth', '4.9.4'), child('person.c', 'father', 't1', 'birth', '4.10.17')]), person('b'), person('c'))).toEqual([
      'warning: person.a: telling t1 gives person.a two birth fathers, person.b (4.9.4) and person.c (4.10.17); kept as a contradiction within the text, each at its own place',
    ]);
  });

  it('two contradictory bonds to one person in one telling both stand, each with its own locator', () => {
    // One verse makes him the elder brother, a later one the son.
    expect(check(person('a', [kin('person.b', 'sibling', '4.9.4'), child('person.b', 'father', 't1', 'birth', '4.10.17')]), person('b'))).toEqual([]);
    expect(check(person('a', [kin('person.b', 'sibling', '4.9.4'), kin('person.b', 'cousin', '5.1.1')]), person('b'))).toEqual([]);
  });

  it('kin-of is authored on one side only', () => {
    expect(check(person('a', [kin('person.b', 'maternal-uncle')]), person('b', [kin('person.a', 'nephew-niece')]))).toEqual([
      'person.b: bond kin-of -> person.a is authored in reverse on person.a (kin-of -> person.b); the two cannot both hold, and the inverse is derived, never authored',
    ]);
  });

  it('warns when kin-of repeats what the parent and spouse bonds already give, and is silent when they cannot give it', () => {
    const warning = (relation: string, to = 'person.b') => `warning: person.a: bond kin-of -> ${to} (t1, ${relation}) repeats what the parent and spouse bonds of telling t1 already give; kin-of is for kinship those bonds cannot produce`;
    const father = person('f');
    const mother = person('m', [child('person.g')]);
    const grandfather = person('g');
    // a and b share both birth parents; u is the mother's brother; n is b's child.
    const a = (bonds: AuthoredBond[]) => person('a', [child('person.f'), child('person.m', 'mother'), ...bonds]);
    const b = person('b', [child('person.f'), child('person.m', 'mother')]);
    const u = person('u', [child('person.g')]);
    const n = person('n', [child('person.b')]);
    const rest = [b, father, mother, grandfather, u, n];
    expect(check(a([kin('person.b', 'sibling')]), ...rest)).toEqual([warning('sibling')]);
    expect(check(a([kin('person.g', 'grandparent')]), ...rest)).toEqual([warning('grandparent', 'person.g')]);
    expect(check(a([kin('person.u', 'maternal-uncle')]), ...rest)).toEqual([warning('maternal-uncle', 'person.u')]);
    expect(check(a([kin('person.n', 'nephew-niece')]), ...rest)).toEqual([warning('nephew-niece', 'person.n')]);
    // The mother's brother is not a paternal uncle: the statement differs from what the bonds give, so it stands unremarked.
    expect(check(a([kin('person.u', 'paternal-uncle')]), ...rest)).toEqual([]);
    // No recorded mother links them, which is what kin-of is for.
    expect(check(person('a', [kin('person.u', 'maternal-uncle')]), u, grandfather)).toEqual([]);
    expect(check(person('a', [kin('person.b', 'sibling')]), person('b'))).toEqual([]);
  });

  it('derives the kin-of relations between two people from the bonds of one telling', () => {
    const spouse: AuthoredBond = { bond: 'spouse-of', target: 'person.w', telling: 't1', sources: cite };
    const kinship = deriveKinship([
      person('a', [child('person.f'), spouse]),
      person('f', [child('person.g')]),
      person('g'),
      person('fb', [child('person.g')]),
      person('c', [child('person.fb')]),
      person('w', [child('person.wf')]),
      person('wb', [child('person.wf')]),
      person('wf'),
      person('k', [child('person.a')]),
      person('kk', [child('person.k')]),
    ]);
    const rel = (other: string, self = 'a') => [...derivedRelations(kinship, `person.${self}`, `person.${other}`, 't1')];
    expect(rel('g')).toEqual(['grandparent']);
    expect(rel('fb')).toEqual(['paternal-uncle', 'paternal-aunt']);
    expect(rel('c')).toEqual(['cousin']);
    expect(rel('wf')).toEqual(['parent-in-law']);
    expect(rel('a', 'wf')).toEqual(['child-in-law']);
    expect(rel('wb')).toEqual(['sibling-in-law']);
    expect(rel('a', 'wb')).toEqual(['sibling-in-law']);
    expect(rel('kk')).toEqual(['grandchild']);
    expect(rel('a', 'fb')).toEqual(['nephew-niece']);
    expect([...derivedRelations(kinship, 'person.a', 'person.g', 't2')]).toEqual([]);
  });

  it('a bonded pair carries no related-to relation, in either direction', () => {
    const message = (from: string, to: string) => `person.${from}: relation related-to -> person.${to} repeats the spouse-of bond between person.${from} and person.${to}; remove the relation, the bond says more`;
    expect(check(person('a', [tie('spouse-of', 'person.b')], [{ kind: 'related-to', target: 'person.b' }]), person('b'))).toEqual([message('a', 'b')]);
    expect(check(person('a', [tie('spouse-of', 'person.b')]), person('b', [], [{ kind: 'related-to', target: 'person.a' }]))).toEqual([message('b', 'a')]);
    expect(check(person('a', [tie('spouse-of', 'person.b')], [{ kind: 'contemporary-of', target: 'person.b' }]), person('b'))).toEqual([]);
  });

  it('finds every loop of a graph once, starting at its smallest id', () => {
    expect(cycles(new Map([['c', ['a']], ['a', ['b']], ['b', ['c', 'd']], ['d', []], ['x', ['y']], ['y', ['x']]]))).toEqual([['a', 'b', 'c', 'a'], ['x', 'y', 'x']]);
    const chain = new Map(Array.from({ length: 20_000 }, (_, i) => [`n${i}`, [`n${i + 1}`]]));
    expect(cycles(chain)).toEqual([]);
  });
});

describe('derived kinship', () => {
  const g = familyGraph();
  const kin = kinshipOf(g);
  const links = (id: string, group: 'parents' | 'children' | 'spouses' | 'siblings' | 'coSpouses' | 'inLaws') => kin.get(p(id))![group].map((l) => `${l.term} ${l.id.replace('person.e2e-fixture-', '')} ${l.telling === FIRST_TELLING ? 'T1' : 'T2'}${l.parentage ? ` ${l.parentage}` : ''}${l.via ? ` via ${l.via.map((v) => v.replace('person.e2e-fixture-', '')).join('+')}` : ''}`);

  it('parents: birth father and mother, and a divine father beside them, each from its authored bond', () => {
    expect(links('heir', 'parents')).toEqual(['father elder-king T1 birth', 'father sky-deity T1 divine', 'mother first-queen T1 birth']);
    const divine = kin.get(p('heir'))!.parents[1];
    expect(divine.sources).toEqual([{ id: FIRST_SOURCE, locator: '1.4.3-5' }]);
    expect(divine.note).toMatch(/share in the birth/);
    expect(divine.authored).toEqual({ on: p('heir'), index: 2 });
  });

  it('children are the inverse of child-of, never authored', () => {
    expect(links('elder-king', 'children')).toEqual(['child heir T1 birth', 'child twin-prince T1 birth', 'child younger-prince T1 birth']);
    expect(links('sky-deity', 'children')).toEqual(['child heir T1 divine']);
    expect(g.entities.get(p('elder-king'))!.bonds).toBeUndefined();
  });

  it('full siblings share both birth parents, half-siblings one', () => {
    expect(links('heir', 'siblings')).toEqual(['full-sibling twin-prince T1 via elder-king+first-queen', 'half-sibling younger-prince T1 via elder-king']);
    expect(links('younger-prince', 'siblings')).toEqual(['half-sibling heir T1 via elder-king', 'half-sibling twin-prince T1 via elder-king']);
  });

  it('one shared birth parent and a telling silent on the other makes siblings, not half-siblings', () => {
    const birth = (target: string, role: 'father' | 'mother'): AuthoredBond => ({ bond: 'child-of', target, role, parentage: 'birth', telling: 't', sources: [] });
    const terms = (kinship: Map<string, { siblings: { id: string; term: string }[] }>, id: string) => kinship.get(id)!.siblings.map((l) => `${l.term} ${l.id}`);
    const fatherOnly = deriveKinship([{ id: 'person.a', bonds: [birth('person.f', 'father')] }, { id: 'person.b', bonds: [birth('person.f', 'father')] }]);
    expect(terms(fatherOnly, 'person.a')).toEqual(['sibling person.b']);
    const oneMother = deriveKinship([{ id: 'person.a', bonds: [birth('person.f', 'father'), birth('person.m', 'mother')] }, { id: 'person.b', bonds: [birth('person.f', 'father')] }]);
    expect(terms(oneMother, 'person.a')).toEqual(['sibling person.b']);
    expect(terms(oneMother, 'person.b')).toEqual(['sibling person.a']);
    const twoMothers = deriveKinship([{ id: 'person.a', bonds: [birth('person.f', 'father'), birth('person.m', 'mother')] }, { id: 'person.b', bonds: [birth('person.f', 'father'), birth('person.n', 'mother')] }]);
    expect(terms(twoMothers, 'person.a')).toEqual(['half-sibling person.b']);
  });

  it('a shared divine parent makes no siblings; a shared adoptive parent makes siblings by adoption', () => {
    expect(kin.get(p('sky-deity'))!.siblings).toEqual([]);
    expect(links('found-princess', 'siblings')).toEqual(['adoptive-sibling born-princess T1 via neighbour-king']);
    expect(links('born-princess', 'siblings')).toEqual(['adoptive-sibling found-princess T1 via neighbour-king']);
  });

  it('a variant telling keeps its own edge beside the default telling, and neither replaces the other', () => {
    expect(links('found-princess', 'parents')).toEqual(['father neighbour-king T1 adoptive', 'father rival-lord T2 birth']);
    expect(familyInTelling(kin.get(p('found-princess'))!, SECOND_TELLING).parents.map((l) => l.id)).toEqual([p('rival-lord')]);
    expect(familyInTelling(kin.get(p('found-princess'))!, SECOND_TELLING).spouses).toEqual([]);
  });

  it('spouses read the same from both sides, and co-wives are the other wives of a shared husband', () => {
    expect(links('heir', 'spouses')).toEqual(['spouse found-princess T1']);
    expect(links('found-princess', 'spouses')).toEqual(['spouse heir T1']);
    expect(links('first-queen', 'coSpouses')).toEqual(['co-wife second-queen T1 via elder-king']);
    expect(links('second-queen', 'coSpouses')).toEqual(['co-wife first-queen T1 via elder-king']);
    expect(kin.get(p('elder-king'))!.coSpouses).toEqual([]);
  });

  it('co-spouses of a shared wife are co-husbands, and of a spouse who is no recorded parent, co-spouses', () => {
    const spouse = (target: string): AuthoredBond => ({ bond: 'spouse-of', target, telling: 't', sources: [] });
    const mother: AuthoredBond = { bond: 'child-of', target: 'person.w', role: 'mother', parentage: 'birth', telling: 't', sources: [] };
    const wives = deriveKinship([{ id: 'person.h1', bonds: [spouse('person.w')] }, { id: 'person.h2', bonds: [spouse('person.w')] }, { id: 'person.c', bonds: [mother] }]);
    expect(wives.get('person.h1')!.coSpouses.map((l) => l.term)).toEqual(['co-husband']);
    const unknown = deriveKinship([{ id: 'person.h1', bonds: [spouse('person.w')] }, { id: 'person.h2', bonds: [spouse('person.w')] }]);
    expect(unknown.get('person.h1')!.coSpouses.map((l) => l.term)).toEqual(['co-spouse']);
  });

  it('in-laws: the household parents of a spouse, in the same telling only', () => {
    expect(links('heir', 'inLaws')).toEqual(['parent-in-law neighbour-king T1 via found-princess']);
    expect(links('found-princess', 'inLaws')).toEqual(['parent-in-law elder-king T1 via heir', 'parent-in-law first-queen T1 via heir']);
    expect(links('neighbour-king', 'inLaws')).toEqual(['child-in-law heir T1 via found-princess']);
    expect(kin.get(p('rival-lord'))!.inLaws).toEqual([]);
    expect(kin.get(p('sky-deity'))!.inLaws).toEqual([]);
  });

  it('other bonds are shown from both ends', () => {
    expect(kin.get(p('rival-lord'))!.ties).toEqual([
      { id: p('born-princess'), bond: 'kin-of', relation: 'maternal-uncle', direction: 'inbound', telling: FIRST_TELLING, sources: [{ id: FIRST_SOURCE, locator: '2.2.3' }], authored: { on: p('born-princess'), index: 1 } },
      { id: p('heir'), bond: 'slain-by', direction: 'outbound', telling: FIRST_TELLING, sources: [{ id: FIRST_SOURCE, locator: 'App.I.3' }], authored: { on: p('rival-lord'), index: 0 } },
    ]);
    // Stated kinship that no parent link produces: the princess's mother is unnamed, and her uncle is still recorded.
    expect(kin.get(p('born-princess'))!.ties).toEqual([expect.objectContaining({ id: p('rival-lord'), bond: 'kin-of', relation: 'maternal-uncle', direction: 'outbound' })]);
    expect(familyGraph().warnings).toEqual([]);
    expect(kin.get(p('heir'))!.ties.map((t) => `${t.direction} ${t.bond} ${t.id}`)).toEqual([`inbound slain-by ${p('rival-lord')}`]);
  });

  it('an entity without bonds has no family, and lineages create none', () => {
    expect(kin.has(HOUSE)).toBe(false);
    expect([...kin.keys()].every((id) => id.startsWith('person.e2e-fixture-'))).toBe(true);
    expect(kin.get(p('younger-prince'))!.children).toEqual([]);
  });

  it('walks out from a focus by depth, the focus first', () => {
    expect(familyAround(kin, p('heir')).map((x) => x.id)).toEqual([p('heir')]);
    const two = familyAround(kin, p('heir'), { depth: 2 });
    expect(two.map((x) => `${x.distance} ${x.id.replace('person.e2e-fixture-', '')}`)).toEqual(['0 heir', '1 elder-king', '1 first-queen', '1 found-princess', '1 sky-deity']);
    expect(familyAround(kin, p('heir'), { depth: 3 }).map((x) => x.id)).toContain(p('neighbour-king'));
    expect(familyAround(kin, p('heir'), { depth: 3, telling: SECOND_TELLING })).toEqual([]);
    expect(familyAround(kin, HOUSE)).toEqual([]);
  });

  it('has a label in English and Hindi for every bond, parentage, kin term, telling family and lineage link', () => {
    for (const labels of [en, hi]) {
      expect(Object.keys(labels.bond)).toEqual([...BOND_KINDS]);
      expect(Object.keys(labels.bondInbound)).toEqual([...BOND_KINDS]);
      expect(Object.keys(labels.parentage)).toEqual([...PARENTAGES]);
      expect(Object.keys(labels.kin)).toEqual([...KIN_TERMS]);
      expect(Object.keys(labels.kinRelation)).toEqual([...KIN_RELATIONS]);
      expect(Object.keys(labels.kinRelationInbound)).toEqual([...KIN_RELATIONS]);
      expect(Object.keys(labels.tellingFamily)).toEqual([...TELLING_FAMILIES]);
      expect(Object.keys(labels.lineageLink)).toEqual([...LINEAGE_LINKS]);
      expect(labels.asToldIn).toContain('{telling}');
      expect(labels.asToldIn).toContain('{locator}');
    }
    expect(en.bondInbound['child-of']).toBe('parent of');
    expect(en.bondInbound['slain-by']).toBe('slew');
    expect([en.kinRelation['maternal-uncle'], en.kinRelationInbound['maternal-uncle'], hi.kinRelation['maternal-uncle']]).toEqual(['maternal uncle', "sister's child", 'मामा']);
  });
});

describe('lineages', () => {
  /** The first recitation as authored: the loader's slug and file are not part of the file. */
  const lineage = () => omit(structuredClone(familyRecords().lineages![0]), 'slug', 'file');
  const first = 'e2e/fixtures/content/lineages/e2e-fixture-first-recitation.yaml';

  it('source and locator are required', () => {
    const l = lineage();
    expect(LineageSchema.safeParse(l).success).toBe(true);
    expect(issues(LineageSchema.safeParse({ ...l, source: { id: FIRST_SOURCE } }))).toEqual(['Invalid input: expected string, received undefined']);
    expect(LineageSchema.safeParse({ ...l, source: undefined }).success).toBe(false);
    expect(errorsAfter((r) => void (r.lineages![0].source.id = 'src.nobody-1900-nothing'))).toEqual([`${first}: source: unknown source src.nobody-1900-nothing`]);
  });

  it('a figure appears once: no repeated node key, no repeated entity', () => {
    const l = lineage();
    const { members } = l;
    expect(issues(LineageSchema.safeParse({ ...l, members: [...members, { node: 'e2e-fixture-founder', name: { en: 'Again' }, link: 'descendant' }] }))).toEqual(['node e2e-fixture-founder appears twice; a lineage names each figure once']);
    expect(issues(LineageSchema.safeParse({ ...l, members: [...members, { entity: p('elder-king'), link: 'descendant' }] }))).toEqual([`entity ${p('elder-king')} appears twice; a lineage names each figure once`]);
  });

  it('every member after the first says how it follows, and the first follows nobody', () => {
    const l = lineage();
    const { members } = l;
    expect(issues(LineageSchema.safeParse({ ...l, members: [{ ...members[0], link: 'son' }, ...members.slice(1)] }))).toEqual(['the first member follows nobody, so it has no link']);
    expect(issues(LineageSchema.safeParse({ ...l, members: [members[0], { node: 'e2e-fixture-second-ancestor', name: { en: 'X' } }] }))).toEqual(['member e2e-fixture-second-ancestor must say how it follows the member before it: link son, successor, descendant, child']);
    expect(issues(LineageSchema.safeParse({ ...l, members: [members[0]] }))).toEqual(['a lineage has at least two members']);
  });

  it('a node key may not be the slug of an entity: the entity is named instead', () => {
    expect(errorsAfter((r) => void (r.lineages![0].members[1] = { node: 'e2e-fixture-twin-prince', name: { en: 'Twin' }, link: 'son' }))).toEqual([
      `${first}: members[1]: node e2e-fixture-twin-prince has the slug of ${p('twin-prince')}; name the entity instead (entity: ${p('twin-prince')}), so one figure is never both a page and a name-only node`,
    ]);
  });

  it('a son link between two entities must be a child-of bond in the same telling', () => {
    // The heir is the elder king's son in the first telling only; the second recitation is of the second telling.
    expect(errorsAfter((r) => void (r.lineages![1].members[4] = { entity: p('heir'), link: 'son' }))).toEqual([
      `e2e/fixtures/content/lineages/e2e-fixture-second-recitation.yaml: members[4]: ${p('heir')} follows ${p('elder-king')} as its son, but ${p('heir')} has no child-of bond to ${p('elder-king')} in telling ${SECOND_TELLING}; a lineage never creates a bond, so author the bond on the entity, or use link successor or descendant`,
    ]);
    // The found princess has a father in the second telling, and it is somebody else.
    expect(errorsAfter((r) => void (r.lineages![1].members[4] = { entity: p('found-princess'), link: 'son' }))).toEqual([
      `e2e/fixtures/content/lineages/e2e-fixture-second-recitation.yaml: members[4]: ${p('found-princess')} follows ${p('elder-king')} as its son, but ${p('found-princess')} has no child-of bond to ${p('elder-king')} in telling ${SECOND_TELLING} (its birth father there is ${p('rival-lord')}); a lineage never creates a bond, so author the bond on the entity, or use link successor or descendant`,
    ]);
    expect(errorsAfter((r) => void (r.lineages![1].members[4] = { entity: p('heir'), link: 'successor' }))).toEqual([]);
  });

  it('house, telling and entity members exist, and members are persons', () => {
    const check = (change: (l: LineageLike & { members: unknown[] }) => void) => {
      const g = familyGraph();
      const l = structuredClone(g.lineages[0]);
      change(l as never);
      return checkLineages([l], g.entities, new Set(g.tellings.keys())).map((x) => x.message);
    };
    expect(check((l) => void (l.house = 'polity.e2e-fixture-no-house'))).toEqual(['house: unknown entity polity.e2e-fixture-no-house']);
    expect(check((l) => void (l.telling = 'no-such-telling'))).toEqual(['unknown telling no-such-telling; tellings are registered in content/tellings.yaml', expect.stringContaining('has no child-of bond')]);
    expect(check((l) => void (l.members[3] = { entity: 'person.e2e-fixture-nobody', link: 'descendant' }))).toEqual(['members[3]: unknown entity person.e2e-fixture-nobody']);
    expect(check((l) => void (l.members[4] = { entity: HOUSE, link: 'descendant' }))).toEqual([`members[4]: ${HOUSE} is a polity; the members of a lineage are persons`]);
  });

  it('never creates a bond: the second recitation ends with a successor who has no bond to it', () => {
    const g = familyGraph();
    expect(g.lineages.map((l) => l.id)).toEqual(['lineage.e2e-fixture-first-recitation', 'lineage.e2e-fixture-second-recitation']);
    expect(kinshipOf(g).get(p('younger-prince'))!.parents.map((l) => l.telling)).toEqual([FIRST_TELLING, FIRST_TELLING]);
  });

  it('aligns two recitations of one house by node key and entity id, with gaps where one omits a figure', () => {
    const g = familyGraph();
    const houses = lineagesByHouse(g.lineages, [...g.tellings.keys()]);
    expect([...houses.keys()]).toEqual([HOUSE]);
    const a = alignLineages(HOUSE, houses.get(HOUSE)!);
    expect(a.lineages).toEqual(['lineage.e2e-fixture-first-recitation', 'lineage.e2e-fixture-second-recitation']);
    expect(a.rows.map((r) => `${r.key.replace(/^(person\.)?e2e-fixture-/, '')}: ${r.cells.map((c) => (c ? c.position : '-')).join(' ')}`)).toEqual([
      'founder: 1 1',
      'second-ancestor: 2 -',
      'third-ancestor: 3 2',
      'added-ancestor: - 3',
      'elder-king: 4 4',
      'heir: 5 -',
      'younger-prince: - 5',
    ]);
    // A node keeps the name each recitation gives it; an entity's name is its own.
    expect(a.rows[2].cells.map((c) => c?.name?.en)).toEqual(['Fixture Third Ancestor', 'Fixture Third Forebear']);
    expect(a.rows[2].cells.map((c) => c?.link)).toEqual(['son', 'successor']);
    expect(a.rows[4]).toMatchObject({ key: p('elder-king'), entity: true, cells: [{ position: 4, link: 'descendant' }, { position: 4, link: 'descendant' }] });
    expect(a.rows[4].cells[0]).not.toHaveProperty('name');
  });

  it('marks a figure a later recitation places out of order, and keeps one row per figure', () => {
    const l = (id: string, keys: string[]): LineageLike => ({ id, house: 'h', telling: 't', members: keys.map((node, i) => ({ node, name: { en: node }, ...(i ? { link: 'son' as const } : {}) })) });
    const a = alignLineages('h', [l('one', ['a', 'b', 'c']), l('two', ['a', 'x', 'c', 'b']), l('three', ['x', 'y'])]);
    expect(a.rows.map((r) => r.key)).toEqual(['a', 'b', 'x', 'c', 'y']);
    expect(a.rows.map((r) => r.cells.map((c) => (c ? `${c.position}${c.displaced ? '!' : ''}` : '-')).join(' '))).toEqual(['1 1 -', '2 4! -', '- 2 1', '3 3 -', '- - 2']);
    expect(alignLineages('h', [])).toEqual({ house: 'h', lineages: [], rows: [] });
  });

  it('puts the default telling first among the recitations of a house', () => {
    const l = (id: string, telling: string): LineageLike => ({ id, house: 'h', telling, members: [] });
    expect(lineagesByHouse([l('lineage.a', 'later'), l('lineage.z', 'default'), l('lineage.b', 'unregistered')], ['default', 'later']).get('h')!.map((x) => x.id)).toEqual(['lineage.z', 'lineage.a', 'lineage.b']);
  });
});

describe('wheel clusters', () => {
  const g = familyGraph();
  const row = { id: 'ramayana', label: 'The Ramayana', summary: 'The story of Rama as the tellings give it.', hub: '/ramayana', corpus: 'ramayana', kind: 'event' };

  it('checks the shape of a row', () => {
    expect(ClusterSchema.safeParse(row).success).toBe(true);
    expect(issues(ClusterSchema.safeParse({ ...row, hub: 'ramayana' }))).toEqual(['a hub is a site path, such as /ramayana']);
    expect(issues(ClusterSchema.safeParse({ ...row, hub: '/kaalchakra?id=x' }))).toEqual(['a hub is a site path, such as /ramayana']);
    expect(ClusterSchema.safeParse({ ...row, kind: 'epic' }).success).toBe(false);
  });

  it('rejects a duplicate id and a second cluster for one corpus, and warns of a cluster that gathers nothing', () => {
    const file = 'e2e/fixtures/content/clusters.yaml';
    expect(errorsAfter((r) => void r.clusters!.push({ file, data: { ...r.clusters![0].data } }))).toEqual([`${file}: duplicate cluster id e2e-fixture-epic`]);
    expect(errorsAfter((r) => void r.clusters!.push({ file, data: { ...r.clusters![0].data, id: 'e2e-fixture-other' } }))).toEqual([`${file}: cluster e2e-fixture-other gathers the e2e-fixture-epic corpus, which cluster e2e-fixture-epic already gathers; one corpus has one cluster`]);
    const empty = checkClusters([{ ...row, id: 'mahabharata', corpus: 'mahabharata', kind: 'event' }], g.entities.values());
    expect(empty).toEqual({ errors: [], warnings: ['cluster mahabharata gathers no entity: none has corpus mahabharata and only traditional datings, ahead of any other clustered corpus'] });
  });

  it('an entity in two clustered corpora is gathered by the cluster of the corpus it lists first', () => {
    const ramayana = { ...row, kind: 'event' as const };
    const other = { ...ramayana, id: 'other', corpus: 'other' };
    const datings = [{ method: 'traditional-puranic' as const }];
    const both = (corpus: string[]) => [{ id: 'person.x', corpus, datings }];
    expect(clusterMembership(both(['ramayana', 'other']), [other, ramayana]).get('person.x')!.id).toBe('ramayana');
    expect(clusterMembership(both(['other', 'ramayana']), [ramayana, other]).get('person.x')!.id).toBe('other');
    expect(checkClusters([ramayana, other], both(['other', 'ramayana'])).warnings).toEqual(['cluster ramayana gathers no entity: none has corpus ramayana and only traditional datings, ahead of any other clustered corpus']);
  });

  it('gathers the corpus members that carry only traditional datings into one synthetic item', () => {
    const index = buildKaalchakraIndex(g);
    const group = index.find((i) => i.members)!;
    expect(group).toMatchObject({ id: clusterItemId({ id: 'e2e-fixture-epic' }), kind: 'person', name: 'Test fixture: a fictional epic', href: '/ramayana' });
    expect(group.id).toBe('cluster.e2e-fixture-epic');
    expect(group.members).toHaveLength(11);
    expect(group.type).toBeUndefined();
    expect(group.datings).toEqual([{ method: 'traditional-puranic', grade: 'D', lens: 'tradition', earliest: -2999, latest: -2999, precision: 'millennium', circa: true }]);
    expect(group.anchor).toEqual({ scholarship: null, tradition: -2999 });
    // Members keep their own items, marked; the house is outside the corpus and stays unmarked.
    expect(index.filter((i) => i.cluster === group.id).map((i) => i.id).sort()).toEqual([...group.members!].sort());
    expect(index.find((i) => i.id === HOUSE)).not.toHaveProperty('cluster');
  });

  it("takes a cluster's place from its members as authored, so the mark reads the same in every language", () => {
    const placed = new Map([...g.entities].map(([id, e]) => [id, id === p('heir') ? { ...e, location: { name: 'Fixture town', lat: 1, lon: 2 } } : e]));
    const translated = new Map([...placed].map(([id, e]) => [id, e.location ? { ...e, location: { ...e.location, name: 'Translated town' } } : e]));
    const group = (index: ReturnType<typeof buildKaalchakraIndex>) => index.find((i) => i.members)!;
    const english = buildKaalchakraIndex({ entities: placed, clusters: g.clusters });
    expect(group(english).place).toEqual({ name: 'Fixture town', lat: 1, lon: 2 });
    // A translated graph names its members' places in its own language, but the cluster's item has no translation.
    const other = buildKaalchakraIndex({ entities: translated, clusters: g.clusters, sourceEntities: placed });
    expect(other.find((i) => i.id === p('heir'))!.place!.name).toBe('Translated town');
    expect(group(other).place).toEqual(group(english).place);
    // Without the authored entities the translated name would leak into the untranslated item.
    expect(group(buildKaalchakraIndex({ entities: translated, clusters: g.clusters })).place!.name).toBe('Translated town');
  });

  it('a scholarly dated entity of the corpus is never clustered', () => {
    const records = structuredClone(familyRecords());
    const heir = entityOf(records, p('heir'));
    heir.datings.push({ method: 'documentary', grade: 'A', range: { earliest: 1900, latest: 1900, precision: 'year', circa: false }, sources: [FIRST_SOURCE] });
    const index = buildKaalchakraIndex(assembleContent(records, []));
    expect(index.find((i) => i.id === p('heir'))).not.toHaveProperty('cluster');
    expect(index.find((i) => i.members)!.members).not.toContain(p('heir'));
  });

  it('a view draws the cluster and not its members, and a list of entries holds the members and not the cluster', () => {
    const index = buildKaalchakraIndex(g);
    expect(drawnItems(index).map((i) => i.id).sort()).toEqual(['cluster.e2e-fixture-epic', HOUSE]);
    expect(entryItems(index)).toHaveLength(g.entities.size);
    expect(entryItems(index).some((i) => i.members)).toBe(false);
  });

  it('the core file carries the cluster and decodes to the same items, and the cluster has an entry text', () => {
    const index = buildKaalchakraIndex(g);
    const file = encodeCore(index, 'v');
    const wire = file.items.find((i) => i.members)!;
    expect(wire).toMatchObject({ id: 'cluster.e2e-fixture-epic', hub: '/ramayana' });
    const decoded = decodeCore(JSON.parse(JSON.stringify(file)));
    const group = decoded.find((i) => i.members)!;
    expect(group).toMatchObject({ href: '/ramayana', members: wire.members, anchor: { scholarship: null, tradition: -2999 } });
    expect(decoded.filter((i) => i.cluster === 'cluster.e2e-fixture-epic')).toHaveLength(11);
    expect(decoded.find((i) => i.id === p('heir'))!.href).toBe('/archive/person/e2e-fixture-heir');
    expect(encodeEntryText(index.find((i) => i.members)!, 'v').summary).toMatch(/fictional epic/);
  });

  it('without clusters the index and its core file are exactly the entities, with no new field', () => {
    const plain = buildKaalchakraIndex({ entities: g.entities });
    expect(plain).toHaveLength(g.entities.size);
    expect(JSON.stringify(plain)).not.toMatch(/"cluster"|"members"/);
    expect(JSON.stringify(encodeCore(plain, 'v'))).not.toMatch(/"cluster"|"members"|"hub"/);
    expect(drawnItems(plain)).toEqual(plain);
    expect(entryItems(plain)).toEqual(plain);
  });
});

describe('bond notes in translations', () => {
  const g = familyGraph();
  const heir = g.entities.get(p('heir'))!;

  it('the translatable text of an entity holds one entry per bond when a bond has a note, and nothing otherwise', () => {
    expect(entityText(heir).bonds).toEqual([{}, {}, { note: 'The first telling gives the deity a share in the birth, beside the birth father.' }]);
    expect(entityText(g.entities.get(p('twin-prince'))!)).not.toHaveProperty('bonds');
    const without = omit(heir, 'bonds');
    expect(basisOf(entityText({ ...without, bonds: heir.bonds!.map((b) => omit(b, 'note')) }))).toBe(basisOf(entityText(without)));
  });

  it('a translation gives the note of the same bond, by position, and changes nothing else of the bond', () => {
    const translation = EntityTranslationSchema.parse({
      id: heir.id,
      basis: basisOf(entityText(heir)),
      name: 'परीक्षण: उत्तराधिकारी',
      summary: 'पहले परीक्षण घराने का काल्पनिक उत्तराधिकारी।',
      claims: ['दूसरी कथा उत्तराधिकारी को एक द्वंद्व का विजेता बताती है।'],
      datings: [{ label: 'परीक्षण गणना' }],
      bonds: [{}, {}, { note: 'पहली कथा जन्म में देवता का अंश बताती है।' }],
      review: { status: 'draft', author: 'test' },
    });
    const text = omit(translation, 'id', 'basis', 'review');
    expect(shapeProblems(entityText(heir), text)).toEqual([]);
    const applied = applyEntityTranslation(heir, translation);
    expect(applied.bonds!.map((b) => b.note)).toEqual([undefined, undefined, 'पहली कथा जन्म में देवता का अंश बताती है।']);
    expect(applied.bonds!.map((b) => omit(b, 'note'))).toEqual(heir.bonds!.map((b) => omit(b, 'note')));
    expect(shapeProblems(entityText(heir), { ...text, bonds: [{}, {}] })).toEqual(['bonds: has 2 entries, the English record has 3; lists are matched by position']);
    expect(shapeProblems(entityText(heir), { ...text, bonds: [{}, { note: 'x' }, {}] })).toEqual(['bonds[1].note: the English record has no such text to translate', 'bonds[2].note: missing; the English record has this text']);
  });
});

describe('the fixture root beside the real content', () => {
  it('validates as the end-to-end build loads it, and changes nothing of the real records', () => {
    const real = readContentRecords([CONTENT_DIR], path.join(CONTENT_DIR, '..', '_content'));
    const realGraph = assembleContent(real.records, real.errors);
    const realTellings = [...realGraph.tellings.keys()];
    const { records, errors } = readContentRecords([CONTENT_DIR, E2E_FIXTURE_ROOT], path.join(CONTENT_DIR, '..', '_content'));
    const g = assembleContent(records, errors);
    expect(g.errors).toEqual([]);
    // The fixture tellings follow the real registry, whose default telling stays first.
    expect(realTellings[0]).toBe('valmiki-ce');
    expect([...g.tellings.keys()]).toEqual([...realTellings, FIRST_TELLING, SECOND_TELLING, 'fixture-main', 'fixture-variant']);
    // The real registry's mahabharata cluster comes first; it gathers nothing, since no real record is of its corpus.
    expect(g.clusters.map((c) => c.id)).toEqual(['mahabharata', 'e2e-fixture-epic', 'fixture-epic']);
    // Phase 1 adds no kinship to the published archive: every bond, lineage and cluster member is a fixture.
    for (const e of g.entities.values()) if (e.bonds || e.corpus || e.attested || e.origin || e.battle) expect(e.id).toMatch(/^(person|event)\.(e2e-)?fixture-/);
    expect(g.lineages.every((l) => /^lineage\.(e2e-)?fixture-/.test(l.id))).toBe(true);
    // The fixture clusters follow the real ones.
    const realClusters = realGraph.clusters.map((c) => c.id);
    expect(g.clusters.map((c) => c.id)).toEqual([...realClusters, 'e2e-fixture-epic', 'fixture-epic']);
    // The fixture root changes nothing of the real records: every real entity and lineage is as the real root alone
    // loads it, and every record the fixture root adds is a fixture.
    for (const e of g.entities.values()) {
      const own = realGraph.entities.get(e.id);
      if (own) expect(e, e.id).toEqual(own);
      else expect(e.id).toMatch(/^[a-z]+\.(e2e-|fixture-)/);
    }
    const realLineages = new Map(realGraph.lineages.map((l) => [l.id, l]));
    for (const l of g.lineages) {
      if (realLineages.has(l.id)) expect(l, l.id).toEqual(realLineages.get(l.id));
      else expect(l.id).toMatch(/^lineage\.(e2e-)?fixture-/);
    }
    expect(g.lineages.filter((l) => realLineages.has(l.id))).toHaveLength(realLineages.size);
    // A real record keeps its own authored kinship when the fixture root is layered on.
    expect(g.entities.get('person.rama')!.bonds).toContainEqual(expect.objectContaining({ bond: 'child-of', target: 'person.dasharatha', role: 'father' }));
  }, 120_000);
});
