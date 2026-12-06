'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Messages } from '@/i18n/messages';

/**
 * Header search. A plain GET form to the search page of the current language, so it also works before hydration and
 * without JavaScript. Its toolname, tooldescription and toolparamdescription attributes expose it to browser agents as
 * a WebMCP tool (declarative API); the imperative tools are in src/lib/agents/webmcp.ts.
 */
export default function SearchBar({ action, t }: { action: string; t: Messages['common']['searchBar'] }) {
  const [query, setQuery] = useState('');
  const router = useRouter();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `${action}?q=${encodeURIComponent(q)}` : action);
  };

  return (
    <form
      action={action}
      method="get"
      onSubmit={handleSearch}
      className="search-bar"
      role="search"
      aria-label={t.formLabel}
      toolname="search_site"
      tooldescription="Search The Bharat Repo, an evidence-graded archive of Indian history and traditions, and open the results page."
    >
      <label htmlFor="site-search" className="visually-hidden">
        {t.label}
      </label>
      <input id="site-search" name="q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.placeholder} enterKeyHint="search" toolparamdescription="Words to search for: a name, place, text or topic, in English, IAST or Hindi." />
    </form>
  );
}
