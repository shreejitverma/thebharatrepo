import Link from 'next/link';
import SearchBar from './SearchBar';
import NavLinks, { type NavLink } from './NavLinks';
import LanguageSwitcher from './LanguageSwitcher';
import { getGraph } from '@/lib/content/site';
import { visibleDebates } from '@/lib/content/debates';
import { CATEGORIES } from '@/lib/content/labels';
import { LOCALES, LOCALE_CODES, localePath, pageHasFontsFor, type Locale } from '@/i18n/locales';
import { getMessages } from '@/i18n/messages';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="16" cy="16" r="4" fill="var(--gold)" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={16 + 6 * Math.cos(a)} y1={16 + 6 * Math.sin(a)} x2={16 + 12.5 * Math.cos(a)} y2={16 + 12.5 * Math.sin(a)} stroke="var(--accent)" strokeWidth="1.4" />;
      })}
    </svg>
  );
}

export default function Header({ locale, switchTo }: { locale: Locale; /** Where the language switcher leads, when not to the current page (see LanguageSwitcher). */ switchTo?: string }) {
  const t = getMessages(locale);
  // As in the footer, the debates index is linked only once it lists something.
  const debates = visibleDebates(getGraph().debates).length > 0;
  /**
   * `path` is the locale-free route, which NavLinks compares with the current page. Every page shows these links,
   * so a prefetched one is downloaded on every visit, which a phone on 4G pays for. /kaalchakra is not prefetched:
   * its RSC payload is small (about 6.5 KB compressed), but prefetching it also fetches its two client chunks
   * (about 30 KB) and, through the page's preload hints, the Kaalchakra core /data/kaalchakra.json (about 108 KB at
   * 2,116 entries, growing with the archive; measured 2026-12-06) and, in another language, its names file.
   * /archive is not prefetched because its payload lists every entry (about 205 KB compressed). Measured on a
   * production build, 2026-12-05.
   */
  const links: NavLink[] = [
    { path: '/kaalchakra', label: t.common.nav.kaalchakra, primary: true, prefetch: false },
    { path: '/archive', label: t.common.nav.archive, prefetch: false },
    { path: '/learn', label: t.common.nav.learn, prefetch: false },
    ...(debates ? [{ path: '/debates', label: t.common.nav.debates, prefetch: false as const }] : []),
    ...CATEGORIES.map((c) => ({ path: `/${c}`, label: t.labels.category[c] })),
  ];
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href={localePath(locale, '/')} prefetch={false} className="brand" aria-label={t.common.site.home}>
          <BrandMark className="brand__mark" />
          <span className="brand__name">{t.common.site.name}</span>
        </Link>
        <NavLinks locale={locale} links={links} label={t.common.nav.label} />
        <SearchBar action={localePath(locale, '/search')} t={t.common.searchBar} />
        <LanguageSwitcher locale={locale} label={t.common.language.label} to={switchTo} languages={LOCALE_CODES.map((code) => ({ code, name: LOCALES[code].name, htmlLang: LOCALES[code].htmlLang, systemFace: !pageHasFontsFor(locale, LOCALES[code].script) }))} />
      </div>
    </header>
  );
}
