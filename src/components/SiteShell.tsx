import { preload } from 'react-dom';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import DraftNotice from '@/components/DraftNotice';
import WebMcp from '@/components/WebMcp';
import { READING_LEVEL_BOOT_SCRIPT } from '@/lib/reading-level';
import { LocaleProvider } from '@/i18n/LocaleContext';
import { LOCALES, localePath, type Locale } from '@/i18n/locales';
import { getMessages } from '@/i18n/messages';
import { ATOM_TYPE, feedPath, feedTitle } from '@/lib/agents/feed';

/**
 * The whole document around a page: <html> in the page's language, the header, the editorial notice and the
 * footer. Shared by the root layout (src/app/[lang]/layout.tsx) and the site-wide 404 page
 * (src/app/global-not-found.tsx), which Next.js renders outside any layout.
 */
export default function SiteShell({ locale, switchTo, children }: { locale: Locale; /** Where the language switcher leads, when not to the current page. */ switchTo?: string; children: React.ReactNode }) {
  const def = LOCALES[locale];
  const t = getMessages(locale);
  /**
   * Fonts are self-hosted (src/styles/fonts.css, public/fonts): the build never contacts Google Fonts.
   * Only the subsets a language needs above the fold are preloaded (LOCALES[locale].preloadFonts); every other
   * subset (latin-ext for IAST, italics, another script) loads on demand through its unicode-range.
   */
  for (const name of def.preloadFonts) preload(`/fonts/v1/${name}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  return (
    // suppressHydrationWarning: the boot scripts set data-js and data-reading-level on <html> before hydration; React owns neither.
    // data-js is set before first paint so no-JavaScript fallbacks (.no-js-only) never flash.
    <html lang={def.htmlLang} dir={def.dir} data-script={def.script} suppressHydrationWarning>
      {/* This component is the document of an App Router layout, where <head> is the element to use; the rule is about pages/. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.setAttribute('data-js','')" }} />
        <script dangerouslySetInnerHTML={{ __html: READING_LEVEL_BOOT_SCRIPT }} />
        {/* The language's Atom feed of new and changed records and articles (src/lib/agents/feed.ts), for feed readers to discover. */}
        <link rel="alternate" type={ATOM_TYPE} title={feedTitle(locale)} href={feedPath(locale)} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          {t.common.skipToContent}
        </a>
        <LocaleProvider locale={locale}>
          <Header locale={locale} switchTo={switchTo} />
          <main id="main">
            <DraftNotice className="draft-notice" t={t.shared.draftNotice} href={localePath(locale, '/methodology')} />
            {children}
          </main>
          <Footer locale={locale} />
          <WebMcp />
        </LocaleProvider>
      </body>
    </html>
  );
}
