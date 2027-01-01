import { fmt, plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import type { PageI18n } from '@/i18n/server';
import type { BattleSide, Leader, OrderOfBattle as Order } from '@/lib/content/schema';
import { langAttr, orderKey, type LocalizedGraph } from '@/lib/content/translations';
import { namedRef, personRef, tellingLabeller } from '@/lib/epics/view';
import { leadersByCommand } from '@/lib/epics/war';
import TranslationNotice from '@/components/TranslationNotice';
import Cite from './Cite';
import PersonLink from './PersonLink';

/**
 * A war's order of battle (content/mahabharata/order-of-battle.yaml): each side with the telling's own total, its
 * commanders, and behind a disclosure everyone else named on it; then those who joined neither side. Server-rendered,
 * no script. Every statement opens where it is told; a leader without a record is a name, not a link. `order` is the
 * localized one: its notes are in the page's language where they are translated, else English and marked as English.
 */
export default function OrderOfBattle({ order, g, i18n, primary, id, path }: { order: Order; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; id: string; /** Locale-free path of the page. */ path: string }) {
  const x = i18n.t.epic.war.order;
  const cite = citer(g, i18n);
  const noteLang = langAttr(g, orderKey(order.war));
  const state = g.state(orderKey(order.war));
  return (
    <section className="war-order" aria-labelledby={id}>
      <h3 id={id}>{x.title}</h3>
      <p className="hub__text">{x.intro}</p>
      {state === 'stale' ? <TranslationNotice state={state} path={path} i18n={i18n} /> : null}
      {order.unit ? (
        <div className="war-order__unit">
          <p>
            <strong>{x.unit}</strong> <span lang={noteLang}>{order.unit.note}</span>
          </p>
          <ToldIn telling={order.unit.telling} primary={primary} g={g} i18n={i18n} />
          {cite(order.unit)}
        </div>
      ) : null}
      <div className="war-order__sides">
        {order.sides.map((side) => (
          <Side key={side.side} side={side} g={g} i18n={i18n} primary={primary} noteLang={noteLang} id={`${id}-${side.side}`} />
        ))}
      </div>
      {order.apart.length ? (
        <section className="war-order__apart" aria-labelledby={`${id}-apart`}>
          <h4 id={`${id}-apart`}>{x.apart}</h4>
          <ul className="war-leaders">
            {order.apart.map((l, i) => (
              <Row key={i} leader={l} g={g} i18n={i18n} primary={primary} noteLang={noteLang} />
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

function Side({ side, g, i18n, primary, noteLang, id }: { side: BattleSide; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; noteLang: string | undefined; id: string }) {
  const { t, locale } = i18n;
  const x = t.epic.war.order;
  const cite = citer(g, i18n);
  const name = namedRef(g, side.name);
  const { commanders, others } = leadersByCommand(side);
  const rows = (list: readonly Leader[]) => (
    <ul className="war-leaders">
      {list.map((l, i) => (
        <Row key={i} leader={l} g={g} i18n={i18n} primary={primary} noteLang={noteLang} />
      ))}
    </ul>
  );
  return (
    <section className="war-order__side" aria-labelledby={id}>
      <h4 id={id} lang={name.lang}>
        {name.name}
      </h4>
      {side.strength.map((s, i) => (
        <div key={i} className="war-order__strength">
          {/* A citation is a <details>, which a paragraph cannot hold, so its line is a <div>. */}
          <div className="war-order__total">
            <strong>{plural(locale, s.akshauhinis, x.akshauhinis)}</strong>
            <ToldIn telling={s.telling} primary={primary} g={g} i18n={i18n} />
            {cite(s)}
          </div>
          {s.note ? (
            <p className="war-leader__note" lang={noteLang}>
              {s.note}
            </p>
          ) : null}
        </div>
      ))}
      {commanders.length ? (
        <>
          <h5>{t.epic.war.commanders}</h5>
          {rows(commanders)}
        </>
      ) : null}
      {others.length ? (
        commanders.length ? (
          <details className="war-order__more">
            <summary>{plural(locale, others.length, x.others)}</summary>
            {rows(others)}
          </details>
        ) : (
          rows(others)
        )
      ) : null}
    </section>
  );
}

/** One leader: the name and realm, then each statement with its place, then the note. Someone who stands apart has only the first. */
function Row({ leader: l, g, i18n, primary, noteLang }: { leader: Pick<Leader, 'person' | 'name' | 'realm' | 'telling' | 'sources' | 'akshauhinis' | 'command' | 'note'>; g: LocalizedGraph; i18n: PageI18n; primary: string | undefined; noteLang: string | undefined }) {
  const x = i18n.t.epic.war.order;
  const cite = citer(g, i18n);
  const who = l.person ? personRef(g, l.person, i18n.href) : namedRef(g, l.name!);
  const realm = l.realm ? namedRef(g, l.realm) : undefined;
  return (
    <li className="war-leader">
      <div className="war-leader__who">
        <PersonLink person={who} className="war-leader__name" />
        {!l.person && l.name?.iast && l.name.iast !== who.name ? (
          <span className="muted war-leader__iast" lang="sa-Latn">
            {l.name.iast}
          </span>
        ) : null}
        {realm ? (
          <span className="muted" lang={realm.lang}>
            {realm.name}
          </span>
        ) : null}
        <ToldIn telling={l.telling} primary={primary} g={g} i18n={i18n} />
        {l.sources ? cite({ telling: l.telling, sources: l.sources }) : null}
      </div>
      {l.command || l.akshauhinis ? (
        <ul className="war-leader__facts">
          {l.command ? (
            <li>
              <span>{l.command.of === 'host' ? x.host : x.division}</span>
              {cite({ telling: l.telling, sources: l.command.sources })}
            </li>
          ) : null}
          {l.akshauhinis ? (
            <li>
              <span>{fmt(x.brings, { troops: plural(i18n.locale, l.akshauhinis.count, x.akshauhinis) })}</span>
              {cite({ telling: l.telling, sources: l.akshauhinis.sources })}
            </li>
          ) : null}
        </ul>
      ) : null}
      {l.note ? (
        <p className="war-leader__note" lang={noteLang}>
          {l.note}
        </p>
      ) : null}
    </li>
  );
}

function citer(g: LocalizedGraph, i18n: PageI18n) {
  const telling = tellingLabeller(g);
  const cite = (s: { telling: string; sources: Leader['sources'] }) => <Cite statements={[{ telling: s.telling, sources: s.sources ?? [] }]} tellingLabel={telling} sources={g.sources} i18n={i18n} />;
  return cite;
}

/** The telling of a statement, named when it is not the one the page shows first. */
export function ToldIn({ telling, primary, g, i18n }: { telling: string; primary: string | undefined; g: LocalizedGraph; i18n: PageI18n }) {
  if (telling === primary) return null;
  const { label, lang } = tellingLabeller(g)(telling);
  return <span className="kin__telling">{rich(i18n.t.epic.telling.asToldIn, { telling: <span lang={lang}>{label}</span> })}</span>;
}
