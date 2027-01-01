import Link from 'next/link';
import { REPO_URL } from '@/lib/content/site-url';
import { getGraph } from '@/lib/content/site';
import { visibleDebates } from '@/lib/content/debates';
import { linkedHubs } from '@/lib/epics/summary';
import { typeListingHref } from '@/lib/content/listing';
import { listedTypes } from './TypeListing';
import { LOCALES, LOCALE_CODES, localePath, pageHasFontsFor, type Locale } from '@/i18n/locales';
import { getMessages, type Messages } from '@/i18n/messages';

// No link here is prefetched, as in the header (NavLinks): on a short page the footer is in view on load, so every visit
// would pay for it. Prefetching /search also downloads Pagefind's runtime and the search interface (about 22 KB
// compressed, measured on the empty /ramayana/tree, 2026-12-15).
export default function Footer({ locale }: { locale: Locale }) {
  const { common: t, archive, epic } = getMessages(locale);
  const f = t.footer;
  const href = (path: string) => localePath(locale, path);
  // The debates index is linked only once it lists something: owner approval publishes the first debate.
  const showDebates = visibleDebates(getGraph().debates).length > 0;
  // An epic hub is linked once its corpus has an entity and its page has something to show (src/lib/epics/summary.ts).
  const hubs = linkedHubs(getGraph()).map((s) => s.hub);
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div>
          <h2>{t.site.name}</h2>
          <p style={{ margin: 0 }}>{f.tagline}</p>
        </div>
        <div>
          <h2>{f.explore}</h2>
          <ul>
            <li><Link href={href('/kaalchakra')} prefetch={false}>{t.nav.kaalchakra}</Link></li>
            <li><Link href={href('/archive')} prefetch={false}>{t.nav.archive}</Link></li>
            <li><Link href={href('/learn')} prefetch={false}>{t.nav.learn}</Link></li>
            {showDebates ? <li><Link href={href('/debates')} prefetch={false}>{t.nav.debates}</Link></li> : null}
            {hubs.map((hub) => (
              <li key={hub.id}><Link href={href(hub.path)} prefetch={false}>{epic.hubs[hub.id as keyof Messages['epic']['hubs']].name}</Link></li>
            ))}
            <li><Link href={href('/search')} prefetch={false}>{f.search}</Link></li>
          </ul>
        </div>
        {/*
          Every record type's A to Z listing, so from any page every record is at most three static links away
          (src/lib/content/listing.ts). The listings of the other languages are linked too, in a full-width row per
          language below the columns, each named in its own language, so a record page in any language is three clicks from the home page (/) as well as from its
          language's home page (scripts/check-click-depth.ts).
        */}
        <div>
          <h2>{f.browse}</h2>
          <ul>
            {listedTypes().map((type) => (
              <li key={type}><Link href={href(typeListingHref(type))} prefetch={false}>{archive.types[type]}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h2>{f.howWeKnow}</h2>
          <ul>
            <li><Link href={href('/methodology')} prefetch={false}>{f.methodology}</Link></li>
            <li><Link href={href('/sources')} prefetch={false}>{f.bibliography}</Link></li>
            <li><Link href={href('/corrections')} prefetch={false}>{f.corrections}</Link></li>
          </ul>
        </div>
        <div>
          <h2>{f.open}</h2>
          <ul>
            <li><Link href={href('/data')} prefetch={false}>{f.openData}</Link></li>
            <li><a href={REPO_URL}>{f.sourceCode}</a></li>
            <li><a href={`${REPO_URL}/issues/new?labels=content`}>{f.reportError}</a></li>
            <li>{f.license}</li>
          </ul>
        </div>
        {LOCALE_CODES.filter((other) => other !== locale).map((other) => {
          const { name, htmlLang, script } = LOCALES[other];
          const types = getMessages(other).archive.types;
          // A script the page has no web font for is set in a system face, as in the language switcher.
          const face = pageHasFontsFor(locale, script) ? undefined : 'site-footer__system-face';
          const [before, after = ''] = f.browseIn.split('{language}');
          return (
            <div key={other} className="site-footer__elsewhere">
              <h2>
                {before}
                <span lang={htmlLang} className={face}>{name}</span>
                {after}
              </h2>
              <ul lang={htmlLang} className={face}>
                {listedTypes().map((type) => (
                  <li key={type}>
                    <a href={localePath(other, typeListingHref(type))} hrefLang={htmlLang}>{types[type]}</a>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </footer>
  );
}
