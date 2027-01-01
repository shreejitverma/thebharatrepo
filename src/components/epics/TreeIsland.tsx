'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

interface Labels {
  zoomIn: string;
  zoomOut: string;
  fit: string;
  close: string;
  canvas: string;
  keys: string;
  /** The focus view: each holds {name}. */
  focusTitle: string;
  focusLoading: string;
  focusNone: string;
  focusPage: string;
  focusClose: string;
}

/** The focus view of a person: their line of descent, read from their own page. */
interface Focus {
  name: string;
  href: string;
  /** The ladders' markup; null while it is read, '' when the page has none. */
  html: string | null;
}

const fill = (label: string, name: string) => label.replace('{name}', name);

interface View {
  /** Top-left of the visible area, in drawing units, and pixels per unit. */
  x: number;
  y: number;
  k: number;
}

const MIN_K = 0.2;
const MAX_K = 2.5;

/**
 * The interactive layer of a family tree. The drawing is server-rendered SVG passed in as children; this island only
 * moves its viewBox (drag, wheel, pinch, keys), hides collapsed branches with one generated style rule per collapsed
 * person, opens the citation of a tapped line (cloned from the list below, which holds every citation), and follows
 * `#focus=<id>` in the address. Without script the whole drawing is fitted in its frame and the list below is complete.
 *
 * The focus view shows the focused person's line of descent below the drawing. It is not rendered into the tree page
 * (a ladder per person would grow with every generation of every house): it is read, when a person is focused, from
 * the ladders of the person's own page (AncestryLadder, the elements .ladder__set), whose links and citations need no
 * script, and the tree's telling filter applies to it as to the drawing.
 */
export default function TreeIsland({ width, height, labels, children }: { width: number; height: number; labels: Labels; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const [pop, setPop] = useState<{ html: string; x: number; y: number; title: string } | null>(null);
  const keysId = useId();
  const focusId = useId();
  const popRef = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  /** The last focus asked for: a slower answer to an earlier one is dropped. */
  const asked = useRef('');

  const svg = () => frame.current?.querySelector('svg') ?? null;
  const apply = () => {
    const el = frame.current;
    const s = svg();
    if (!el || !s) return;
    const v = view.current;
    s.setAttribute('viewBox', `${v.x} ${v.y} ${el.clientWidth / v.k} ${el.clientHeight / v.k}`);
  };
  const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
  /** Zooms by `factor` about the point (px, py) of the frame. */
  const zoom = (factor: number, px?: number, py?: number) => {
    const el = frame.current;
    if (!el) return;
    const v = view.current;
    const k = clampK(v.k * factor);
    const ax = px ?? el.clientWidth / 2;
    const ay = py ?? el.clientHeight / 2;
    view.current = { x: v.x + ax / v.k - ax / k, y: v.y + ay / v.k - ay / k, k };
    apply();
  };
  const pan = (dx: number, dy: number) => {
    const v = view.current;
    view.current = { ...v, x: v.x - dx / v.k, y: v.y - dy / v.k };
    apply();
  };
  const fit = () => {
    const el = frame.current;
    if (!el) return;
    // Fit the width, but never so small that the qualifiers under the names, 11 px at full size, cannot be read (a
    // phone shows them at full size): a wide tree starts at its top centre.
    const floor = el.clientWidth < 600 ? 1 : 0.8;
    const k = clampK(Math.max(floor, Math.min(1, el.clientWidth / width, el.clientHeight / height)));
    view.current = { k, x: (width - el.clientWidth / k) / 2, y: Math.min(0, (height - el.clientHeight / k) / 2) };
    apply();
  };
  const focusOn = (id: string) => {
    const el = frame.current;
    const node = el?.querySelector<SVGGElement>(`.tree__node[data-id="${CSS.escape(id)}"]`);
    if (!el || !node) return false;
    el.querySelectorAll('.tree__node[data-focus]').forEach((n) => n.removeAttribute('data-focus'));
    node.setAttribute('data-focus', 'true');
    // Show the person if a collapsed branch hides them.
    const hidden = (node.getAttribute('data-h') ?? '').split(' ').filter(Boolean);
    setCollapsed((c) => c.filter((x) => !hidden.includes(x)));
    const rect = node.querySelector('rect')!;
    const cx = Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2;
    const cy = Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')) / 2;
    const k = Math.max(view.current.k, 0.9);
    view.current = { k, x: cx - el.clientWidth / 2 / k, y: cy - el.clientHeight / 2 / k };
    apply();
    showLine(node);
    return true;
  };
  /** Reads the line of descent of a focused person from their page; a name with no page of its own has none. */
  const showLine = (node: SVGGElement) => {
    const href = node.querySelector('a')?.getAttribute('href');
    const name = node.dataset.name ?? '';
    if (!href || href.includes('#')) {
      asked.current = '';
      setFocus(null);
      return;
    }
    asked.current = href;
    setFocus({ name, href, html: null });
    fetch(href)
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '')
      .then((page) => {
        if (asked.current !== href) return;
        const doc = page ? new DOMParser().parseFromString(page, 'text/html') : null;
        const sets = doc ? [...doc.querySelectorAll('#ancestry .ladder__set')].map((n) => n.outerHTML).join('') : '';
        setFocus({ name, href, html: sets });
      });
  };

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    el.dataset.live = 'true';
    const fromHash = () => {
      const m = /(?:^#|&)focus=([^&]+)/.exec(window.location.hash);
      return m ? focusOn(decodeURIComponent(m[1])) : false;
    };
    if (!fromHash()) fit();
    window.addEventListener('hashchange', fromHash);
    const resize = new ResizeObserver(() => apply());
    resize.observe(el);

    // Drag and pinch with pointer events; the wheel zooms about the pointer.
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    /** When the last drag ended: the click a mouse fires on release is not a click on a line or a name. */
    let dragEnded = -Infinity;
    const down = (e: PointerEvent) => {
      moved = 0;
      if ((e.target as Element).closest('.tree__toggle')) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const other = a === last ? b : a;
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        const r = el.getBoundingClientRect();
        if (before > 0) zoom(after / before, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top);
      } else {
        pan(e.clientX - last.x, e.clientY - last.y);
      }
      moved += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y);
      if (moved > 4 && !el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      // A mouse or pen fires a click on release; a finger that dragged fires none.
      if (pointers.delete(e.pointerId) && moved > 4 && e.pointerType !== 'touch') dragEnded = performance.now();
      moved = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    // A click that ended a drag is not a click on a line or a name. A touch drag fires no click, so only a click
    // right after the release is swallowed, and the next tap always works.
    const click = (e: MouseEvent) => {
      if (performance.now() - dragEnded < 250) {
        e.preventDefault();
        e.stopPropagation();
        dragEnded = -Infinity;
        return;
      }
      const target = e.target as Element;
      const toggle = target.closest<SVGGElement>('[data-toggle]');
      if (toggle) {
        toggleBranch(toggle.dataset.toggle!);
        return;
      }
      const edge = target.closest<SVGGElement>('[data-e]');
      if (edge) openCitation(edge, e.clientX, e.clientY);
    };
    const key = (e: KeyboardEvent) => {
      const target = e.target as Element;
      if (target.closest('[data-toggle]') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        toggleBranch((target.closest('[data-toggle]') as SVGGElement).dataset.toggle!);
        return;
      }
      if (target !== el) return;
      const step = 60;
      const moves: Record<string, () => void> = {
        ArrowLeft: () => pan(step, 0),
        ArrowRight: () => pan(-step, 0),
        ArrowUp: () => pan(0, step),
        ArrowDown: () => pan(0, -step),
        '+': () => zoom(1.25),
        '=': () => zoom(1.25),
        '-': () => zoom(0.8),
        _: () => zoom(0.8),
        '0': fit,
      };
      const run = moves[e.key];
      if (run) {
        e.preventDefault();
        run();
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('click', click, true);
    el.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('hashchange', fromHash);
      resize.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('click', click, true);
      el.removeEventListener('keydown', key);
    };
    // The handlers read the view through refs; they are bound once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleBranch = (id: string) => setCollapsed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  // The toggles say what they will do next.
  useEffect(() => {
    frame.current?.querySelectorAll<SVGGElement>('[data-toggle]').forEach((t) => {
      const shut = collapsed.includes(t.dataset.toggle!);
      t.setAttribute('aria-expanded', String(!shut));
      t.setAttribute('aria-label', (shut ? t.dataset.expandLabel : t.dataset.collapseLabel) ?? '');
    });
  }, [collapsed]);

  const openCitation = (edge: SVGGElement, clientX: number, clientY: number) => {
    const el = frame.current;
    const source = document.getElementById(`cite-${edge.dataset.e}`);
    if (!el || !source) return;
    const body = source.querySelector('.cite__pop');
    const r = el.getBoundingClientRect();
    setPop({ html: body?.innerHTML ?? '', x: clientX - r.left, y: clientY - r.top, title: edge.querySelector('title')?.textContent ?? '' });
  };
  useEffect(() => {
    if (!pop) return;
    popRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPop(null);
        frame.current?.focus();
      }
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [pop]);

  const rules = collapsed.map((id) => `.tree [data-h~="${id}"]{display:none}.tree [data-toggle="${id}"] .tree__toggle-plus{display:inline}`).join('');
  return (
    <div className="tree__drawing">
      <div className="tree__tools">
        <button type="button" className="btn tree__tool" onClick={() => zoom(1.25)} aria-label={labels.zoomIn} title={labels.zoomIn}>
          +
        </button>
        <button type="button" className="btn tree__tool" onClick={() => zoom(0.8)} aria-label={labels.zoomOut} title={labels.zoomOut}>
          &minus;
        </button>
        <button type="button" className="btn tree__tool tree__tool--text" onClick={fit}>
          {labels.fit}
        </button>
      </div>
      {rules ? <style>{rules}</style> : null}
      <div className="tree__frame" ref={frame} style={{ '--tree-h': `${Math.round(height + 48)}px` } as React.CSSProperties} tabIndex={0} role="group" aria-label={labels.canvas} aria-describedby={keysId}>
        {children}
        {pop ? (
          <div className="tree__pop" ref={popRef} role="dialog" aria-label={pop.title} style={{ left: Math.max(8, Math.min(pop.x, (frame.current?.clientWidth ?? 320) - 300)), top: pop.y + 12 }}>
            <p className="tree__pop-title">{pop.title}</p>
            <button type="button" className="tree__pop-close" onClick={() => setPop(null)} aria-label={labels.close}>
              &times;
            </button>
            <div className="cite__pop" dangerouslySetInnerHTML={{ __html: pop.html }} />
          </div>
        ) : null}
      </div>
      <p className="tree__keys muted" id={keysId}>
        {labels.keys}
      </p>
      {focus ? (
        <section className="tree__focus ladder" aria-labelledby={focusId} aria-busy={focus.html === null}>
          <h2 className="ladder__title" id={focusId}>
            {fill(labels.focusTitle, focus.name)}
          </h2>
          <button
            type="button"
            className="tree__pop-close"
            onClick={() => {
              asked.current = '';
              setFocus(null);
            }}
            aria-label={labels.focusClose}
          >
            &times;
          </button>
          {focus.html === null ? (
            <p className="muted">{fill(labels.focusLoading, focus.name)}</p>
          ) : focus.html ? (
            <div dangerouslySetInnerHTML={{ __html: focus.html }} />
          ) : (
            <p className="muted">{fill(labels.focusNone, focus.name)}</p>
          )}
          <p>
            <a href={focus.href}>{fill(labels.focusPage, focus.name)}</a>
          </p>
        </section>
      ) : null}
    </div>
  );
}
