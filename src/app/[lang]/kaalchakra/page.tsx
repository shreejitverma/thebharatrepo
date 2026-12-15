import type { Metadata } from 'next';
import { socialMetadata } from '@/lib/seo/metadata';
import { sitePageOg } from '@/lib/seo/og';
import { Suspense } from 'react';
import { preload } from 'react-dom';
import Kaalchakra from '@/components/kaalchakra/Kaalchakra';
import KaalchakraFallback from '@/components/kaalchakra/KaalchakraFallback';
import { KC_ITEMS_URL, kcNamesUrl } from '@/lib/content/public-data';
import { getDrawnIndex, getGraph, getIndex } from '@/lib/content/site';
import { fmt } from '@/i18n/format';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { alternates, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const alt = alternates(locale, '/kaalchakra');
  return {
    title: t.kaalchakra.metaTitle,
    description: t.kaalchakra.metaDescription,
    alternates: alt,
    ...socialMetadata({ locale, title: t.kaalchakra.metaTitle, description: t.kaalchakra.metaDescription, image: sitePageOg(locale, 'kaalchakra'), canonical: alt.canonical as string }),
  };
}

export default async function KaalchakraPage({ params }: { params: Params }) {
  const { locale, t, href } = await pageI18n(params);
  const k = t.kaalchakra;
  const items = getIndex(locale);
  // Start the download of the core with the HTML, in parallel with the scripts; fetch() then reuses this response.
  // A translation's names are laid over the core before the first paint, so they start with it.
  preload(KC_ITEMS_URL, { as: 'fetch', crossOrigin: 'anonymous' });
  const names = kcNamesUrl(locale);
  if (names) preload(names, { as: 'fetch', crossOrigin: 'anonymous' });
  const aliases = Object.fromEntries(getGraph().aliases);
  return (
    <div className="main-content kc-page">
      <p className="eyebrow">{k.eyebrow}</p>
      <h1>{k.title}</h1>
      <p className="lede kc-intro" style={{ marginTop: 0 }}>
        {fmt(k.lede, { count: items.length })}
      </p>
      {locale === DEFAULT_LOCALE ? null : <p className="translation-notice">{k.interfaceNotice}</p>}
      {/* The interactive views are English in every language for now, and are tagged as such; translated entry text is tagged with its own language. */}
      <div lang={locale === DEFAULT_LOCALE ? undefined : 'en'}>
        {/* Kaalchakra reads its state from the search params and fetches its items, so static prerendering stops at this boundary. */}
        <Suspense fallback={<KaalchakraFallback items={getDrawnIndex(locale)} href={href} />}>
          <Kaalchakra aliases={aliases} />
        </Suspense>
      </div>
    </div>
  );
}
