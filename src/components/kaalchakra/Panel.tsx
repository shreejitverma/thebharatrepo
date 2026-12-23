'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import DraftNotice from '@/components/DraftNotice';
import EntityNames from '@/components/EntityNames';
import GradeBadge, { LensTag } from '@/components/GradeBadge';
import { KIND_LABELS, METHOD_LABELS } from '@/lib/content/labels';
import type { KcCoreItem, KcEntryText } from '@/lib/content/kaalchakra';
import type { Lens } from '@/lib/content/lens';
import type { CalendarSystem } from '@/lib/time';
import { loadEntryText, useEntryTextResult } from './data';
import PanelIntro from './PanelIntro';
import { useLocale } from '@/i18n/LocaleContext';
import { localePath, type Locale } from '@/i18n/locales';
import enLabels from '@/i18n/messages/en/labels.json';
import enShared from '@/i18n/messages/en/shared.json';
import { formatDatingRange, summaryFor, visibleDatings, type Level, type View } from './shared';

export interface PanelProps {
  item: KcCoreItem | undefined;
  /** Every item of the core, for a cluster's members and a member's cluster. */
  byId: ReadonlyMap<string, KcCoreItem>;
  /** Select an entry in the views: a member from its cluster's panel, or the cluster from a member's. */
  onSelect: (id: string) => void;
  /** Version of the core the item comes from; text written by another build is not shown beside it. */
  version: string;
  lens: Lens;
  cal: CalendarSystem;
  level: Level;
  onLevel: (l: Level) => void;
  onPrev?: () => void;
  onNext?: () => void;
  total: number;
  view: View;
  /** The selected item is filtered out of the current views. */
  filteredOut?: boolean;
  /** Why it is filtered out, when the default wording does not fit the view. */
  filteredNote?: string;
  /** Link to the current state; the address bar lags behind by a debounce. */
  shareUrl: () => string;
}

/** `lang`: the language of the text when it is a translation; the English text of an untranslated entry has none. */
type TextState = { status: 'loading' } | { status: 'ready'; text: KcEntryText; lang?: string } | { status: 'failed'; error: string; retry?: () => void };

/**
 * The selected entry's text (summaries, names, dating notes), which loads separately from the core. A link to an entry
 * has it before the first paint (see KaalchakraMount); a selection made afterwards shows the drawn part of the panel at
 * once and the text when it arrives, usually within one round trip since the neighbours' text is requested in advance.
 */
function useEntryText(id: string | undefined, version: string, locale: Locale): TextState {
  const result = useEntryTextResult(id, locale);
  useEffect(() => {
    if (id) void loadEntryText(id, locale);
  }, [id, locale]);
  if (!id || !result) return { status: 'loading' };
  if (!result.ok) return { status: 'failed', error: result.error, retry: () => void loadEntryText(id, locale, { retry: true }) };
  // Written by another build (the site was deployed while this page was open), so its datings may not line up.
  if (result.version !== version) return { status: 'failed', error: 'the archive was updated after this page loaded' };
  return { status: 'ready', text: result.text, lang: result.lang };
}

export default function Panel({ item, byId, onSelect, version, lens, cal, level, onLevel, onPrev, onNext, total, view, filteredOut, filteredNote, shareUrl }: PanelProps) {
  const [copied, setCopied] = useState(false);
  const locale = useLocale();
  const methodology = localePath(locale, '/methodology');
  const text = useEntryText(item?.id, version, locale);

  if (!item) return <PanelIntro view={view} total={total} methodologyHref={methodology} />;
  const cluster = item.cluster ? byId.get(item.cluster) : undefined;

  const t = text.status === 'ready' ? text.text : undefined;
  // The panel sits in the interface's language (English for now), so translated text names its own language.
  const textLang = text.status === 'ready' ? text.lang : undefined;
  // The label and note of each dating are in the text file, in the core's order; ranking for the lens comes after.
  const ds = visibleDatings({ datings: item.datings.map((d, i) => ({ ...d, ...t?.datings[i] })) }, lens);
  const hidden = item.datings.length - ds.length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside className="kc-panel" aria-label={`Details: ${item.name}`}>
      <p className="eyebrow">{KIND_LABELS[item.kind]}</p>
      <h2 lang={item.lang}>{item.name}</h2>
      {filteredOut ? (
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          {filteredNote ?? 'Hidden by the current filters or lens, so it is not drawn in the view.'}
        </p>
      ) : null}
      {cluster?.members ? (
        <p className="kc-panel__cluster-of">
          One of the {cluster.members.length} entries the wheel draws as one mark,{' '}
          <button type="button" className="kc-panel__link-btn" onClick={() => onSelect(cluster.id)}>
            {cluster.name}
          </button>
          .
        </p>
      ) : null}
      {t ? <EntityNames native={t.native} iast={t.iast} nativeLang={t.nativeLang} iastLang={t.iastLang} /> : null}
      {/* A cluster has one summary; its members carry the reading levels. */}
      {item.members ? null : (
        <div className="segmented level-tabs" role="group" aria-label="Reading level">
          {(['adult', 'teen', 'kids'] as Level[]).map((l) => (
            <button key={l} type="button" aria-pressed={level === l} onClick={() => onLevel(l)}>
              {l === 'adult' ? 'Full' : l === 'teen' ? 'Teen' : 'Kids'}
            </button>
          ))}
        </div>
      )}
      {t ? (
        <p className="kc-panel__summary" lang={textLang}>
          {summaryFor(t, level)}
        </p>
      ) : text.status === 'failed' ? (
        <p className="kc-panel__summary" role="alert">
          The summary could not be loaded ({text.error}).{' '}
          {text.retry ? (
            <button type="button" className="btn" onClick={text.retry}>
              Try again
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Reload the page
            </button>
          )}
        </p>
      ) : (
        <p className="kc-panel__summary muted" aria-busy="true">
          Loading the summary.
        </p>
      )}
      {item.members ? <ClusterMembers members={item.members} byId={byId} onSelect={onSelect} /> : null}
      <h3 style={{ fontSize: '1rem', margin: '0 0 8px' }}>When, and how we know</h3>
      <div className="datings">
        {ds.map((d, i) => (
          <div key={i} className={`dating dating--${d.lens}`}>
            <div className="dating__top">
              <span className="dating__range">{formatDatingRange(d, cal)}</span>
            </div>
            <div className="dating__top" style={{ marginTop: 6 }}>
              <GradeBadge grade={d.grade} t={enLabels} />
              <LensTag lens={d.lens} t={enLabels} />
            </div>
            <div className="dating__method" style={{ marginTop: 6 }}>
              {METHOD_LABELS[d.method]}
              {d.label ? (
                <>
                  : <span lang={textLang}>{d.label}</span>
                </>
              ) : null}
            </div>
            {d.note ? <p lang={textLang}>{d.note}</p> : null}
          </div>
        ))}
      </div>
      {hidden > 0 ? (
        <p className="muted" style={{ fontSize: '0.85rem' }}>
          {hidden} more dating{hidden > 1 ? 's' : ''} in the other lens.
        </p>
      ) : null}
      <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        <Link className="btn btn--primary" href={item.href} prefetch={false}>
          {item.members ? `Open the ${item.name} hub` : 'Full record and sources'}
        </Link>
        <button type="button" className="btn" onClick={copy}>
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </p>
      <DraftNotice className="review-note" t={enShared.draftNotice} href={methodology} />
      <div className="kc-panel__nav">
        <button type="button" className="btn" onClick={onPrev} disabled={!onPrev}>
          Earlier
        </button>
        <button type="button" className="btn" onClick={onNext} disabled={!onNext}>
          Later
        </button>
      </div>
    </aside>
  );
}

/**
 * A wheel cluster's members, in time order (they share the cluster's traditional dating, given once below): each name
 * links to its page, and Show selects it in the current view,
 * where the wheel, the River and the Map keep pointing at the cluster's one mark.
 */
function ClusterMembers({ members, byId, onSelect }: { members: readonly string[]; byId: ReadonlyMap<string, KcCoreItem>; onSelect: (id: string) => void }) {
  const items = members.flatMap((id) => {
    const m = byId.get(id);
    return m ? [m] : [];
  });
  return (
    <section className="kc-panel__members" aria-label={`The ${items.length} entries`}>
      <h3>
        {items.length} {items.length === 1 ? 'entry' : 'entries'}
      </h3>
      <ol>
        {items.map((m) => {
          return (
            <li key={m.id}>
              <span className="kc-panel__member">
                <Link href={m.href} prefetch={false} lang={m.lang}>
                  {m.name}
                </Link>
                <span className="muted">{KIND_LABELS[m.kind]}</span>
              </span>
              <button type="button" className="btn kc-panel__show" onClick={() => onSelect(m.id)} aria-label={`Show ${m.name}`}>
                Show
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
