'use client';

import { useRouter } from 'next/navigation';
import type { Messages } from '@/i18n/messages';

/**
 * Header search. A plain GET form to the search page of the current language, so it also works before hydration and
 * without JavaScript. Its toolname, tooldescription and toolparamdescription attributes expose it to browser agents as
 * a WebMCP tool (declarative API); the imperative tools are in src/lib/agents/webmcp.ts.
 * The input is uncontrolled and read from the form on submit: text typed before hydration stays in the box but never
 * reaches React state, so a submit after hydration must take the query from the box.
 */
export default function SearchBar({ action, t }: { action: string; t: Messages['common']['searchBar'] }) {
  const router = useRouter();

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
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
      <input id="site-search" name="q" type="search" placeholder={t.placeholder} enterKeyHint="search" toolparamdescription="Words to search for: a name, place, text or topic, in English, IAST or Hindi." />
    </form>
  );
}
