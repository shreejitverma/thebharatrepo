import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import WheelSvg from '@/components/kaalchakra/WheelSvg';
import GradeBadge from '@/components/GradeBadge';
import JsonLd from '@/components/JsonLd';
import { websiteJsonLd } from '@/lib/agents/jsonld';
import { getDrawnIndex, getGraph, getIndex } from '@/lib/content/site';
import { CATEGORIES } from '@/lib/content/schema';
import { GRADES, KINDS, isTraditional } from '@/lib/content/labels';
import { linkedHubs, type HubSummary } from '@/lib/epics/summary';
import { orderedItems } from '@/components/kaalchakra/shared';
import { STATIC_WHEEL_LENS, WHEEL_MARKS_ID } from '@/components/kaalchakra/wheelMarks';
import { KC_WHEEL_MARKS_URL } from '@/lib/content/public-data';
import { fmt, plural } from '@/i18n/format';
import type { Locale } from '@/i18n/locales';
import type { Messages } from '@/i18n/messages';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

type HubId = keyof Messages['home']['epic'];

/** What an epic's card counts: its characters and episodes, leaving out a count of none, or failing both its records. */
function epicCounts(locale: Locale, h: Messages['home'], s: HubSummary): string {
  const parts = [s.characters ? plural(locale, s.characters, h.characters) : '', s.episodes ? plural(locale, s.episodes, h.episodes) : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : plural(locale, s.records, h.records);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const { site } = t.common;
  const alt = alternates(locale, '/');
  return { alternates: alt, ...socialMetadata({ locale, title: site.titleDefault, description: site.description, image: sitePageOg(locale, 'home'), canonical: alt.canonical as string }) };
}

export default async function Home({ params }: { params: Params }) {
  const { locale, t, href } = await pageI18n(params);
  const h = t.home;
  const g = getGraph(locale);
  const items = getIndex(locale);
  const datings = [...g.entities.values()].flatMap((e) => e.datings);
  const scholarly = datings.filter((d) => !isTraditional(d.method));
  // Counted on the English graph: a hub's data depends on ids only (src/components/epics/routes.tsx).
  const epics = linkedHubs(getGraph());
  const ab = scholarly.length ? Math.round((100 * scholarly.filter((d) => d.grade === 'A' || d.grade === 'B').length) / scholarly.length) : 0;

  return (
    <div className="main-content">
      <JsonLd data={websiteJsonLd(locale)} />
      <section className="home-hero">
        <div>
          <p className="eyebrow">{h.eyebrow}</p>
          <h1>{h.title}</h1>
          <p className="lede">{h.lede}</p>
          <div className="home-hero__actions">
            <Link href={href('/kaalchakra')} prefetch={false} className="btn btn--primary">
              {h.enter}
            </Link>
            <Link href={href('/methodology')} prefetch={false} className="btn">
              {h.howWeKnow}
            </Link>
          </div>
          <div className="stat-row">
            <div className="stat">
              <span className="stat__n">{items.length}</span>
              <span className="stat__l">{h.statEntries}</span>
            </div>
            <div className="stat">
              <span className="stat__n">{g.sources.size}</span>
              <span className="stat__l">{h.statSources}</span>
            </div>
            <div className="stat">
              <span className="stat__n">{ab}%</span>
              <span className="stat__l">{h.statGraded}</span>
            </div>
          </div>
        </div>
        <Link href={href('/kaalchakra')} prefetch={false} className="home-hero__wheel" aria-hidden="true" tabIndex={-1}>
          {/* The marks come from a static file (written by scripts/build-content.ts from the same index), not this page. */}
          <WheelSvg items={[]} count={orderedItems(getDrawnIndex(locale), STATIC_WHEEL_LENS).length} marksHref={`${KC_WHEEL_MARKS_URL}#${WHEEL_MARKS_ID}`} kinds={KINDS} lens={STATIC_WHEEL_LENS} selectedId={null} />
        </Link>
      </section>

      <section aria-labelledby="how">
        <h2 id="how">{h.gradesTitle}</h2>
        <div className="grade-strip">
          {GRADES.map((gr) => (
            <div key={gr}>
              <GradeBadge grade={gr} t={t.labels} />
              <p>{h.gradeExample[gr]}</p>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          {fmt(h.traditionNote, { label: t.labels.grade.D })}
        </p>
      </section>

      {epics.length ? (
        <section aria-labelledby="epics">
          <h2 id="epics">{h.epics}</h2>
          <div className="category-grid">
            {epics.map((s) => (
              <Link key={s.hub.id} href={href(s.hub.path)} prefetch={false} className="card">
                <h3>{t.epic.hubs[s.hub.id as HubId].title}</h3>
                <p>{h.epic[s.hub.id as HubId]}</p>
                <p className="card__meta">{epicCounts(locale, h, s)}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="read">
        <h2 id="read">{h.read}</h2>
        <div className="category-grid">
          {CATEGORIES.map((c) => (
            <Link key={c} href={href(`/${c}`)} prefetch={false} className="card">
              <h3>{t.labels.category[c]}</h3>
              <p>{t.common.categoryDescription[c]}</p>
              <p className="card__meta">{plural(locale, g.articles.filter((a) => a.category === c).length, h.articles)}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
