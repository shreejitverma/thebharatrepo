import type { Metadata, Viewport } from 'next';
import '../../styles/fonts.css';
import '../globals.css';
import '../../styles/learning.css';
import '../../styles/epics.css';
import '../../styles/print.css';
import SiteShell from '@/components/SiteShell';
import { SITE_URL } from '@/lib/content/site';
import { LOCALES } from '@/i18n/locales';
import { localeParams, metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string }>;

/**
 * The root layout sits under the [lang] segment, so every route exists once per language (src/i18n/locales.ts)
 * and is prerendered for each. English keeps its unprefixed public URLs: next.config.ts rewrites "/x" to
 * "/en/x". An address that matches no route, or names an unknown language, gets the static 404 page
 * (src/app/global-not-found.tsx), never a render.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return localeParams();
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, t } = await metadataI18n(params);
  const { site } = t.common;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: site.titleDefault, template: `%s | ${site.name}` },
    description: site.description,
    openGraph: { siteName: site.name, type: 'website', locale: LOCALES[locale].ogLocale },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6efe3' },
    { media: '(prefers-color-scheme: dark)', color: '#15120f' },
  ],
};

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Params }) {
  const { locale } = await pageI18n(params);
  return <SiteShell locale={locale}>{children}</SiteShell>;
}
