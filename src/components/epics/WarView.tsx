import Link from 'next/link';
import { fmt, joinList, plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import { entityHref } from '@/lib/content/hrefs';
import type { LocalizedGraph } from '@/lib/content/translations';
import { langAttr } from '@/lib/content/translations';
import { slugOf } from '@/lib/epics/hubs';
import { namedRef, personRef, tellingLabeller } from '@/lib/epics/view';
import { dayRuns, gather, type War, type WarDay, type Warrior } from '@/lib/epics/war';
import Cite from './Cite';
import OrderOfBattle, { ToldIn } from './OrderOfBattle';
import PersonLink from './PersonLink';

/**
 * The war of a hub, day by day (src/lib/epics/war.ts): for each war, its order of battle when it has one, a card per day with who led each side, how each
 * side was arrayed and who fell, then the fate of every warrior the days name. Server-rendered, no script; each day
 * has an anchor (its event's slug) and every statement opens where it is told. `wars` is read from `g` (corpusWars), so
 * its notes are in the page's language.
 */
export default function WarView({ wars, g, i18n, primary, path }: { wars: readonly War[]; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; /** Locale-free path of the page. */ path: string }) {
  const x = i18n.t.epic.war;
  return (
    <>
      {wars.map((war, wi) => {
        const name = war.id ? g.entities.get(war.id) : undefined;
        const side = sideLabeller(g, war);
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
              {war.days.length ? <span className="muted">{plural(i18n.locale, war.days.length, x.days)}</span> : null}
            </h2>
            <nav className="war__jump" aria-label={fmt(x.jump, { war: name?.names.en ?? x.unnamed })}>
              <ol>
                {war.order ? (
                  <li>
                    <a href={`#${headId}-order`}>{x.order.title}</a>
                  </li>
                ) : null}
                {war.days.map((d) => (
                  <li key={d.id}>
                    <a href={`#${slugOf(d.id)}`}>{fmt(x.day, { n: d.day })}</a>
                  </li>
                ))}
                {war.warriors.length ? (
                  <li>
                    <a href={`#${headId}-warriors`}>{x.warriors}</a>
                  </li>
                ) : null}
              </ol>
            </nav>
            {war.order ? <OrderOfBattle order={war.order} g={g} i18n={i18n} primary={primary} id={`${headId}-order`} path={path} /> : null}
            {war.days.length ? (
              <ol className="war__days">
                {war.days.map((d) => (
                  <li key={d.id}>
                    <Day day={d} side={side} g={g} i18n={i18n} primary={primary} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">{x.noDays}</p>
            )}
            <Warriors warriors={war.warriors} side={side} g={g} i18n={i18n} primary={primary} id={`${headId}-warriors`} />
          </section>
        );
      })}
    </>
  );
}

type SideLabel = (side: string) => { name: string; lang?: string };

/** The name of a side: as the war's order of battle names it, else the house it names in the registry (house.<side>), else its slug in words. */
export function sideLabeller(g: LocalizedGraph, war: Pick<War, 'order'>): SideLabel {
  return (side) => {
    const listed = war.order?.sides.find((s) => s.side === side);
    if (listed) return namedRef(g, listed.name);
    const house = g.houses.get(`house.${side}`);
    if (house) return { name: house.label, lang: langAttr(g, house.id) };
    const words = side.replace(/-/g, ' ');
    return { name: words.charAt(0).toUpperCase() + words.slice(1), lang: g.locale === 'en' ? undefined : 'en' };
  };
}

function Day({ day, side: sideLabel, g, i18n, primary }: { day: WarDay; side: SideLabel; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined }) {
  const { t, href } = i18n;
  const x = t.epic.war;
  const e = g.entities.get(day.id);
  const telling = tellingLabeller(g);
  const person = (id: string) => personRef(g, id, href);
  const told = e?.attested?.[0]?.telling ?? primary ?? '';
  const id = slugOf(day.id);
  // A side the day names for neither commander nor formation is not listed.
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
            const { name, lang } = sideLabel(side);
            return (
              <section key={side} className="war-side" aria-label={name}>
                <h4 lang={lang}>{name}</h4>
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
                                  <Link href={href(entityHref(concept.id))} prefetch={false} lang={langAttr(g, day.id)}>
                                    {f.name}
                                  </Link>
                                ) : (
                                  <span lang={langAttr(g, day.id)}>{f.name}</span>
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
            {/* One line per warrior and telling: several slayers of one warrior are named together, each with its place. */}
            {gather(day.deaths, (d) => [d.victim, d.telling, d.contested ?? ''].join(' ')).map((deaths) => {
              const [death] = deaths;
              return (
                <li key={`${death.victim} ${death.telling} ${death.contested ?? ''}`} className="kin">
                  <PersonLink person={person(death.victim)} />
                  <span className="kin__term">{fmt(x.slainBy, { name: joinList(i18n.locale, deaths.map((d) => person(d.slayer).name)) })}</span>
                  {death.contested ? <span className="kin__term kin__flag">{t.labels.bondStatus.contested}</span> : null}
                  <ToldIn telling={death.telling} primary={primary} g={g} i18n={i18n} />
                  <Cite statements={deaths.map((d) => ({ telling: d.telling, sources: d.sources, note: d.note, noteLang: langAttr(g, d.victim) }))} tellingLabel={telling} sources={g.sources} i18n={i18n} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">{x.noneFell}</p>
        )}
      </section>
    </article>
  );
}

function Warriors({ warriors, side, g, i18n, primary, id }: { warriors: readonly Warrior[]; side: SideLabel; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; id: string }) {
  const { t, href, locale } = i18n;
  const x = t.epic.war;
  const person = (pid: string) => personRef(g, pid, href);
  const names = (ids: readonly string[]) => joinList(locale, ids.map((pid) => person(pid).name));
  const dayName = (n: number) => fmt(x.day, { n });
  const spans = (days: readonly number[]) => joinList(locale, dayRuns(days).map(([from, to]) => (from === to ? dayName(from) : fmt(x.dayRange, { from, to }))));
  const toldIn = (told: string) =>
    told !== primary ? (
      <>
        {' '}
        <ToldIn telling={told} primary={primary} g={g} i18n={i18n} />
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
                {w.sides.map((s, i) => (
                  <span key={s} lang={side(s).lang}>
                    {i ? ', ' : null}
                    {side(s).name}
                  </span>
                ))}
              </span>
            ) : null}
            {w.commanded.length || w.slew.length ? (
              <ul className="war-fate__facts">
                {gather(w.commanded, (c) => c.side).map((cs) => (
                  <li key={cs[0].side}>{rich(x.led, { side: <span lang={side(cs[0].side).lang}>{side(cs[0].side).name}</span>, day: spans(cs.map((c) => c.day)) })}</li>
                ))}
                {gather(w.slew, (s) => `${s.day} ${s.telling}`).map((ss) => (
                  <li key={`${ss[0].day} ${ss[0].telling}`}>
                    {fmt(x.slew, { name: names([...new Set(ss.map((s) => s.victim))]), day: dayName(ss[0].day) })}
                    {toldIn(ss[0].telling)}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="war-fate__end">
              {w.fell.length || w.elsewhere.length ? null : x.survived}
              {gather(w.fell, (f) => [f.day, f.telling, f.contested ?? ''].join(' ')).map((fs, i) => (
                <span key={`f${i}`}>
                  {i ? '; ' : null}
                  {fmt(x.fell, { day: dayName(fs[0].day), name: names([...new Set(fs.map((f) => f.slayer))]) })}
                  {fs[0].contested ? ` (${t.labels.bondStatus.contested})` : null}
                  {toldIn(fs[0].telling)}
                </span>
              ))}
              {gather(w.elsewhere, (f) => [f.event ?? '', f.telling, f.contested ?? ''].join(' ')).map((fs, i) => {
                const [f] = fs;
                const event = f.event ? g.entities.get(f.event) : undefined;
                const name = names([...new Set(fs.map((y) => y.slayer))]);
                return (
                  <span key={`e${i}`}>
                    {i || w.fell.length ? '; ' : null}
                    {event ? rich(x.fellIn, { name, event: <span lang={langAttr(g, event.id)}>{event.names.en}</span> }) : fmt(x.fellElsewhere, { name })}
                    {f.contested ? ` (${t.labels.bondStatus.contested})` : null}
                    {toldIn(f.telling)}
                  </span>
                );
              })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
