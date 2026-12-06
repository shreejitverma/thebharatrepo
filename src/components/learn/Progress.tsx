'use client';

import { useRef, useSyncExternalStore, type ReactNode } from 'react';
import { fmt, plural } from '@/i18n/format';
import { useLocale } from '@/i18n/LocaleContext';
import type { Messages } from '@/i18n/messages';

/**
 * Per-viewer progress through a learning path, kept only in this browser's localStorage (no account,
 * no server, no tracking of minors). Steps are keyed by their entity id or article reference, so
 * reordering a path keeps the viewer's progress. The storage key carries no language, so progress made on a
 * path in one language shows on the same path in every other.
 *
 * Strings come in as `t` (the `learn.progress` messages of the page's language) from the server page.
 */

/** The strings these components show: `learn.progress` in the page's language. */
export type ProgressTerms = Messages['learn']['progress'];

const EVENT = 'tbr:learn-progress';

function key(pathId: string): string {
  return `tbr.learn.${pathId}`;
}

function readRaw(pathId: string): string | null {
  try {
    return window.localStorage.getItem(key(pathId));
  } catch {
    return null;
  }
}

/**
 * In-memory fallback so ticking a step still works for this page view when storage is blocked. Holds a
 * value only while storage writes fail, so it never shadows changes made in another tab.
 */
const memory = new Map<string, string>();

function parse(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const v: unknown = JSON.parse(raw);
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function write(pathId: string, done: Set<string>): void {
  const raw = JSON.stringify([...done]);
  try {
    if (done.size) window.localStorage.setItem(key(pathId), raw);
    else window.localStorage.removeItem(key(pathId));
    memory.delete(pathId);
  } catch {
    // Storage unavailable: progress lasts for this page view only.
    memory.set(pathId, raw);
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

function useDone(pathId: string): Set<string> {
  const raw = useSyncExternalStore(
    subscribe,
    () => (memory.has(pathId) ? memory.get(pathId)! : readRaw(pathId)),
    () => null,
  );
  return parse(raw);
}

export function PathProgress({ pathId, steps, t }: { pathId: string; steps: string[]; t: ProgressTerms }) {
  const locale = useLocale();
  const done = useDone(pathId);
  const n = steps.filter((s) => done.has(s)).length;
  const status = useRef<HTMLSpanElement>(null);
  return (
    <div className="progress">
      <div className="progress__head">
        <span role="status" aria-live="polite" ref={status} tabIndex={-1} className="progress__status">
          {n === steps.length ? plural(locale, steps.length, t.allDone) : plural(locale, steps.length, t.someDone, { done: n })}
        </span>
        {n > 0 ? (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              write(pathId, new Set());
              // The button disappears with the progress; keep keyboard focus on the count it changed.
              status.current?.focus();
            }}
          >
            {t.reset}
          </button>
        ) : null}
      </div>
      <progress max={steps.length} value={n} aria-label={t.label} />
      <p className="muted" style={{ fontSize: '0.82rem', margin: '6px 0 0' }}>
        {t.savedHere}
      </p>
    </div>
  );
}

/** A step card whose border and number show whether the viewer has marked it done. */
export function StepCard({ pathId, step, title, titleLang, t, children }: { pathId: string; step: string; title: string; /** Language of `title` when it differs from the page's. */ titleLang?: string; t: ProgressTerms; children: ReactNode }) {
  const done = useDone(pathId);
  const isDone = done.has(step);
  const toggle = () => {
    const next = new Set(done);
    if (isDone) next.delete(step);
    else next.add(step);
    write(pathId, next);
  };
  return (
    <li className="step" data-done={isDone}>
      {children}
      <div className="step__actions">
        <label className="step__check">
          <input type="checkbox" checked={isDone} onChange={toggle} />
          <span>
            {t.done}
            <span className="visually-hidden" lang={titleLang}>
              {fmt(t.doneFor, { title })}
            </span>
          </span>
        </label>
      </div>
    </li>
  );
}

/** "n of m steps done" for a path card on the /learn index. */
export function ProgressSummary({ pathId, steps, t }: { pathId: string; steps: string[]; t: ProgressTerms }) {
  const locale = useLocale();
  const done = useDone(pathId);
  const n = steps.filter((s) => done.has(s)).length;
  return <>{n ? plural(locale, steps.length, t.summaryDone, { done: n }) : plural(locale, steps.length, t.stepCount)}</>;
}

export function PrintButton({ t }: { t: ProgressTerms }) {
  return (
    <button type="button" className="btn btn--primary" onClick={() => window.print()}>
      {t.print}
    </button>
  );
}
