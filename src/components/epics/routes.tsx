/**
 * The pages of an epic hub, written once for every hub: the hub itself, its family trees and its lineages. Each hub
 * has a static route directory (src/app/[lang]/ramayana) whose files bind these factories to the hub's config
 * (src/lib/epics/hubs.ts), so the Mahabharata's pages are the same code with another row.
 *
 *   /<hub>                                  the hub
 *   /<hub>/tree                             every house in one tree
 *   /<hub>/tree/<house>                     one named house
 *   /<hub>/lineages                         every recitation, by house
 *   /<hub>/lineages/<lineage>               one recitation
 *   /<hub>/lineages/compare/<house>         the recitations of a house side by side
 *   /<hub>/war                              the corpus's wars, their order of battle and days (hubs with `war`)
 *
 * Optional catch-all segments keep every route non-empty for the static export even before a hub has houses or
 * lineages (an empty generateStaticParams fails an `output: export` build).
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import SourceCitation from '@/components/SourceCitation';
import StaticMarkup, { staticMarkup } from '@/components/StaticMarkup';
import { fmt, plural } from '@/i18n/format';
import { rich } from '@/i18n/rich';
import { alternates, metadataI18n, pageI18n, withLocales, type PageI18n } from '@/i18n/server';
import { breadcrumbJsonLd } from '@/lib/agents/jsonld';
import { debateHref, visibleDebates } from '@/lib/content/debates';
import { kinshipOf } from '@/lib/content/kinship';
import { alignLineages } from '@/lib/content/lineages';
import { getGraph } from '@/lib/content/site';
import type { LocalizedGraph } from '@/lib/content/translations';
import { langAttr } from '@/lib/content/translations';
import { clusterItemId, clusterMembership } from '@/lib/content/clusters';
import { entityHref, kaalchakraHref } from '@/lib/content/hrefs';
import { learnHref } from '@/lib/content/learning';
import { inCorpus, tellingsOf } from '@/lib/epics/corpus';
import { drawingStyle } from '@/lib/epics/drawing-style';
import { hubData, hubHasContent, lineageSummary, type HubData } from '@/lib/epics/hub-data';
import { ALL_HOUSES, COMPARE_SEGMENT, compareHref, drawingHref, lineageHref, slugOf, treeHref, warHref, type Hub } from '@/lib/epics/hubs';
import { hubJourneys, isJourney } from '@/lib/epics/summary';
import { openingTelling } from '@/lib/epics/tree';
import { corpusWars, warDayCount, warHasContent } from '@/lib/epics/war';
import { houseLabel, memberAnchor, namedRef, personRef, tellingLabeller } from '@/lib/epics/view';
import { socialMetadata } from '@/lib/seo/metadata';
import { hubOg } from '@/lib/seo/og';
import type { Messages } from '@/i18n/messages';
import PersonLink from './PersonLink';
import Qualifier from './Qualifier';
import TellingFilter from './TellingFilter';
import TreeDrawing from './TreeDrawing';
import TreeView from './TreeView';
import WarView from './WarView';

type HubStrings = Messages['epic']['hubs'][keyof Messages['epic']['hubs']];

function strings(i18n: PageI18n, hub: Hub): HubStrings {
  return i18n.t.epic.hubs[hub.id as keyof Messages['epic']['hubs']];
}

/** The data of a hub, from the English graph (layouts depend on ids only). */
function data(hub: Hub): HubData {
  return hubData(getGraph(), hub);
}

/** A house's name in the page's language: its registry label or entity's name (houseLabel), or "Family of <root>". `langAttr(g, house)` is the language it is in. */
export function houseName(g: LocalizedGraph, i18n: PageI18n, d: HubData, house: string): string {
  const h = d.houses.find((x) => x.id === house);
  const name = houseLabel(g, house);
  return h && !h.named ? fmt(i18n.t.epic.tree.familyOf, { name }) : name;
}

/** How many recitations and how many catalogues a list of lineages holds, leaving out a kind it has none of. */
function lineageCounts(i18n: PageI18n, ls: readonly { kind?: string }[]): string {
  const x = i18n.t.epic.lineage;
  const { recitations, catalogues } = lineageSummary(ls);
  return [recitations || !catalogues ? plural(i18n.locale, recitations, x.recitations) : '', catalogues ? plural(i18n.locale, catalogues, x.catalogues) : ''].filter(Boolean).join(', ');
}

function meta(i18n: PageI18n, hub: Hub, path: string, title: string, description: string): Metadata {
  const alt = alternates(i18n.locale, path);
  return { title, description, alternates: alt, ...socialMetadata({ locale: i18n.locale, title, description, image: hubOg(i18n.locale, hub), canonical: alt.canonical as string }) };
}

/**
 * A page that has nothing to show yet stays out of search engines (it is not in the sitemap either; see publicPages).
 * Like a noindex source page it keeps its own canonical but names no other language: hreflang between noindex pages
 * sends search engines to pages they must not index (src/lib/seo/verify.ts).
 */
function unindexed(m: Metadata): Metadata {
  return { ...m, alternates: { canonical: m.alternates?.canonical }, robots: { index: false, follow: true } };
}

function Breadcrumbs({ i18n, hub, trail }: { i18n: PageI18n; hub: Hub; trail: { name: string; path?: string }[] }) {
  const s = strings(i18n, hub);
  return (
    <nav className="breadcrumbs" aria-label={i18n.t.entity.breadcrumb}>
      <Link href={i18n.href(hub.path)} prefetch={false}>
        {s.name}
      </Link>
      {trail.map((c, i) => (
        <span key={i}>
          {' / '}
          {c.path ? (
            <Link href={i18n.href(c.path)} prefetch={false}>
              {c.name}
            </Link>
          ) : (
            c.name
          )}
        </span>
      ))}
    </nav>
  );
}

/* ---------- The hub ---------- */

/** The learning paths of a hub: those with a step on one of its texts or on an entity of its corpus. */
function hubLearningPaths(g: LocalizedGraph, hub: Hub) {
  const ids = new Set([...hub.texts, ...[...g.entities.values()].filter((e) => inCorpus(e, hub.corpus)).map((e) => e.id)]);
  return g.learningPaths.filter((lp) => lp.steps.some((step) => step.entity !== undefined && ids.has(step.entity)));
}

/** The wheel cluster a hub links: a cluster whose hub it is and that gathers something (an empty cluster has no mark to open). */
function hubCluster(g: LocalizedGraph, hub: Hub) {
  const gathered = new Set([...clusterMembership(g.entities.values(), g.clusters).values()].map((c) => c.id));
  return g.clusters.find((c) => c.hub === hub.path && gathered.has(c.id));
}

export function hubRoute(hub: Hub) {
  async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
    const i18n = await metadataI18n(params);
    const s = strings(i18n, hub);
    const m = meta(i18n, hub, hub.path, s.title, s.metaDescription);
    return hubHasContent(data(hub)) ? m : unindexed(m);
  }

  async function Page({ params }: { params: Promise<{ lang: string }> }) {
    const i18n = await pageI18n(params);
    const { t, href, locale } = i18n;
    const x = t.epic.hub;
    const s = strings(i18n, hub);
    const books = s.books as Record<string, string>;
    const g = getGraph(locale);
    const d = data(hub);
    const telling = tellingLabeller(g);
    const person = (id: string) => personRef(g, id, href);
    const groups = [...d.houses.map((h) => ({ id: h.id, name: houseName(g, i18n, d, h.id), members: h.members, named: h.named })), ...(d.others.length ? [{ id: 'others', name: x.otherCharacters, members: d.others, named: false }] : [])];
    const debates = hub.debates.map((slug) => visibleDebates(g.debates).find((db) => db.slug === slug && db.published)).filter((db) => db !== undefined);
    const texts = hub.texts.flatMap((id) => {
      const e = g.entities.get(id);
      return e ? [e] : [];
    });
    const paths = hubLearningPaths(g, hub);
    const cluster = hubCluster(g, hub);
    const days = warDayCount(d.wars);
    const journeys = hub.route ? hubJourneys(g, hub).map((id) => g.entities.get(id)!) : [];
    const episodes = d.story.reduce((n, b) => n + b.length, 0);
    // A section with nothing to show is left out, and so is its place in the list of sections.
    const sections = [
      { id: 'story', label: s.story, show: true },
      { id: 'characters', label: x.characters, show: groups.length > 0 },
      { id: 'trees', label: x.trees, show: d.combined.nodes.length > 0 },
      { id: 'lineages', label: x.lineages, show: d.lineages.length > 0 },
      { id: 'war', label: x.war, show: hub.war && warHasContent(d.wars) },
      { id: 'route', label: x.route, show: hub.route },
      { id: 'texts', label: x.texts, show: texts.length > 0 },
      { id: 'tellings', label: x.tellings, show: d.listedTellings.length > 0 },
      { id: 'debates', label: x.debates, show: debates.length > 0 },
      { id: 'learning', label: x.learning, show: paths.length > 0 },
    ].filter((sec) => sec.show);
    const shown = new Set(sections.map((sec) => sec.id));
    return (
      <div className="main-content hub">
        <JsonLd data={breadcrumbJsonLd(locale, [{ name: s.name, path: hub.path }])} />
        <header className="hub__head">
          <p className="eyebrow">{t.common.site.name}</p>
          <h1>{s.title}</h1>
          <p className="lede">{s.lede}</p>
          <nav className="hub__nav" aria-label={x.nav}>
            <ul>
              {sections.map((sec) => (
                <li key={sec.id}>
                  <a href={`#${sec.id}`}>{sec.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <section className="hub__section" aria-labelledby="story">
          <h2 id="story">{s.story}</h2>
          <p className="hub__note">{x.storyNote}</p>
          <ol className={episodes ? 'hub__books hub__books--story' : 'hub__books'}>
            {hub.books.map((b, i) => {
              const entries = d.story[i] ?? [];
              return (
                <li key={b.id}>
                  <span className="hub__book-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="hub__book-name">{books[b.id]}</span>
                  <span className="hub__book-iast" lang="sa-Latn">
                    {b.iast}
                  </span>
                  {entries.length ? (
                    <ol className="hub__episodes" aria-label={fmt(x.episodesOf, { book: books[b.id] })}>
                      {entries.map((id) => {
                        const e = g.entities.get(id)!;
                        return (
                          <li key={id}>
                            <Link href={href(entityHref(id))} prefetch={false} lang={langAttr(g, id)}>
                              {e.names.en}
                              <Qualifier text={e.names.qualifier} />
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {episodes ? null : <p className="muted">{s.noEpisodes}</p>}
        </section>

        {shown.has('characters') ? (
          <section className="hub__section telling-scope" aria-labelledby="characters">
            <h2 id="characters">{x.characters}</h2>
            <TellingFilter name="hub-telling" options={d.tellings.map((id) => ({ id, ...telling(id) }))} primary={d.primary} initial={d.primary ?? 'all'} i18n={i18n} />
            <div className="hub__houses">
              {groups.map((h) => (
                <section key={h.id} className="hub__house" aria-labelledby={`house-${slugOf(h.id)}`}>
                  <h3 id={`house-${slugOf(h.id)}`}>
                    {h.named ? (
                      <Link href={href(treeHref(hub, h.id))} prefetch={false} lang={langAttr(g, h.id)}>
                        {h.name}
                      </Link>
                    ) : (
                      h.name
                    )}{' '}
                    <span className="muted">{plural(locale, h.members.length, x.members)}</span>
                  </h3>
                  <ul className="hub__people">
                    {h.members.map((id) => {
                      const e = g.entities.get(id);
                      return (
                        <li key={id} data-t={e ? [...tellingsOf(e)].join(' ') || undefined : undefined}>
                          <PersonLink person={person(id)} qualified />
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </section>
        ) : null}

        {shown.has('trees') ? (
          <section className="hub__section" aria-labelledby="trees">
            <h2 id="trees">{x.trees}</h2>
            <ul className="hub__cards">
              <li>
                <Link className="card" href={href(treeHref(hub))} prefetch={false}>
                  <h3>{x.treesAll}</h3>
                  <p>{plural(locale, d.combined.nodes.length, x.members)}</p>
                </Link>
              </li>
              {d.named.map((h) => (
                <li key={h.id}>
                  <Link className="card" href={href(treeHref(hub, h.id))} prefetch={false}>
                    <h3 lang={langAttr(g, h.id)}>{houseName(g, i18n, d, h.id)}</h3>
                    <p>{plural(locale, d.trees.get(h.id)!.nodes.length, x.members)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {shown.has('lineages') ? (
          <section className="hub__section" aria-labelledby="lineages">
            <h2 id="lineages">{x.lineages}</h2>
            <ul className="hub__cards">
              {[...d.lineagesByHouse].map(([house, ls]) => (
                <li key={house}>
                  <Link className="card" href={href(d.comparable.has(house) ? compareHref(hub, house) : lineageHref(hub, lineageSummary(ls).lead!.id))} prefetch={false}>
                    <h3 lang={langAttr(g, house)}>{houseName(g, i18n, d, house)}</h3>
                    <p>{lineageCounts(i18n, ls)}</p>
                  </Link>
                </li>
              ))}
              <li>
                <Link className="card" href={href(lineageHref(hub))} prefetch={false}>
                  <h3>{x.lineagesAll}</h3>
                  <p>{lineageCounts(i18n, d.lineages)}</p>
                </Link>
              </li>
            </ul>
          </section>
        ) : null}

        {shown.has('war') ? (
          <section className="hub__section" aria-labelledby="war">
            <h2 id="war">{x.war}</h2>
            <p className="hub__text">{x.warText}</p>
            <ul className="hub__cards">
              <li>
                <Link className="card" href={href(warHref(hub))} prefetch={false}>
                  <h3>{t.epic.war.title}</h3>
                  <p>{days ? plural(locale, days, t.epic.war.days) : t.epic.war.order.title}</p>
                </Link>
              </li>
            </ul>
          </section>
        ) : null}

        {shown.has('route') ? (
          <section className="hub__section" aria-labelledby="route">
            <h2 id="route">{x.route}</h2>
            {journeys.length ? (
              <>
                {/* Each journey's record, and the Map view with it selected: the Map draws the routes of every entry it shows. */}
                <p className="hub__text">{x.routeDrawn}</p>
                <ul className="hub__cards">
                  {journeys.map((e) => (
                    <li key={e.id}>
                      <Link className="card" href={href(entityHref(e.id))} prefetch={false} lang={langAttr(g, e.id)}>
                        <h3>{e.names.en}</h3>
                        {e.names.qualifier ? <p>{e.names.qualifier}</p> : null}
                        {(e.routes ?? [])
                          .filter(isJourney)
                          .map((r, i) => (
                            <p key={i}>{r.label}</p>
                          ))}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="hub__actions">
                  {journeys.map((e) => (
                    <Link key={e.id} className="btn" href={href(kaalchakraHref({ id: e.id, view: 'map' }))} prefetch={false}>
                      {journeys.length > 1 ? fmt(x.routeOnMapOf, { entry: e.names.en }) : x.routeOnMap}
                    </Link>
                  ))}
                </p>
              </>
            ) : (
              <>
                <p className="hub__text">{x.routeText}</p>
                <p>
                  <Link className="btn" href={href('/kaalchakra?view=map')} prefetch={false}>
                    {x.routeLink}
                  </Link>
                </p>
              </>
            )}
            {cluster ? <WheelLink g={g} i18n={i18n} cluster={cluster} /> : null}
          </section>
        ) : null}

        {shown.has('texts') ? (
          <section className="hub__section" aria-labelledby="texts">
            <h2 id="texts">{x.texts}</h2>
            <p className="hub__text">{x.textsIntro}</p>
            <ul className="hub__cards">
              {texts.map((e) => (
                <li key={e.id}>
                  <Link className="card" href={href(entityHref(e.id))} prefetch={false} lang={langAttr(g, e.id)}>
                    <h3>{e.names.en}</h3>
                    {e.names.qualifier ? <p>{e.names.qualifier}</p> : null}
                    {e.names.iast ? (
                      <p className="muted" lang="sa-Latn">
                        {e.names.iast}
                      </p>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
            {cluster && !shown.has('route') ? <WheelLink g={g} i18n={i18n} cluster={cluster} /> : null}
          </section>
        ) : null}

        {shown.has('tellings') ? (
          <section className="hub__section" aria-labelledby="tellings">
            <h2 id="tellings">{x.tellings}</h2>
            <p className="hub__text">{x.tellingsIntro}</p>
            <ul className="hub__tellings">
              {d.listedTellings.map((id) => {
                const row = g.tellings.get(id)!;
                const label = telling(id);
                return (
                  <li key={id}>
                    <span className="hub__telling-name" lang={label.lang}>
                      {label.label}
                    </span>{' '}
                    <span className="muted">{t.labels.tellingFamily[row.family]}</span>
                    {id === d.primary || (!d.primary && id === d.listedTellings[0]) ? <span className="kin__telling">{t.epic.telling.default}</span> : null}
                    <ul className="hub__editions" aria-label={x.editions}>
                      {row.editions.map((src) => {
                        const source = g.sources.get(src);
                        return <li key={src}>{source ? <SourceCitation source={source} record i18n={i18n} /> : src}</li>;
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {shown.has('debates') ? (
          <section className="hub__section" aria-labelledby="debates">
            <h2 id="debates">{x.debates}</h2>
            <p className="hub__text">{x.debatesIntro}</p>
            <ul className="hub__cards">
              {debates.map((db) => (
                <li key={db.slug}>
                  {/* Debates are not translated: the title is English in every language. */}
                  <Link className="card" href={href(debateHref(db))} prefetch={false} lang={locale === 'en' ? undefined : 'en'}>
                    <h3>{db.title}</h3>
                    <p>{db.question}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {shown.has('learning') ? (
          <section className="hub__section" aria-labelledby="learning">
            <h2 id="learning">{x.learning}</h2>
            <ul className="hub__cards">
              {paths.map((lp) => (
                <li key={lp.id}>
                  <Link className="card" href={href(learnHref(lp))} prefetch={false} lang={langAttr(g, lp.id)}>
                    <h3>{lp.title}</h3>
                    <p>{lp.audience}</p>
                  </Link>
                </li>
              ))}
            </ul>
            <p>
              <Link href={href('/learn')} prefetch={false}>
                {x.learningLink}
              </Link>
            </p>
          </section>
        ) : null}
      </div>
    );
  }

  return { generateMetadata, Page };
}

/** The hub's mark on the Kaalchakra: its wheel cluster, opened. */
function WheelLink({ g, i18n, cluster }: { g: LocalizedGraph; i18n: PageI18n; cluster: LocalizedGraph['clusters'][number] }) {
  const x = i18n.t.epic.hub;
  return (
    <>
      <h3>{x.wheel}</h3>
      <p className="hub__text">{x.wheelText}</p>
      <p>
        <Link href={i18n.href(`/kaalchakra?id=${encodeURIComponent(clusterItemId(cluster))}`)} prefetch={false} lang={langAttr(g, clusterItemId(cluster))}>
          {cluster.label}
        </Link>
      </p>
    </>
  );
}

/* ---------- Family trees ---------- */

type TreeParams = Promise<{ lang: string; house?: string[] }>;

/** The id of the tree on its page, which its drawing's lines carry too. */
const TREE_ID = 'tree';

export function treeRoute(hub: Hub) {
  const find = (house: string[] | undefined) => {
    const d = data(hub);
    if (!house || house.length === 0) return { d, house: undefined, model: d.combined };
    if (house.length !== 1) return undefined;
    const h = d.named.find((x) => slugOf(x.id) === house[0]);
    return h ? { d, house: h.id, model: d.trees.get(h.id)! } : undefined;
  };

  function generateStaticParams() {
    return [{ house: [] as string[] }, ...data(hub).named.map((h) => ({ house: [slugOf(h.id)] }))];
  }

  async function generateMetadata({ params }: { params: TreeParams }): Promise<Metadata> {
    const { house } = await params;
    const i18n = await metadataI18n(params);
    const found = find(house);
    if (!found) return {};
    const s = strings(i18n, hub);
    const x = i18n.t.epic.tree;
    const g = getGraph(i18n.locale);
    const title = found.house ? fmt(x.metaHouse, { house: houseName(g, i18n, found.d, found.house) }) : fmt(x.metaTitle, { hub: s.name });
    const m = meta(i18n, hub, treeHref(hub, found.house), title, fmt(x.metaDescription, { hub: s.name }));
    return found.model.nodes.length ? m : unindexed(m);
  }

  async function Page({ params }: { params: TreeParams }) {
    const { house } = await params;
    const i18n = await pageI18n(params);
    const found = find(house);
    if (!found) notFound();
    const { t, href, locale } = i18n;
    const x = t.epic.tree;
    const s = strings(i18n, hub);
    const g = getGraph(locale);
    const { d, model } = found;
    const title = found.house ? houseName(g, i18n, d, found.house) : x.combined;
    const path = treeHref(hub, found.house);
    const allHouses = hub.id === 'mahabharata' && !found.house;
    return (
      <div
        className={allHouses ? 'main-content tree-page tree-page--all-houses' : 'main-content tree-page'}
        style={allHouses ? ({ '--tree-people': model.nodes.length } as React.CSSProperties) : undefined}
      >
        <JsonLd data={breadcrumbJsonLd(locale, [{ name: s.name, path: hub.path }, { name: x.title, path: treeHref(hub) }, ...(found.house ? [{ name: title, path }] : [])])} />
        <Breadcrumbs i18n={i18n} hub={hub} trail={found.house ? [{ name: x.title, path: treeHref(hub) }, { name: title }] : [{ name: x.title }]} />
        <p className="eyebrow">{x.eyebrow}</p>
        <h1 lang={found.house ? langAttr(g, found.house) : undefined}>{title}</h1>
        <p className="lede">
          {found.house ? x.houseLede : fmt(x.combinedLede, { hub: s.name })}
          {model.edges.some((e) => e.spoken) ? ` ${x.spokenNote}` : null}
        </p>
        {d.named.length ? (
          <nav className="tree-page__nav" aria-label={x.houses}>
            <ul className="relations">
              <li>
                <Link href={href(treeHref(hub))} prefetch={false} aria-current={found.house ? undefined : 'page'}>
                  {x.combined}
                </Link>
              </li>
              {d.named.map((h) => (
                <li key={h.id}>
                  <Link href={href(treeHref(hub, h.id))} prefetch={false} aria-current={found.house === h.id ? 'page' : undefined} lang={langAttr(g, h.id)}>
                    {houseName(g, i18n, d, h.id)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {model.nodes.length ? <TreeView model={model} g={g} i18n={i18n} houseName={(h) => houseName(g, i18n, d, h)} id={TREE_ID} drawing={href(drawingHref(hub, found.house))} /> : <p className="muted">{fmt(x.empty, { hub: s.name })}</p>}
      </div>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}

/**
 * The drawings of the trees of a hub, a file each: /<hub>/drawings/<house>.svg, and all.svg for the combined tree. The
 * tree page reads its drawing in, so the two come from one model and one id.
 */
export function drawingRoute(hub: Hub) {
  const treeOf = (file: string) => {
    const d = data(hub);
    if (file === `${ALL_HOUSES}.svg`) return d.combined;
    const h = d.named.find((x) => `${slugOf(x.id)}.svg` === file);
    return h && d.trees.get(h.id);
  };

  function generateStaticParams() {
    return withLocales([ALL_HOUSES, ...data(hub).named.map((h) => slugOf(h.id))].map((name) => ({ drawing: `${name}.svg` })));
  }

  async function GET(_request: Request, { params }: { params: Promise<{ lang: string; drawing: string }> }): Promise<Response> {
    const { drawing } = await params;
    const i18n = await pageI18n(params);
    const model = treeOf(drawing);
    if (!model) notFound();
    const svg = staticMarkup(<TreeDrawing model={model} g={getGraph(i18n.locale)} i18n={i18n} id={TREE_ID} style={drawingStyle(openingTelling(model))} />);
    return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
  }

  return { generateStaticParams, GET };
}

/* ---------- Lineages ---------- */

/** The context of a lineage in the page's language: the lineages of a hub's data are the English ones. */
function contextOf(g: LocalizedGraph, l: HubData['lineages'][number]): string {
  return g.lineages.find((x) => x.id === l.id)?.context ?? l.context;
}

type LineageParams = Promise<{ lang: string; path?: string[] }>;

export function lineagesRoute(hub: Hub) {
  const find = (path: string[] | undefined) => {
    const d = data(hub);
    if (!path || path.length === 0) return { d, view: 'index' as const };
    if (path.length === 1) {
      const lineage = d.lineages.find((l) => slugOf(l.id) === path[0]);
      return lineage ? { d, view: 'recitation' as const, lineage } : undefined;
    }
    if (path.length === 2 && path[0] === COMPARE_SEGMENT) {
      const house = [...d.comparable.keys()].find((h) => slugOf(h) === path[1]);
      return house && d.comparable.has(house) ? { d, view: 'compare' as const, house } : undefined;
    }
    return undefined;
  };

  function generateStaticParams() {
    const d = data(hub);
    return [
      { path: [] as string[] },
      ...d.lineages.map((l) => ({ path: [slugOf(l.id)] })),
      ...[...d.comparable.keys()].map((house) => ({ path: [COMPARE_SEGMENT, slugOf(house)] })),
    ];
  }

  async function generateMetadata({ params }: { params: LineageParams }): Promise<Metadata> {
    const { path } = await params;
    const i18n = await metadataI18n(params);
    const found = find(path);
    if (!found) return {};
    const s = strings(i18n, hub);
    const x = i18n.t.epic.lineage;
    const g = getGraph(i18n.locale);
    const description = fmt(x.metaDescription, { hub: s.name });
    if (found.view === 'index') {
      const m = meta(i18n, hub, lineageHref(hub), fmt(x.metaTitle, { hub: s.name }), description);
      return found.d.lineages.length ? m : unindexed(m);
    }
    if (found.view === 'compare') return meta(i18n, hub, compareHref(hub, found.house), fmt(x.compareTitle, { house: houseName(g, i18n, found.d, found.house) }), description);
    const l = found.lineage;
    return meta(i18n, hub, lineageHref(hub, l.id), fmt(x.metaRecitation, { house: houseName(g, i18n, found.d, l.house), telling: tellingLabeller(g)(l.telling).label }), contextOf(g, l));
  }

  async function Page({ params }: { params: LineageParams }) {
    const { path } = await params;
    const i18n = await pageI18n(params);
    const found = find(path);
    if (!found) notFound();
    const { t, href, locale } = i18n;
    const x = t.epic.lineage;
    const s = strings(i18n, hub);
    const g = getGraph(locale);
    const d = found.d;
    const telling = tellingLabeller(g);
    const crumbs = [{ name: s.name, path: hub.path }, { name: x.title, path: lineageHref(hub) }];

    if (found.view === 'index') {
      return (
        <div className="main-content lineage-page">
          <JsonLd data={breadcrumbJsonLd(locale, crumbs)} />
          <Breadcrumbs i18n={i18n} hub={hub} trail={[{ name: x.title }]} />
          <h1>{x.title}</h1>
          <p className="lede">{x.lede}</p>
          {d.lineages.length ? (
            [...d.lineagesByHouse].map(([house, ls]) => (
              <section key={house} className="lineage-house" aria-labelledby={`h-${slugOf(house)}`}>
                <h2 id={`h-${slugOf(house)}`} lang={langAttr(g, house)}>
                  {houseName(g, i18n, d, house)}
                </h2>
                <ul className="lineage-list">
                  {[...ls.filter((l) => l.kind !== 'catalogue'), ...ls.filter((l) => l.kind === 'catalogue')].map((l) => (
                    <li key={l.id}>
                      <Link href={href(lineageHref(hub, l.id))} prefetch={false}>
                        {rich(x.toldIn, { telling: <span lang={telling(l.telling).lang}>{telling(l.telling).label}</span>, locator: l.source.locator })}
                      </Link>{' '}
                      <span className="muted">{plural(locale, l.members.length, x.members)}</span>
                      {l.kind === 'catalogue' ? <span className="kin__term"> ({t.labels.lineageKind.catalogue})</span> : null}
                    </li>
                  ))}
                </ul>
                {d.comparable.has(house) ? (
                  <p>
                    <Link className="btn" href={href(compareHref(hub, house))} prefetch={false}>
                      {x.compare}
                    </Link>
                  </p>
                ) : null}
              </section>
            ))
          ) : (
            <p className="muted">{x.empty}</p>
          )}
        </div>
      );
    }

    if (found.view === 'recitation') {
      const l = found.lineage;
      const source = g.sources.get(l.source.id);
      const name = houseName(g, i18n, d, l.house);
      return (
        <div className="main-content lineage-page">
          <JsonLd data={breadcrumbJsonLd(locale, [...crumbs, { name, path: lineageHref(hub, l.id) }])} />
          <Breadcrumbs i18n={i18n} hub={hub} trail={[{ name: x.title, path: lineageHref(hub) }, { name }]} />
          <p className="eyebrow">{x.recitation}</p>
          <h1 lang={langAttr(g, l.house)}>{name}</h1>
          <dl className="lineage-meta">
            <div>
              <dt>{t.epic.telling.legend}</dt>
              <dd>{rich(x.toldIn, { telling: <span lang={telling(l.telling).lang}>{telling(l.telling).label}</span>, locator: l.source.locator })}</dd>
            </div>
            <div>
              <dt>{x.context}</dt>
              <dd lang={langAttr(g, l.id)}>{contextOf(g, l)}</dd>
            </div>
            <div>
              <dt>{x.source}</dt>
              <dd>{source ? <SourceCitation source={source} locator={l.source.locator} record i18n={i18n} /> : l.source.id}</dd>
            </div>
          </dl>
          <ol className="lineage-members">
            {l.members.map((m, i) => (
              <li key={i} id={'node' in m ? memberAnchor(m.node) : undefined}>
                {l.kind === 'catalogue' ? null : <span className="lineage-members__link">{m.link ? t.labels.lineageLink[m.link] : null}</span>}
                <Member g={g} i18n={i18n} m={m} />
              </li>
            ))}
          </ol>
          <p className="lineage-actions">
            {d.comparable.has(l.house) ? (
              <Link className="btn" href={href(compareHref(hub, l.house))} prefetch={false}>
                {x.compare}
              </Link>
            ) : null}
            {d.named.some((h) => h.id === l.house) ? (
              <Link className="btn" href={href(treeHref(hub, l.house))} prefetch={false}>
                {t.epic.family.treeLink}
              </Link>
            ) : null}
          </p>
        </div>
      );
    }

    const house = found.house;
    const ls = d.comparable.get(house)!;
    const alignment = alignLineages(house, ls);
    const name = houseName(g, i18n, d, house);
    const title = fmt(x.compareTitle, { house: name });
    return (
      <div className="main-content lineage-page">
        <JsonLd data={breadcrumbJsonLd(locale, [...crumbs, { name: title, path: compareHref(hub, house) }])} />
        <Breadcrumbs i18n={i18n} hub={hub} trail={[{ name: x.title, path: lineageHref(hub) }, { name: title }]} />
        <h1>{title}</h1>
        <p className="lede">{x.compareLede}</p>
        <div className="lineage-compare" role="region" aria-labelledby="compare-caption" tabIndex={0}>
          <StaticMarkup as="table">
            <caption id="compare-caption" className="visually-hidden">
              {title}
            </caption>
            <thead>
              <tr>
                <td />
                {ls.map((l) => (
                  <th key={l.id} scope="col">
                    <Link href={href(lineageHref(hub, l.id))} prefetch={false}>
                      <span lang={telling(l.telling).lang}>{telling(l.telling).label}</span>
                    </Link>
                    <span className="muted"> {l.source.locator}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {alignment.rows.map((row) => {
                const first = row.cells.find((c) => c !== null)!;
                const label = row.entity ? personRef(g, row.key, href) : undefined;
                return (
                  <tr key={row.key}>
                    <th scope="row">
                      {label ? (
                        <PersonLink person={label} />
                      ) : (
                        <span>
                          {first.name ? <NameOnly g={g} name={first.name} /> : null}
                          {first.name?.iast ? (
                            <span className="muted" lang="sa-Latn">
                              {' '}
                              {first.name.iast}
                            </span>
                          ) : null}
                        </span>
                      )}
                    </th>
                    {row.cells.map((c, i) =>
                      c ? (
                        <td key={i} className={c.displaced ? 'is-displaced' : undefined}>
                          {fmt(x.position, { n: c.position })}
                          {c.link ? <span className="muted"> {t.labels.lineageLink[c.link]}</span> : null}
                          {c.name && c.name.en !== first.name?.en ? <span className="lineage-compare__variant"><NameOnly g={g} name={c.name} /></span> : null}
                          {c.displaced ? <span className="lineage-compare__flag">{x.displaced}</span> : null}
                        </td>
                      ) : (
                        <td key={i} className="is-gap">
                          {x.gap}
                        </td>
                      ),
                    )}
                  </tr>
                );
              })}
            </tbody>
          </StaticMarkup>
        </div>
      </div>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}

/* ---------- The war ---------- */

export function warRoute(hub: Hub) {
  async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
    const i18n = await metadataI18n(params);
    const s = strings(i18n, hub);
    const x = i18n.t.epic.war;
    const m = meta(i18n, hub, warHref(hub), fmt(x.metaTitle, { hub: s.name }), fmt(x.metaDescription, { hub: s.name }));
    return warHasContent(data(hub).wars) ? m : unindexed(m);
  }

  async function Page({ params }: { params: Promise<{ lang: string }> }) {
    const i18n = await pageI18n(params);
    const { t, locale } = i18n;
    const x = t.epic.war;
    const s = strings(i18n, hub);
    const g = getGraph(locale);
    const d = data(hub);
    // From this language's graph, unlike the hub's own: the view shows the notes of the days, the deaths and the order of battle.
    const wars = corpusWars(g, kinshipOf(g), hub.corpus);
    return (
      <div className="main-content war-page">
        <JsonLd data={breadcrumbJsonLd(locale, [{ name: s.name, path: hub.path }, { name: x.title, path: warHref(hub) }])} />
        <Breadcrumbs i18n={i18n} hub={hub} trail={[{ name: x.title }]} />
        <p className="eyebrow">{s.name}</p>
        <h1>{x.title}</h1>
        <p className="lede">{x.lede}</p>
        <p className="hub__note">{t.epic.hub.storyNote}</p>
        {warHasContent(wars) ? <WarView wars={wars} g={g} i18n={i18n} primary={d.primary} path={warHref(hub)} /> : <p className="muted">{fmt(x.empty, { hub: s.name })}</p>}
      </div>
    );
  }

  return { generateMetadata, Page };
}

/** The name of a figure only a lineage names: its Devanagari form on a page in Hindi where it has one, else English. */
function NameOnly({ g, name }: { g: LocalizedGraph; name: { en: string; native?: string } }) {
  const shown = namedRef(g, name);
  return <span lang={shown.lang}>{shown.name}</span>;
}

function Member({ g, i18n, m }: { g: LocalizedGraph; i18n: PageI18n; m: LocalizedGraph['lineages'][number]['members'][number] }) {
  if ('entity' in m) {
    const e = g.entities.get(m.entity);
    return (
      <Link href={i18n.href(entityHref(m.entity))} prefetch={false} lang={e ? langAttr(g, m.entity) : undefined}>
        {e?.names.en ?? m.entity}
      </Link>
    );
  }
  return (
    <span>
      <span className="lineage-members__name">
        <NameOnly g={g} name={m.name} />
      </span>
      {m.name.iast ? (
        <span className="muted" lang="sa-Latn">
          {' '}
          {m.name.iast}
        </span>
      ) : null}{' '}
      <span className="kin__term">{i18n.t.epic.lineage.nameOnly}</span>
    </span>
  );
}

