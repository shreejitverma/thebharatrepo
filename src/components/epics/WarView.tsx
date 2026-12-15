import Link from 'next/link';
import { fmt, plural } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';
import { entityHref } from '@/lib/content/hrefs';
import type { LocalizedGraph } from '@/lib/content/translations';
import { langAttr } from '@/lib/content/translations';
import { slugOf } from '@/lib/epics/hubs';
import { personRef, tellingLabeller } from '@/lib/epics/view';
import type { War, WarDay, Warrior } from '@/lib/epics/war';
import Cite from './Cite';
import PersonLink from './PersonLink';

/**
 * The war of a hub, day by day (src/lib/epics/war.ts): for each war, a card per day with who led each side, how each
 * side was arrayed and who fell, then the fate of every warrior the days name. Server-rendered, no script; each day
 * has an anchor (its event's slug) and every statement opens where it is told.
 */
export default function WarView({ wars, g, i18n, primary }: { wars: readonly War[]; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined }) {
  const x = i18n.t.epic.war;
  return (
    <>
      {wars.map((war, wi) => {
        const name = war.id ? g.entities.get(war.id) : undefined;
        const headId = `war-${war.id ? slugOf(war.id) : wi}`;
        return (
          <section key={war.id ?? wi} className="war" aria-labelledby={headId}>
            <h2 id={headId}>
              {name ? (
                <Link href={i18n.href(entityHref(name.id))} prefetch={false} lang={langAttr(g, name.id)}>
                  {name.names.en}
                </Link>
              ) : (
                x.unnamed
              )}{' '}
              <span className="muted">{plural(i18n.locale, war.days.length, x.days)}</span>
            </h2>
            <nav className="war__jump" aria-label={fmt(x.jump, { war: name?.names.en ?? x.unnamed })}>
              <ol>
                {war.days.map((d) => (
                  <li key={d.id}>
                    <a href={`#${slugOf(d.id)}`}>{fmt(x.day, { n: d.day })}</a>
                  </li>
                ))}
              </ol>
            </nav>
            <ol className="war__days">
              {war.days.map((d) => (
                <li key={d.id}>
                  <Day day={d} g={g} i18n={i18n} primary={primary} />
                </li>
              ))}
            </ol>
            <Warriors warriors={war.warriors} g={g} i18n={i18n} primary={primary} id={`${headId}-warriors`} />
          </section>
        );
      })}
    </>
  );
}

/** The name of a side: the house it names in the registry (house.<side>), else its slug in words. */
export function sideName(g: Pick<LocalizedGraph, 'houses'>, side: string): string {
  const house = g.houses.get(`house.${side}`);
  if (house) return house.label;
  const words = side.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The language of a side's name on a page: a house's as its record gives it, else English (the slug's words). */
function sideLang(g: LocalizedGraph, side: string): string | undefined {
  return g.houses.has(`house.${side}`) ? langAttr(g, `house.${side}`) : g.locale === 'en' ? undefined : 'en';
}

function Day({ day, g, i18n, primary }: { day: WarDay; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined }) {
  const { t, href } = i18n;
  const x = t.epic.war;
  const e = g.entities.get(day.id);
  const telling = tellingLabeller(g);
  const person = (id: string) => personRef(g, id, href);
  const told = e?.attested?.[0]?.telling ?? primary ?? '';
  const id = slugOf(day.id);
  // Sides in the order the day names them; a side the day names for neither commander nor formation is not listed.
  return (
    <article className="war-day" id={id} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="war-day__head">
        <span className="war-day__n">{fmt(x.day, { n: day.day })}</span>
        {e ? (
          <Link href={href(entityHref(e.id))} prefetch={false} lang={langAttr(g, e.id)} className="war-day__event">
            {e.names.en}
          </Link>
        ) : null}
      </h3>
      {day.note ? (
        <p className="war-day__note" lang={langAttr(g, day.id)}>
          {day.note}
        </p>
      ) : null}
      {day.sides.length ? (
        <div className="war-day__sides">
          {day.sides.map((side) => {
            const commanders = day.commanders.filter((c) => c.side === side);
            const formations = day.formations.filter((f) => f.side === side);
            return (
              <section key={side} className="war-side" aria-label={sideName(g, side)}>
                <h4 lang={sideLang(g, side)}>{sideName(g, side)}</h4>
                <dl>
                  {commanders.length ? (
                    <div>
                      <dt>{x.commanders}</dt>
                      <dd>
                        <ul>
                          {commanders.map((c) => (
                            <li key={c.person}>
                              <PersonLink person={person(c.person)} />
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ) : null}
                  {formations.length ? (
                    <div>
                      <dt>{x.formations}</dt>
                      <dd>
                        <ul>
                          {formations.map((f, i) => {
                            const concept = f.concept ? g.entities.get(f.concept) : undefined;
                            return (
                              <li key={i}>
                                {concept ? (
                                  <Link href={href(entityHref(concept.id))} prefetch={false} lang={langAttr(g, concept.id)}>
                                    {f.name}
                                  </Link>
                                ) : (
                                  <span lang={i18n.locale === 'en' ? undefined : 'en'}>{f.name}</span>
                                )}{' '}
                                <Cite statements={[{ telling: told, sources: f.sources }]} tellingLabel={telling} sources={g.sources} i18n={i18n} />
                              </li>
                            );
                          })}
                        </ul>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            );
          })}
        </div>
      ) : null}
      <section className="war-day__fallen" aria-labelledby={`${id}-fallen`}>
        <h4 id={`${id}-fallen`}>{x.fallen}</h4>
        {day.deaths.length ? (
          <ul>
            {day.deaths.map((death, i) => (
              <li key={i} className="kin">
                <PersonLink person={person(death.victim)} />
                <span className="kin__term">{fmt(x.slainBy, { name: person(death.slayer).name })}</span>
                {death.contested ? <span className="kin__term kin__flag">{t.labels.bondStatus.contested}</span> : null}
                {death.telling !== primary ? (
                  <span className="kin__telling">{fmt(t.epic.telling.asToldIn, { telling: telling(death.telling).label })}</span>
                ) : null}
                <Cite statements={[{ telling: death.telling, sources: death.sources, note: death.note, noteLang: langAttr(g, death.victim) }]} tellingLabel={telling} sources={g.sources} i18n={i18n} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{x.noneFell}</p>
        )}
      </section>
    </article>
  );
}

function Warriors({ warriors, g, i18n, primary, id }: { warriors: readonly Warrior[]; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; id: string }) {
  const { t, href } = i18n;
  const x = t.epic.war;
  const person = (pid: string) => personRef(g, pid, href);
  const dayLink = (n: number) => fmt(x.day, { n });
  const telling = tellingLabeller(g);
  const toldIn = (told: string) =>
    told !== primary ? (
      <>
        {' '}
        <span className="kin__telling">{fmt(t.epic.telling.asToldIn, { telling: telling(told).label })}</span>
      </>
    ) : null;
  if (!warriors.length) return null;
  return (
    <section className="war__warriors" aria-labelledby={id}>
      <h3 id={id}>{x.warriors}</h3>
      <p className="hub__text">{x.warriorsIntro}</p>
      <ul className="war-fates">
        {warriors.map((w) => (
          <li key={w.id} className="war-fate" data-fate={w.fell.some((f) => f.telling === primary) ? 'fell' : 'unrecorded'}>
            <PersonLink person={person(w.id)} className="war-fate__name" />
            {w.sides.length ? (
              <span className="war-fate__side muted">
                {w.sides.map((side, i) => (
                  <span key={side} lang={sideLang(g, side)}>
                    {i ? ', ' : null}
                    {sideName(g, side)}
                  </span>
                ))}
              </span>
            ) : null}
            <ul className="war-fate__facts">
              {w.commanded.map((c, i) => (
                <li key={`c${i}`}>{fmt(x.led, { side: sideName(g, c.side), day: dayLink(c.day) })}</li>
              ))}
              {w.slew.map((s, i) => (
                <li key={`s${i}`}>
                  {fmt(x.slew, { name: person(s.victim).name, day: dayLink(s.day) })}
                  {toldIn(s.telling)}
                </li>
              ))}
            </ul>
            <p className="war-fate__end">
              {w.fell.length
                ? w.fell.map((f, i) => (
                    <span key={i}>
                      {i ? '; ' : null}
                      {fmt(x.fell, { day: dayLink(f.day), name: person(f.slayer).name })}
                      {f.contested ? ` (${t.labels.bondStatus.contested})` : null}
                      {toldIn(f.telling)}
                    </span>
                  ))
                : x.survived}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
