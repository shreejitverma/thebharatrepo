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
  /** What the button of a branch does, {name} being the person it hangs from. */
  collapse: string;
  expand: string;
  /** In the frame while the drawing is read, and when it could not be. */
  loading: string;
  failed: string;
  retry: string;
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
 * The interactive layer of a family tree. The drawing is a static SVG file (`drawing`, TreeDrawing.tsx), read into the
 * frame as soon as the page runs, unless the frame is hidden (reduced motion) until a reader asks for it. The island
 * moves its viewBox (drag, wheel, pinch, keys), hides collapsed branches with one generated style rule per collapsed
 * person, opens the citation of a tapped line (from the list below, which holds every citation), and follows
 * `#focus=<id>` in the address. Without script the frame shows the file itself (`children`) and the list below is complete.
 *
 * The list cites its sources by number; an opened citation, here or in the list, gets each of them in full from the
 * page's list of sources (`sourceId` and a number is the id of one).
 *
 * The focus view shows the focused person's line of descent below the drawing. It is not rendered into the tree page
 * (a ladder per person would grow with every generation of every house): it is read, when a person is focused, from
 * the ladders of the person's own page (AncestryLadder, the elements .ladder__set), whose links and citations need no
 * script, and the tree's telling filter applies to it as to the drawing.
 */
export default function TreeIsland({ width, height, labels, drawing, sourceId, children }: { width: number; height: number; labels: Labels; drawing: string; sourceId: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  /** Where the drawing goes: React renders nothing in it. */
  const canvas = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState<'loading' | 'done' | 'failed'>('loading');
  const [tries, setTries] = useState(0);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const [pop, setPop] = useState<{ html: string; x: number; y: number; title: string } | null>(null);
  const keysId = useId();
  const focusId = useId();
  const popRef = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  /** The last focus asked for: a slower answer to an earlier one is dropped. */
  const asked = useRef('');

  const svg = () => canvas.current?.querySelector('svg') ?? null;
  const apply = (s = svg()) => {
    const el = frame.current;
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
  const fit = (s = svg()) => {
    const el = frame.current;
    if (!el) return;
    // Fit the width, but never so small that the qualifiers under the names, 11 px at full size, cannot be read (a
    // phone shows them at full size): a wide tree starts at its top centre.
    const floor = el.clientWidth < 600 ? 1 : 0.8;
    const k = clampK(Math.max(floor, Math.min(1, el.clientWidth / width, el.clientHeight / height)));
    view.current = { k, x: (width - el.clientWidth / k) / 2, y: Math.min(0, (height - el.clientHeight / k) / 2) };
    apply(s);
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

  /** The person `#focus=<id>` in the address names, or null when it names none or cannot be decoded. */
  const hashId = () => {
    const m = /(?:^#|&)focus=([^&]+)/.exec(window.location.hash);
    if (!m) return null;
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return null;
    }
  };

  // The drawing, once the frame is shown or about to be.
  useEffect(() => {
    const el = frame.current;
    const at = canvas.current;
    if (!el || !at) return;
    // Chromium parses the whole file when `response` is first read, about 30 ms for 1 MB. Whether WebKit and Firefox parse
    // it as it arrives was not measured.
    const request = new XMLHttpRequest();
    const failed = () => {
      console.error(`${drawing}: ${request.status || 'not read'}`);
      setRead('failed');
    };
    request.onerror = failed;
    request.onload = () => {
      const root = (request.response as Document | null)?.documentElement;
      if (request.status !== 200 || !(root instanceof SVGSVGElement)) {
        failed();
        return;
      }
      // Its own style is for the file by itself; here the page's applies.
      root.querySelector('style')?.remove();
      // Fitted before it is in the page: fitted after, its thousands of shapes and names would be laid out twice, first
      // at the scale of the whole tree.
      const id = hashId();
      if (id === null) fit(root);
      at.replaceChildren(document.adoptNode(root));
      setRead('done');
      if (id !== null && !focusOn(id)) fit();
      el.dataset.live = 'true';
    };
    const load = () => {
      request.open('GET', drawing);
      request.responseType = 'document';
      request.send();
    };
    const shown = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        shown.disconnect();
        load();
      },
      { rootMargin: '2000px' },
    );
    shown.observe(el);
    return () => {
      shown.disconnect();
      request.abort();
    };
    // The view is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, tries]);

  // An opened citation of the list.
  useEffect(() => {
    const tree = frame.current?.closest('.tree');
    const opened = (e: Event) => {
      if (e.target instanceof HTMLDetailsElement && e.target.open) addSources(e.target);
    };
    // A toggle event does not bubble.
    tree?.addEventListener('toggle', opened, true);
    return () => tree?.removeEventListener('toggle', opened, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fromHash = () => {
      const id = hashId();
      if (id !== null) focusOn(id);
    };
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
        '0': () => fit(),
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
      t.setAttribute('aria-label', fill(shut ? labels.expand : labels.collapse, t.closest<SVGGElement>('.tree__node')?.dataset.name ?? ''));
    });
  }, [collapsed, read, labels]);

  /** Gives a citation of the list the sources it numbers, in full, the first time it is opened. */
  const addSources = (cite: HTMLElement) => {
    const numbers = cite.dataset.sources?.split(' ');
    if (!numbers || cite.querySelector('.cite__sources')) return;
    const list = document.createElement('ul');
    list.className = 'cite__sources';
    for (const n of numbers) {
      const source = document.getElementById(`${sourceId}${n}`);
      if (!source) continue;
      const item = document.createElement('li');
      item.append(`[${n}] `, ...[...source.childNodes].map((node) => node.cloneNode(true)));
      list.append(item);
    }
    if (list.childElementCount) cite.append(list);
  };

  const openCitation = (edge: SVGGElement, clientX: number, clientY: number) => {
    const el = frame.current;
    const source = document.getElementById(`cite-${edge.dataset.e}`);
    if (!el || !source) return;
    addSources(source);
    const body = source.cloneNode(true) as HTMLElement;
    body.querySelector('summary')?.remove();
    const r = el.getBoundingClientRect();
    setPop({ html: body.innerHTML, x: clientX - r.left, y: clientY - r.top, title: edge.querySelector('title')?.textContent ?? '' });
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
        <button type="button" className="btn tree__tool tree__tool--text" onClick={() => fit()}>
          {labels.fit}
        </button>
      </div>
      {rules ? <style>{rules}</style> : null}
      <div className="tree__frame" ref={frame} style={{ '--tree-h': `${Math.round(height + 48)}px` } as React.CSSProperties} tabIndex={0} role="group" aria-label={labels.canvas} aria-describedby={keysId}>
        {children}
        <div className="tree__canvas" ref={canvas} />
        {read === 'done' ? null : (
          <p className="tree__reading" role="status">
            {read === 'loading' ? labels.loading : labels.failed}
            {read === 'failed' ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setRead('loading');
                  setTries((n) => n + 1);
                }}
              >
                {labels.retry}
              </button>
            ) : null}
          </p>
        )}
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
