import { READING_LEVEL_AUDIENCE, type ReadingLevel } from '@/lib/content/labels';

/**
 * A text at up to three reading levels. Every available version is in the static HTML; CSS keyed on
 * <html data-reading-level> shows one (see styles/learning.css), falling back kids -> teen -> adult.
 * Without JavaScript the adult text shows. Search indexes every version, which its ranking is tuned on, but
 * not the audience labels, which would otherwise match every leveled page.
 */
export default function LeveledText({
  adult,
  teen,
  kids,
  className,
  tagged = false,
  audience = READING_LEVEL_AUDIENCE,
  lang,
}: {
  adult: string;
  teen?: string;
  kids?: string;
  className?: string;
  /** Label each version with its audience, for pages where the level must be explicit. */
  tagged?: boolean;
  /** The audience labels in the page's language; English by default. */
  audience?: Record<ReadingLevel, string>;
  /** Language of the text when it differs from the page's (an untranslated record). */
  lang?: string;
}) {
  const versions: [ReadingLevel, string | undefined][] = [
    ['adult', adult],
    ['teen', teen],
    ['kids', kids],
  ];
  return (
    <div className={`rl ${className ?? ''}`} data-has-teen={teen ? '' : undefined} data-has-kids={kids ? '' : undefined}>
      {versions.map(([level, text]) =>
        text ? (
          <p key={level} data-rl={level}>
            {tagged && level !== 'adult' ? (
              <span data-pagefind-ignore>
                <span className="rl__tag">{audience[level]}</span>
                <span className="visually-hidden">: </span>
              </span>
            ) : null}
            {lang ? <span lang={lang}>{text}</span> : text}
          </p>
        ) : null,
      )}
    </div>
  );
}
