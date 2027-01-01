import Link from 'next/link';
import { fmt } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { AssertedLink, Family, KinLink, QualifiedLink, TieLink } from '@/lib/content/kinship';
import { familyInTelling, kinshipOf } from '@/lib/content/kinship';
import type { Entity } from '@/lib/content/schema';
import { getGraph } from '@/lib/content/site';
import type { LocalizedGraph } from '@/lib/content/translations';
import { langAttr } from '@/lib/content/translations';
import { HUBS, hubForCorpus, treeHref } from '@/lib/epics/hubs';
import { spokenKin } from '@/lib/epics/spoken';
import { hubData } from '@/lib/epics/hub-data';
import { personRef, tellingLabeller, type PersonRef } from '@/lib/epics/view';
import AncestryLadder, { ladderSets } from './AncestryLadder';
import Cite, { type Statement } from './Cite';
import FamilyMini from './FamilyMini';
import PersonLink from './PersonLink';
import TellingFilter from './TellingFilter';

type Group = 'parents' | 'spouses' | 'siblings' | 'children' | 'coSpouses' | 'inLaws' | 'siblingsInLaw' | 'cousins' | 'kin' | 'ties' | 'asserted' | 'qualified';
const GROUPS: readonly Group[] = ['parents', 'spouses', 'siblings', 'children', 'coSpouses', 'inLaws', 'siblingsInLaw', 'cousins', 'kin', 'ties', 'asserted', 'qualified'];
/** Groups whose term is a phrase read before the other person ("slew X", "child of X"); the rest put a kin term after. */
const PHRASED: ReadonlySet<Group> = new Set(['ties', 'asserted', 'qualified']);

interface Entry {
  key: string;
  person: PersonRef;
  term: string;
  telling: string;
  statements: Statement[];
  derived?: string;
  /** Who says it or what the telling does with it, after the person: for what characters say and what is denied, conditional or foretold. */
  said?: string;
  /** What the link itself carries: contested in the telling, read from a patronymic, of the same legal father. */
  marks?: string;
  /** How a marriage is made, as the authored bond words it, with the language of the record it is authored on. */
  marriage?: { text: string; lang?: string };
}

/**
 * The family of a person, server-rendered from the derived kinship (src/lib/content/kinship.ts): parents, spouses,
 * siblings (full, half and by adoption), children, co-spouses, in-laws, stated kin (kin-of) and the other bonds
 * (ally, devotee, minister, servant, slain by, cursed by), then, set apart, what characters say of the person and what
 * the telling denies, leaves under a condition or only foretells, and the line of descent up to the root of the house
 * (AncestryLadder). The telling shown first is checked in the filter and the others are a choice away, each entry
 * labelled "As told in <telling>". Every entry opens where it is stated.
 */
export default function FamilyPanel({ g, e, family, primary, i18n }: { g: LocalizedGraph; e: Entity; family: Family; primary: string; i18n: PageI18n }) {
  const { t, href } = i18n;
  const x = t.epic.family;
  const labels = t.labels;
  const telling = tellingLabeller(g);
  const person = (id: string) => personRef(g, id, href);
  const order = [primary, ...[...g.tellings.keys()].filter((id) => id !== primary)];
  const used = new Set(
    [...family.parents, ...family.children, ...family.spouses, ...family.siblings, ...family.coSpouses, ...family.inLaws, ...family.siblingsInLaw, ...family.cousins, ...family.ties, ...family.asserted, ...family.qualified].map((l) => l.telling),
  );
  const tellings = order.filter((id) => used.has(id));
  const names = (ids: readonly string[] | undefined) => (ids ?? []).map((id) => person(id).name).join(', ');
  const stated = (l: KinLink | TieLink): Statement[] => (l.sources?.length ? [{ telling: l.telling, sources: l.sources, note: l.note, noteLang: l.authored ? langAttr(g, l.authored.on) : undefined }] : []);
  const derived = (l: KinLink) => (l.via?.length ? fmt(t.epic.telling.derivedVia, { names: names(l.via) }) : t.epic.telling.derived);

  const entries = new Map<Group, Entry[]>(GROUPS.map((group) => [group, []]));
  const marks = (l: KinLink | TieLink) =>
    [...('patronymic' in l && l.patronymic ? [x.patronymic] : []), ...('legal' in l && l.legal ? [x.sameLegalFather] : []), ...(l.contested ? [labels.bondStatus.contested] : [])].join(', ') || undefined;
  const push = (group: Group, l: KinLink | TieLink, entry: Omit<Entry, 'person' | 'telling' | 'marks' | 'marriage'>) =>
    entries.get(group)!.push({ ...entry, person: person(l.id), telling: l.telling, marks: marks(l), marriage: 'marriage' in l && l.marriage ? { text: l.marriage, lang: l.authored ? langAttr(g, l.authored.on) : undefined } : undefined });
  family.parents.forEach((l, i) => push('parents', l, { key: `p${i}`, statements: stated(l), term: fmt(x.parentTerm, { role: labels.kin[l.term], parentage: labels.parentage[l.parentage!] }) }));
  family.spouses.forEach((l, i) => push('spouses', l, { key: `s${i}`, statements: stated(l), term: '' }));
  family.siblings.forEach((l, i) => push('siblings', l, { key: `b${i}`, statements: [], derived: derived(l), term: labels.kin[l.term] }));
  family.children.forEach((l, i) => push('children', l, { key: `c${i}`, statements: stated(l), term: l.parentage === 'birth' ? '' : labels.parentage[l.parentage!] }));
  family.coSpouses.forEach((l, i) => push('coSpouses', l, { key: `w${i}`, statements: [], derived: derived(l), term: labels.kin[l.term] }));
  family.inLaws.forEach((l, i) => push('inLaws', l, { key: `l${i}`, statements: [], derived: derived(l), term: labels.kin[l.term] }));
  family.siblingsInLaw.forEach((l, i) => push('siblingsInLaw', l, { key: `n${i}`, statements: [], derived: derived(l), term: labels.kin[l.term] }));
  family.cousins.forEach((l, i) => push('cousins', l, { key: `u${i}`, statements: [], derived: derived(l), term: labels.kin[l.term] }));
  const phrase = (l: TieLink) =>
    l.bond === 'kin-of' && l.relation
      ? l.direction === 'outbound'
        ? labels.kinRelation[l.relation]
        : labels.kinRelationInbound[l.relation]
      : l.direction === 'outbound'
        ? labels.bond[l.bond]
        : labels.bondInbound[l.bond];
  family.ties.forEach((l, i) => push(l.bond === 'kin-of' ? 'kin' : 'ties', l, { key: `t${i}`, statements: stated(l), term: phrase(l) }));
  const setApartTerm = (l: AssertedLink | QualifiedLink) => (l.parentage ? `${phrase(l)} (${labels.parentage[l.parentage]})` : phrase(l));
  const saidBy = (speaker: string) => fmt(x.saidBy, { name: person(speaker).name });
  family.asserted.forEach((l, i) => push('asserted', l, { key: `a${i}`, statements: stated(l), term: setApartTerm(l), said: saidBy(l.speaker) }));
  family.qualified.forEach((l, i) => push('qualified', l, { key: `q${i}`, statements: stated(l), term: setApartTerm(l), said: [labels.bondStatus[l.status], ...(l.speaker ? [saidBy(l.speaker)] : [])].join(', ') }));

  // The drawing shows the first telling that gives the person a parent, a spouse or a child, by its narrator or a character.
  const drawn = tellings
    .map((id) => ({ id, family: familyInTelling(family, id) }))
    .find(({ family: f }) => [...f.parents, ...f.spouses, ...f.children, ...Object.values(spokenKin(f)).flat()].length > 0);
  // The first hub whose trees draw the person, their own corpora's before the rest: a figure one epic names may have
  // kin only in the other, whose tree draws them beside that kin (Savitri, the wife of Satyavan).
  const d = [...new Set([...(e.corpus ?? []).flatMap((c) => hubForCorpus(c) ?? []), ...HUBS])]
    .map((hub) => hubData(getGraph(), hub))
    .find((x) => x.combined.nodes.some((n) => n.id === e.id));
  let tree: string | undefined;
  if (d) {
    const house = d.named.find((h) => h.id === d.houseOf.get(e.id));
    tree = href(treeHref(d.hub, house?.id, e.id));
  }
  const hasPrimary = tellings.includes(primary);
  const initial = hasPrimary ? primary : (tellings[0] ?? primary);
  // The line of descent in each telling the family is told in.
  const ladders = ladderSets(kinshipOf(g), g.lineages, e.id, tellings);

  return (
    <section className="family telling-scope" aria-labelledby="family">
      <h2 id="family">{x.title}</h2>
      <p className="family__intro">{x.intro}</p>
      <TellingFilter name="family-telling" options={tellings.map((id) => ({ id, ...telling(id) }))} primary={primary} initial={initial} i18n={i18n} />
      {!hasPrimary ? <p className="family__none">{rich(x.none, { telling: <span lang={telling(primary).lang}>{telling(primary).label}</span> })}</p> : null}
      <div className="family__body">
        {drawn ? <FamilyMini g={g} focus={e} family={drawn.family} telling={drawn.id} i18n={i18n} /> : null}
        <dl className="family__groups">
          {GROUPS.map((group) => {
            const list = entries.get(group)!;
            if (!list.length) return null;
            return (
              <div key={group} className="family__group" data-t={[...new Set(list.map((l) => l.telling))].join(' ')}>
                <dt>{x.groups[group]}</dt>
                <dd>
                  <ul>
                    {list.map((entry) => (
                      <li key={entry.key} className="kin" data-t={entry.telling}>
                        {/* A bond reads as a phrase before the other person ("slew X", "devotee of X"); a kin term after ("X, father"). */}
                        {PHRASED.has(group) ? <span className="kin__term">{entry.term}</span> : null}
                        <PersonLink person={entry.person} described />
                        {entry.term && !PHRASED.has(group) ? <span className="kin__term">{entry.term}</span> : null}
                        {entry.said ? <span className="kin__term">{entry.said}</span> : null}
                        {entry.marriage ? (
                          <span className="kin__term" lang={entry.marriage.lang}>
                            {entry.marriage.text}
                          </span>
                        ) : null}
                        {entry.marks ? <span className="kin__term kin__flag">{entry.marks}</span> : null}
                        {entry.telling !== primary ? (
                          <span className="kin__telling">{rich(t.epic.telling.asToldIn, { telling: <span lang={telling(entry.telling).lang}>{telling(entry.telling).label}</span> })}</span>
                        ) : null}
                        <Cite statements={entry.statements} derived={entry.derived} tellingLabel={telling} sources={g.sources} i18n={i18n} />
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
      <AncestryLadder g={g} sets={ladders} i18n={i18n} />
      {tree ? (
        <p className="family__tree">
          <Link href={tree} prefetch={false}>
            {x.treeLink}
          </Link>
        </p>
      ) : null}
    </section>
  );
}
