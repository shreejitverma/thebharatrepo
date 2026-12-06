import CopyLinkButton from './CopyLinkButton';
import { SITE_URL } from '@/lib/content/site-url';
import type { PageI18n } from '@/i18n/server';

type SocialShareProps = {
  title: string;
  category: string;
  slug: string;
  tags: string[];
  i18n: PageI18n;
};

/** Query string from defined values, in the encoding each network's share endpoint expects. */
function query(params: Record<string, string | undefined>): string {
  const p = Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined);
  return p.length ? `?${p.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : '';
}

// Brand marks on a 64 by 64 grid, from react-share (MIT, Klaus Nygard), drawn as a glyph on a brand-coloured disc.
// The colours are theme tokens (--share-disc-* and --share-glyph*, in globals.css and docs/design/palette.md), where
// the palette test holds every glyph to 3:1 on its disc and every disc to 3:1 on the page in both themes.
const ICONS = {
  facebook: 'M34.1,47V33.3h4.6l0.7-5.3h-5.3v-3.4c0-1.5,0.4-2.6,2.6-2.6l2.8,0v-4.8c-0.5-0.1-2.2-0.2-4.1-0.2 c-4.1,0-6.9,2.5-6.9,7V28H24v5.3h4.6V47H34.1z',
  x: 'M41.116 18.375h4.962l-10.84 12.39 12.753 16.86H38.005l-7.821-10.226-8.949 10.226h-4.965l11.595-13.253-12.234-15.997H25.87l7.07 9.347zm-1.741 26.28h2.749L24.376 21.189h-2.953z',
  linkedin: 'M20.4,44h5.4V26.6h-5.4V44z M23.1,18c-1.7,0-3.1,1.4-3.1,3.1c0,1.7,1.4,3.1,3.1,3.1 c1.7,0,3.1-1.4,3.1-3.1C26.2,19.4,24.8,18,23.1,18z M39.5,26.2c-2.6,0-4.4,1.4-5.1,2.8h-0.1v-2.4h-5.2V44h5.4v-8.6 c0-2.3,0.4-4.5,3.2-4.5c2.8,0,2.8,2.6,2.8,4.6V44H46v-9.5C46,29.8,45,26.2,39.5,26.2z',
  whatsapp: 'm42.32286,33.93287c-0.5178,-0.2589 -3.04726,-1.49644 -3.52105,-1.66732c-0.4712,-0.17346 -0.81554,-0.2589 -1.15987,0.2589c-0.34175,0.51004 -1.33075,1.66474 -1.63108,2.00648c-0.30032,0.33658 -0.60064,0.36247 -1.11327,0.12945c-0.5178,-0.2589 -2.17994,-0.80259 -4.14759,-2.56312c-1.53269,-1.37217 -2.56312,-3.05503 -2.86603,-3.57283c-0.30033,-0.5178 -0.03366,-0.80259 0.22524,-1.06149c0.23301,-0.23301 0.5178,-0.59547 0.7767,-0.90616c0.25372,-0.31068 0.33657,-0.5178 0.51262,-0.85437c0.17088,-0.36246 0.08544,-0.64725 -0.04402,-0.90615c-0.12945,-0.2589 -1.15987,-2.79613 -1.58964,-3.80584c-0.41424,-1.00971 -0.84142,-0.88027 -1.15987,-0.88027c-0.29773,-0.02588 -0.64208,-0.02588 -0.98382,-0.02588c-0.34693,0 -0.90616,0.12945 -1.37736,0.62136c-0.4712,0.5178 -1.80194,1.76053 -1.80194,4.27186c0,2.51134 1.84596,4.945 2.10227,5.30747c0.2589,0.33657 3.63497,5.51458 8.80262,7.74113c1.23237,0.5178 2.1903,0.82848 2.94111,1.08738c1.23237,0.38836 2.35599,0.33657 3.24402,0.20712c0.99159,-0.15534 3.04985,-1.24272 3.47963,-2.45956c0.44013,-1.21683 0.44013,-2.22654 0.31068,-2.45955c-0.12945,-0.23301 -0.46601,-0.36247 -0.98382,-0.59548m-9.40068,12.84407l-0.02589,0c-3.05503,0 -6.08417,-0.82849 -8.72495,-2.38189l-0.62136,-0.37023l-6.47252,1.68286l1.73463,-6.29129l-0.41424,-0.64725c-1.70875,-2.71846 -2.6149,-5.85116 -2.6149,-9.07706c0,-9.39809 7.68934,-17.06155 17.15993,-17.06155c4.58253,0 8.88029,1.78642 12.11655,5.02268c3.23625,3.21036 5.02267,7.50812 5.02267,12.06476c-0.0078,9.3981 -7.69712,17.06155 -17.14699,17.06155m14.58906,-31.58846c-3.93529,-3.80584 -9.1133,-5.95471 -14.62789,-5.95471c-11.36055,0 -20.60848,9.2065 -20.61625,20.52564c0,3.61684 0.94757,7.14565 2.75211,10.26282l-2.92557,10.63564l10.93337,-2.85309c3.0136,1.63108 6.4052,2.4958 9.85634,2.49839l0.01037,0c11.36574,0 20.61884,-9.2091 20.62403,-20.53082c0,-5.48093 -2.14111,-10.64081 -6.03239,-14.51915',
} as const;

function Icon({ network }: { network: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 64 64" width="32" height="32" aria-hidden="true" className={`share-icon share-icon--${network}`}>
      <circle className="share-icon__disc" cx="32" cy="32" r="32" />
      <path className="share-icon__glyph" d={ICONS[network]} />
    </svg>
  );
}

/**
 * Plain share links, rendered on the server: no share library and no script beyond the copy button.
 * Each opens the network's own share page in a new tab.
 */
export default function SocialShare({ title, category, slug, tags, i18n }: SocialShareProps) {
  const t = i18n.t.components.share;
  const shareUrl = `${SITE_URL}${i18n.href(`/${category}/${slug}`)}`;
  const hashtag = tags.length > 0 ? `#${tags[0].replace(/[^A-Za-z0-9]/g, '')}` : undefined;
  const links: { network: keyof typeof ICONS; label: string; href: string }[] = [
    { network: 'facebook', label: t.facebook, href: `https://www.facebook.com/sharer/sharer.php${query({ u: shareUrl, hashtag })}` },
    { network: 'x', label: t.x, href: `https://x.com/intent/tweet${query({ url: shareUrl, text: title })}` },
    { network: 'linkedin', label: t.linkedin, href: `https://www.linkedin.com/sharing/share-offsite/${query({ url: shareUrl })}` },
    { network: 'whatsapp', label: t.whatsapp, href: `https://wa.me/${query({ text: `${title} ${shareUrl}` })}` },
  ];

  return (
    <div className="social-share">
      <h2 style={{ fontSize: '1.1rem', marginTop: 0 }}>{t.title}</h2>
      <div className="share-buttons">
        {links.map((l) => (
          <a key={l.network} className="share-buttons__link" href={l.href} aria-label={l.label} target="_blank" rel="noopener noreferrer">
            <Icon network={l.network} />
          </a>
        ))}
        <CopyLinkButton url={shareUrl} t={{ copy: t.copy, copied: t.copied }} />
      </div>
    </div>
  );
}
