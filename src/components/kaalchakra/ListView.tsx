'use client';

import { memo, startTransition, useEffect, useId, useState } from 'react';
import { KIND_LABELS } from '@/lib/content/labels';
import type { KcCoreItem } from '@/lib/content/kaalchakra';
import type { Lens } from '@/lib/content/lens';
import type { CalendarSystem } from '@/lib/time';
import { segmentOf } from '@/lib/time/scale';
import GradeBadge from '@/components/GradeBadge';
import enLabels from '@/i18n/messages/en/labels.json';
import { formatDating, primaryAnchor, primaryDating } from './shared';
import type { ListRow } from './clusterView';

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
  rows: items,
  lens,
  cal,
  selectedId,
  onSelect,
}: {
  /** Entries and wheel clusters in time order; a cluster is one collapsible group of its members (clusterView.ts). */
  rows: ListRow<KcCoreItem>[];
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
  const cost = items.reduce((n, row) => n + (row.members ? 1 + row.members.length : 1), 0);
  const complete = limit >= cost;
  useEffect(() => {
    if (complete) return;
    const t = setTimeout(() => startTransition(() => setLimit((l) => l + LIST_STEP_ROWS)), 0);
    return () => clearTimeout(t);
  }, [complete, limit]);

  if (items.length === 0) return <p className="empty">0 entries match these filters.</p>;
  const groups: { label: string; items: ListRow<KcCoreItem>[]; entries: number }[] = [];
  for (const row of items) {
    const seg = segmentOf(primaryAnchor(row.item, lens)!);
    const last = groups[groups.length - 1];
    const entries = row.members ? row.members.length : 1;
    if (last && last.label === seg.label) {
      last.items.push(row);
      last.entries += entries;
    } else groups.push({ label: seg.label, items: [row], entries });
  }
  // A cluster group costs its members, which are rendered with it (hidden while it is folded, so find in page still reaches them).
  let budget = limit;
  return (
    <div className="kc-list" aria-busy={complete ? undefined : true}>
      {groups.map((g, gi) => {
        if (budget <= 0) return null;
        const rows: ListRow<KcCoreItem>[] = [];
        for (const row of g.items) {
          if (budget <= 0) break;
          rows.push(row);
          budget -= row.members ? 1 + row.members.length : 1;
        }
        return (
          <section key={`${g.label}-${gi}`} aria-label={g.label}>
            <h3>
              {g.label} <span className="muted">({g.entries})</span>
            </h3>
            <ol>
              {rows.map((row) =>
                row.members ? (
                  <ClusterGroup key={row.item.id} item={row.item} members={row.members} lens={lens} cal={cal} selectedId={selectedId} onSelect={onSelect} />
                ) : (
                  <Row key={row.item.id} item={row.item} lens={lens} cal={cal} selected={row.item.id === selectedId} onSelect={onSelect} />
                ),
              )}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/**
 * A wheel cluster as one row that selects it (its panel lists and links every member), and a disclosure that unfolds
 * its members as ordinary rows. Selecting a member, from the panel or with the arrow keys, unfolds the group.
 */
function ClusterGroup({ item, members, lens, cal, selectedId, onSelect }: { item: KcCoreItem; members: KcCoreItem[]; lens: Lens; cal: CalendarSystem; selectedId: string | null; onSelect: (id: string) => void }) {
  const listId = useId();
  const holdsSelection = (id: string | null) => id !== null && members.some((m) => m.id === id);
  const [open, setOpen] = useState(() => holdsSelection(selectedId));
  const [seen, setSeen] = useState(selectedId);
  if (seen !== selectedId) {
    setSeen(selectedId);
    if (holdsSelection(selectedId)) setOpen(true);
  }
  const n = members.length;
  return (
    <li className="kc-list__group" data-cluster={item.id}>
      <Row item={item} lens={lens} cal={cal} selected={item.id === selectedId} onSelect={onSelect} bare note={`${n} ${n === 1 ? 'entry' : 'entries'}, one mark on the wheel`} />
      <button type="button" className="kc-list__toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="M3 4.5l3 3l3-3" />
        </svg>
        {open ? `Hide the ${n} ${n === 1 ? 'entry' : 'entries'}` : `Show the ${n} ${n === 1 ? 'entry' : 'entries'}`}
      </button>
      <ol id={listId} className="kc-list__members" hidden={!open}>
        {members.map((m) => (
          <Row key={m.id} item={m} lens={lens} cal={cal} selected={m.id === selectedId} onSelect={onSelect} />
        ))}
      </ol>
    </li>
  );
}

/** Memoised, so adding rows or changing the selection re-renders only the rows that changed. */
const Row = memo(function Row({ item, lens, cal, selected, onSelect, bare, note }: { item: KcCoreItem; lens: Lens; cal: CalendarSystem; selected: boolean; onSelect: (id: string) => void; /** Without its own list item, inside a cluster group's. */ bare?: boolean; /** Shown after the kind. */ note?: string }) {
  const d = primaryDating(item, lens);
  const button = (
    <button type="button" onClick={() => onSelect(item.id)} aria-current={selected}>
      <span className="kc-list__date">{d ? formatDating(d, cal) : ''}</span>
      <span>
        {/* A translated name says which language it is in; the list around it is in the interface's language. */}
        {item.lang ? <span lang={item.lang}>{item.name}</span> : item.name}
        <br />
        <span className="kc-list__kind">
          {KIND_LABELS[item.kind]}
          {note ? `, ${note}` : null}
        </span>
      </span>
      {d ? <GradeBadge grade={d.grade} showLabel={false} t={enLabels} /> : <span />}
    </button>
  );
  return bare ? button : <li>{button}</li>;
});
