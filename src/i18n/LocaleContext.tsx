'use client';

import { createContext, useContext } from 'react';
import { DEFAULT_LOCALE, type Locale } from './locales';

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** Set once by the root layout, so a client component deep in a tree knows the page's language without a prop chain. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

/** The language of the page a client component is rendered in. */
export function useLocale(): Locale {
  return useContext(LocaleContext);
}
