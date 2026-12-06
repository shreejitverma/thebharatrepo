import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import '../styles/fonts.css';
import './globals.css';
import '../styles/learning.css';
import '../styles/print.css';
import SiteShell from '@/components/SiteShell';
import { SITE_URL } from '@/lib/content/site';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, localePath } from '@/i18n/locales';
import { getMessages } from '@/i18n/messages';

/**
 * The 404 page for every address that matches no route, in any language.
 *
 * The root layout lives under app/[lang], so there is no layout above this page: Next.js serves it as one
 * static document (experimental.globalNotFound in next.config.ts), with no server rendering per request. It
 * cannot know which language the missing address was in, so the page frame is English and the message is
 * given in every language, each tagged with its own `lang` and linking to that language's home page.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${getMessages(DEFAULT_LOCALE).common.notFound.metaTitle} | ${getMessages(DEFAULT_LOCALE).common.site.name}`,
  robots: { index: false, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6efe3' },
    { media: '(prefers-color-scheme: dark)', color: '#15120f' },
  ],
};

export default function GlobalNotFound() {
  return (
    // This one document answers every unmatched address, so the switcher leads to each language's home page, not to "this page".
    <SiteShell locale={DEFAULT_LOCALE} switchTo="/">
      <div className="main-content">
        <p className="eyebrow">404</p>
        {LOCALE_CODES.map((locale, i) => {
          const t = getMessages(locale).common.notFound;
          const Heading = i === 0 ? 'h1' : 'h2';
          return (
            <section key={locale} lang={LOCALES[locale].htmlLang} dir={LOCALES[locale].dir} style={{ maxWidth: 720 }}>
              <Heading>{t.title}</Heading>
              <p className="lede" style={{ marginTop: 0 }}>
                {t.text}
              </p>
              <p>
                <Link href={localePath(locale, '/')} prefetch={false} hrefLang={LOCALES[locale].htmlLang}>
                  {t.home}
                </Link>
                {' · '}
                <Link href={localePath(locale, '/search')} prefetch={false} hrefLang={LOCALES[locale].htmlLang}>
                  {t.search}
                </Link>
              </p>
            </section>
          );
        })}
      </div>
    </SiteShell>
  );
}
