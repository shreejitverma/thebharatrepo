'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { localePath, splitLocale, type Locale } from '@/i18n/locales';

export interface NavLink {
  /** The locale-free route, such as "/archive". */
  path: string;
  label: string;
  primary?: boolean;
}

/**
 * The main navigation. The header builds `links` in the page's language; a link is current when the locale-free path matches.
 *
 * Nothing here is prefetched. The header is in view on every page, so a prefetched link is downloaded on every visit,
 * which a phone on 4G pays for and few readers use: the three category links that were left cost 9 requests a page.
 * Without it a click waits one round trip for the page's payload.
 */
export default function NavLinks({ locale, links, label }: { locale: Locale; links: NavLink[]; label: string }) {
  // splitLocale gives the same path for "/en/x" (prerendering) and "/x" (the browser), so hydration matches.
  const { path } = splitLocale(usePathname());
  return (
    <nav className="site-nav" aria-label={label}>
      {links.map((l) => {
        const active = path === l.path || path.startsWith(`${l.path}/`);
        return (
          <Link key={l.path} href={localePath(locale, l.path)} prefetch={false} aria-current={active ? 'page' : undefined} className={l.primary ? 'site-nav__primary' : undefined}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
