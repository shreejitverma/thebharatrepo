import { fmt } from '@/i18n/format';
import { DEFAULT_LOCALE, LOCALES, localePath } from '@/i18n/locales';
import type { PageI18n } from '@/i18n/server';
import { linkRel } from '@/lib/content/hrefs';
import type { TranslationState } from '@/lib/content/translations';

/**
 * Says, on a page in another language than English, when its content is the English original (no usable
 * translation yet) or a translation the English text has since moved past, and links to the English page.
 * Renders nothing for a current translation and on English pages.
 */
export default function TranslationNotice({ state, path, i18n }: { state: TranslationState; /** Locale-free path of this page. */ path: string; i18n: PageI18n }) {
  if (state === 'source' || state === 'translated') return null;
  const t = i18n.t.common.translation;
  const language = LOCALES[i18n.locale].name;
  const english = LOCALES[DEFAULT_LOCALE];
  return (
    <p className="translation-notice" data-translation={state} data-pagefind-ignore>
      {fmt(state === 'stale' ? t.stale : t.fallback, { language })}{' '}
      <a href={localePath(DEFAULT_LOCALE, path)} hrefLang={english.htmlLang} rel={linkRel(path)}>
        {t.readEnglish}
      </a>
    </p>
  );
}
