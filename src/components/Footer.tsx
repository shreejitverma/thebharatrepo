import Link from 'next/link';
import { REPO_URL } from '@/lib/content/site-url';
import { getGraph } from '@/lib/content/site';
import { visibleDebates } from '@/lib/content/debates';
import { localePath, type Locale } from '@/i18n/locales';
import { getMessages } from '@/i18n/messages';

// The archive-wide index routes are not prefetched; see Header.
export default function Footer({ locale }: { locale: Locale }) {
  const { common: t } = getMessages(locale);
  const f = t.footer;
  const href = (path: string) => localePath(locale, path);
  // The debates index is linked only once it lists something: owner approval publishes the first debate.
  const showDebates = visibleDebates(getGraph().debates).length > 0;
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
            <li><Link href={href('/search')}>{f.search}</Link></li>
          </ul>
        </div>
        <div>
          <h2>{f.howWeKnow}</h2>
          <ul>
            <li><Link href={href('/methodology')}>{f.methodology}</Link></li>
            <li><Link href={href('/sources')} prefetch={false}>{f.bibliography}</Link></li>
            <li><Link href={href('/corrections')} prefetch={false}>{f.corrections}</Link></li>
          </ul>
        </div>
        <div>
          <h2>{f.open}</h2>
          <ul>
            <li><Link href={href('/data')}>{f.openData}</Link></li>
            <li><a href={REPO_URL}>{f.sourceCode}</a></li>
            <li><a href={`${REPO_URL}/issues/new?labels=content`}>{f.reportError}</a></li>
            <li>{f.license}</li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
