import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import Link from 'next/link';
import GradeBadge from '@/components/GradeBadge';
import { GRADES, DATING_METHODS, isTraditional } from '@/lib/content/labels';
import { SEGMENTS } from '@/lib/time/scale';
import { YUGA_YEARS } from '@/lib/time';
import { fmt } from '@/i18n/format';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';
import { rich } from '@/i18n/rich';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/methodology');
  return {
    title: t.pages.methodology.metaTitle,
    description: t.pages.methodology.description,
    alternates: alt,
    ...socialMetadata({ locale, title: t.pages.methodology.metaTitle, description: t.pages.methodology.description, image: sitePageOg(locale, 'methodology'), canonical: alt.canonical as string }),
  };
}

/** An era's name in the page language; an era of the time scale without one fails the build. */
function eraName(names: Record<string, string | undefined>, id: string): string {
  const name = names[id];
  if (name === undefined) throw new Error(`pages.methodology.eras has no name for the era "${id}"`);
  return name;
}

const cell = { padding: 6, borderBottom: '1px solid var(--line)' } as const;
const head = { textAlign: 'left', ...cell } as const;

export default async function MethodologyPage({ params }: { params: Params }) {
  const { locale, t, href } = await pageI18n(params);
  const x = t.pages.methodology;
  const eraStarts: Record<string, string | undefined> = x.eraStarts;
  const years = (n: number) => n.toLocaleString(locale === DEFAULT_LOCALE ? 'en-US' : LOCALES[locale].htmlLang);
  return (
    <div className="main-content">
      <div className="prose-wrap">
        <p className="eyebrow">{x.eyebrow}</p>
        <h1>{x.heading}</h1>
        <p className="lede" style={{ marginTop: 0 }}>
          {x.lede}
        </p>

        <h2 id="grades">{x.grades.heading}</h2>
        <p>{x.grades.intro}</p>
        <div style={{ display: 'grid', gap: 14 }}>
          {GRADES.map((g) => (
            <div key={g}>
              <GradeBadge grade={g} t={t.labels} />
              <p style={{ margin: '4px 0 0' }}>{x.grades.text[g]}</p>
            </div>
          ))}
        </div>

        <h2>{x.lenses.heading}</h2>
        <p>{rich(x.lenses.text, { scholarship: <strong>{x.lenses.scholarship}</strong>, tradition: <strong>{x.lenses.tradition}</strong> })}</p>

        <h2>{x.methods.heading}</h2>
        <ul>
          {DATING_METHODS.map((m) => (
            <li key={m}>
              {t.labels.method[m]} {isTraditional(m) ? <span className="muted">{x.methods.traditionNote}</span> : null}
            </li>
          ))}
        </ul>

        <h2>{x.scale.heading}</h2>
        <p>{x.scale.text}</p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.95rem' }}>
            <thead>
              <tr>
                <th style={head}>{x.scale.era}</th>
                <th style={head}>{x.scale.starts}</th>
                <th style={head}>{x.scale.share}</th>
                <th style={head}>{x.scale.scale}</th>
              </tr>
            </thead>
            <tbody>
              {SEGMENTS.map((s) => (
                <tr key={s.id}>
                  <td style={cell}>{eraName(x.eras, s.id)}</td>
                  {/* The oldest era has no lower boundary on the wheel: it starts with the kalpa. */}
                  <td style={cell}>{eraStarts[s.id] ?? x.scale.startOfKalpa}</td>
                  <td style={cell}>{Math.round(s.share * 100)}%</td>
                  <td style={cell}>{s.interp === 'log' ? x.scale.logarithmic : x.scale.linear}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>{x.calendars.heading}</h2>
        <p>{x.calendars.text}</p>
        <p>{fmt(x.calendars.yugas, { kali: years(YUGA_YEARS.kali), mahayuga: years(YUGA_YEARS.mahayuga), kalpa: years(YUGA_YEARS.kalpa) })}</p>

        <h2>{x.sources.heading}</h2>
        <p>{x.sources.primary}</p>
        <p>{x.sources.review}</p>

        <h2>{x.corrections.heading}</h2>
        <p>
          {rich(x.corrections.text, {
            log: (
              <Link href={href('/corrections')} prefetch={false}>
                {x.corrections.log}
              </Link>
            ),
            repo: <a href="https://github.com/shreejitverma/thebharatrepo">{x.corrections.repo}</a>,
          })}
        </p>
        <p className="muted">{fmt(x.glance.text, { list: GRADES.map((g) => fmt(x.glance.item, { grade: g, label: t.labels.grade[g].toLowerCase() })).join(x.glance.separator) })}</p>
      </div>
    </div>
  );
}
