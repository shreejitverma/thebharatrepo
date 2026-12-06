'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { localePath, splitLocale, type Locale } from '@/i18n/locales';

export interface NavLink {
  /** The locale-free route, such as "/archive". */
  path: string;
  label: string;
  primary?: boolean;
  prefetch?: false;
}

/** The main navigation. The header builds `links` in the page's language; a link is current when the locale-free path matches. */
export default function NavLinks({ locale, links, label }: { locale: Locale; links: NavLink[]; label: string }) {
  // splitLocale gives the same path for "/en/x" (prerendering) and "/x" (the browser), so hydration matches.
  const { path } = splitLocale(usePathname());
  // On the search page nothing is prefetched: on a slow connection those requests queue ahead of the index
  // and result downloads, and held the first result back by about 1.4 s in the Lighthouse profile.
  const searching = path === '/search';
  return (
    <nav className="site-nav" aria-label={label}>
      {links.map((l) => {
        const active = path === l.path || path.startsWith(`${l.path}/`);
        return (
          <Link key={l.path} href={localePath(locale, l.path)} prefetch={searching ? false : l.prefetch} aria-current={active ? 'page' : undefined} className={l.primary ? 'site-nav__primary' : undefined}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
