import type { ServedPicture } from '@/lib/content/media';

/**
 * A picture from the site's own host, in the format and width the browser chooses. `width` and `height` keep its place while it
 * loads, so nothing moves, and the text stands without it: the alternative text is here and the caption and credit are the caller's.
 * Lazy by default, because React turns an eager image into a preload hint in the page's RSC payload, which would
 * download it ahead of the text.
 */
export default function Picture({ picture, alt, sizes, lang, className }: { picture: ServedPicture; alt: string; /** How wide the page shows it, as the `sizes` attribute says it. */ sizes: string; lang?: string; className?: string }) {
  return (
    <picture>
      {picture.sources.map((source) => (
        <source key={source.type} type={source.type} srcSet={source.srcSet} sizes={sizes} />
      ))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={picture.src} alt={alt} lang={lang} className={className} width={picture.width} height={picture.height} loading="lazy" decoding="async" />
    </picture>
  );
}
