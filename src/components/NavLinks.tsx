'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Every page shows these links, so a prefetched one is downloaded on every visit, which a phone on 4G pays for.
 * /kaalchakra is not prefetched: its RSC payload is small (about 6.5 KB compressed), but prefetching it also fetches
 * its two client chunks (about 30 KB) and, through the page's preload hint, the Kaalchakra core /data/kaalchakra.json
 * (about 108 KB at 2,116 entries, growing with the archive; measured 2026-12-06). /archive is not prefetched because its
 * payload lists every entry (about 205 KB compressed). Measured on a production build, 2026-12-05.
 */
interface NavLink {
  href: string;
  label: string;
  primary?: boolean;
  prefetch?: false;
}

const LINKS: NavLink[] = [
  { href: '/kaalchakra', label: 'Kaalchakra', primary: true, prefetch: false },
  { href: '/archive', label: 'Archive', prefetch: false },
  { href: '/learn', label: 'Learn', prefetch: false },
  { href: '/debates', label: 'Debates', prefetch: false },
  { href: '/history', label: 'History' },
  { href: '/philosophy', label: 'Philosophy' },
  { href: '/science', label: 'Science' },
  { href: '/literature', label: 'Literature' },
  { href: '/art-and-culture', label: 'Art and Culture' },
  { href: '/music', label: 'Music' },
  { href: '/language', label: 'Language' },
];

/** `debates` is false while no debate is published (or, in a preview build, drafted): the index would be empty. */
export default function NavLinks({ debates }: { debates: boolean }) {
  const path = usePathname();
  const links = debates ? LINKS : LINKS.filter((l) => l.href !== '/debates');
  // On the search page nothing is prefetched: on a slow connection those requests queue ahead of the index
  // and result downloads, and held the first result back by about 1.4 s in the Lighthouse profile.
  const searching = path === '/search';
  return (
    <nav className="site-nav" aria-label="Main">
      {links.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link key={l.href} href={l.href} prefetch={searching ? false : l.prefetch} aria-current={active ? 'page' : undefined} className={l.primary ? 'site-nav__primary' : undefined}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
