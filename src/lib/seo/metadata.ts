/**
 * The Open Graph and Twitter card metadata of a page, from its title, description and image (src/lib/seo/og.ts).
 *
 * Next.js merges metadata shallowly, so a page that sets `openGraph` replaces the root layout's whole `openGraph`
 * (src/app/[lang]/layout.tsx): this helper therefore writes every field, the site name and locale included, rather
 * than relying on the layout's. Image URLs are site paths; the layout's `metadataBase` makes them absolute.
 */

import type { Metadata } from 'next';
import { LOCALES, type Locale } from '../../i18n/locales';
import { getMessages } from '../../i18n/messages';
import { OG_HEIGHT, OG_WIDTH, type OgImage } from './og';

export interface SocialInput {
  locale: Locale;
  title: string;
  description: string;
  image: OgImage;
  /** The page's canonical site path, as its `alternates.canonical` (og:url). */
  canonical?: string;
  /** For an article: og:type article, with its dates, section and tags. */
  article?: { publishedTime?: string; modifiedTime?: string; section?: string; tags?: readonly string[] };
}

export function socialMetadata({ locale, title, description, image, canonical, article }: SocialInput): Pick<Metadata, 'openGraph' | 'twitter'> {
  const site = getMessages(locale).common.site;
  const images = [{ url: image.path, width: OG_WIDTH, height: OG_HEIGHT, alt: image.alt, type: 'image/png' }];
  const base = { title, description, url: canonical, siteName: site.name, locale: LOCALES[locale].ogLocale, images };
  return {
    openGraph: article
      ? { ...base, type: 'article', publishedTime: article.publishedTime, modifiedTime: article.modifiedTime, section: article.section, tags: article.tags ? [...article.tags] : undefined }
      : { ...base, type: 'website' },
    twitter: { card: 'summary_large_image', title, description, images: [{ url: image.path, alt: image.alt }] },
  };
}
