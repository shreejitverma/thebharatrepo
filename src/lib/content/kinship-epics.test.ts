/**
 * The parts of the kinship model that the two epics share beyond the first fixture family (kinship.test.ts): a
 * father in law beside a begetter, divine begetters, rites and joined halves, a bond a character asserts, rebirth,
 * catalogues, branching recitations, ancestry, houses, corpora, dating profiles, shared names and named locator
 * schemes with their shapes. The derivations run on an invented house built here; the validator rules run on the
 * fictional Fixture epic of e2e/fixtures/content (__fixtures__/fixture-epic.ts).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { E2E_FIXTURE_ROOT, assembleContent, expandProfileLines, readContentRecords, type ContentRecords } from './load';
import {
  ancestryPaths, catalogueDisagreements, catalogueHolders, checkBonds, deriveKinship, familyInTelling, kinshipOf, nodeRef, parseNodeRef,
  type AncestryPath, type AuthoredBond, type BondHolder, type Family, type KinLink,
} from './kinship';
import { alignLineages, checkLineages, parentKey, type LineageLike } from './lineages';
import { NAMED_SCHEMES, locatorMismatch, parseLocatorScheme, parseNamedReference, shapeProblems, type LocatorShape } from './locators';
import { checkNames, checkRegistries, defaultTelling } from './corpus-rules';
import { clusterMembership } from './clusters';
import {
  BondSchema, BattleSchema, ClusterSchema, CorpusSchema, DatingProfileSchema, EntitySchema, HouseSchema, LineageSchema, LocatorShapeSchema, OriginSchema, RouteSchema, SourceSchema,
  TellingSchema, expandDatingProfile, type DatingProfile, type Entity,
} from './schema';
import { BIRTH_LINE, BOND_KINDS, BOND_STATUSES, HOUSEHOLD_PARENTAGES, KIN_RELATIONS, LEGAL_LINE, LINEAGE_LINKS, MUTUAL_BONDS, ORIGIN_MODES, PARENTAGES, PORTIONS, SYMMETRIC_BONDS, TELLING_FAMILIES, isChildLink, type BondKind, type BondRole, type Parentage } from './labels';
import { applyEntityTranslation, basisOf, entityText, type EntityTranslation } from './translations';
import en from '../../i18n/messages/en/labels.json';
import hi from '../../i18n/messages/hi/labels.json';
import { EDITION, LUNAR, MAIN, RIVAL, VARIANT, epicGraph, epicRecords, f } from './__fixtures__/fixture-epic';

const issues = (result: { success: boolean; error?: { issues: { message: string }[] } }) => (result.success ? [] : result.error!.issues.map((i) => i.message));

/*
 * An invented house, shaped to hold every case the derivation must get right. All ids are fictional.
 *
 *   oldking + oldqueen -> king
 *   king (father in law only) with queen1 and queen2; the sage begets heir on queen1 and blind on queen2
 *   heir (father in law only) with wife1 and wife2; gods beget a1, a2, a3 on wife1 and the twins a4, a5 on wife2
 *   blind + wife3 -> b1, b2 (and the name-only sons of a catalogue)
 *   wife1: daughter by birth of chief, adopted by kingx; her brother uncle has a son, cousin
 *   found: son of a god and wife1 before her marriage, fostered by driver and driverwife
 *   bride: wife of all five of a1..a5; a1 also marries second
 *   twinA, twinB: born of rival's rite, from a fire altar; wronged is reborn as twinB
 *   joined: born in two halves to m1 and m2, wives of jking
 */
const M = 'main';
const V = 'variant';
const SRC = [{ id: 'src.fixture-edition', locator: '1' }];
const P = (id: string) => `person.${id}`;

const bond = (kind: BondKind, target: string, extra: Partial<AuthoredBond> = {}): AuthoredBond => ({ bond: kind, target: P(target), telling: M, sources: SRC, ...extra });
const child = (target: string, role: BondRole, parentage: Parentage, extra: Partial<AuthoredBond> = {}): AuthoredBond => bond('child-of', target, { role, parentage, ...extra });
const person = (id: string, bonds: AuthoredBond[] = [], origin?: BondHolder['origin']): BondHolder & { bonds: AuthoredBond[] } => ({ id: P(id), bonds, ...(origin ? { origin } : {}) });
const divine = (n: number, god: string, mother: string) => person(`a${n}`, [child('heir', 'father', 'legal'), child(god, 'father', 'divine'), child(mother, 'mother', 'birth')]);

const PEOPLE = [
  person('oldking'),
  person('oldqueen'),
  person('king', [child('oldking', 'father', 'birth'), child('oldqueen', 'mother', 'birth'), bond('spouse-of', 'queen1'), bond('spouse-of', 'queen2')]),
  person('queen1'),
  person('queen2'),
  person('sage'),
  person('heir', [child('king', 'father', 'legal'), child('sage', 'father', 'begetter'), child('queen1', 'mother', 'birth'), bond('spouse-of', 'wife1'), bond('spouse-of', 'wife2')]),
  person('blind', [child('king', 'father', 'legal'), child('sage', 'father', 'begetter'), child('queen2', 'mother', 'birth'), bond('spouse-of', 'wife3')]),
  person('chief'),
  person('kingx'),
  person('kx1', [child('kingx', 'father', 'birth')]),
  person('wife1', [child('chief', 'father', 'birth'), child('kingx', 'father', 'adoptive')]),
  person('uncle', [child('chief', 'father', 'birth')]),
  person('cousin', [child('uncle', 'father', 'birth')]),
  person('wife2'),
  person('wife3'),
  person('god0'),
  person('god1'),
  person('god2'),
  person('god3'),
  person('twins'),
  person('god9'),
  { ...divine(1, 'god1', 'wife1'), bonds: [...divine(1, 'god1', 'wife1').bonds, bond('spouse-of', 'second'), bond('pupil-of', 'teacher')] },
  divine(2, 'god2', 'wife1'),
  divine(3, 'god3', 'wife1'),
  divine(4, 'twins', 'wife2'),
  divine(5, 'twins', 'wife2'),
  person('b1', [child('blind', 'father', 'birth'), child('wife3', 'mother', 'birth'), bond('slain-by', 'a2', { event: 'event.day-17' })]),
  person('b2', [child('blind', 'father', 'birth'), child('wife3', 'mother', 'birth')]),
  person('driver'),
  person('driverwife'),
  person('dson', [child('driver', 'father', 'birth', { telling: V })]),
  person('found', [
    child('god0', 'father', 'divine'),
    child('wife1', 'mother', 'birth'),
    child('driver', 'father', 'foster'),
    child('driverwife', 'mother', 'foster'),
    // A character tells him he is the heir's son in law; the narrator does not say so.
    child('heir', 'father', 'legal', { speaker: P('god9') }),
    // Another telling knows no divine father.
    child('driver', 'father', 'birth', { telling: V }),
    bond('sworn-friend-of', 'b1'),
    bond('devotee-of', 'god0'),
  ]),
  person('bride', [1, 2, 3, 4, 5].map((n) => bond('spouse-of', `a${n}`, { marriage: 'won at a contest' }))),
  person('second'),
  person('rival'),
  person('twinA', [child('rival', 'father', 'ritual')], { mode: 'fire-altar', telling: M }),
  person('twinB', [child('rival', 'father', 'ritual')], { mode: 'fire-altar', telling: M }),
  person('wronged', [bond('reborn-as', 'twinB')]),
  person('jking', [bond('spouse-of', 'm1'), bond('spouse-of', 'm2')]),
  person('m1'),
  person('m2'),
  person('joined', [child('jking', 'father', 'birth'), child('m1', 'mother', 'birth'), child('m2', 'mother', 'birth')], { mode: 'joined-halves', telling: M }),
  person('jsib', [child('jking', 'father', 'birth'), child('m1', 'mother', 'birth')]),
  person('teacher', [bond('incarnation-of', 'god3', { portion: 'partial' }), bond('ally-of', 'rival')]),
];

const source = { id: 'src.fixture-edition', locator: '1.1' };
const review = { status: 'draft', author: 'test-fixture' };
const lineage = (raw: object): LineageLike => LineageSchema.parse({ house: 'house.fixture', telling: M, source, review, ...raw });

/** The verse genealogy: it branches at king, whose two sons each follow him. */
const VERSE = lineage({
  id: 'lineage.verse',
  kind: 'recitation',
  context: 'The verse genealogy of the invented house.',
  members: [
    { node: 'n1', name: { en: 'First' } },
    { node: 'n2', name: { en: 'Second' }, link: 'child' },
    { entity: P('oldking'), link: 'descendant' },
    { entity: P('king'), link: 'child', mother: { entity: P('oldqueen') } },
    { entity: P('heir'), link: 'child', locator: '1.9' },
    { entity: P('blind'), link: 'child', parent: P('king') },
  ],
});
/** The prose genealogy of the same house: it puts another name above oldking and stops at king. */
const PROSE = lineage({
  id: 'lineage.prose',
  context: 'The prose genealogy of the invented house.',
  members: [
    { node: 'n1', name: { en: 'First' } },
    { node: 'nx', name: { en: 'Another' }, link: 'child' },
    { entity: P('oldking'), link: 'successor' },
    { entity: P('king'), link: 'son' },
  ],
});
/** The sons of blind, listed together: two are entities, two are names only. */
const HUNDRED = lineage({
  id: 'lineage.hundred',
  kind: 'catalogue',
  context: 'The list of the sons of the blind king.',
  sharedBonds: [
    { bond: 'child-of', target: P('blind'), role: 'father', parentage: 'birth' },
    { bond: 'child-of', target: P('wife3'), role: 'mother', parentage: 'birth' },
  ],
  members: [{ entity: P('b1') }, { entity: P('b2') }, { node: 'c3', name: { en: 'Third' } }, { node: 'c4', name: { en: 'Fourth' } }],
});
const LINEAGES = [VERSE, PROSE, HUNDRED];
const C3 = nodeRef('lineage.hundred', 'c3');
const C4 = nodeRef('lineage.hundred', 'c4');

const kin = deriveKinship([...PEOPLE, ...catalogueHolders(LINEAGES)], [M, V]);
const of = (id: string, telling = M): Family => familyInTelling(kin.get(id.includes('#') ? id : P(id))!, telling);
const short = (id: string) => id.replace('person.', '').replace('lineage.hundred#', '#');
const ids = (links: readonly { id: string }[]) => links.map((l) => short(l.id)).sort();
const sibling = (a: string, b: string, telling = M): KinLink | undefined => of(a, telling).siblings.find((l) => l.id === P(b));

describe('the two lines of parentage', () => {
  it('names the lines the derivations run on', () => {
    expect(PARENTAGES).toEqual(['birth', 'adoptive', 'foster', 'divine', 'boon', 'emanation', 'legal', 'begetter', 'ritual', 'unstated']);
    expect(BIRTH_LINE).toEqual(['birth', 'begetter', 'divine', 'ritual', 'boon', 'emanation', 'unstated']);
    expect(LEGAL_LINE).toEqual(['birth', 'legal']);
    expect(HOUSEHOLD_PARENTAGES).toEqual(['birth', 'legal', 'adoptive', 'foster', 'ritual', 'unstated']);
  });

  it('keeps a father in law and a begetter apart', () => {
    expect(of('heir').parents.map((l) => [short(l.id), l.term, l.parentage])).toEqual([['king', 'father', 'legal'], ['sage', 'father', 'begetter'], ['queen1', 'mother', 'birth']]);
    // Each sees the heir as a child, with the kind of parent it is.
    expect(of('king').children.map((l) => [short(l.id), l.parentage])).toEqual([['blind', 'legal'], ['heir', 'legal']]);
    expect(of('sage').children.map((l) => l.parentage)).toEqual(['begetter', 'begetter']);
  });

  it('records a divine begetter beside the father in law', () => {
    expect(of('a1').parents.map((l) => [short(l.id), l.term, l.parentage])).toEqual([['god1', 'father', 'divine'], ['heir', 'father', 'legal'], ['wife1', 'mother', 'birth']]);
    expect(ids(of('twins').children)).toEqual(['a4', 'a5']);
  });

  it('shows adoptive and foster parents as parents of their own kind', () => {
    expect(of('wife1').parents.map((l) => [short(l.id), l.parentage])).toEqual([['chief', 'birth'], ['kingx', 'adoptive']]);
    expect(of('found').parents.filter((l) => l.parentage === 'foster').map((l) => [short(l.id), l.term])).toEqual([['driver', 'father'], ['driverwife', 'mother']]);
    expect(of('driver').children.map((l) => [short(l.id), l.parentage])).toEqual([['found', 'foster']]);
    // An adopted daughter and the adopter's own child are siblings by adoption, never by birth.
    expect(sibling('wife1', 'kx1')).toEqual({ id: P('kx1'), term: 'adoptive-sibling', telling: M, via: [P('kingx')] });
  });

  it('carries the sources of the authored bond on every parent, child and spouse', () => {
    const [father] = of('b1').parents;
    expect(father).toMatchObject({ id: P('blind'), sources: SRC, authored: { on: P('b1'), index: 0 } });
  });
});

describe('spouses', () => {
  it('reads a marriage from both ends although it is authored once, with how it was made', () => {
    expect(ids(of('king').spouses)).toEqual(['queen1', 'queen2']);
    expect(ids(of('queen1').spouses)).toEqual(['king']);
    expect(of('bride').spouses[0]).toMatchObject({ id: P('a1'), marriage: 'won at a contest' });
    expect(of('a3').spouses[0]).toMatchObject({ id: P('bride'), marriage: 'won at a contest' });
    expect(of('king').spouses[0].marriage).toBeUndefined();
  });

  it('gives one person five spouses, and each of the five the other four as co-husbands', () => {
    expect(ids(of('bride').spouses)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
    expect(of('a3').coSpouses.map((l) => [short(l.id), l.via, l.term])).toEqual([
      ['a1', [P('bride')], 'co-spouse'],
      ['a2', [P('bride')], 'co-spouse'],
      ['a4', [P('bride')], 'co-spouse'],
      ['a5', [P('bride')], 'co-spouse'],
    ]);
  });

  it('lists co-wives through the shared husband', () => {
    expect(of('queen1').coSpouses.map((l) => [short(l.id), l.via])).toEqual([['queen2', [P('king')]]]);
    // a1 has two wives: each is the other's co-spouse, and the second wife is no co-spouse of the other husbands.
    // The shared husband is nobody's recorded father, so the neutral word stands.
    expect(of('second').coSpouses.map((l) => [short(l.id), l.term, l.via])).toEqual([['bride', 'co-spouse', [P('a1')]]]);
    expect(ids(of('a2').coSpouses)).not.toContain('second');
  });
});

describe('siblings', () => {
  it('makes full siblings of two who share both birth-line parents', () => {
    expect(sibling('b1', 'b2')).toEqual({ id: P('b2'), term: 'full-sibling', telling: M, via: [P('blind'), P('wife3')] });
    expect(sibling('a4', 'a5')).toMatchObject({ term: 'full-sibling', via: [P('twins'), P('wife2')] });
  });

  it('makes half-siblings of two who share one birth-line parent and differ in the other, and plain siblings where the other is unrecorded', () => {
    // Same begetter, different mothers, and the same father in law.
    expect(sibling('heir', 'blind')).toEqual({ id: P('blind'), term: 'half-sibling', telling: M, via: [P('sage')], legal: true });
    // Same mother, different divine fathers.
    expect(sibling('a1', 'a2')).toMatchObject({ term: 'half-sibling', via: [P('wife1')], legal: true });
    expect(sibling('a1', 'found')).toEqual({ id: P('found'), term: 'half-sibling', telling: M, via: [P('wife1')] });
    // Same father, and no mother recorded for either: they may be full siblings for all the bonds say.
    expect(sibling('wife1', 'uncle')).toEqual({ id: P('uncle'), term: 'sibling', telling: M, via: [P('chief')] });
  });

  it('makes siblings through the legal father of two who share only a father in law', () => {
    expect(sibling('a1', 'a4')).toEqual({ id: P('a4'), term: 'legal-sibling', telling: M, via: [P('heir')] });
    expect(of('a1').siblings.map((l) => [short(l.id), l.term])).toEqual([['a2', 'half-sibling'], ['a3', 'half-sibling'], ['found', 'half-sibling'], ['a4', 'legal-sibling'], ['a5', 'legal-sibling']]);
  });

  it('is symmetric, and nobody is their own sibling', () => {
    for (const p of PEOPLE) {
      for (const s of (kin.get(p.id)?.siblings ?? []).filter((l) => l.telling === M)) {
        expect(s.id).not.toBe(p.id);
        expect(kin.get(s.id)!.siblings.find((x) => x.id === p.id && x.telling === M), `${s.id} should list ${p.id}`).toMatchObject({ term: s.term });
      }
    }
  });

  it('treats twins of one rite as siblings through the father, with no mother to compare', () => {
    expect(of('twinA').parents.map((l) => [short(l.id), l.parentage])).toEqual([['rival', 'ritual']]);
    expect(sibling('twinA', 'twinB')).toEqual({ id: P('twinB'), term: 'sibling', telling: M, via: [P('rival')] });
  });

  it('gives a child born in two halves both birth mothers', () => {
    expect(of('joined').parents.map((l) => [short(l.id), l.term])).toEqual([['jking', 'father'], ['m1', 'mother'], ['m2', 'mother']]);
    expect(ids(of('m2').children)).toEqual(['joined']);
    // A sibling by one of the two mothers shares the father and one mother, and is not a full sibling.
    expect(sibling('joined', 'jsib')).toMatchObject({ term: 'half-sibling' });
    expect(sibling('jsib', 'joined')).toMatchObject({ term: 'half-sibling' });
  });

  it('a deity beside a birth father is a share in the birth: the birth father is the begetter', () => {
    const shared = deriveKinship([
      person('x', [child('f', 'father', 'birth'), child('god', 'father', 'divine'), child('m', 'mother', 'birth')]),
      person('y', [child('f', 'father', 'birth'), child('m', 'mother', 'birth')]),
      person('z', [child('god', 'father', 'divine')]),
    ]);
    expect(shared.get(P('x'))!.siblings.map((l) => [short(l.id), l.term])).toEqual([['y', 'full-sibling']]);
    // Without a birth father the deity is the begetter, and two of his children are siblings.
    const begotten = deriveKinship([person('x', [child('god', 'father', 'divine')]), person('z', [child('god', 'father', 'divine')])]);
    expect(begotten.get(P('x'))!.siblings.map((l) => [short(l.id), l.term])).toEqual([['z', 'sibling']]);
  });
});

describe('a son in law of one father and begotten by a deity, in one telling', () => {
  // The shape of a son born to a wife for her husband by a god: the husband is the father in law, the god the begetter.
  const people = [
    person('son', [child('husband', 'father', 'legal'), child('wind', 'father', 'divine'), child('wife', 'mother', 'birth')]),
    person('husband', [bond('spouse-of', 'wife')]),
    person('wife'),
    person('wind'),
    // The husband's own son by another wife, and the god's son by another mother in the same telling.
    person('own', [child('husband', 'father', 'birth'), child('other-wife', 'mother', 'birth')]),
    person('other-wife'),
    person('wind-son', [child('wind', 'father', 'divine'), child('queen', 'mother', 'birth'), child('king', 'father', 'legal')]),
    person('queen'),
    person('king'),
  ];
  const family = deriveKinship(people, [M]);
  const terms = (id: string, group: 'parents' | 'children' | 'siblings') => family.get(P(id))![group].map((l) => [short(l.id), l.term, ...(l.parentage ? [l.parentage] : []), ...(l.legal ? ['legal'] : [])]);

  it('validates: one father in law and one begetter are two lines, not two fathers', () => {
    const checked = people.map((p) => ({ ...p, type: 'person', relations: [] }));
    expect(checkBonds(checked, new Set([M]))).toEqual([]);
    // Written the other way round, with the god as begetter of a plain human kind, it stands as well.
    const begetter = checked.map((p) => (p.id === P('son') ? { ...p, bonds: p.bonds.map((b) => (b.parentage === 'divine' ? { ...b, parentage: 'begetter' as const } : b)) } : p));
    expect(checkBonds(begetter, new Set([M]))).toEqual([]);
  });

  it('derives both fathers, each of his kind, and each sees the son as a child', () => {
    expect(terms('son', 'parents')).toEqual([['husband', 'father', 'legal'], ['wind', 'father', 'divine'], ['wife', 'mother', 'birth']]);
    expect(terms('husband', 'children')).toEqual([['own', 'child', 'birth'], ['son', 'child', 'legal']]);
    expect(terms('wind', 'children')).toEqual([['son', 'child', 'divine'], ['wind-son', 'child', 'divine']]);
  });

  it('makes him a sibling through the legal father of the husband\'s son and a half-sibling of the god\'s other son', () => {
    expect(terms('son', 'siblings')).toEqual([['wind-son', 'half-sibling'], ['own', 'legal-sibling']]);
    expect(terms('wind-son', 'siblings')).toEqual([['son', 'half-sibling']]);
    expect(terms('own', 'siblings')).toEqual([['son', 'legal-sibling']]);
  });

  it('runs the line of the house through the father in law, with the begetter alongside', () => {
    const line = lineage({ id: 'lineage.husband-line', context: 'The line of the husband of the invented house.', members: [{ node: 'forebear', name: { en: 'Forebear' } }, { entity: P('husband'), link: 'descendant' }] });
    const [path] = ancestryPaths(family, [line], P('son'), M);
    expect(path.steps.map((s) => ('entity' in s.ref ? short(s.ref.entity) : `#${s.ref.node}`))).toEqual(['son', 'husband', '#forebear']);
    expect(path.steps[1].via).toMatchObject({ kind: 'bond', role: 'father', parentage: 'legal' });
    expect(path.steps[1].alongside.map((l) => [short(l.id), l.parentage])).toEqual([['wind', 'divine'], ['wife', 'birth']]);
    // A lineage may name him the child of the father in law: the legal bond is the child-of bond it is held to.
    const withSon = lineage({ id: 'lineage.husband-line', context: 'The line of the husband of the invented house.', members: [{ entity: P('husband') }, { entity: P('son'), link: 'child' }] });
    expect(checkLineages([withSon], new Map(people.map((p) => [p.id, { ...p, type: 'person' }])), new Set([M]), new Set(['house.fixture']))).toEqual([]);
  });

  it('the wife\'s husband is a parent-in-law of the son\'s spouse; the god is not', () => {
    const married = deriveKinship([...people, person('bride2', [bond('spouse-of', 'son')])], [M]);
    expect(married.get(P('bride2'))!.inLaws.map((l) => [short(l.id), l.term])).toEqual([['husband', 'parent-in-law'], ['wife', 'parent-in-law']]);
  });
});

describe('in-laws and cousins', () => {
  it("derives a spouse's household parents, never a begetter outside the household", () => {
    expect(of('bride').inLaws.filter((l) => l.via!.includes(P('a1'))).map((l) => [short(l.id), l.term])).toEqual([['heir', 'parent-in-law'], ['wife1', 'parent-in-law']]);
    expect(ids(of('bride').inLaws)).not.toContain('god1');
    expect(of('wife1').inLaws.filter((l) => l.term === 'child-in-law').map((l) => [short(l.id), l.via!.map(short)])).toEqual([['bride', ['a1', 'a2', 'a3']], ['second', ['a1']]]);
    // A father by rite keeps a household: his daughter's husband is his child-in-law.
    const rite = deriveKinship([person('d', [child('r', 'father', 'ritual'), bond('spouse-of', 'h')])]);
    expect(rite.get(P('h'))!.inLaws.map((l) => [short(l.id), l.term])).toEqual([['r', 'parent-in-law']]);
  });

  it("derives a spouse's siblings and a sibling's spouses, in their own group", () => {
    // Her husbands' half-brother by their mother is her sibling-in-law through each husband he is a sibling of.
    expect(of('bride').siblingsInLaw.map((l) => [short(l.id), l.via!.map(short)])).toEqual([['found', ['a1', 'a2', 'a3']]]);
    expect(of('found').siblingsInLaw.map((l) => [short(l.id), l.via!.map(short)])).toEqual([['bride', ['a1', 'a2', 'a3']], ['second', ['a1']]]);
    expect(ids(of('blind').siblingsInLaw)).toEqual(['wife1', 'wife2']);
    // A wife of five brothers is the spouse of each, and the sibling-in-law of none of them.
    for (const n of [1, 2, 3, 4, 5]) expect(ids(of(`a${n}`).siblingsInLaw)).not.toContain('bride');
    for (const p of PEOPLE) expect(kin.get(p.id)?.siblingsInLaw.map((l) => l.id) ?? []).not.toContain(p.id);
  });

  it("finds cousins through a parent's sibling, on the legal line and on the birth line", () => {
    // Through the father in law, whose half-brother has two sons and two name-only sons; through the mother, whose brother has one.
    expect(ids(of('a1').cousins)).toEqual(['#c3', '#c4', 'b1', 'b2', 'cousin']);
    expect(of('a1').cousins.find((l) => l.id === P('b1'))).toEqual({ id: P('b1'), term: 'cousin', telling: M, via: [P('blind'), P('heir')] });
    expect(of('a1').cousins.find((l) => l.id === P('cousin'))!.via).toEqual([P('uncle'), P('wife1')]);
    expect(ids(of('b1').cousins)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
    // found is their half-brother, and a cousin of nobody on the father's side: no narrator gives him a father in law.
    expect(ids(of('found').cousins)).toEqual(['cousin']);
  });

  it('never lists a sibling as a cousin', () => {
    for (const [id, family] of kin) {
      const siblings = new Set(family.siblings.map((l) => `${l.telling} ${l.id}`));
      for (const c of family.cousins) expect(siblings.has(`${c.telling} ${c.id}`), `${id} and ${c.id}`).toBe(false);
    }
  });
});

describe('tellings and speakers', () => {
  it('derives each telling from its own bonds only', () => {
    expect(of('found', V).parents.map((l) => [short(l.id), l.parentage])).toEqual([['driver', 'birth']]);
    // In the variant he is the driver's son by birth and a brother of the driver's other son; the main telling knows neither.
    expect(sibling('found', 'dson', V)).toMatchObject({ term: 'sibling', via: [P('driver')] });
    expect(sibling('found', 'dson', M)).toBeUndefined();
    expect(ids(of('driver', V).children)).toEqual(['dson', 'found']);
    expect(of('found', 'no-such-telling').parents).toEqual([]);
  });

  it('keeps a bond a character asserts out of every derived relation, and returns it apart', () => {
    expect(ids(of('found').parents)).not.toContain('heir');
    expect(ids(of('heir').children)).not.toContain('found');
    expect(of('found').siblings.every((l) => l.term !== 'legal-sibling')).toBe(true);
    expect(of('found').asserted).toEqual([
      { id: P('heir'), direction: 'outbound', bond: 'child-of', role: 'father', parentage: 'legal', speaker: P('god9'), telling: M, sources: SRC, authored: { on: P('found'), index: 4 } },
    ]);
    // The person it is asserted about sees it too, from the other end, and it belongs to its telling.
    expect(of('heir').asserted).toMatchObject([{ id: P('found'), direction: 'inbound', speaker: P('god9') }]);
    expect(of('found', V).asserted).toEqual([]);
    expect(ancestryPaths(kin, LINEAGES, P('found'), M)[0].steps.map((s) => ('entity' in s.ref ? short(s.ref.entity) : s.ref.node))).toEqual(['found', 'god0']);
  });

  it('counts no parent a character asserts, and takes a speaker and an event that exist', () => {
    const check = (...entities: { id: string; type: string; bonds?: AuthoredBond[]; relations: { kind: string; target: string }[]; corpus?: string[] }[]) => checkBonds(entities, new Set([M, V])).map((x) => `${x.warning ? 'warning: ' : ''}${x.id}: ${x.message}`);
    const e = (id: string, bonds: AuthoredBond[] = [], type = 'person') => ({ id: type === 'person' ? P(id) : id, type, bonds, relations: [] });
    // A second father in law would be an error from the narrator; from a character it is a statement.
    expect(check(e('a', [child('b', 'father', 'legal'), child('c', 'father', 'legal', { speaker: P('d') })]), e('b'), e('c'), e('d'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'legal'), child('c', 'father', 'legal')]), e('b'), e('c'))).toEqual([
      'person.a: telling main gives person.a two fathers in law, person.b and person.c, at the same place (src.fixture-edition 1); a person has one parent in law of each role; a second is begetter, divine, adoptive or foster',
    ]);
    expect(check(e('a', [child('b', 'father', 'birth', { speaker: P('nobody') })]), e('b'))).toEqual(['person.a: bond child-of -> person.b (main): unknown speaker person.nobody']);
    expect(check(e('a', [bond('slain-by', 'b', { event: 'event.day' })]), e('b'))).toEqual(['person.a: bond slain-by -> person.b (main): unknown event event.day']);
    expect(check(e('a', [bond('slain-by', 'b', { event: P('b') })]), e('b'))).toEqual(['person.a: bond slain-by -> person.b (main): event person.b is a person; a slaying happens in an event']);
    expect(check(e('a', [bond('slain-by', 'b', { event: 'event.day' })]), e('b'), e('event.day', [], 'event'))).toEqual([]);
    // The narrator and a character may both state the same tie; the same statement twice from one of them is a duplicate.
    expect(check(e('a', [child('b', 'father', 'birth'), child('b', 'father', 'birth', { speaker: P('c') })]), e('b'), e('c'))).toEqual([]);
    // A character's assertion is nobody's reverse authoring.
    expect(check(e('a', [child('b', 'father', 'birth')]), e('b', [child('a', 'father', 'birth', { speaker: P('a') })]))).toEqual([]);
  });
});

describe('parent counts per telling', () => {
  const check = (bonds: AuthoredBond[], origin?: BondHolder['origin']) =>
    checkBonds([{ id: P('a'), type: 'person', bonds, relations: [], ...(origin ? { origin } : {}) }, ...['b', 'c', 'd'].map((id) => ({ id: P(id), type: 'person', relations: [] }))], new Set([M, V])).map((x) => `${x.warning ? 'warning: ' : ''}${x.message}`);
  const at = (locator: string) => ({ sources: [{ id: 'src.fixture-edition', locator }] });

  it('accepts a father in law with a begetter, human or divine, and a deity beside a birth father', () => {
    expect(check([child('b', 'father', 'legal'), child('c', 'father', 'begetter')])).toEqual([]);
    expect(check([child('b', 'father', 'legal'), child('c', 'father', 'divine')])).toEqual([]);
    expect(check([child('b', 'father', 'birth'), child('c', 'father', 'divine'), child('d', 'father', 'foster')])).toEqual([]);
    expect(check([child('b', 'father', 'ritual'), child('c', 'father', 'adoptive')])).toEqual([]);
    expect(check([child('b', 'father', 'legal'), child('c', 'father', 'legal', { telling: V })])).toEqual([]);
  });

  it('rejects two parents of one role on the birth line, and two in law', () => {
    expect(check([child('b', 'father', 'begetter'), child('c', 'father', 'divine')])).toEqual([
      'telling main gives person.a two fathers on the birth line (begetter, divine), person.b and person.c, at the same place (src.fixture-edition 1); a person comes from one, unless an origin of joined-halves gives two mothers in its telling; a parent in law only is parentage legal, and one who raises the child is adoptive or foster',
    ]);
    expect(check([child('b', 'father', 'birth'), child('c', 'father', 'begetter')])).toEqual([
      'telling main gives person.a a birth father and a second father on the birth line (begetter), person.b and person.c, at the same place (src.fixture-edition 1); parentage birth already makes person.b the begetter; where another begot the child, the parent in law is parentage legal',
    ]);
    expect(check([child('b', 'mother', 'birth'), child('c', 'mother', 'legal')])).toEqual([
      'telling main gives person.a a birth mother and a second mother in law, person.b and person.c, at the same place (src.fixture-edition 1); parentage birth already makes person.b the parent in law; where another is the parent in law, person.b is parentage begetter or divine',
    ]);
  });

  it('records a contradiction between two places of one text as a warning', () => {
    expect(check([child('b', 'father', 'legal', at('1.2.3')), child('c', 'father', 'legal', at('4.5.6'))])).toEqual([
      'warning: telling main gives person.a two fathers in law, person.b (1.2.3) and person.c (4.5.6); kept as a contradiction within the text, each at its own place',
    ]);
  });

  it('an origin of joined halves explains two mothers by birth, and nothing else does', () => {
    const two = [child('b', 'mother', 'birth'), child('c', 'mother', 'birth')];
    const halves = { mode: 'joined-halves', telling: M };
    expect(check(two)).toHaveLength(1);
    expect(check(two, { mode: 'fire-altar', telling: M })).toHaveLength(1);
    expect(check(two, halves)).toEqual([]);
    expect(check([child('b', 'mother', 'birth'), child('c', 'mother', 'divine')], halves)).toEqual([]);
    // Only in the telling the origin names.
    expect(check(two.map((b) => ({ ...b, telling: V })), halves)).toEqual([
      'telling variant gives person.a two birth mothers, person.b and person.c, at the same place (src.fixture-edition 1); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage',
    ]);
    // Only the mothers on the birth line: fathers and the parents in law are counted as for anyone.
    expect(check([child('b', 'father', 'birth'), child('c', 'father', 'birth')], halves)).toEqual([
      'telling main gives person.a two birth fathers, person.b and person.c, at the same place (src.fixture-edition 1); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage',
    ]);
    expect(check([child('b', 'father', 'legal'), child('c', 'father', 'legal')], halves)).toHaveLength(1);
    expect(check([child('b', 'mother', 'legal'), child('c', 'mother', 'legal')], halves)).toEqual([
      'telling main gives person.a two mothers in law, person.b and person.c, at the same place (src.fixture-edition 1); a person has one parent in law of each role; a second is begetter, divine, adoptive or foster',
    ]);
    expect(check([...two, child('d', 'mother', 'legal')], halves)).toHaveLength(1);
    // The halves are two: a third mother on the birth line is an error as for anyone.
    expect(check([...two, child('d', 'mother', 'birth')], halves)).toEqual([
      'telling main gives person.a more than two birth mothers, person.b and person.d, at the same place (src.fixture-edition 1); a second parent is adoptive, foster, divine, boon or emanation, or belongs to another telling or another passage',
    ]);
    expect(check([child('b', 'mother', 'birth'), child('c', 'mother', 'ritual')], halves)).toEqual([]);
    expect(check([...two, child('d', 'mother', 'ritual')], halves)).toEqual([
      'telling main gives person.a a birth mother and a second mother on the birth line (ritual), person.b and person.d, at the same place (src.fixture-edition 1); parentage birth already makes person.b the begetter; where another begot the child, the parent in law is parentage legal',
    ]);
    expect(check([child('b', 'mother', 'ritual'), child('c', 'mother', 'begetter'), child('d', 'mother', 'ritual')], halves)).toEqual([
      'telling main gives person.a more than two mothers on the birth line (ritual, ritual), person.b and person.d, at the same place (src.fixture-edition 1); a person comes from one, unless an origin of joined-halves gives two mothers in its telling; a parent in law only is parentage legal, and one who raises the child is adoptive or foster',
    ]);
  });

  it('descent does not loop on the birth line, whatever the parentage', () => {
    const loop = checkBonds([{ id: P('a'), type: 'person', bonds: [child('b', 'father', 'begetter')], relations: [] }, { id: P('b'), type: 'person', bonds: [child('c', 'father', 'divine')], relations: [] }, { id: P('c'), type: 'person', bonds: [child('a', 'father', 'ritual')], relations: [] }], new Set([M]));
    expect(loop.map((x) => x.message)).toEqual(['birth descent loops in telling main: person.a child-of person.b child-of person.c child-of person.a; nobody is their own ancestor']);
    const legal = checkBonds([{ id: P('a'), type: 'person', bonds: [child('b', 'father', 'legal')], relations: [] }, { id: P('b'), type: 'person', bonds: [child('c', 'father', 'adoptive')], relations: [] }, { id: P('c'), type: 'person', bonds: [child('a', 'father', 'foster')], relations: [] }], new Set([M]));
    expect(legal).toEqual([]);
  });
});

describe('other ties', () => {
  it('names every bond kind, which read the same both ways and which can be mutual', () => {
    expect(BOND_KINDS.slice(10)).toEqual(['reborn-as', 'pupil-of', 'charioteer-of', 'sworn-friend-of', 'boon-from', 'purohita-of', 'friend-of']);
    expect(SYMMETRIC_BONDS).toEqual(['spouse-of', 'ally-of', 'sworn-friend-of', 'friend-of']);
    expect(MUTUAL_BONDS).toEqual(['slain-by', 'cursed-by', 'boon-from', 'pupil-of']);
    expect(PORTIONS).toEqual(['full', 'partial']);
    for (const labels of [en, hi]) {
      expect(Object.keys(labels.portion)).toEqual([...PORTIONS]);
      expect(Object.keys(labels.originMode)).toEqual([...ORIGIN_MODES]);
      expect(labels.saidBy).toContain('{speaker}');
    }
  });

  it('reads a directed bond from both ends, with its portion and its event', () => {
    expect(of('a1').ties.map((t) => [t.bond, t.direction, short(t.id)])).toEqual([['pupil-of', 'outbound', 'teacher']]);
    expect(of('teacher').ties.map((t) => [t.bond, t.direction, short(t.id), t.portion])).toEqual([
      ['incarnation-of', 'outbound', 'god3', 'partial'],
      ['ally-of', 'outbound', 'rival', undefined],
      ['pupil-of', 'inbound', 'a1', undefined],
    ]);
    expect(of('a2').ties).toMatchObject([{ bond: 'slain-by', direction: 'inbound', id: P('b1'), event: 'event.day-17' }]);
    expect(of('b1').ties.filter((t) => t.bond === 'sworn-friend-of')).toMatchObject([{ direction: 'inbound', id: P('found') }]);
  });

  it('carries no kinship across a rebirth', () => {
    expect(of('wronged').ties).toMatchObject([{ bond: 'reborn-as', direction: 'outbound', id: P('twinB') }]);
    expect(of('twinB').ties).toMatchObject([{ bond: 'reborn-as', direction: 'inbound', id: P('wronged') }]);
    expect(of('wronged').parents).toEqual([]);
    expect(of('wronged').siblings).toEqual([]);
    expect(ids(of('twinB').parents)).toEqual(['rival']);
  });

  it('checks the shape of a bond: each field on its own kind', () => {
    const base = { target: P('x'), telling: M, sources: SRC };
    expect(BondSchema.safeParse({ ...base, bond: 'incarnation-of', portion: 'partial' }).success).toBe(true);
    expect(BondSchema.safeParse({ ...base, bond: 'slain-by', event: 'event.a-day' }).success).toBe(true);
    expect(BondSchema.safeParse({ ...base, bond: 'spouse-of', marriage: 'a gift' }).success).toBe(true);
    expect(BondSchema.safeParse({ ...base, bond: 'kin-of', relation: 'cousin', speaker: P('y') }).success).toBe(true);
    for (const kind of ['reborn-as', 'pupil-of', 'charioteer-of', 'sworn-friend-of', 'boon-from', 'purohita-of', 'friend-of'] as const) expect(BondSchema.safeParse({ ...base, bond: kind }).success, kind).toBe(true);
    expect(issues(BondSchema.safeParse({ ...base, bond: 'ally-of', portion: 'full' }))).toEqual(['portion belongs to incarnation-of bonds, not ally-of']);
    expect(issues(BondSchema.safeParse({ ...base, bond: 'cursed-by', event: 'event.a-day' }))).toEqual(['event belongs to slain-by bonds, not cursed-by']);
    expect(issues(BondSchema.safeParse({ ...base, bond: 'pupil-of', marriage: 'a gift' }))).toEqual(['marriage belongs to spouse-of bonds, not pupil-of']);
    expect(BondSchema.safeParse({ ...base, bond: 'slain-by', event: P('x') }).success).toBe(false);
    expect(BondSchema.safeParse({ ...base, bond: 'slain-by', speaker: 'event.x' }).success).toBe(false);
    for (const parentage of ['legal', 'begetter', 'ritual'] as const) expect(BondSchema.safeParse({ ...base, bond: 'child-of', role: 'father', parentage }).success, parentage).toBe(true);
  });

  it('a symmetric bond is authored once, and only the mutual kinds may be authored both ways', () => {
    const e = (id: string, bonds: AuthoredBond[] = []) => ({ id: P(id), type: 'person', bonds, relations: [] });
    const check = (kind: BondKind) => checkBonds([e('a', [bond(kind, 'b')]), e('b', [bond(kind, 'a')])], new Set([M])).map((x) => x.message);
    expect(check('sworn-friend-of')).toEqual(['bond sworn-friend-of -> person.a is also authored on person.a; sworn-friend-of reads the same both ways, so author it once, on one record, for every telling']);
    expect(check('friend-of')).toEqual(['bond friend-of -> person.a is also authored on person.a; friend-of reads the same both ways, so author it once, on one record, for every telling']);
    expect(check('boon-from')).toEqual([]);
    expect(check('pupil-of')).toEqual([]);
    for (const kind of ['reborn-as', 'charioteer-of', 'purohita-of'] as const) expect(check(kind), kind).toHaveLength(1);
  });

  it('teaching between two persons of a story corpus is a pupil-of bond, and historical teachers keep relations', () => {
    const e = (id: string, corpus: string[] | undefined, relations: { kind: string; target: string }[] = []) => ({ id: P(id), type: 'person', relations, ...(corpus ? { corpus } : {}) });
    const check = (...entities: ReturnType<typeof e>[]) => checkBonds(entities, new Set([M])).map((x) => `${x.id}: ${x.message}`);
    expect(check(e('pupil', ['saga'], [{ kind: 'student-of', target: P('guru') }]), e('guru', ['saga']))).toEqual([
      'person.pupil: relation student-of -> person.guru joins two persons of a story corpus; write it as a pupil-of bond on person.pupil with target person.guru, its telling and its source',
    ]);
    expect(check(e('guru', ['saga'], [{ kind: 'taught', target: P('pupil') }]), e('pupil', ['other']))).toEqual([
      'person.guru: relation taught -> person.pupil joins two persons of a story corpus; write it as a pupil-of bond on person.pupil with target person.guru, its telling and its source',
    ]);
    expect(check(e('pupil', ['saga'], [{ kind: 'student-of', target: P('guru') }]), e('guru', undefined))).toEqual([]);
    expect(check(e('pupil', undefined, [{ kind: 'student-of', target: P('guru') }]), e('guru', undefined))).toEqual([]);
  });
});

describe('how a telling holds a bond', () => {
  const e = (id: string, bonds: AuthoredBond[] = [], type = 'person') => ({ id: type === 'person' ? P(id) : id, type, bonds, relations: [] });
  const check = (...entities: ReturnType<typeof e>[]) => checkBonds(entities, new Set([M, V])).map((x) => `${x.warning ? 'warning: ' : ''}${x.id}: ${x.message}`);
  const people = [
    // Two claimants to one son: the telling itself gives both accounts.
    person('claimed', [child('claimant1', 'father', 'birth', { status: 'contested' }), child('claimant2', 'father', 'birth', { status: 'contested' }), child('mum', 'mother', 'birth')]),
    person('other1', [child('claimant1', 'father', 'birth'), child('mum2', 'mother', 'birth')]),
    // A king denies his paternity; a teacher takes a pupil on a condition; a birth is foretold.
    person('disowned', [child('denier', 'father', 'birth', { status: 'denied' }), bond('pupil-of', 'guru', { status: 'conditional' }), bond('spouse-of', 'bride', { status: 'contested', marriage: 'by capture' })]),
    person('unborn', [child('denier', 'father', 'birth', { status: 'foretold', speaker: P('seer') })]),
    person('stated', [child('denier', 'father', 'birth', { status: 'stated' })]),
  ];
  const family = deriveKinship(people, [M]);
  const get = (id: string) => family.get(P(id))!;

  it('names the statuses, and takes a bond without one as stated', () => {
    expect(BOND_STATUSES).toEqual(['stated', 'contested', 'denied', 'conditional', 'foretold']);
    for (const labels of [en, hi]) expect(Object.keys(labels.bondStatus)).toEqual([...BOND_STATUSES]);
    const base = { bond: 'ally-of', target: P('x'), telling: M, sources: SRC };
    expect(BondSchema.parse(base)).not.toHaveProperty('status');
    for (const status of BOND_STATUSES) expect(BondSchema.safeParse({ ...base, status }).success, status).toBe(true);
    expect(BondSchema.safeParse({ ...base, status: 'doubtful' }).success).toBe(false);
  });

  it('derives kinship from stated and contested bonds, and flags the contested', () => {
    expect(get('claimed').parents.map((l) => [short(l.id), l.contested])).toEqual([['claimant1', true], ['claimant2', true], ['mum', undefined]]);
    expect(get('claimant2').children).toMatchObject([{ id: P('claimed'), contested: true }]);
    // A sibling through a contested father is a sibling, flagged; the other side sees the same.
    expect(get('claimed').siblings).toEqual([{ id: P('other1'), term: 'half-sibling', telling: M, via: [P('claimant1')], contested: true }]);
    expect(get('other1').siblings).toEqual([{ id: P('claimed'), term: 'half-sibling', telling: M, via: [P('claimant1')], contested: true }]);
    expect(get('disowned').spouses).toMatchObject([{ id: P('bride'), contested: true, marriage: 'by capture' }]);
    expect(get('stated').parents[0]).not.toHaveProperty('contested');
  });

  it('returns a denied, conditional or foretold bond apart, at both ends, and derives nothing from it', () => {
    expect(get('disowned').parents).toEqual([]);
    expect(get('disowned').ties).toEqual([]);
    expect(get('disowned').qualified.map((l) => [l.bond, short(l.id), l.status, l.direction])).toEqual([['child-of', 'denier', 'denied', 'outbound'], ['pupil-of', 'guru', 'conditional', 'outbound']]);
    expect(get('disowned').qualified[0]).toMatchObject({ role: 'father', parentage: 'birth', sources: SRC, authored: { on: P('disowned'), index: 0 } });
    expect(ids(get('denier').children)).toEqual(['stated']);
    expect(get('denier').qualified.map((l) => [short(l.id), l.status, l.speaker])).toEqual([['disowned', 'denied', undefined], ['unborn', 'foretold', P('seer')]]);
    // A foretold bond a character speaks is qualified, with its speaker, and not among the asserted.
    expect(get('unborn').asserted).toEqual([]);
    expect(get('stated').siblings).toEqual([]);
    expect(familyInTelling(get('denier'), V).qualified).toEqual([]);
  });

  it('counts only what the narrator simply states: two contested fathers stand, and a denied one beside a stated one', () => {
    expect(check(e('a', [child('b', 'father', 'birth', { status: 'contested' }), child('c', 'father', 'birth', { status: 'contested' })]), e('b'), e('c'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'birth'), child('c', 'father', 'birth', { status: 'denied' })]), e('b'), e('c'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'birth'), child('c', 'father', 'birth', { status: 'stated' })]), e('b'), e('c'))).toHaveLength(1);
    // The same tie may be stated in one place and denied in another: two statements, not a duplicate.
    expect(check(e('a', [child('b', 'father', 'birth'), child('b', 'father', 'birth', { status: 'denied' })]), e('b'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'birth', { status: 'denied' }), child('b', 'father', 'birth', { status: 'denied' })]), e('b'))).toHaveLength(1);
    // A denied or foretold descent is no loop, and no reverse authoring.
    expect(check(e('a', [child('b', 'father', 'birth')]), e('b', [child('a', 'father', 'birth', { status: 'foretold' })]))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'birth', { status: 'contested' })]), e('b', [child('a', 'father', 'birth', { status: 'contested' })]))).toHaveLength(2);
  });
});

describe('a parent named in an unstated sense, and patronymics', () => {
  const e = (id: string, bonds: AuthoredBond[] = []) => ({ id: P(id), type: 'person', bonds, relations: [] });
  const check = (...entities: ReturnType<typeof e>[]) => checkBonds(entities, new Set([M])).map((x) => x.message);

  it('is never a second parent: it may be the tie another bond states in another sense', () => {
    expect(check(e('a', [child('b', 'father', 'legal'), child('c', 'father', 'divine'), child('b', 'father', 'unstated', { patronymic: true })]), e('b'), e('c'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'birth'), child('c', 'father', 'unstated')]), e('b'), e('c'))).toEqual([]);
    expect(check(e('a', [child('b', 'father', 'unstated'), child('c', 'father', 'unstated')]), e('b'), e('c'))).toEqual([]);
  });

  it('is on the birth line for loops of descent', () => {
    expect(check(e('a', [child('b', 'father', 'unstated')]), e('b', [child('c', 'father', 'birth')]), e('c', [child('a', 'father', 'unstated')]))).toEqual(['birth descent loops in telling main: person.a child-of person.b child-of person.c child-of person.a; nobody is their own ancestor']);
  });

  it('stands in for a begetter only where the telling names no other', () => {
    const alone = deriveKinship([person('x', [child('f', 'father', 'unstated', { patronymic: true })]), person('y', [child('f', 'father', 'birth')])]);
    expect(alone.get(P('x'))!.parents).toEqual([{ id: P('f'), term: 'father', telling: M, parentage: 'unstated', patronymic: true, sources: SRC, authored: { on: P('x'), index: 0 } }]);
    expect(alone.get(P('x'))!.siblings.map((l) => [short(l.id), l.term])).toEqual([['y', 'sibling']]);
    // Beside a divine begetter the patronymic names the father in law's house, and makes no second begetter.
    const beside = deriveKinship([person('x', [child('god', 'father', 'divine'), child('f', 'father', 'unstated')]), person('y', [child('f', 'father', 'birth')]), person('z', [child('god', 'father', 'divine')])]);
    expect(beside.get(P('x'))!.siblings.map((l) => [short(l.id), l.term])).toEqual([['z', 'sibling'], ['y', 'adoptive-sibling']]);
    // The line of a house may run through him when no father in law or begetter is named.
    expect(ancestryPaths(alone, [], P('x'), M)[0].steps.map((s) => ('entity' in s.ref ? short(s.ref.entity) : ''))).toEqual(['x', 'f']);
  });

  it('patronymic is a flag of child-of bonds, true or absent', () => {
    const base = { target: P('x'), telling: M, sources: SRC };
    expect(BondSchema.safeParse({ ...base, bond: 'child-of', role: 'father', parentage: 'unstated', patronymic: true }).success).toBe(true);
    expect(issues(BondSchema.safeParse({ ...base, bond: 'child-of', role: 'father', parentage: 'unstated', patronymic: false }))).toEqual(['patronymic is true, or absent']);
    expect(issues(BondSchema.safeParse({ ...base, bond: 'ally-of', patronymic: true }))).toEqual(['patronymic belongs to child-of bonds, not ally-of']);
    expect(en.parentage.unstated).toBe('in a sense the text does not state');
  });
});

describe('incarnation, rebirth, priests, friends and twins', () => {
  const base = { target: P('x'), telling: M, sources: SRC };

  it('an incarnation may leave its portion unstated', () => {
    expect(BondSchema.parse({ ...base, bond: 'incarnation-of' })).not.toHaveProperty('portion');
    const family = deriveKinship([person('form', [bond('incarnation-of', 'deity')]), person('part', [bond('incarnation-of', 'deity', { portion: 'partial' })]), person('died', [bond('reborn-as', 'born')])]);
    // The deity goes on existing beside the form it takes; the one who dies is reborn as another.
    expect(family.get(P('deity'))!.ties.map((t) => [t.bond, t.direction, short(t.id), t.portion])).toEqual([['incarnation-of', 'inbound', 'form', undefined], ['incarnation-of', 'inbound', 'part', 'partial']]);
    expect(family.get(P('born'))!.ties.map((t) => [t.bond, t.direction, short(t.id)])).toEqual([['reborn-as', 'inbound', 'died']]);
  });

  it('a family priest is a one-way bond, and a friend a symmetric one beside the sworn friend', () => {
    const family = deriveKinship([person('priest', [bond('purohita-of', 'king')]), person('king', [bond('friend-of', 'ally'), bond('sworn-friend-of', 'ally')])]);
    expect(family.get(P('king'))!.ties.map((t) => [t.bond, t.direction, short(t.id)])).toEqual([['sworn-friend-of', 'outbound', 'ally'], ['purohita-of', 'inbound', 'priest'], ['friend-of', 'outbound', 'ally']]);
    for (const labels of [en, hi]) expect(Object.keys(labels.bond)).toEqual([...BOND_KINDS]);
    expect([en.bond['purohita-of'], en.bondInbound['purohita-of'], en.bond['friend-of']]).toEqual(['family priest of', 'has as family priest', 'friend of']);
  });

  it('a twin the text names without naming the parents is a kin-of bond with relation twin', () => {
    expect(KIN_RELATIONS).toContain('twin');
    expect(BondSchema.safeParse({ ...base, bond: 'kin-of', relation: 'twin' }).success).toBe(true);
    const checked = [{ id: P('a'), type: 'person', relations: [], bonds: [bond('kin-of', 'b', { relation: 'twin' }), bond('kin-of', 'b', { relation: 'sibling' })] }, { id: P('b'), type: 'person', relations: [] }];
    expect(checkBonds(checked, new Set([M]))).toEqual([]);
    // Twins with named parents are siblings by their parents, and the twin bond adds what the parents cannot say.
    const twins = [{ id: P('a'), type: 'person', relations: [], bonds: [child('f', 'father', 'birth'), child('m', 'mother', 'birth'), bond('kin-of', 'b', { relation: 'twin' })] }, { id: P('b'), type: 'person', relations: [], bonds: [child('f', 'father', 'birth'), child('m', 'mother', 'birth')] }, { id: P('f'), type: 'person', relations: [] }, { id: P('m'), type: 'person', relations: [] }];
    expect(checkBonds(twins, new Set([M]))).toEqual([]);
    expect(deriveKinship(twins).get(P('b'))!.ties).toMatchObject([{ bond: 'kin-of', relation: 'twin', direction: 'inbound', id: P('a') }]);
    expect([en.kinRelation.twin, en.kinRelationInbound.twin, hi.kinRelation.twin]).toEqual(['twin', 'twin', 'जुड़वाँ']);
  });
});

describe('catalogues', () => {
  const byId = (people: BondHolder[]) => new Map(people.map((p) => [p.id, p]));

  it("gives name-only members the catalogue's shared bonds, and entities only their own", () => {
    expect(of('blind').children.map((l) => short(l.id))).toEqual(['#c3', '#c4', 'b1', 'b2']);
    expect(of('blind').children[0]).toMatchObject({ parentage: 'birth', sources: [source], authored: { on: C3, index: 0 } });
    expect(parseNodeRef(C3)).toEqual({ lineage: 'lineage.hundred', node: 'c3' });
    expect(parseNodeRef(P('b1'))).toBeNull();
    // A name-only son is a full sibling of the entity sons.
    expect(of('b1').siblings.find((l) => l.id === C3)).toMatchObject({ term: 'full-sibling' });
    expect(ids(of(C4).siblings)).toEqual(['#c3', 'b1', 'b2']);
    expect(catalogueHolders([VERSE, PROSE])).toEqual([]);
  });

  it('agrees when every entity member states the shared bonds itself', () => {
    expect(catalogueDisagreements(HUNDRED, byId(PEOPLE))).toEqual([]);
    expect(catalogueDisagreements(VERSE, byId(PEOPLE))).toEqual([]);
  });

  it('reports an entity member that does not carry a shared bond, or states it differently', () => {
    const missing = PEOPLE.map((p) => (p.id === P('b2') ? { ...p, bonds: p.bonds.filter((b) => b.role !== 'mother') } : p));
    expect(catalogueDisagreements(HUNDRED, byId(missing))).toEqual([
      { entity: P('b2'), message: 'the catalogue gives every member the bond child-of -> person.wife3 (mother, birth) in telling main, and person.b2 does not carry it; an entity in a catalogue states its own bonds' },
    ]);
    const differs = PEOPLE.map((p) => (p.id === P('b1') ? { ...p, bonds: p.bonds.map((b) => (b.role === 'father' ? { ...b, parentage: 'legal' as const } : b)) } : p));
    expect(catalogueDisagreements(HUNDRED, byId(differs))).toEqual([
      { entity: P('b1'), message: 'the catalogue gives every member the bond child-of -> person.blind (father, birth) in telling main, and person.b1 states it as child-of -> person.blind (father, legal); make the two agree' },
    ]);
  });

  it('does not accept the bond in another telling, or from a speaker, as agreement', () => {
    const inVariant = PEOPLE.map((p) => (p.id === P('b1') ? { ...p, bonds: p.bonds.map((b) => ({ ...b, telling: V })) } : p));
    expect(catalogueDisagreements(HUNDRED, byId(inVariant)).map((d) => d.entity)).toEqual([P('b1'), P('b1')]);
    const spoken = PEOPLE.map((p) => (p.id === P('b1') ? { ...p, bonds: p.bonds.map((b) => ({ ...b, speaker: P('sage') })) } : p));
    expect(catalogueDisagreements(HUNDRED, byId(spoken))).toHaveLength(2);
  });

  it('checks the shape of a catalogue and of a recitation', () => {
    const base = { id: 'lineage.a-list', house: 'house.fixture', telling: M, context: 'A list of names given together.', source, review };
    const node = (key: string, extra: object = {}) => ({ node: key, name: { en: key }, ...extra });
    expect(LineageSchema.safeParse({ ...base, kind: 'catalogue', members: [node('a')] }).success).toBe(true);
    expect(issues(LineageSchema.safeParse({ ...base, kind: 'catalogue', members: [node('a'), node('b', { link: 'child' })] }))).toEqual(['a catalogue lists names side by side: link and parent belong to a recitation, not to b']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child' })], sharedBonds: [{ bond: 'ally-of', target: P('x') }] }))).toEqual(['sharedBonds belong to a catalogue; in a recitation each member says how it follows']);
    expect(issues(LineageSchema.safeParse({ ...base, kind: 'catalogue', members: [node('a')], sharedBonds: [{ bond: 'child-of', target: P('x') }] }))).toHaveLength(2);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a')] }))).toEqual(['a lineage has at least two members']);
    expect(LineageSchema.safeParse({ ...base, house: 'polity.some-house', members: [node('a'), node('b', { link: 'son' })] }).success).toBe(true);
    expect(LineageSchema.safeParse({ ...base, house: 'a-house', members: [node('a'), node('b', { link: 'son' })] }).success).toBe(false);
  });
});

describe('branching recitations', () => {
  const base = { id: 'lineage.a-line', house: 'house.fixture', telling: M, context: 'A line of an invented house.', source, review };
  const node = (key: string, extra: object = {}) => ({ node: key, name: { en: key }, ...extra });

  it('a member follows the member before it, or the earlier member its parent names', () => {
    expect(parentKey(VERSE, 0)).toBeUndefined();
    expect(parentKey(VERSE, 4)).toBe(P('king'));
    expect(parentKey(VERSE, 5)).toBe(P('king'));
    expect(parentKey(HUNDRED, 1)).toBeUndefined();
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', parent: 'c' }), node('c', { link: 'child' })] }))).toEqual(['parent c is not a member listed before b']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', parent: 'b' })] }))).toEqual(['member b is not its own parent']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a', { parent: 'b' }), node('b', { link: 'child' })] }))).toEqual(['the first member follows nobody, so it has no parent']);
  });

  it('the links child and son say the same, and both are held to a child-of bond', () => {
    expect(LINEAGE_LINKS).toEqual(['son', 'successor', 'descendant', 'child']);
    expect(LINEAGE_LINKS.filter(isChildLink)).toEqual(['son', 'child']);
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    expect(checkLineages(LINEAGES, entities, new Set([M]), new Set(['house.fixture']))).toEqual([]);
    for (const link of ['child', 'son'] as const) {
      const wrong = lineage({ id: 'lineage.wrong', context: 'A line that makes a cousin a child.', members: [{ entity: P('king') }, { entity: P('heir'), link: 'child' }, { entity: P('b1'), link, parent: P('king') }] });
      expect(checkLineages([wrong], entities, new Set([M]), new Set(['house.fixture'])).map((x) => x.message)).toEqual([
        `members[2]: person.b1 follows person.king as its ${link}, but person.b1 has no child-of bond to person.king in telling main (its birth father there is person.blind); a lineage never creates a bond, so author the bond on the entity, or use link successor or descendant`,
      ]);
    }
  });

  it('a mother the passage names is an entity with a bond, a member of the lineage, or a bare name', () => {
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', mother: { node: 'b' } })] }))).toEqual(['member b is not its own mother']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', mother: { node: 'z' } })] }))).toEqual(['mother names node z, which is not a member of this lineage; give her name instead']);
    expect(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', mother: { name: { en: 'A queen' } } })] }).success).toBe(true);
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    const wrong = lineage({ id: 'lineage.wrong', context: 'A line that names the wrong mother.', members: [{ entity: P('oldking') }, { entity: P('king'), link: 'child', mother: { entity: P('queen1') } }] });
    expect(checkLineages([wrong], entities, new Set([M]), new Set(['house.fixture'])).map((x) => x.message)).toEqual([
      'members[1]: the lineage names person.queen1 as the mother of person.king, but person.king has no child-of bond to person.queen1 as mother in telling main; a lineage never creates a bond, so author the bond on the entity',
    ]);
    // A name-only member has no bonds to hold its mother or begetter to, but an entity it names must still be a person of the archive.
    const named = (ref: object) => lineage({ id: 'lineage.named', context: 'A line whose name-only member names its parents.', members: [{ entity: P('king') }, node('nx', { link: 'child', mother: ref, begetter: ref })] });
    const check = (ref: object, more: [string, string][] = []) => checkLineages([named(ref)], new Map([...entities, ...more.map(([id, type]) => [id, { id, type }] as const)]), new Set([M]), new Set(['house.fixture'])).map((x) => x.message);
    expect(check({ entity: P('queen1') })).toEqual([]);
    expect(check({ entity: P('nobody') })).toEqual(['members[1]: mother: unknown entity person.nobody', 'members[1]: begetter: unknown entity person.nobody']);
    expect(check({ entity: P('place') }, [[P('place'), 'place']])).toEqual(['members[1]: mother: person.place is a place; a mother is a person', 'members[1]: begetter: person.place is a place; a begetter is a person']);
  });

  it('a begetter the passage names beside the line is an entity with a begetter or divine bond, a member, or a bare name', () => {
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    const line = (begetter: object) => lineage({ id: 'lineage.raised', context: 'A line in which a seer raises up a son for the king.', members: [{ entity: P('king') }, { entity: P('heir'), link: 'child', begetter }] });
    const problems = (begetter: object) => checkLineages([line(begetter)], entities, new Set([M]), new Set(['house.fixture'])).map((x) => x.message);
    expect(problems({ entity: P('sage') })).toEqual([]);
    expect(problems({ name: { en: 'A seer' } })).toEqual([]);
    // The king is his father in law, not his begetter, and a god who begot another is not his either.
    expect(problems({ entity: P('king') })).toEqual(['members[1]: the lineage names person.king as the begetter of person.heir, but person.heir has no child-of bond to person.king of parentage begetter or divine in telling main; a lineage never creates a bond, so author the bond on the entity']);
    expect(problems({ entity: P('god1') })).toHaveLength(1);
    expect(problems({ entity: P('nobody') })).toEqual(['members[1]: begetter: unknown entity person.nobody']);
    const divine = lineage({ id: 'lineage.raised', context: 'A line in which a god begets a son for the heir.', members: [{ entity: P('heir') }, { entity: P('a1'), link: 'child', begetter: { entity: P('god1') } }] });
    expect(checkLineages([divine], entities, new Set([M]), new Set(['house.fixture']))).toEqual([]);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', begetter: { node: 'b' } })] }))).toEqual(['member b is not its own begetter']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('b', { link: 'child', begetter: { node: 'z' } })] }))).toEqual(['begetter names node z, which is not a member of this lineage; give his name instead']);
    expect(issues(LineageSchema.safeParse({ ...base, kind: 'catalogue', members: [node('a', { begetter: { name: { en: 'A seer' } } })] }))).toEqual(['a begetter stands beside the member a recitation member follows; a is in a catalogue, whose members share their bonds']);
    // The way up names him on the step he belongs to.
    const [path] = ancestryPaths(kin, [line({ entity: P('sage') })], P('heir'), M);
    expect(path.steps[1].via).toEqual({ kind: 'lineage', lineage: 'lineage.raised', link: 'child', begetter: { entity: P('sage') } });
  });

  it('a house is a row of the registry, and an entity id is still accepted', () => {
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    expect(checkLineages([PROSE], entities, new Set([M])).map((x) => x.message)).toEqual(['house: unknown house house.fixture; houses are registered in content/houses.yaml']);
    expect(checkLineages([{ ...PROSE, house: 'polity.no-house' }], entities, new Set([M])).map((x) => x.message)).toEqual(['house: unknown entity polity.no-house']);
  });

  it('aligns recitations by alignKey where one names an entity and the other only a name', () => {
    const first = lineage({ id: 'lineage.first', context: 'The first of two aligned lines.', members: [node('a'), node('b', { link: 'child' }), { entity: P('king'), link: 'child' }] });
    const second = lineage({ id: 'lineage.second', context: 'The second of two aligned lines.', members: [node('a'), node('bee', { link: 'child', alignKey: 'b' }), node('the-king', { link: 'child', alignKey: 'k' })] });
    const third = lineage({ id: 'lineage.third', context: 'The third of two aligned lines.', members: [node('a'), { entity: P('king'), link: 'descendant', alignKey: 'k' }] });
    const aligned = alignLineages('house.fixture', [first, second, HUNDRED]);
    // A catalogue has no order of descent and is no column.
    expect(aligned.lineages).toEqual(['lineage.first', 'lineage.second']);
    expect(aligned.rows.map((r) => [r.key, r.cells.map((c) => c?.position ?? null)])).toEqual([['a', [1, 1]], ['b', [2, 2]], [P('king'), [3, null]], ['k', [null, 3]]]);
    // With the key on both, the entity and the bare name share one row, which links the entity.
    const joined = alignLineages('house.fixture', [second, third]);
    expect(joined.rows.map((r) => [r.key, r.entity, r.cells.map((c) => c?.position ?? null)])).toEqual([['a', false, [1, 1]], ['b', false, [2, null]], [P('king'), true, [3, 2]]]);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a', { alignKey: 'x' }), node('b', { link: 'child', alignKey: 'x' })] }))).toEqual(['member b aligns as x, as member a does; two members of one lineage never share an alignment row']);
    // An alignKey may not take the key of another member, in either order: the two would share one row and one cell.
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('besh'), node('beshan', { link: 'child', alignKey: 'besh' })] }))).toEqual(['member beshan aligns as besh, as member besh does; two members of one lineage never share an alignment row']);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('beshan', { alignKey: 'besh' }), node('besh', { link: 'child' })] }))).toEqual(['member besh aligns as besh, as member beshan does; two members of one lineage never share an alignment row']);
    // A figure named twice is reported once, as named twice.
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), node('a', { link: 'child' })] }))).toEqual(['node a appears twice; a lineage names each figure once']);
  });

  it('joins a name-only member to the entity another recitation names, through an alignKey that is the entity id', () => {
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    const houses = new Set(['house.fixture']);
    const check = (...ls: LineageLike[]) => checkLineages(ls, entities, new Set([M]), houses).map((x) => x.message);
    const named = lineage({ id: 'lineage.named', context: 'A line that names the king.', members: [node('a'), { entity: P('king'), link: 'descendant' }] });
    const bare = lineage({ id: 'lineage.bare', context: 'A line that only gives his name.', members: [node('a'), node('the-king', { link: 'descendant', alignKey: P('king') })] });
    expect(check(named, bare)).toEqual([]);
    // One row for the king, linked to his page, with a cell in each recitation.
    expect(alignLineages('house.fixture', [named, bare]).rows.map((r) => [r.key, r.entity, r.cells.map((c) => c?.position ?? null)])).toEqual([['a', false, [1, 1]], [P('king'), true, [2, 2]]]);
    // Even where no recitation names him as a member, the row links him.
    expect(alignLineages('house.fixture', [bare]).rows[1]).toMatchObject({ key: P('king'), entity: true });
  });

  it('keeps one row per entity across the recitations of a house', () => {
    const entities = new Map(PEOPLE.map((p) => [p.id, { ...p, type: 'person' }]));
    const check = (...ls: LineageLike[]) => checkLineages(ls, entities, new Set([M]), new Set(['house.fixture'])).map((x) => x.message);
    const plain = lineage({ id: 'lineage.plain', context: 'A line that names the king.', members: [node('a'), { entity: P('king'), link: 'descendant' }] });
    // The same entity under another key in a second recitation would be two rows.
    const rekeyed = lineage({ id: 'lineage.rekeyed', context: 'A line that keys the king anew.', members: [node('a'), { entity: P('king'), link: 'descendant', alignKey: 'k' }] });
    expect(check(plain, rekeyed)).toEqual([`members[1]: ${P('king')} aligns as k here and as ${P('king')} in lineage.plain; an entity has one alignment key in every recitation of house house.fixture`]);
    // One key for two entities would put the second under the first's name.
    const other = lineage({ id: 'lineage.other', context: 'A line that keys the heir as k.', members: [node('a'), { entity: P('heir'), link: 'descendant', alignKey: 'k' }] });
    expect(check(rekeyed, other)).toEqual([`members[1]: alignment key k stands for ${P('heir')} here and for ${P('king')} in lineage.rekeyed; one alignment key stands for one entity in house house.fixture`]);
    // A name pointed at the king while the king is keyed k elsewhere would also split him.
    const pointed = lineage({ id: 'lineage.pointed', context: 'A line that only gives his name.', members: [node('a'), node('the-king', { link: 'descendant', alignKey: P('king') })] });
    expect(check(rekeyed, pointed)).toEqual([`members[1]: ${P('king')} aligns as ${P('king')} here and as k in lineage.rekeyed; an entity has one alignment key in every recitation of house house.fixture`]);
    // Another house is another comparison.
    expect(check(plain, { ...rekeyed, house: 'house.fixture-other' }).filter((m) => m.includes('alignment key'))).toEqual([]);
    // The entity an alignKey names exists and is a person; an entity member aligns by its own id.
    expect(check(lineage({ id: 'lineage.ghost', context: 'A line that points at nobody.', members: [node('a'), node('b', { link: 'descendant', alignKey: P('nobody') })] }))).toEqual([`members[1]: alignKey: unknown entity ${P('nobody')}`]);
    expect(issues(LineageSchema.safeParse({ ...base, members: [node('a'), { entity: P('king'), link: 'descendant', alignKey: P('heir') }] }))).toEqual([`entity ${P('king')} aligns by its own id; an alignKey on an entity member is a node key`]);
  });
});

describe('ancestry', () => {
  const trail = (path: AncestryPath) => path.steps.map((s) => ('entity' in s.ref ? short(s.ref.entity) : `#${s.ref.node}`));
  const paths = (id: string, telling = M, lineages = LINEAGES) => ancestryPaths(kin, lineages, id.includes('#') ? id : P(id), telling);

  it('walks bonds up to the first member of a recitation, then the recitation to its root', () => {
    const found = paths('a1');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ lineage: 'lineage.verse', complete: true });
    expect(trail(found[0])).toEqual(['a1', 'heir', 'king', 'oldking', '#n2', '#n1']);
    const [self, heir, king, oldking, n2] = found[0].steps;
    expect(self.via).toBeUndefined();
    // The line runs through the father in law; the divine begetter and the mother stand alongside.
    expect(heir.via).toMatchObject({ kind: 'bond', role: 'father', parentage: 'legal', telling: M, sources: SRC });
    expect(heir.alongside.map((l) => [short(l.id), l.parentage])).toEqual([['god1', 'divine'], ['wife1', 'birth']]);
    expect(king.via).toEqual({ kind: 'lineage', lineage: 'lineage.verse', link: 'child', locator: '1.9' });
    expect(oldking.via).toMatchObject({ kind: 'lineage', link: 'child', mother: { entity: P('oldqueen') } });
    expect(n2.via).toMatchObject({ link: 'descendant' });
    expect(n2.ref).toEqual({ lineage: 'lineage.verse', node: 'n2', name: { en: 'Second' } });
  });

  it('follows a branch of a recitation to the member it names as parent', () => {
    // blind is listed after heir and follows king, not heir.
    const [path] = paths('b1');
    expect(trail(path)).toEqual(['b1', 'blind', 'king', 'oldking', '#n2', '#n1']);
    expect(path.steps[1].via).toMatchObject({ kind: 'bond', parentage: 'birth' });
    expect(path.steps[1].alongside.map((l) => l.id)).toEqual([P('wife3')]);
  });

  it('gives one path per recitation where two recitations of a house disagree', () => {
    const found = paths('king');
    expect(found.map((p) => [p.lineage, trail(p)])).toEqual([
      ['lineage.verse', ['king', 'oldking', '#n2', '#n1']],
      ['lineage.prose', ['king', 'oldking', '#nx', '#n1']],
    ]);
    // The two also differ on how oldking follows the name above him.
    expect(found.map((p) => (p.steps[2].via as { link: string }).link)).toEqual(['descendant', 'successor']);
    expect(found.every((p) => p.complete)).toBe(true);
  });

  it('prefers the father in law to the begetter, and shows the begetter alongside', () => {
    // The prose genealogy stops at king, so with it alone the walk from b1 crosses blind by bond: father in law king, begetter sage.
    const [path] = paths('b1', M, [PROSE]);
    expect(trail(path)).toEqual(['b1', 'blind', 'king', 'oldking', '#nx', '#n1']);
    expect(path.steps[2].via).toMatchObject({ kind: 'bond', parentage: 'legal' });
    expect(path.steps[2].alongside.map((l) => [short(l.id), l.parentage])).toEqual([['sage', 'begetter'], ['queen2', 'birth']]);
    expect(path.lineage).toBe('lineage.prose');
  });

  it('ends incomplete when the bonds reach no recitation, and follows the telling it is asked for', () => {
    const found = paths('found');
    expect(found).toHaveLength(1);
    expect(found[0].complete).toBe(false);
    expect(found[0].lineage).toBeUndefined();
    // No narrator gives him a father in law, so the line runs through the divine father; the foster parents are not on it.
    expect(trail(found[0])).toEqual(['found', 'god0']);
    expect(found[0].steps[1].alongside.map((l) => l.id)).toEqual([P('wife1')]);
    expect(trail(paths('found', V)[0])).toEqual(['found', 'driver']);
    expect(paths('nobody')).toEqual([{ steps: [{ ref: { entity: P('nobody') }, alongside: [] }], complete: false }]);
  });

  it('starts from a name-only member of a recitation, and a catalogue has no line to follow', () => {
    expect(paths(nodeRef('lineage.prose', 'nx')).map((p) => [p.lineage, trail(p), p.complete])).toEqual([['lineage.prose', ['#nx', '#n1'], true]]);
    expect(paths(C3)).toEqual([]);
  });

  it('stops instead of looping when bonds form a cycle', () => {
    const loop = deriveKinship([person('x', [child('y', 'father', 'birth')]), person('y', [child('x', 'father', 'birth')])]);
    const [path] = ancestryPaths(loop, [], P('x'), M);
    expect(trail(path)).toEqual(['x', 'y']);
    expect(path.complete).toBe(false);
  });
});

describe('origin, sequence and battle', () => {
  const g = epicGraph();
  const raw = (id: string) => structuredClone(g.entities.get(id)!) as unknown as Record<string, unknown>;

  it('an origin says how a figure comes into the world, in one telling, at a cited place', () => {
    const origin = { mode: 'fire-altar', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.46' }] };
    expect(OriginSchema.safeParse(origin).success).toBe(true);
    expect(OriginSchema.safeParse({ ...origin, mode: 'furrow' }).success).toBe(false);
    expect(issues(OriginSchema.safeParse({ ...origin, sources: [] }))).toEqual(['an origin cites where its telling says so: at least one source with a locator']);
    expect(OriginSchema.safeParse({ ...origin, sources: [EDITION] }).success).toBe(false);
    expect(issues(EntitySchema.safeParse({ ...raw('event.fixture-war'), origin }))).toEqual(['origin says how a person comes into the world, and event.fixture-war is a event']);
    // The fixture holds every mode.
    expect([...new Set([...g.entities.values()].flatMap((e) => (e.origin ? [e.origin.mode] : [])))].sort()).toEqual([...ORIGIN_MODES].sort());
  });

  it('a figure found in a furrow comes from the earth, a mode of its own', () => {
    expect(ORIGIN_MODES).toContain('earth');
    expect(en.originMode.earth).toBe('born from the earth');
    expect(hi.originMode.earth).toBe('धरती से जन्म');
    expect(g.entities.get(f('elin'))!.origin).toMatchObject({ mode: 'earth', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.90' }] });
    expect(OriginSchema.safeParse({ mode: 'earth', telling: MAIN, sources: [{ id: EDITION, locator: '1.1.90' }] }).success).toBe(true);
  });

  it('the telling and sources of an origin are checked like a bond', () => {
    const errors = (change: (r: ContentRecords) => void) => {
      const records = structuredClone(epicRecords());
      change(records);
      return assembleContent(records, []).errors.map((e) => e.message);
    };
    const lera = (r: ContentRecords) => r.entities.find((e) => e.data.id === f('lera'))!.data;
    expect(errors((r) => void (lera(r).origin!.telling = 'no-such-telling'))).toEqual(['origin: unknown telling no-such-telling; tellings are registered in content/tellings.yaml']);
    expect(errors((r) => void (lera(r).origin!.sources[0].id = 'src.nobody-1900-nothing'))).toEqual(['origin: unknown source src.nobody-1900-nothing']);
    expect(errors((r) => void (lera(r).origin!.sources[0].locator = '1.1.91'))).toEqual([`origin: ${EDITION}: locator "1.1.91" cites verse 1.1.91, and that chapter has 90 verses`]);
  });

  it('a sequence places an entity in its story, within a corpus it belongs to', () => {
    expect(g.entities.get('event.fixture-war-day-01')!.sequence).toEqual({ corpus: 'fixture-epic', book: 2, order: 2, epicYear: 0 });
    expect(issues(EntitySchema.safeParse({ ...raw(f('garen')), sequence: { corpus: 'another', book: 1, order: 1 } }))).toEqual(["sequence is in corpus another, which is not among the entity's corpus values"]);
    expect(EntitySchema.safeParse({ ...raw(f('garen')), sequence: { corpus: 'fixture-epic', book: 0, order: 1 } }).success).toBe(false);
  });

  it('a battle day names its commanders and formations, on an event', () => {
    const day = g.entities.get('event.fixture-war-day-01')!;
    expect(day.battle).toMatchObject({ day: 1, commanders: [{ side: 'fixture-lunar', person: f('garen') }, { side: 'fixture-rival', person: f('tovan') }] });
    expect(day.battle!.formations.map((x) => [x.side, x.name, x.sources[0].locator])).toEqual([['fixture-lunar', 'Fixture wedge', '1.1.87'], ['fixture-rival', 'Fixture crescent', '1.1.88']]);
    expect(issues(BattleSchema.safeParse({ day: 1, commanders: [{ side: 'a', person: P('x') }, { side: 'a', person: P('x') }] }))).toEqual(['person.x is listed twice as a commander of a']);
    expect(issues(EntitySchema.safeParse({ ...raw(f('garen')), battle: { day: 1 } }))).toEqual([`a battle block belongs on the event that is that day, and ${f('garen')} is a person`]);
    // The deaths of the day are slain-by bonds that name it.
    const kinship = kinshipOf(g);
    expect(kinship.get(f('tovan'))!.ties.filter((t) => t.event === day.id).map((t) => [t.bond, t.id])).toEqual([['slain-by', f('ivar')]]);
  });

  it('the persons and concepts of a battle block exist', () => {
    const errors = (change: (battle: NonNullable<Entity['battle']>) => void) => {
      const records = structuredClone(epicRecords());
      change(records.entities.find((e) => e.data.id === 'event.fixture-war-day-01')!.data.battle!);
      return assembleContent(records, []).errors.map((e) => e.message);
    };
    expect(errors((b) => void (b.commanders[0].person = P('nobody')))).toEqual(['battle.commanders[0]: unknown entity person.nobody']);
    expect(errors((b) => void (b.formations[0].concept = 'concept.no-such-array'))).toEqual(['battle.formations[0]: unknown entity concept.no-such-array']);
    expect(errors((b) => void (b.formations[0].sources[0].locator = '9.1.1'))).toEqual([expect.stringContaining('battle.formations[0]: locator "9.1.1" does not fit the locator scheme')]);
  });

  it('a journey is a route kind', () => {
    const route = { label: 'An exile', kind: 'journey', path: [[77, 28], [78, 27]], grade: 'D', sources: [EDITION] };
    expect(RouteSchema.safeParse(route).success).toBe(true);
    expect(en.routeKind.journey).toBe('journey');
    expect(Object.keys(hi.routeKind)).toEqual(Object.keys(en.routeKind));
  });
});

describe('registries: corpora, houses and tellings', () => {
  const g = epicGraph();
  const errors = (change: (r: ContentRecords) => void) => {
    const records = structuredClone(epicRecords());
    change(records);
    return assembleContent(records, []).errors.map((e) => `${e.file}: ${e.message}`);
  };
  const root = 'e2e/fixtures/content';

  it('loads the Fixture epic with its registries', () => {
    expect(g.errors).toEqual([]);
    expect(g.warnings).toEqual([]);
    // The real registry's mahabharata row comes with the Fixture epic, whose entities list that corpus second.
    expect([...g.corpora.keys()]).toEqual(['fixture-epic', 'mahabharata']);
    expect([...g.houses.keys()]).toEqual([LUNAR, RIVAL]);
    expect([...g.datingProfiles.keys()]).toEqual(['fixture-war']);
    expect([...g.tellings.keys()]).toEqual([MAIN, VARIANT]);
    expect(g.lineages.map((l) => [l.id, l.kind, l.house])).toEqual([
      ['lineage.fixture-lunar-prose', 'recitation', LUNAR],
      ['lineage.fixture-lunar-verse', 'recitation', LUNAR],
      ['lineage.fixture-rival-sons', 'catalogue', RIVAL],
    ]);
  });

  it('checks the shape of a corpus, a house and a telling', () => {
    expect(CorpusSchema.safeParse({ id: 'a-saga', label: 'A saga' }).success).toBe(true);
    expect(CorpusSchema.safeParse({ id: 'A Saga', label: 'A saga' }).success).toBe(false);
    const house = { id: 'house.a-house', label: 'A house', corpus: 'a-saga' };
    expect(HouseSchema.safeParse(house).success).toBe(true);
    expect(HouseSchema.safeParse({ ...house, id: 'polity.a-house' }).success).toBe(false);
    expect(HouseSchema.safeParse({ ...house, polity: 'polity.a-kingdom', polityNote: 'The kingdom of history bears the same name.' }).success).toBe(true);
    expect(HouseSchema.safeParse({ ...house, polity: 'person.a-king' }).success).toBe(false);
    expect(issues(HouseSchema.safeParse({ ...house, polityNote: 'The kingdom of history bears the same name.' }))).toEqual(['polityNote explains the polity the house points at; give polity too']);
    expect(TellingSchema.safeParse({ id: 'a-telling', label: 'A telling', family: 'critical', corpus: 'a-saga', editions: [EDITION] }).success).toBe(true);
    expect(TELLING_FAMILIES).toEqual(['valmiki', 'epic-purana', 'sanskrit-later', 'regional', 'jain', 'buddhist', 'southeast-asian', 'folk', 'critical', 'recension', 'vulgate', 'epic-supplement', 'purana', 'vedic', 'persian', 'modern']);
    for (const family of TELLING_FAMILIES) expect(TellingSchema.safeParse({ id: 'a-telling', label: 'A telling', family, editions: [EDITION] }).success, family).toBe(true);
    expect(ClusterSchema.safeParse({ id: 'a-saga', label: 'A saga', summary: 'The figures of a saga, drawn as one mark.', hub: '/archive', corpus: 'a-saga', kind: 'person', rule: 'traditional-only' }).success).toBe(true);
  });

  it('every corpus a record names is registered', () => {
    expect(errors((r) => void r.corpora!.splice(0))).toEqual(expect.arrayContaining([
      `${root}/tellings.yaml: unknown corpus fixture-epic; corpora are registered in content/corpora.yaml`,
      `${root}/houses.yaml: unknown corpus fixture-epic; corpora are registered in content/corpora.yaml`,
      `${root}/dating-profiles.yaml: unknown corpus fixture-epic; corpora are registered in content/corpora.yaml`,
      `${root}/clusters.yaml: unknown corpus fixture-epic; corpora are registered in content/corpora.yaml`,
      `${root}/entities/person/fixture-garen.yaml: corpus: unknown corpus fixture-epic; corpora are registered in content/corpora.yaml`,
    ]));
    expect(errors((r) => void r.corpora!.push({ ...r.corpora![0] }))).toEqual([`${root}/corpora.yaml: duplicate corpus id fixture-epic`]);
    expect(errors((r) => void r.houses!.push({ ...r.houses![0] }))).toEqual([`${root}/houses.yaml: duplicate house id ${LUNAR}`]);
  });

  it('a house may point at a polity that exists, and a lineage at a house that is registered', () => {
    expect(errors((r) => void (r.houses![0].data.polity = 'polity.no-such-kingdom'))).toEqual([`${root}/houses.yaml: polity: unknown entity polity.no-such-kingdom`]);
    expect(errors((r) => void (r.lineages![0].house = 'house.no-such-house'))).toEqual([`${root}/lineages/fixture-lunar-prose.yaml: house: unknown house house.no-such-house; houses are registered in content/houses.yaml`]);
  });

  it("a house's root is a person of its corpus, and the root of one house at most", () => {
    const house = { id: 'house.a-house', label: 'A house', corpus: 'a-saga' };
    expect(HouseSchema.safeParse({ ...house, root: 'person.a-king' }).success).toBe(true);
    expect(issues(HouseSchema.safeParse({ ...house, root: 'polity.a-kingdom' }))).toEqual(['a root is a person entity id, such as person.something']);
    expect(errors((r) => void (r.houses![1].data.root = f('garen')))).toEqual([]);
    expect(errors((r) => void (r.houses![1].data.root = f('no-such-person')))).toEqual([`${root}/houses.yaml: root: unknown entity ${f('no-such-person')}`]);
    // Past the schema, as a re-imported record would be: an entity that is not a person.
    expect(errors((r) => void (r.houses![1].data.root = 'event.fixture-war'))).toEqual([`${root}/houses.yaml: root: event.fixture-war is not a person`]);
    expect(
      errors((r) => {
        r.corpora!.push({ file: `${root}/corpora.yaml`, data: { id: 'another-saga', label: 'Another saga' } });
        Object.assign(r.houses![1].data, { corpus: 'another-saga', root: f('garen') });
      }),
    ).toEqual([`${root}/houses.yaml: root: ${f('garen')} is not of corpus another-saga, the house's corpus`]);
    expect(
      errors((r) => {
        r.houses![0].data.root = f('garen');
        r.houses![1].data.root = f('garen');
      }),
    ).toEqual([`${root}/houses.yaml: root: ${f('garen')} is already the root of ${LUNAR}; a person is the root of one house at most`]);
  });

  it('a corpus has one default telling, and the registry lists its own default first', () => {
    expect(defaultTelling(g.tellings.values(), 'fixture-epic')?.id).toBe(MAIN);
    expect(defaultTelling(g.tellings.values(), 'another')).toBeUndefined();
    expect(errors((r) => void (r.tellings![1].data.default = true))).toEqual([`${root}/tellings.yaml: corpus fixture-epic has 2 default tellings (${MAIN}, ${VARIANT}); a corpus has one`]);
    // A default that belongs to no corpus is the registry's own, whatever the corpora mark.
    const withOwn = structuredClone(epicRecords());
    withOwn.tellings!.push({ file: `${root}/tellings.yaml`, data: { id: 'fixture-general', label: 'A telling of no corpus', family: 'purana', editions: [EDITION], default: true } });
    const graph = assembleContent(withOwn, []);
    expect(graph.errors).toEqual([]);
    expect([...graph.tellings.keys()]).toEqual(['fixture-general', MAIN, VARIANT]);
    const problems = checkRegistries({ corpora: g.corpora, tellings: new Map([['t', { id: 't', label: 'T', family: 'critical' as const, corpus: 'nowhere', editions: [EDITION] }]]), houses: new Map(), datingProfiles: new Map(), clusters: [] }, g.entities);
    expect(problems).toEqual([{ key: 'telling:t', message: 'unknown corpus nowhere; corpora are registered in content/corpora.yaml' }]);
  });

  it('gathers the corpus into its wheel cluster, since the profile gives only traditional datings', () => {
    const membership = clusterMembership(g.entities.values(), g.clusters);
    expect(g.clusters.map((c) => [c.id, c.rule])).toEqual([['fixture-epic', 'traditional-only']]);
    expect(membership.size).toBe(g.entities.size);
  });

  it('catalogue members of the fixture agree with their catalogue, and a disagreement is an error', () => {
    const kinship = kinshipOf(g);
    const sons = kinship.get(f('ulan'))!.children.map((l) => l.id);
    expect(sons).toEqual([nodeRef('lineage.fixture-rival-sons', 'fixture-fourth-son'), nodeRef('lineage.fixture-rival-sons', 'fixture-second-son'), nodeRef('lineage.fixture-rival-sons', 'fixture-third-son'), f('tovan')]);
    expect(errors((r) => void (r.entities.find((e) => e.data.id === f('tovan'))!.data.bonds![0].parentage = 'legal'))).toEqual([
      `${root}/lineages/fixture-rival-sons.yaml: ${f('tovan')}: the catalogue gives every member the bond child-of -> ${f('ulan')} (father, birth) in telling ${MAIN}, and ${f('tovan')} states it as child-of -> ${f('ulan')} (father, legal); make the two agree`,
    ]);
    expect(errors((r) => void (r.lineages![2].sharedBonds![0].target = P('nobody')))).toEqual(expect.arrayContaining([`${root}/lineages/fixture-rival-sons.yaml: sharedBonds[0]: unknown entity person.nobody`]));
  });

  it('exercises every parentage, bond kind and lineage link shape in the fixture root', () => {
    const bonds = [...g.entities.values()].flatMap((e) => e.bonds ?? []);
    expect([...new Set(bonds.flatMap((b) => (b.parentage ? [b.parentage] : [])))].sort()).toEqual([...PARENTAGES].sort());
    expect([...new Set(bonds.map((b) => b.bond))].sort()).toEqual([...BOND_KINDS].sort());
    expect([...new Set(bonds.flatMap((b) => (b.status ? [b.status] : [])))].sort()).toEqual(['conditional', 'contested', 'denied', 'foretold']);
    expect(bonds.some((b) => b.patronymic)).toBe(true);
    expect(bonds.some((b) => b.relation === 'twin')).toBe(true);
    expect(bonds.some((b) => b.speaker)).toBe(true);
    expect(bonds.some((b) => b.event)).toBe(true);
    expect(bonds.some((b) => b.portion)).toBe(true);
    expect(bonds.some((b) => b.marriage)).toBe(true);
    const members = g.lineages.flatMap((l) => l.members);
    for (const field of ['parent', 'mother', 'begetter', 'locator', 'alignKey'] as const) expect(members.some((m) => m[field] !== undefined), field).toBe(true);
  });
});

describe('dating profiles', () => {
  const g = epicGraph();
  const profile = g.datingProfiles.get('fixture-war')!;
  const raw = (): Record<string, unknown> => ({ ...structuredClone(profile) });

  it('expands a phase into one dating per reckoning, grade D, with the reckoning\'s sources', () => {
    expect(expandDatingProfile(profile, 'war')).toEqual([
      { method: 'traditional-puranic', range: { earliest: -2999, latest: -2999, precision: 'year', circa: false }, grade: 'D', label: 'Test fixture, an invented early reckoning', sources: [EDITION], note: 'An invented reckoning, so that the fixture has two that disagree.' },
      { method: 'traditional-siddhantic', range: { earliest: -2499, latest: -2499, precision: 'year', circa: false }, grade: 'D', label: 'Test fixture, an invented late reckoning', sources: [EDITION] },
    ]);
    expect(expandDatingProfile(profile, 'before-war')!.map((d) => [d.range.earliest, d.range.latest, d.range.precision, d.range.circa, d.label])).toEqual([
      [-3059, -3000, 'decade', true, 'The generations before the war (Test fixture, an invented early reckoning)'],
      [-2559, -2500, 'decade', true, 'The generations before the war (Test fixture, an invented late reckoning)'],
    ]);
    expect(expandDatingProfile(profile, 'no-such-phase')).toBeUndefined();
  });

  it('checks the shape of a profile', () => {
    expect(DatingProfileSchema.safeParse(raw()).success).toBe(true);
    const reckonings = profile.reckonings;
    expect(issues(DatingProfileSchema.safeParse({ ...raw(), reckonings: [reckonings[0], reckonings[0]] }))).toEqual(['duplicate id fixture-early']);
    expect(DatingProfileSchema.safeParse({ ...raw(), reckonings: [{ ...reckonings[0], method: 'radiocarbon' }] }).success).toBe(false);
    expect(issues(DatingProfileSchema.safeParse({ ...raw(), phases: [{ id: 'war', label: 'The war', from: 1, to: 1, anchor: true }] }))).toEqual(['the anchor phase is the anchor event itself: from 0, to 0']);
    expect(issues(DatingProfileSchema.safeParse({ ...raw(), phases: [{ id: 'late', label: 'Too late', from: 0, to: 6000 }] }))).toEqual(expect.arrayContaining([expect.stringContaining('phase late: range: datings after 2100 CE are not history')]));
  });

  it('the loader replaces a profile line with the datings and records where they came from', () => {
    const war = g.entities.get('event.fixture-war')!;
    expect(war.datingProfile).toEqual({ profile: 'fixture-war', phase: 'war' });
    expect(war.datings).toEqual(expandDatingProfile(profile, 'war'));
    const profiles = new Map<string, DatingProfile>([[profile.id, profile]]);
    const line = (datings: unknown[], extra: object = {}) => expandProfileLines({ id: 'event.x', datings, ...extra }, profiles);
    expect(line([{ profile: 'fixture-war', phase: 'war' }])).toMatchObject({ raw: { datingProfile: { profile: 'fixture-war', phase: 'war' }, datings: [{ method: 'traditional-puranic' }, { method: 'traditional-siddhantic' }] } });
    expect(line([{ method: 'radiocarbon' }])).toEqual({ raw: { id: 'event.x', datings: [{ method: 'radiocarbon' }] } });
    expect(line([{ profile: 'no-such', phase: 'war' }])).toEqual({ problems: ['datings[0]: unknown dating profile no-such; profiles are registered in content/dating-profiles.yaml'] });
    expect(line([{ profile: 'fixture-war', phase: 'no-such' }])).toEqual({ problems: ['datings[0]: dating profile fixture-war has no phase no-such; its phases are before-war, war, after-war'] });
    expect(line([{ profile: 'fixture-war', phase: 'war' }, { profile: 'fixture-war', phase: 'after-war' }])).toEqual({ problems: ['datings: 2 dating profile lines; an entity takes its traditional datings from one profile and one phase'] });
    expect(line([{ profile: 'fixture-war', phase: 'war' }], { datingProfile: { profile: 'fixture-war', phase: 'war' } })).toEqual({ problems: ['datingProfile is written by the loader; among the datings write the line { profile: <id>, phase: <id> } instead'] });
    // Each loaded dating remembers the line the author wrote: the profile's two datings come from line 1.
    expect(line([{ method: 'radiocarbon' }, { profile: 'fixture-war', phase: 'war' }, { method: 'luminescence' }])).toMatchObject({ datingIndex: [0, 1, 1, 2] });
  });

  it('names a dating by the line the author wrote, not its place among the expanded datings', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-profile-lines-'));
    try {
      fs.copyFileSync(path.join(E2E_FIXTURE_ROOT, 'dating-profiles.yaml'), path.join(root, 'dating-profiles.yaml'));
      fs.mkdirSync(path.join(root, 'sources'));
      fs.copyFileSync(path.join(E2E_FIXTURE_ROOT, 'sources', 'fixture-epic-edition.yaml'), path.join(root, 'sources', 'fixture-epic-edition.yaml'));
      fs.mkdirSync(path.join(root, 'entities', 'event'), { recursive: true });
      const war = fs.readFileSync(path.join(E2E_FIXTURE_ROOT, 'entities', 'event', 'fixture-war.yaml'), 'utf8');
      const withDating = (id: string, dating: string) => war.replace('id: event.fixture-war', `id: event.${id}`).replace('  - { profile: fixture-war, phase: war }\n', `  - { profile: fixture-war, phase: war }\n  - ${dating}\n`);
      // Line 1 is written by hand with a grade that does not exist: the schema problem names line 1, not the third dating.
      fs.writeFileSync(path.join(root, 'entities', 'event', 'fixture-bad-grade.yaml'), withDating('fixture-bad-grade', '{ method: archaeological-radiocarbon, range: { earliest: "3000 BCE", latest: "2500 BCE", precision: century, circa: true }, grade: Z, sources: [src.fixture-epic-edition] }'));
      // Line 1 cites a source nobody registered: the citation problem names line 1 too.
      fs.writeFileSync(path.join(root, 'entities', 'event', 'fixture-bad-source.yaml'), withDating('fixture-bad-source', '{ method: archaeological-radiocarbon, range: { earliest: "3000 BCE", latest: "2500 BCE", precision: century, circa: true }, grade: B, sources: [src.nobody-1900-nothing] }'));
      // Line 1 still carries a scaffold marker: the unfinished field names line 1 too.
      fs.writeFileSync(path.join(root, 'entities', 'event', 'fixture-unfinished.yaml'), withDating('fixture-unfinished', '{ method: archaeological-radiocarbon, range: { earliest: "3000 BCE", latest: "2500 BCE", precision: century, circa: true }, grade: B, sources: [src.fixture-epic-edition], note: "TODO(scaffold): say what the dating rests on" }'));
      const { records, errors } = readContentRecords([root], null);
      const datingProblems = (list: { message: string }[]) => list.map((e) => e.message).filter((m) => /^datings[.[]\d/.test(m)).sort();
      expect(datingProblems(errors)).toEqual([expect.stringMatching(/^datings\.1\.grade: /)]);
      expect(records.entities.map((e) => [e.data.id, e.datingIndex]).sort()).toEqual([['event.fixture-bad-source', [0, 0, 1]], ['event.fixture-unfinished', [0, 0, 1]]]);
      expect(datingProblems(assembleContent(records, []).errors)).toEqual(['datings[1].note: say what the dating rests on', 'datings[1]: unknown source src.nobody-1900-nothing']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects a traditional dating written by hand where the corpus has a profile', () => {
    const errors = (change: (e: Entity) => void) => {
      // Only the datings are under test: the war's order of battle has rules of its own (order-of-battle.test.ts).
      const records = { ...structuredClone(epicRecords()), ordersOfBattle: [] };
      change(records.entities.find((x) => x.data.id === 'event.fixture-war')!.data);
      return assembleContent(records, []).errors.map((x) => x.message);
    };
    expect(errors((e) => void delete e.datingProfile)).toEqual(['datings: a traditional dating is written by hand on an entity of the fixture-epic corpus; its traditional datings come from dating profile fixture-war: write the line { profile: fixture-war, phase: <phase> } instead']);
    expect(errors((e) => void (e.datings[0].label = 'Changed by hand'))).toEqual(['datings: the traditional datings are not those of dating profile fixture-war, phase war; write the line { profile: fixture-war, phase: war } and no traditional dating by hand']);
    expect(errors((e) => void (e.datingProfile = { profile: 'fixture-war', phase: 'no-such' }))).toEqual(['datings: dating profile fixture-war has no phase no-such; its phases are before-war, war, after-war']);
    expect(errors((e) => void (e.corpus = undefined, e.attested = undefined, e.sequence = undefined))).toEqual(["datings: dating profile fixture-war dates the fixture-epic corpus, which is not among the entity's corpus values"]);
  });

  it('cites sources that exist', () => {
    const records = structuredClone(epicRecords());
    records.datingProfiles![0].data.reckonings[0].sources = ['src.nobody-1900-nothing'];
    expect(assembleContent(records, []).errors.map((e) => e.message)).toEqual(expect.arrayContaining(['dating profile fixture-war: reckoning fixture-early: unknown source src.nobody-1900-nothing']));
  });
});

describe('names: alternates, shared names and qualifiers', () => {
  const entity = (id: string, names: Entity['names'], corpus?: string[]) => ({ id, names, ...(corpus ? { corpus } : {}) });

  it('two entities may not hold one pinning name: an error in a corpus, a warning otherwise', () => {
    const message = (first: string, name: string, others: string) => `the name "${name}" is also a name of ${others}; search can pin only one entity for a name, so give each a name of its own (names.qualifier tells namesakes apart) or move a deliberately shared name to names.shared`;
    expect(checkNames([entity('person.a', { en: 'Twin', alternates: ['The Elder'] }, ['saga']), entity('person.b', { en: 'Another', alternates: ['The Elder'] })])).toEqual({
      errors: [{ key: 'person.a', message: message('person.a', 'The Elder', 'person.b ("The Elder")') }],
      warnings: [],
    });
    expect(checkNames([entity('person.a', { en: 'Twin' }), entity('person.b', { en: 'Twin' })])).toEqual({ errors: [], warnings: [{ key: 'person.a', message: message('person.a', 'Twin', 'person.b ("Twin")') }] });
  });

  it('compares names as search does: case, diacritics, punctuation and a leading "The" folded', () => {
    const clash = (a: Entity['names'], b: Entity['names']) => checkNames([entity('person.a', a, ['saga']), entity('person.b', b, ['saga'])]).errors.length;
    expect(clash({ en: 'Krsna' }, { en: 'Dark One', iast: 'Kṛṣṇa' })).toBe(1);
    expect(clash({ en: 'The Elder' }, { en: 'elder' })).toBe(1);
    expect(clash({ en: 'Ghaggar-Hakra' }, { en: 'Other', alternates: ['ghaggar hakra'] })).toBe(1);
    expect(clash({ en: 'Elder' }, { en: 'Elders' })).toBe(0);
    // One entity may repeat its own name among its alternates.
    expect(checkNames([entity('person.a', { en: 'Twin', iast: 'Twin', alternates: ['twin'] }, ['saga'])])).toEqual({ errors: [], warnings: [] });
  });

  it('a shared name never pins, so it may repeat; a qualifier tells namesakes apart', () => {
    expect(checkNames([entity('person.a', { en: 'One', shared: ['The Prince'] }, ['saga']), entity('person.b', { en: 'Two', shared: ['The Prince'] }, ['saga'])])).toEqual({ errors: [], warnings: [] });
    const g = epicGraph();
    const garen = structuredClone(g.entities.get(f('garen'))!) as unknown as { names: Record<string, unknown> };
    expect(garen.names.shared).toEqual(['Fixture Prince']);
    expect(issues(EntitySchema.safeParse({ ...garen, names: { ...garen.names, alternates: ['Fixture Prince'] } }))).toEqual(['"Fixture Prince" is both a shared name and a name of this entity alone; a shared name never pins the entity, so list it once']);
    expect(EntitySchema.safeParse({ ...garen, names: { ...garen.names, qualifier: 'son of Fixture Calen and Fixture Elin' } }).success).toBe(true);
    expect(EntitySchema.safeParse({ ...garen, names: { ...garen.names, qualifier: 'x' } }).success).toBe(false);
  });

  it('a namesake in a corpus fails the build with the file to fix', () => {
    const records = structuredClone(epicRecords());
    records.entities.find((e) => e.data.id === f('ivar'))!.data.names.alternates = ['Fixture Garen'];
    expect(assembleContent(records, []).errors).toEqual([{ file: 'e2e/fixtures/content/entities/person/fixture-garen.yaml', message: expect.stringContaining(`the name "Fixture Garen" is also a name of ${f('ivar')} ("Fixture Garen")`) }]);
  });

  it('translates the qualifier, a marriage text and the notes of an origin and a battle', () => {
    const g = epicGraph();
    const calen = { ...g.entities.get(f('calen'))!, names: { ...g.entities.get(f('calen'))!.names, qualifier: 'king of the Lunar house' } };
    const text = entityText(calen);
    expect(text.qualifier).toBe('king of the Lunar house');
    expect(text.bonds!.filter((b) => 'marriage' in b)).toHaveLength(2);
    expect(entityText(g.entities.get(f('lera'))!).originNote).toBeDefined();
    expect(entityText(g.entities.get('event.fixture-war-day-01')!).battleNote).toBe('Both commanders are named before the first charge.');
    // A record without the new text has the digest it always had.
    const plain = g.entities.get(f('orun'))!;
    expect(Object.keys(entityText(plain))).not.toEqual(expect.arrayContaining(['qualifier', 'originNote', 'battleNote']));
    const translation = { id: calen.id, basis: basisOf(text), name: 'कालेन', summary: calen.summary, qualifier: 'चंद्र कुल के राजा', bonds: calen.bonds!.map((b) => (b.marriage ? { marriage: 'स्वयंवर में' } : {})), review: { status: 'draft' } } as unknown as EntityTranslation;
    const applied = applyEntityTranslation(calen, translation);
    expect(applied.names.qualifier).toBe('चंद्र कुल के राजा');
    expect(applied.bonds!.filter((b) => b.marriage).map((b) => b.marriage)).toEqual(['स्वयंवर में', 'स्वयंवर में']);
    expect(applied.bonds!.map((b) => b.target)).toEqual(calen.bonds!.map((b) => b.target));
  });
});

describe('named locator schemes', () => {
  const named = (id: string) => {
    const parsed = parseLocatorScheme(id);
    if (!parsed.ok) throw new Error(parsed.message);
    return parsed.scheme;
  };
  const part = (scheme: 'mbh-ce' | 'harivamsha-ce' | 'ramayana-ce', reference: string) => parseNamedReference(scheme, reference);

  it('a locatorScheme that is the id of a named scheme is that scheme, and any other is a pattern', () => {
    expect(named('mbh-ce')).toEqual({ source: 'mbh-ce', alternatives: [], named: 'mbh-ce' });
    expect(named('kanda.sarga.verse').named).toBeUndefined();
    expect(Object.keys(NAMED_SCHEMES)).toEqual(['mbh-ce', 'harivamsha-ce', 'ramayana-ce']);
    // Every example is written with letters, never as a real-looking citation.
    for (const def of Object.values(NAMED_SCHEMES)) expect(def.example).not.toMatch(/\d\.\d/);
  });

  it('parses verses, runs, chapters, star passages and appendix passages', () => {
    expect(part('mbh-ce', '1.57.68')).toEqual({ part: { kind: 'verse', book: '1', chapter: 57, verse: 68 } });
    expect(part('mbh-ce', '1.57.68-75')).toEqual({ part: { kind: 'verse', book: '1', chapter: 57, verse: 68, verseEnd: 75 } });
    expect(part('mbh-ce', '12.3')).toEqual({ part: { kind: 'chapter', book: '12', chapter: 3 } });
    expect(part('mbh-ce', '12.3-5')).toEqual({ part: { kind: 'chapter', book: '12', chapter: 3, chapterEnd: 5 } });
    expect(part('mbh-ce', '1.2.3*7')).toEqual({ part: { kind: 'star', book: '1', chapter: 2, verse: 3, star: 7 } });
    expect(part('mbh-ce', '1 App.I.63')).toEqual({ part: { kind: 'appendix', book: '1', appendix: 'I', passage: 63 } });
    expect(part('mbh-ce', '4 App.I.4D')).toEqual({ part: { kind: 'appendix', book: '4', appendix: 'I', passage: 4, letter: 'D' } });
    expect(part('mbh-ce', '4 App.I.4D.55-69')).toEqual({ part: { kind: 'appendix', book: '4', appendix: 'I', passage: 4, letter: 'D', line: 55, lineEnd: 69 } });
    expect(part('mbh-ce', '1 App.II.2.12-20')).toEqual({ part: { kind: 'appendix', book: '1', appendix: 'II', passage: 2, line: 12, lineEnd: 20 } });
    expect(part('mbh-ce', '1.1.1ab-2cd')).toEqual({ part: { kind: 'verse', book: '1', chapter: 1, verse: 1, verseEnd: 2 } });
    // An opening invocation is numbered 0.
    expect(part('mbh-ce', '1.1.0')).toHaveProperty('part');
  });

  it('writes a text without books with its prefix', () => {
    expect(part('harivamsha-ce', 'HV 23.5-9')).toEqual({ part: { kind: 'verse', book: 'HV', chapter: 23, verse: 5, verseEnd: 9 } });
    expect(part('harivamsha-ce', 'HV 23')).toEqual({ part: { kind: 'chapter', book: 'HV', chapter: 23 } });
    expect(part('harivamsha-ce', 'HV App.I.29.40')).toEqual({ part: { kind: 'appendix', book: 'HV', appendix: 'I', passage: 29, line: 40 } });
    expect(part('harivamsha-ce', 'HV 23.5*12')).toEqual({ part: { kind: 'star', book: 'HV', chapter: 23, verse: 5, star: 12 } });
    expect(part('harivamsha-ce', '23.5')).toEqual({ problem: 'does not start with "HV "' });
  });

  it.each([
    ['mbh-ce', 'Mausala Parvan 16.1', 'is not a book number'],
    ['mbh-ce', 'p. 12', 'is not a book number'],
    ['mbh-ce', '19.1.1', 'names book 19, and the text has books 1 to 18'],
    ['ramayana-ce', '8.1.1', 'books 1 to 7'],
    ['mbh-ce', '0.1.1', 'names book 0'],
    ['mbh-ce', '1.0.1', 'uses the number 0'],
    ['mbh-ce', '1.2.9-9', 'verse range that does not run forwards'],
    ['mbh-ce', '1.5-2', 'chapter range that does not run forwards'],
    ['mbh-ce', '1 App.I.1.9-3', 'line range that does not run forwards'],
    ['mbh-ce', '1.2.3.4', 'is not a chapter, a verse'],
    ['mbh-ce', '1.2.3*', 'is not a chapter, a verse'],
    ['mbh-ce', '1 App.III.1', 'is not a chapter, a verse'],
  ] as const)('rejects %s reference "%s"', (scheme, reference, why) => {
    const parsed = part(scheme, reference);
    expect(parsed).toHaveProperty('problem');
    expect((parsed as { problem: string }).problem).toContain(why);
    expect(locatorMismatch(named(scheme), reference)).toBe(reference);
  });

  it('a locator lists several references, and the first that does not fit is named', () => {
    expect(locatorMismatch(named('ramayana-ce'), '2.16.5; 7.1, 2 App.I.3.4')).toBeNull();
    expect(locatorMismatch(named('mbh-ce'), '1.2.3; 19.1.1; 1.2.4')).toBe('19.1.1');
    expect(locatorMismatch(named('mbh-ce'), '1.2.3;')).toBe('');
  });

  it('a shape belongs to a named scheme, and a source names it', () => {
    const base = { id: 'src.a-saga-edition', type: 'primary-text', title: 'A saga, critical edition', publisher: 'A press', url: 'https://example.invalid/a-saga' };
    expect(SourceSchema.safeParse({ ...base, locatorScheme: 'mbh-ce', locatorShape: 'a-saga' }).success).toBe(true);
    expect(issues(SourceSchema.safeParse({ ...base, locatorShape: 'a-saga' }))).toEqual(['a locator shape belongs to a locator scheme: give locatorScheme too']);
    expect(issues(SourceSchema.safeParse({ ...base, locatorScheme: 'book.chapter.verse', locatorShape: 'a-saga' }))).toEqual(['a locator shape counts the verses of a named scheme (mbh-ce, harivamsha-ce, ramayana-ce); "book.chapter.verse" is a pattern, which has no chapters to count']);
  });
});

describe('locator shapes', () => {
  const shape: LocatorShape = LocatorShapeSchema.parse({
    id: 'saga-ce',
    scheme: 'mbh-ce',
    basis: 'Counted by hand for the test.',
    chapters: { '1.1': 10, '1.2': 5, '2.1': 8 },
    stars: { '1': 3 },
    appendices: { '1.I.1': 20, '2.I.4A': 8 },
  });

  it('passes a locator the edition has', () => {
    for (const ok of ['1.1.10', '1.1.1-10', '1.1.0', '1.1-2', '2.1', '1.2.5*3', '1 App.I.1', '1 App.I.1.20', '1 App.I.1.3-20', '2 App.I.4A.1-8', '1.1.4; 2.1.8']) expect(shapeProblems('mbh-ce', ok, shape), ok).toEqual([]);
  });

  it.each([
    ['1.1.11', 'cites verse 1.1.11, and that chapter has 10 verses'],
    ['1.1.9-12', 'cites verse 1.1.12'],
    ['1.3.1', 'cites 1.3, which the edition does not have'],
    ['1.2-3', 'cites 1.3, which the edition does not have'],
    ['3.1', 'cites 3.1, which the edition does not have'],
    ['1.2.5*4', 'cites star passage 4, and book 1 has 3'],
    ['2.1.1*1', 'cites a star passage of book 2, which has none'],
    ['1.2.6*1', 'cites verse 1.2.6'],
    ['1 App.I.2', 'cites appendix I passage 2 of book 1, which the edition does not have'],
    ['1 App.I.1.21', 'cites line 21 of appendix I passage 1, which has 20 lines'],
    ['1 App.II.1', 'cites appendix II passage 1'],
    ['2 App.I.4', 'cites appendix I passage 4 of book 2, which the edition does not have'],
    ['2 App.I.4B', 'cites appendix I passage 4B of book 2, which the edition does not have'],
    ['2 App.I.4A.9', 'cites line 9 of appendix I passage 4A, which has 8 lines'],
  ])('rejects "%s"', (locator, why) => {
    const problems = shapeProblems('mbh-ce', locator, shape);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(why);
  });

  it('an edition without star passages or appendices lists none, and those are then checked by pattern only', () => {
    const bare = LocatorShapeSchema.parse({ id: 'saga-ce', scheme: 'mbh-ce', basis: 'Counted by hand for the test.', chapters: shape.chapters });
    expect(bare).not.toHaveProperty('stars');
    expect(bare).not.toHaveProperty('appendices');
    expect(shapeProblems('mbh-ce', '1.2.5*999', bare)).toEqual([]);
    expect(shapeProblems('mbh-ce', '1 App.I.999.1', bare)).toEqual([]);
    expect(shapeProblems('mbh-ce', '1.2.6*1', bare)).toHaveLength(1);
  });

  it('a star passage printed at two anchors is accepted at either: the star number belongs to the book, not to a verse', () => {
    // Star passage 2 of book 1, cited after 1.1.4 and again after 1.2.5. The contract is to cite the first anchor.
    expect(shapeProblems('mbh-ce', '1.1.4*2', shape)).toEqual([]);
    expect(shapeProblems('mbh-ce', '1.2.5*2', shape)).toEqual([]);
    expect(shapeProblems('mbh-ce', '1.1.4*2; 1.2.5*2', shape)).toEqual([]);
    // Either anchor must still be a verse the edition has.
    expect(shapeProblems('mbh-ce', '1.2.6*2', shape)).toEqual(['"1.2.6*2" cites verse 1.2.6, and that chapter has 5 verses']);
  });

  it('holds a shape file to its format, and a shape names no source', () => {
    const ok = (extra: object) => LocatorShapeSchema.safeParse({ ...shape, ...extra }).success;
    expect(ok({})).toBe(true);
    expect(ok({ chapters: { '1': 10 } })).toBe(false);
    expect(ok({ chapters: { '1.1': 0 } })).toBe(false);
    expect(ok({ chapters: { 'HV.23': 12 } })).toBe(true);
    expect(ok({ stars: { '1.1': 3 } })).toBe(false);
    expect(ok({ appendices: { '1.III.1': 3 } })).toBe(false);
    expect(ok({ scheme: 'book.chapter.verse' })).toBe(false);
    // Sources name the shape, so renaming a source never touches a shape file.
    expect(ok({ source: 'src.saga-critical-edition' })).toBe(false);
    expect(ok({ id: 'Saga CE' })).toBe(false);
  });

  describe('in the loader', () => {
    const root = 'e2e/fixtures/content';
    const errors = (change: (r: ContentRecords) => void) => {
      const records = structuredClone(epicRecords());
      change(records);
      const g = assembleContent(records, []);
      return { errors: g.errors.map((e) => `${e.file}: ${e.message}`), warnings: g.warnings.map((e) => `${e.file}: ${e.message}`) };
    };
    const garen = (r: ContentRecords) => r.entities.find((e) => e.data.id === f('garen'))!.data;

    it('checks every locator that cites a source with a shape: bonds, attestations, lineages and their members', () => {
      expect(errors((r) => void (garen(r).bonds![0].sources[0].locator = '1.1.91')).errors).toEqual([`${root}/entities/person/fixture-garen.yaml: bonds[0]: ${EDITION}: locator "1.1.91" cites verse 1.1.91, and that chapter has 90 verses`]);
      expect(errors((r) => void (garen(r).attested![0].locator = '1.9.1')).errors).toEqual([`${root}/entities/person/fixture-garen.yaml: attested[0]: ${EDITION}: locator "1.9.1" cites 1.9, which the edition does not have`]);
      expect(errors((r) => void (garen(r).attested![0].locator = 'passage 27')).errors).toEqual([expect.stringContaining(`attested[0]: locator "passage 27" does not fit the locator scheme of ${EDITION} (ramayana-ce: K.S.V`)]);
      expect(errors((r) => void (r.lineages![1].members[2].locator = '1.2.21')).errors).toEqual([`${root}/lineages/fixture-lunar-verse.yaml: members[2]: ${EDITION}: locator "1.2.21" cites verse 1.2.21, and that chapter has 20 verses`]);
      expect(errors((r) => void (r.lineages![0].source.locator = '1.5')).errors).toEqual([`${root}/lineages/fixture-lunar-prose.yaml: source: ${EDITION}: locator "1.5" cites 1.5, which the edition does not have`]);
      // The fixture edition lists no star passages, so one is checked for its verse only.
      expect(errors((r) => void (garen(r).attested![0].locator = '1.1.27*400')).errors).toEqual([]);
    });

    it('one shape serves several sources, and a source is renamed without touching it', () => {
      const { errors: none, warnings } = errors((r) => {
        const edition = r.sources.find((s) => s.data.id === EDITION)!;
        r.sources.push({ file: `${root}/sources/fixture-epic-etext.yaml`, data: { ...edition.data, id: 'src.fixture-epic-etext', title: 'Test fixture: the e-text of the fictional Fixture epic', url: 'https://example.invalid/fixture-epic-etext' } });
        r.entities.find((e) => e.data.id === f('garen'))!.data.claims.push({ text: 'A claim cited to the e-text of the edition.', grade: 'D', sources: [{ id: 'src.fixture-epic-etext', locator: '1.1.90' }] });
      });
      expect(none).toEqual([]);
      expect(warnings).toEqual([]);
      const shapeFile = epicRecords().locatorShapes![0];
      expect(JSON.stringify(shapeFile.data)).not.toContain('src.');
      expect(shapeFile.file).toBe(`${root}/locator-shapes/fixture-epic.json`);
    });

    it('a source names a shape that exists and is written in its own scheme; an unused shape is a warning', () => {
      const source = (r: ContentRecords) => r.sources.find((s) => s.data.id === EDITION)!.data;
      expect(errors((r) => void (source(r).locatorShape = 'no-such-shape')).errors).toEqual([`${root}/sources/fixture-epic-edition.yaml: locatorShape: unknown locator shape no-such-shape; shapes are the files of locator-shapes/`]);
      expect(errors((r) => void (source(r).locatorShape = 'no-such-shape')).warnings).toEqual([`${root}/locator-shapes/fixture-epic.json: no source names locator shape fixture-epic (locatorShape: fixture-epic), so nothing is checked against it`]);
      expect(errors((r) => void (r.locatorShapes![0].data.scheme = 'mbh-ce')).errors).toEqual([`${root}/sources/fixture-epic-edition.yaml: locatorShape: shape fixture-epic is written in the mbh-ce scheme, and the source's locatorScheme is ramayana-ce`]);
      expect(errors((r) => void (r.locatorShapes![0].file = `${root}/locator-shapes/other-name.json`)).errors).toEqual(expect.arrayContaining([`${root}/locator-shapes/other-name.json: a locator shape is named after its id: fixture-epic belongs in locator-shapes/fixture-epic.json`]));
      // A re-imported archive carries no shape files: the name alone stands, and locators are checked by pattern.
      expect(errors((r) => void delete r.locatorShapes).errors).toEqual([]);
    });
  });
});
