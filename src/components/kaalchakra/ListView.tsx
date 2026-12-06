'use client';

import { memo, startTransition, useEffect, useState } from 'react';
import { KIND_LABELS } from '@/lib/content/labels';
import type { KcCoreItem } from '@/lib/content/kaalchakra';
import type { Lens } from '@/lib/content/lens';
import type { CalendarSystem } from '@/lib/time';
import { segmentOf } from '@/lib/time/scale';
import GradeBadge from '@/components/GradeBadge';
import { formatDating, primaryAnchor, primaryDating } from './shared';

/**
 * Rows rendered with the first commit: well over the scroll box's height (72vh, at most about 15 rows) on any
 * screen, so the box has its final size at once and nothing below it moves as the rest arrives.
 */
const LIST_FIRST_ROWS = 60;
/** Rows added per later task. Each task stays well under the 50 ms long-task mark, in Firefox as well. */
const LIST_STEP_ROWS = 200;

/**
 * The whole archive at once (some 1,700 rows and 15,000 elements) held the main thread for about 110 ms in
 * Chromium and 150 ms or more in Firefox, two thirds of it style and layout. So the first screenful is rendered
 * at once and the rest follows in small tasks, a few hundred milliseconds in all, with the list marked aria-busy
 * until it is complete. Every row then stays in the document, so find in page, Tab order, screen readers and
 * print reach every entry, which a windowed list would not allow.
 */
export default function ListView({
  items,
  lens,
  cal,
  selectedId,
  onSelect,
}: {
  items: KcCoreItem[];
  lens: Lens;
  cal: CalendarSystem;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [limit, setLimit] = useState(LIST_FIRST_ROWS);
  // New items (filters, lens) start again from the first screenful, rather than rendering every row in one task.
  const [shownItems, setShownItems] = useState(items);
  if (shownItems !== items) {
    setShownItems(items);
    setLimit(LIST_FIRST_ROWS);
  }
  const complete = limit >= items.length;
  useEffect(() => {
    if (complete) return;
    const t = setTimeout(() => startTransition(() => setLimit((l) => l + LIST_STEP_ROWS)), 0);
    return () => clearTimeout(t);
  }, [complete, limit]);

  if (items.length === 0) return <p className="empty">0 entries match these filters.</p>;
  const groups: { label: string; items: KcCoreItem[] }[] = [];
  for (const it of items) {
    const seg = segmentOf(primaryAnchor(it, lens)!);
    const last = groups[groups.length - 1];
    if (last && last.label === seg.label) last.items.push(it);
    else groups.push({ label: seg.label, items: [it] });
  }
  let budget = limit;
  return (
    <div className="kc-list" aria-busy={complete ? undefined : true}>
      {groups.map((g, gi) => {
        if (budget <= 0) return null;
        const rows = g.items.slice(0, budget);
        budget -= rows.length;
        return (
          <section key={`${g.label}-${gi}`} aria-label={g.label}>
            <h3>
              {g.label} <span className="muted">({g.items.length})</span>
            </h3>
            <ol>
              {rows.map((it) => (
                <Row key={it.id} item={it} lens={lens} cal={cal} selected={it.id === selectedId} onSelect={onSelect} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/** Memoised, so adding rows or changing the selection re-renders only the rows that changed. */
const Row = memo(function Row({ item, lens, cal, selected, onSelect }: { item: KcCoreItem; lens: Lens; cal: CalendarSystem; selected: boolean; onSelect: (id: string) => void }) {
  const d = primaryDating(item, lens);
  return (
    <li>
      <button type="button" onClick={() => onSelect(item.id)} aria-current={selected}>
        <span className="kc-list__date">{d ? formatDating(d, cal) : ''}</span>
        <span>
          {/* A translated name says which language it is in; the list around it is in the interface's language. */}
          {item.lang ? <span lang={item.lang}>{item.name}</span> : item.name}
          <br />
          <span className="kc-list__kind">{KIND_LABELS[item.kind]}</span>
        </span>
        {d ? <GradeBadge grade={d.grade} showLabel={false} /> : <span />}
      </button>
    </li>
  );
});
