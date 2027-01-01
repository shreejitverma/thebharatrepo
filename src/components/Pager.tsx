import Link from 'next/link';
import { fmt } from '@/i18n/format';
import type { PageI18n } from '@/i18n/server';

export interface PagerRange {
  /** What the page spans, as short as it can be told apart by: "Ba–Ch", "51–100". */
  range: string;
  /** The first and last thing on the page in full, for the link's title. */
  first: string | number;
  last: string | number;
}

/** "Ba–Ch", or "Ba" where both ends are the same. */
export function joinRange(first: string, last: string): string {
  return first === last ? first : `${first}–${last}`;
}

/** Links to every page of a paged list (src/lib/content/listing.ts), each with what it spans, and to the pages either side of this one. Nothing for a list of one page. */
export default function Pager({ page, pageHref, ranges, i18n: { t, href } }: { page: number; /** The address of page n, without a language prefix. */ pageHref: (n: number) => string; ranges: readonly PagerRange[]; i18n: PageI18n }) {
  const x = t.archive.listing;
  const pages = ranges.length;
  if (pages < 2) return null;
  return (
    <nav className="pager" aria-label={x.pages} data-pagefind-ignore>
      {page > 1 ? (
        <Link className="pager__step" href={href(pageHref(page - 1))} prefetch={false} rel="prev">
          {x.previous}
        </Link>
      ) : null}
      <ol className="pager__pages">
        {ranges.map((r, i) => {
          const n = i + 1;
          const label = fmt(x.pageRange, { page: n, first: r.first, last: r.last });
          const body = (
            <>
              <span className="pager__num">{n}</span>
              <span className="pager__range">{r.range}</span>
            </>
          );
          return (
            <li key={n}>
              {n === page ? (
                <span className="pager__page" aria-current="page" title={label}>
                  {body}
                </span>
              ) : (
                <Link className="pager__page" href={href(pageHref(n))} prefetch={false} title={label}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      {page < pages ? (
        <Link className="pager__step" href={href(pageHref(page + 1))} prefetch={false} rel="next">
          {x.next}
        </Link>
      ) : null}
    </nav>
  );
}
