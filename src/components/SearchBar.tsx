'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Messages } from '@/i18n/messages';

/** Header search. A plain GET form to the search page of the current language, so it also works before hydration and without JavaScript. */
export default function SearchBar({ action, t }: { action: string; t: Messages['common']['searchBar'] }) {
  const [query, setQuery] = useState('');
  const router = useRouter();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `${action}?q=${encodeURIComponent(q)}` : action);
  };

  return (
    <form action={action} method="get" onSubmit={handleSearch} className="search-bar" role="search" aria-label={t.formLabel}>
      <label htmlFor="site-search" className="visually-hidden">
        {t.label}
      </label>
      <input id="site-search" name="q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.placeholder} enterKeyHint="search" />
    </form>
  );
}
