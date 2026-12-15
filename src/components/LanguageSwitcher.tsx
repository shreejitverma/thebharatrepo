'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { localePath, splitLocale, type Locale } from '@/i18n/locales';
import { linkRel } from '@/lib/content/hrefs';

export interface SwitcherLanguage {
  code: Locale;
  /** The language's own name. */
  name: string;
  htmlLang: string;
  /** Its name is in a script the page has no web font for (pageHasFontsFor), so it is set in a system face. */
  systemFace: boolean;
}

/**
 * The current page in every language, as a disclosure: the header shows the current language, and opening it
 * lists them all. A <details> element, so it opens without JavaScript and holds any number of languages in the
 * same space. Each language is named in itself and tagged with its own `lang`, so a reader who cannot read the
 * page's language still finds theirs, and a screen reader says it in the right voice.
 *
 * Plain links, not client navigation: the target has another <html lang>, another set of preloaded fonts and
 * another search index. The server renders each link to the same path; a click also carries the query string
 * and fragment, so a Kaalchakra view or a search stays where it was.
 */
export default function LanguageSwitcher({
  locale,
  label,
  languages,
  to,
}: {
  locale: Locale;
  label: string;
  languages: SwitcherLanguage[];
  /** A fixed language-free path to link to instead of the current page: the 404 page has no page to keep. */
  to?: string;
}) {
  // splitLocale gives the same path for "/en/x" (prerendering) and "/x" (the browser), so hydration matches.
  const current_path = splitLocale(usePathname()).path;
  const path = to ?? current_path;
  const details = useRef<HTMLDetailsElement>(null);
  const current = languages.find((l) => l.code === locale);
  const close = () => details.current?.removeAttribute('open');
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (details.current?.open && !details.current.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <nav className="lang-switch" aria-label={label}>
      <details
        ref={details}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !details.current?.open) return;
          close();
          details.current.querySelector('summary')?.focus();
        }}
        onBlur={(e) => {
          // Focus moved out of the menu with the keyboard: close it, so it never covers the page behind. A pointer
          // is handled below instead: WebKit does not focus a link on mousedown, so a blur there says nothing.
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
        }}
      >
        <summary title={label}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" />
          </svg>
          <span className="visually-hidden">{label}: </span>
          <span className="lang-switch__current" lang={current?.htmlLang}>
            {current?.name}
          </span>
        </summary>
        <ul>
          {languages.map((l) => {
            const href = localePath(l.code, path);
            return (
              <li key={l.code}>
                <a
                  href={href}
                  className={l.systemFace ? 'lang-switch__system-face' : undefined}
                  lang={l.htmlLang}
                  hrefLang={l.htmlLang}
                  rel={linkRel(path)}
                  aria-current={l.code === locale ? 'true' : undefined}
                  onClick={(e) => {
                    e.currentTarget.href = `${href}${window.location.search}${window.location.hash}`;
                  }}
                >
                  {l.name}
                </a>
              </li>
            );
          })}
        </ul>
      </details>
    </nav>
  );
}
