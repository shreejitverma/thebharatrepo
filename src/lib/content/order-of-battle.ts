/**
 * The order of battle of a war (content/mahabharata/order-of-battle.yaml; docs/mahabharata/design.md, decision 10):
 * the sides, how many akshauhinis each has, who commands and who comes with troops, and who joins neither. Every
 * statement names its telling and its place, like a bond, and nothing is computed from them: a telling's own total is
 * given beside its count of the parts, whether or not the two agree.
 *
 * Pure functions. load.ts files the problems and checks every cited source, locator and telling.
 */

import { exactKey } from '../search/normalise';
import { registryKey, type RuleProblem } from './corpus-rules';
import type { Entity, LocatedCitation, OrderOfBattle } from './schema';

type Named = { person?: string; name?: { en: string } };

/** Every row of an order of battle that names someone, with its place in the file. */
export function orderRows(o: OrderOfBattle): (Named & { where: string })[] {
  return [
    ...o.sides.flatMap((s, i) => s.leaders.map((l, j) => ({ person: l.person, name: l.name, where: `sides[${i}].leaders[${j}]` }))),
    ...o.apart.map((l, i) => ({ person: l.person, name: l.name, where: `apart[${i}]` })),
  ];
}

/**
 * The key of each row's note in a translation of the order of battle (translations.ts): the person's id, or the English
 * name of one without a record. A telling's second row on the same list adds its telling. Keyed and not by position, so
 * that a row moved or entered never puts one leader's note beside another's name.
 */
export function noteKeys(rows: readonly (Named & { telling: string })[]): string[] {
  const who = rows.map((r) => r.person ?? r.name!.en);
  return who.map((key, i) => (who.indexOf(key) === who.lastIndexOf(key) ? key : `${key}, ${rows[i].telling}`));
}

/** Every statement of an order of battle: its place in the file, its telling and its citations. */
export function orderStatements(o: OrderOfBattle): { where: string; telling: string; sources: LocatedCitation[] }[] {
  return [
    ...(o.unit ? [{ where: 'unit', telling: o.unit.telling, sources: o.unit.sources }] : []),
    ...o.sides.flatMap((s, i) => [
      ...s.strength.map((t, j) => ({ where: `sides[${i}].strength[${j}]`, telling: t.telling, sources: t.sources })),
      ...s.leaders.map((l, j) => ({ where: `sides[${i}].leaders[${j}]`, telling: l.telling, sources: [...(l.sources ?? []), ...(l.akshauhinis?.sources ?? []), ...(l.command?.sources ?? [])] })),
    ]),
    ...o.apart.map((l, i) => ({ where: `apart[${i}]`, telling: l.telling, sources: l.sources })),
  ];
}

/**
 * Rules of an order of battle against the rest of the archive: the war is an event, everyone named by id is a person,
 * and the days of the war name no side it does not. A name-only leader whose name is now the name of a person of the
 * war's corpus is a warning, not an error, because a namesake is possible: the author links the record or keeps the name.
 */
export function checkOrdersOfBattle(
  orders: ReadonlyMap<string, OrderOfBattle>,
  entities: ReadonlyMap<string, Entity>,
  unknownEntity: (id: string) => string = (id) => id,
): { errors: RuleProblem[]; warnings: RuleProblem[] } {
  const errors: RuleProblem[] = [];
  const warnings: RuleProblem[] = [];
  for (const o of orders.values()) {
    const key = registryKey('order-of-battle', o.war);
    const war = entities.get(o.war);
    if (!war) errors.push({ key, message: `war: unknown entity ${unknownEntity(o.war)}` });
    else if (!war.corpus?.length) errors.push({ key, message: `war: ${o.war} belongs to no story corpus, so no hub shows its order of battle` });

    const named = new Map<string, string>();
    for (const e of entities.values()) {
      if (e.type !== 'person' || !e.corpus?.some((c) => war?.corpus?.includes(c))) continue;
      // "Name (son of X)" is how a record tells a namesake apart, so its bare name counts too.
      for (const n of [e.names.en, e.names.en.replace(/\s*\([^)]*\)$/, ''), ...(e.names.alternates ?? [])]) named.set(exactKey(n), e.id);
    }
    for (const row of orderRows(o)) {
      if (row.person) {
        const person = entities.get(row.person);
        if (!person) errors.push({ key, message: `${o.war}: ${row.where}: unknown entity ${unknownEntity(row.person)}` });
      } else if (row.name && named.has(exactKey(row.name.en))) {
        warnings.push({ key, message: `${o.war}: ${row.where}: "${row.name.en}" is a name of ${named.get(exactKey(row.name.en))}; write person: ${named.get(exactKey(row.name.en))} if it is the same figure` });
      }
    }

    const sides = new Set(o.sides.map((s) => s.side));
    for (const e of entities.values()) {
      if (!e.battle || !e.relations.some((r) => r.kind === 'part-of' && r.target === o.war)) continue;
      const unknown = new Set([...e.battle.commanders, ...e.battle.formations].map((x) => x.side).filter((s) => !sides.has(s)));
      for (const s of unknown) errors.push({ key: e.id, message: `battle: side ${s} is not a side of ${o.war}; its order of battle names ${[...sides].join(', ')}` });
    }
  }
  return { errors, warnings };
}
