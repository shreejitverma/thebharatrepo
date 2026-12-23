/**
 * Cross-record rules of the story corpora that are neither a bond (kinship.ts) nor a lineage (lineages.ts): the
 * registries of corpora, houses and dating profiles, what an entity says of its place in a corpus, and names.
 *
 * Each function is pure and returns problems keyed by the record they are filed against: an entity id, or
 * `<registry>:<row id>` for a row of a registry file (`house:house.x`). load.ts turns keys into files. Whether a
 * cited source exists, and whether its locator fits the source's scheme, is checked in load.ts with every other
 * citation.
 */

import { exactKey } from '../search/normalise';
import { isTraditional } from './labels';
import { DatingSchema, expandDatingProfile, type Cluster, type Corpus, type DatingProfile, type Entity, type House, type Telling } from './schema';

export interface RuleProblem {
  /** The record the problem is filed against. */
  key: string;
  message: string;
}

export interface CorpusRegistries {
  corpora: ReadonlyMap<string, Corpus>;
  tellings: ReadonlyMap<string, Telling>;
  houses: ReadonlyMap<string, House>;
  datingProfiles: ReadonlyMap<string, DatingProfile>;
  clusters: readonly Cluster[];
}

type Entities = ReadonlyMap<string, Entity>;

export const registryKey = (registry: 'corpus' | 'telling' | 'house' | 'dating-profile' | 'cluster' | 'order-of-battle', id: string) => `${registry}:${id}`;

/**
 * Rules across the registry rows: every corpus a row names is registered, every polity a house points at exists,
 * a house's root is a person of the house's corpus that no other house names as its root, and one telling of a
 * corpus at most is its default.
 */
export function checkRegistries(r: CorpusRegistries, entities: Entities): RuleProblem[] {
  const problems: RuleProblem[] = [];
  const corpus = (key: string, id: string) => {
    if (!r.corpora.has(id)) problems.push({ key, message: `unknown corpus ${id}; corpora are registered in content/corpora.yaml` });
  };
  const defaults = new Map<string, string[]>();
  for (const t of r.tellings.values()) {
    if (!t.corpus) continue;
    corpus(registryKey('telling', t.id), t.corpus);
    if (t.default) defaults.set(t.corpus, [...(defaults.get(t.corpus) ?? []), t.id]);
  }
  for (const [c, ids] of defaults) {
    if (ids.length > 1) problems.push({ key: registryKey('telling', ids[1]), message: `corpus ${c} has ${ids.length} default tellings (${ids.join(', ')}); a corpus has one` });
  }
  const rooted = new Map<string, string>();
  for (const h of r.houses.values()) {
    const key = registryKey('house', h.id);
    corpus(key, h.corpus);
    if (h.polity && !entities.has(h.polity)) problems.push({ key, message: `polity: unknown entity ${h.polity}` });
    if (h.root) {
      const root = entities.get(h.root);
      if (!root) problems.push({ key, message: `root: unknown entity ${h.root}` });
      else if (root.type !== 'person') problems.push({ key, message: `root: ${h.root} is not a person` });
      else if (!(root.corpus ?? []).includes(h.corpus)) problems.push({ key, message: `root: ${h.root} is not of corpus ${h.corpus}, the house's corpus` });
      const other = rooted.get(h.root);
      if (other) problems.push({ key, message: `root: ${h.root} is already the root of ${other}; a person is the root of one house at most` });
      else rooted.set(h.root, h.id);
    }
  }
  for (const p of r.datingProfiles.values()) corpus(registryKey('dating-profile', p.id), p.corpus);
  for (const c of r.clusters) corpus(registryKey('cluster', c.id), c.corpus);
  return problems;
}

/** The default telling of a corpus, when its tellings name one. */
export function defaultTelling<T extends Pick<Telling, 'corpus' | 'default'>>(tellings: Iterable<T>, corpus: string): T | undefined {
  for (const t of tellings) if (t.corpus === corpus && t.default) return t;
  return undefined;
}

/** JSON with object keys sorted, so two values compare equal whatever order their keys were written in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map((k) => [k, (item as Record<string, unknown>)[k]])) : item,
  );
}

/**
 * Rules on what an entity says about its place in a corpus: the corpus and the telling of its origin are
 * registered, the persons and concepts of a battle block exist, and its traditional datings are its dating
 * profile's, never written by hand, wherever its corpus has a profile.
 */
export function checkCorpusEntities(entities: Entities, r: CorpusRegistries, unknownEntity: (id: string) => string = (id) => id): RuleProblem[] {
  const problems: RuleProblem[] = [];
  const profiled = new Map<string, string>();
  for (const p of r.datingProfiles.values()) if (!profiled.has(p.corpus)) profiled.set(p.corpus, p.id);

  for (const e of entities.values()) {
    const problem = (message: string) => problems.push({ key: e.id, message });
    for (const c of e.corpus ?? []) if (!r.corpora.has(c)) problem(`corpus: unknown corpus ${c}; corpora are registered in content/corpora.yaml`);
    if (e.origin && !r.tellings.has(e.origin.telling)) problem(`origin: unknown telling ${e.origin.telling}; tellings are registered in content/tellings.yaml`);

    e.battle?.commanders.forEach((c, i) => {
      const person = entities.get(c.person);
      if (!person) problem(`battle.commanders[${i}]: unknown entity ${unknownEntity(c.person)}`);
      else if (person.type !== 'person') problem(`battle.commanders[${i}]: ${c.person} is a ${person.type}; a commander is a person`);
    });
    e.battle?.formations.forEach((f, i) => {
      if (f.concept && !entities.has(f.concept)) problem(`battle.formations[${i}]: unknown entity ${unknownEntity(f.concept)}`);
    });

    const traditional = e.datings.filter((d) => isTraditional(d.method));
    if (e.datingProfile) {
      const profile = r.datingProfiles.get(e.datingProfile.profile);
      const expanded = profile && expandDatingProfile(profile, e.datingProfile.phase);
      if (!profile) problem(`datings: unknown dating profile ${e.datingProfile.profile}; profiles are registered in content/dating-profiles.yaml`);
      else if (!expanded) problem(`datings: dating profile ${profile.id} has no phase ${e.datingProfile.phase}; its phases are ${profile.phases.map((p) => p.id).join(', ')}`);
      else {
        if (!e.corpus?.includes(profile.corpus)) problem(`datings: dating profile ${profile.id} dates the ${profile.corpus} corpus, which is not among the entity's corpus values`);
        if (canonical(traditional) !== canonical(expanded.map((d) => DatingSchema.parse(d)))) {
          problem(`datings: the traditional datings are not those of dating profile ${profile.id}, phase ${e.datingProfile.phase}; write the line { profile: ${profile.id}, phase: ${e.datingProfile.phase} } and no traditional dating by hand`);
        }
      }
    } else if (traditional.length > 0) {
      const corpusWithProfile = (e.corpus ?? []).find((c) => profiled.has(c));
      if (corpusWithProfile) {
        const profile = profiled.get(corpusWithProfile)!;
        problem(`datings: a traditional dating is written by hand on an entity of the ${corpusWithProfile} corpus; its traditional datings come from dating profile ${profile}: write the line { profile: ${profile}, phase: <phase> } instead`);
      }
    }
  }
  return problems;
}

/**
 * Search pins an entity first when a query is exactly its English name, its IAST name or one of its alternates
 * (compared as search compares them: case, diacritics and punctuation folded). Two entities that hold the same
 * such name cannot both be pinned. That is an error when either belongs to a story corpus, where namesakes are
 * many and each needs a name of its own, and a warning otherwise. A name several entities are meant to share goes
 * in `names.shared`, which never pins; `names.qualifier` tells namesakes apart for the reader.
 */
export function checkNames(entities: Iterable<Pick<Entity, 'id' | 'names' | 'corpus'>>): { errors: RuleProblem[]; warnings: RuleProblem[] } {
  const holders = new Map<string, { id: string; name: string; corpus: boolean }[]>();
  for (const e of entities) {
    const own = new Set<string>();
    for (const name of [e.names.en, e.names.iast, ...(e.names.alternates ?? [])]) {
      const key = name ? exactKey(name) : '';
      if (!key || own.has(key)) continue;
      own.add(key);
      holders.set(key, [...(holders.get(key) ?? []), { id: e.id, name: name!, corpus: Boolean(e.corpus?.length) }]);
    }
  }
  const errors: RuleProblem[] = [];
  const warnings: RuleProblem[] = [];
  for (const group of holders.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const inCorpus = sorted.find((h) => h.corpus);
    const first = inCorpus ?? sorted[0];
    const others = sorted.filter((h) => h !== first).map((h) => `${h.id} ("${h.name}")`);
    const message = `the name "${first.name}" is also a name of ${others.join(', ')}; search can pin only one entity for a name, so give each a name of its own (names.qualifier tells namesakes apart) or move a deliberately shared name to names.shared`;
    (inCorpus ? errors : warnings).push({ key: first.id, message });
  }
  return { errors, warnings };
}
