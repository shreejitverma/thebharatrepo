'use client';

import { Suspense, use, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ENTITY_ID, KINDS, type Kind } from '@/lib/content/labels';
import type { KcCoreItem } from '@/lib/content/kaalchakra';
import { entryItems } from '@/lib/content/clusters';
import type { Lens } from '@/lib/content/lens';
import type { Size } from '@/lib/geo/projection';
import { panWindow, zoomWindow, type UnitWindow } from '@/lib/time/scale';
import Wheel from './Wheel';
import River from './River';
import ListView from './ListView';
import Panel from './Panel';
import Toolbar, { WheelScaleNote } from './Toolbar';
import type { MapViewProps } from './MapView';
import { setReadingLevel, useReadingLevel } from '@/components/ReadingLevel';
import { loadEntryText, loadItems, loadSearchText, useSearchTextResult, type SearchTextResult } from './data';
import { useLocale } from '@/i18n/LocaleContext';
import { splitLocale, type Locale } from '@/i18n/locales';
import { entriesAt, panRegion, resolveRegion, revealPlace, zoomRegion, type MapRegion, type TimeZoom } from './mapState';
import { SEGMENTS, formatDating, orderedItems, primaryAnchor, primaryDating, segmentUnitBounds, yearToUnit } from './shared';
import { hrefFor, parseState, serialise, type State } from './urlState';
import { drawnMarks, listOrder, listRows, markFor } from './clusterView';

// The map and its basemap load only when the Map view is opened, so the other views do not pay for them.
let mapViewModule: Promise<typeof import('./MapView')> | undefined;
const loadMapView = () => (mapViewModule ??= import('./MapView'));

/** Reads the map's code with use(): already loaded on a link into the Map view (see Kaalchakra), else behind "Loading the map.". */
function LoadedMapView(props: MapViewProps) {
  const { default: MapView } = use(loadMapView());
  return <MapView {...props} />;
}

/** Canvas size assumed until the map has measured itself. */
const INITIAL_MAP_SIZE: Size = { width: 900, height: 580 };
/** Pixels moved by one Shift and arrow key press in the Map view. */
const MAP_KEY_PAN = 80;

const NO_ALIASES: Readonly<Record<string, string>> = {};

/** Every word of the filter is in the entry's haystack (lower case): its name, then the search text once loaded. */
function matches(hay: string, words: readonly string[]): boolean {
  return words.every((t) => hay.includes(t));
}

/** The search text, if it has arrived and belongs to the same build as the core; otherwise the filter matches names only. */
function usableSearchText(result: SearchTextResult | undefined, version: string): Readonly<Record<string, string>> | undefined {
  return result?.ok && result.version === version ? result.text : undefined;
}

/**
 * The items arrive as static JSON files rather than in the page, so the HTML stays small as the archive grows: the core,
 * which every view draws from, and the text of an entry or of the filter only when they are needed (see data.ts).
 * Until the core arrives the page's Suspense fallback (the server-rendered wheel) stays on screen.
 * useSearchParams comes first: during static prerendering it bails out to that fallback before any fetch.
 */
export default function Kaalchakra({ aliases = NO_ALIASES }: { aliases?: Readonly<Record<string, string>> }) {
  const search = useSearchParams().toString();
  const locale = useLocale();
  // A link to an entry or a filter needs that text for its first paint: request it alongside the core, not after it.
  // Only an id shaped like an entity's, after the merged-entity aliases, is requested, so a malformed link costs no
  // request and logs no 404; KaalchakraMount waits on the selection the core confirms, requesting it then if need be.
  const linked = new URLSearchParams(search);
  const linkedId = linked.get('id');
  const liveId = linkedId && Object.hasOwn(aliases, linkedId) ? aliases[linkedId] : linkedId;
  if (liveId && ENTITY_ID.test(liveId)) void loadEntryText(liveId, locale);
  if (linked.get('q')) void loadSearchText(locale);
  const result = use(loadItems(locale));
  // A link into the Map view waits for the map's code as well, so the server wheel gives way to the map itself. Showing
  // "Loading the map." first put the panel on screen just under it, then the map pushed it down: a layout shift.
  if (new URLSearchParams(search).get('view') === 'map') use(loadMapView());
  if (!result.ok) {
    return (
      <div className="kc">
        <p className="empty" role="alert">
          The Kaalchakra data could not be loaded ({result.error}).{' '}
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </p>
      </div>
    );
  }
  return <KaalchakraMount items={result.items} version={result.version} locale={locale} search={search} aliases={aliases} />;
}

/**
 * The URL is the source of truth. State is initialised from useSearchParams, so deep links work on first
 * load and on client-side navigation; KaalchakraInner then follows the search params (see there).
 */
function KaalchakraMount({ items, version, locale, search, aliases }: { items: KcCoreItem[]; version: string; locale: Locale; search: string; aliases: Readonly<Record<string, string>> }) {
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [initial] = useState(() => parseState(search, byId, aliases));
  // The first paint of a link holds its panel and its filter results complete, so nothing moves when their text arrives.
  // The selection is the parsed one: an alias or a `t=` moment resolves to an entry only once the core is in.
  // Later selections load their text as they are made (see Panel). Once settled, these promises no longer suspend.
  if (initial.sel) use(loadEntryText(initial.sel, locale));
  if (initial.q) use(loadSearchText(locale));
  return <KaalchakraInner items={items} version={version} locale={locale} byId={byId} aliases={aliases} initial={initial} search={search} />;
}

/** Changes that are worth their own history entry, so Back returns to them; filters and pans only replace. */
function isNavigation(a: State, b: State): boolean {
  return a.sel !== b.sel || a.view !== b.view || a.lens !== b.lens;
}

/** Pan the window so the item's anchor is comfortably inside it; unchanged if it already is. */
function reveal(win: UnitWindow, item: KcCoreItem, lens: Lens): UnitWindow {
  const a = primaryAnchor(item, lens);
  if (a === null) return win;
  const u = yearToUnit(a);
  const margin = (win.end - win.start) * 0.08;
  if (u >= win.start + margin && u <= win.end - margin) return win;
  return panWindow(win, u - (win.start + win.end) / 2);
}

/**
 * When the search params change to something this component did not write itself (Back and Forward, a `t=` or `id=`
 * edit, or a link such as the nav link to /kaalchakra), the parsed state replaces the current one in place, without a
 * remount, so the wheel animates to it. Its own history writes reach the router as search params too, possibly late,
 * after newer writes (a key held down outpaces the router's transitions); those are recognised and change nothing.
 *
 * The comparison runs on committed values only, in a layout effect, with the writes kept in a ref. It used to run during
 * render, through an epoch handed down in state; React keeps the render-phase updates of an interrupted render queued
 * and replays them later, and once in CI the selection fell back to the state the page loaded with while the URL still
 * named the entry, so the next arrow key started from no selection and wrapped to the last entry.
 */
function KaalchakraInner({
  items,
  version,
  locale,
  byId,
  aliases,
  initial,
  search,
}: {
  items: KcCoreItem[];
  version: string;
  locale: Locale;
  byId: ReadonlyMap<string, KcCoreItem>;
  aliases: Readonly<Record<string, string>>;
  /** The state the URL held when the page mounted. */
  initial: State;
  /** The router's search params, as a query string. */
  search: string;
}) {
  const [s, setS] = useState<State>(initial);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  // The wheel announces a selection when its spin ends; the other views announce at once.
  const [settledSel, setSettledSel] = useState<string | null>(initial.sel);
  const canvasRef = useRef<HTMLDivElement>(null);
  const keysId = useId();
  /** The state behind the current history entry. */
  const committed = useRef<State>(initial);
  /** Query strings written to history that the router has not reported back yet, oldest first. */
  const ownWrites = useRef<string[]>([]);
  /** The search params last handled. */
  const seenSearch = useRef(search);
  useLayoutEffect(() => {
    if (search === seenSearch.current) return;
    seenSearch.current = search;
    // Writes reach the router in order, so one reported back settles every write before it.
    const own = ownWrites.current.indexOf(search);
    if (own >= 0) {
      ownWrites.current.splice(0, own + 1);
      return;
    }
    ownWrites.current = [];
    const next = parseState(search, byId, aliases);
    // An outside change already has its own history entry: writing its canonical form replaces that entry.
    committed.current = next;
    // The router is the outside system here, and only its committed value can tell an outside change from a late echo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(next);
  }, [search, byId, aliases]);
  // Back and Forward lead to an entry this component may also have written: what the router reports next is the traversal.
  useEffect(() => {
    const onPopState = () => {
      ownWrites.current = [];
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // A new selection, view or lens is written at once as its own history entry, so Back and Forward step through
  // them and a link clicked straight afterwards is never overtaken by a late write. A burst of such changes (an
  // arrow key held down, a scroll gesture) coalesces into one entry. Everything else (typing, panning) replaces
  // the entry after a debounce, so continuous changes never exceed browser limits on history writes.
  const lastPush = useRef(-Infinity);
  const pendingWrite = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const query = serialise(s, byId);
    const navigation = isNavigation(committed.current, s);
    const write = () => {
      pendingWrite.current = null;
      if (!splitLocale(window.location.pathname).path.startsWith('/kaalchakra')) return;
      // Compared as written, not re-encoded: a link already in canonical form is left exactly as it is, so loading one
      // never changes the address (a crawler would record the change as a redirect).
      if (query === window.location.search.slice(1)) {
        committed.current = s;
        return;
      }
      // The router reports search params in URLSearchParams encoding, so the write is recorded in that form.
      ownWrites.current.push(new URLSearchParams(query).toString());
      const href = hrefFor(window.location.pathname, query);
      const now = performance.now();
      if (navigation && now - lastPush.current > 700) {
        window.history.pushState(null, '', href);
        lastPush.current = now;
      } else window.history.replaceState(null, '', href);
      committed.current = s;
    };
    if (navigation) {
      write();
      return;
    }
    const t = setTimeout(write, 250);
    pendingWrite.current = t;
    return () => clearTimeout(t);
  }, [s, byId]);

  // Following a link away drops a pending debounced write, which would otherwise land on the next page's entry.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!a || !pendingWrite.current) return;
      if (new URL((a as HTMLAnchorElement).href, window.location.href).pathname !== window.location.pathname) {
        clearTimeout(pendingWrite.current);
        pendingWrite.current = null;
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const update = useCallback((patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch })), []);
  // A level in the URL wins; otherwise the viewer's site-wide reading level applies.
  const siteLevel = useReadingLevel();
  const level = s.level !== 'adult' ? s.level : siteLevel;

  // The filter matches names at once and, once the search text is in, the other names, the region and the summary as well.
  // The text is requested when the filter is first focused or used, so it is usually in before the first word is typed.
  // After a failure, focusing the filter again tries again.
  const searchResult = useSearchTextResult(locale);
  const requestSearch = useCallback(() => void loadSearchText(locale, { retry: true }), [locale]);
  const filtering = s.q.trim() !== '';
  useEffect(() => {
    if (filtering) void loadSearchText(locale);
  }, [filtering, locale]);
  const searchText = usableSearchText(searchResult, version);
  // Built only while a filter is typed: on the first paint it was a few thousand strings for nothing.
  const haystacks = useMemo(() => (filtering ? new Map(items.map((i) => [i.id, `${i.name} ${searchText?.[i.id] ?? ''}`.toLowerCase()])) : null), [filtering, items, searchText]);
  const words = useMemo(() => s.q.toLowerCase().split(/\s+/).filter(Boolean), [s.q]);

  const kindSet = useMemo(() => new Set(s.kinds), [s.kinds]);
  const ordered = useMemo(() => orderedItems(items, s.lens), [items, s.lens]);
  const matched = useMemo(
    () => new Set(items.filter((i) => kindSet.has(i.kind) && (haystacks === null || matches(haystacks.get(i.id)!, words))).map((i) => i.id)),
    [items, kindSet, haystacks, words],
  );
  // A wheel cluster is drawn as one mark, shown while it or any of its members passes the filters, and its members draw
  // no mark of their own. The list is the complete, accessible form of the archive: a cluster is one group there, which
  // unfolds to its members, so every entry is still listed (clusterView.ts).
  const visible = useMemo(() => drawnMarks(ordered, matched, (c) => kindSet.has(c.kind)), [ordered, matched, kindSet]);
  const rows = useMemo(() => listRows(drawnMarks(ordered, matched, () => true), entryItems(ordered.filter((i) => matched.has(i.id)))), [ordered, matched]);
  const listed = useMemo(() => listOrder(rows), [rows]);
  const ringKinds = useMemo(() => KINDS.filter((k) => kindSet.has(k)), [kindSet]);
  const selected = s.sel ? byId.get(s.sel) : undefined;
  /** The mark that stands for the selection in the wheel, the River and the Map: a selected member's cluster. */
  const markSel = markFor(selected);

  // Map view: the same filtered entries, narrowed to the scrubber's moment and to those with a place.
  const [mapSize, setMapSize] = useState<Size>(INITIAL_MAP_SIZE);
  // The map reports its width before its first paint and again in its ResizeObserver's first callback; keeping the same
  // object for an unchanged size makes that second report re-render nothing.
  const onMapSize = useCallback((next: Size) => setMapSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next)), []);
  const atMoment = useMemo(() => entriesAt(visible, s.lens, s.t, s.zoom), [visible, s.lens, s.t, s.zoom]);
  const mapItems = useMemo(() => atMoment.filter((i) => i.place), [atMoment]);
  // A cluster's members draw no routes or extents of their own, except the selected member, at its own datings.
  const overlayItems = useMemo(() => {
    const member = selected?.cluster !== undefined && matched.has(selected.id) ? entriesAt([selected], s.lens, s.t, s.zoom) : [];
    return [...atMoment, ...member].filter((i) => i.extents?.length || i.routes?.length);
  }, [atMoment, selected, matched, s.lens, s.t, s.zoom]);
  const mapView = useMemo(() => resolveRegion(s.region, mapSize), [s.region, mapSize]);
  const isMap = s.view === 'map';
  /** The entries the current view draws, in time order: what the arrow keys and Earlier and Later step through. */
  const shown = isMap ? mapItems : s.view === 'list' ? listed : visible;
  /**
   * How many entries the current view shows, never counting a cluster itself. The List view lists a cluster's matching
   * members as rows of their own. A mark stands for its matching members, or, when the cluster matches the filter text
   * itself, for every member of a kind that is shown.
   */
  const shownEntries = useMemo(() => {
    const ids = new Set<string>();
    for (const i of shown) {
      if (!i.members) ids.add(i.id);
      else if (s.view !== 'list') for (const m of i.members) if (matched.has(m) || (matched.has(i.id) && kindSet.has(byId.get(m)!.kind))) ids.add(m);
    }
    return ids.size;
  }, [shown, s.view, matched, kindSet, byId]);
  const shownSel = s.view === 'list' ? (selected?.id ?? null) : markSel;
  const selIdx = shownSel ? shown.findIndex((i) => i.id === shownSel) : -1;

  // Earlier and Later, and the arrow keys, open the neighbours next: their text is requested with the selection's.
  const prevId = selIdx > 0 ? shown[selIdx - 1].id : undefined;
  const nextId = selIdx >= 0 ? shown[selIdx + 1]?.id : undefined;
  useEffect(() => {
    for (const id of [prevId, nextId]) if (id) void loadEntryText(id, locale);
  }, [prevId, nextId, locale]);

  // A hovered mark can unmount without a pointerleave when the items, view or window change.
  const [hoverCtx, setHoverCtx] = useState({ shown, view: s.view, win: s.win, region: s.region });
  if (hoverCtx.shown !== shown || hoverCtx.view !== s.view || hoverCtx.win !== s.win || hoverCtx.region !== s.region) {
    setHoverCtx({ shown, view: s.view, win: s.win, region: s.region });
    if (hover) setHover(null);
  }

  // Count announcements wait for typing and toggling to settle.
  const [announcedCount, setAnnouncedCount] = useState(shown.length);
  useEffect(() => {
    const t = setTimeout(() => setAnnouncedCount(shown.length), 800);
    return () => clearTimeout(t);
  }, [shown.length]);
  // The wheel settles on a member's cluster; once it has, the member itself is announced.
  const announcedSel = s.view === 'wheel' ? (settledSel !== null && settledSel === markSel ? s.sel : settledSel) : s.sel;
  const announced = announcedSel ? byId.get(announcedSel) : undefined;
  const announcedDating = announced ? primaryDating(announced, s.lens) : undefined;
  const announcedName = announced?.members ? `${announced.name}, ${announced.members.length} entries` : announced?.name;
  const announcement = announced ? (announcedDating ? `${announcedName}, ${formatDating(announcedDating, s.cal)}` : announcedName) : `${announcedCount} entries shown`;

  const select = useCallback((id: string) => update({ sel: id }), [update]);
  /** Select from the map or its list, moving the map only if the place is not comfortably in view. */
  const selectOnMap = useCallback(
    (id: string) => {
      const place = byId.get(id)?.place;
      setS((prev) => ({ ...prev, sel: id, region: place ? revealPlace(prev.region, mapSize, place) : prev.region }));
    },
    [byId, mapSize],
  );
  const onTime = useCallback((t: number | null) => update({ t }), [update]);
  const onTimeZoom = useCallback((zoom: TimeZoom) => update({ zoom }), [update]);
  const onRegion = useCallback((region: MapRegion) => update({ region }), [update]);
  const onHover = useCallback((id: string | null, x: number, y: number) => {
    if (!id) return setHover(null);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHover({ id, x: x - rect.left, y: y - rect.top });
  }, []);
  const onWindow = useCallback((w: UnitWindow) => update({ win: w }), [update]);
  const onSegment = useCallback(
    (segId: string) => {
      const seg = SEGMENTS.find((x) => x.id === segId);
      if (seg) update({ view: 'river', win: segmentUnitBounds(seg) });
    },
    [update],
  );

  const goTo = (i: number) => {
    const item = shown[i];
    if (!item) return;
    if (isMap) selectOnMap(item.id);
    else update(s.view === 'river' ? { sel: item.id, win: reveal(s.win, item, s.lens) } : { sel: item.id });
  };
  const step = (dir: -1 | 1) => {
    if (!shown.length) return;
    goTo(selIdx < 0 ? (dir === 1 ? 0 : shown.length - 1) : Math.min(shown.length - 1, Math.max(0, selIdx + dir)));
  };
  // The scroll gesture on the wheel steps from the latest state, however fast the events arrive.
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });
  const onWheelStep = useCallback((dir: -1 | 1) => stepRef.current(dir), []);

  const onKey = (e: React.KeyboardEvent) => {
    // Keys typed into the map's own controls (the scrubber, the selects) belong to those controls.
    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('input, select, textarea, summary')) return;
    if (isMap && !e.altKey && !e.ctrlKey && !e.metaKey) {
      let region: MapRegion | null = null;
      if (e.key === '+' || e.key === '=') region = zoomRegion(s.region, mapSize, 0.5);
      else if (e.key === '-' || e.key === '_') region = zoomRegion(s.region, mapSize, 2);
      else if (e.shiftKey && e.key === 'ArrowLeft') region = panRegion(s.region, mapSize, MAP_KEY_PAN, 0);
      else if (e.shiftKey && e.key === 'ArrowRight') region = panRegion(s.region, mapSize, -MAP_KEY_PAN, 0);
      else if (e.shiftKey && e.key === 'ArrowUp') region = panRegion(s.region, mapSize, 0, MAP_KEY_PAN);
      else if (e.shiftKey && e.key === 'ArrowDown') region = panRegion(s.region, mapSize, 0, -MAP_KEY_PAN);
      if (region) {
        e.preventDefault();
        update({ region });
        return;
      }
    }
    if (s.view === 'river' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const span = s.win.end - s.win.start;
      const mid = (s.win.start + s.win.end) / 2;
      let win: UnitWindow | null = null;
      if (e.key === '+' || e.key === '=') win = zoomWindow(s.win, mid, 0.5);
      else if (e.key === '-' || e.key === '_') win = zoomWindow(s.win, mid, 2);
      else if (e.shiftKey && e.key === 'ArrowLeft') win = panWindow(s.win, -0.2 * span);
      else if (e.shiftKey && e.key === 'ArrowRight') win = panWindow(s.win, 0.2 * span);
      if (win) {
        e.preventDefault();
        update({ win });
        return;
      }
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Home' && shown.length) {
      e.preventDefault();
      goTo(0);
    } else if (e.key === 'End' && shown.length) {
      e.preventDefault();
      goTo(shown.length - 1);
    } else if (e.key === 'Escape') update({ sel: null });
  };

  const toggleKind = (k: Kind) => {
    const next = kindSet.has(k) ? s.kinds.filter((x) => x !== k) : KINDS.filter((x) => x === k || kindSet.has(x));
    update({ kinds: next.length ? next : [...KINDS] });
  };

  // On a phone the text filter and the kind chips fold into a Filters disclosure, so the wheel starts on the first
  // screen; the button counts the filters in force while they are folded away. Wider screens always show them.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = (s.q.trim() ? 1 : 0) + (s.kinds.length < KINDS.length ? 1 : 0);

  const hoverItem = hover ? visible.find((i) => i.id === hover.id) : undefined;
  const hoverDating = hoverItem ? primaryDating(hoverItem, s.lens) : undefined;

  return (
    <div className="kc" data-filters-open={filtersOpen || undefined}>
      <Toolbar
        view={s.view}
        lens={s.lens}
        cal={s.cal}
        q={s.q}
        kinds={kindSet}
        filtersOpen={filtersOpen}
        activeFilters={activeFilters}
        on={{
          view: (v) => update({ view: v }),
          lens: (l) => update({ lens: l }),
          cal: (c) => update({ cal: c }),
          q: (q) => update({ q }),
          focusFilter: requestSearch,
          toggleFilters: () => setFiltersOpen((o) => !o),
          kind: toggleKind,
        }}
      />

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      <p className="visually-hidden" id={keysId}>
        Arrow keys move between entries in time order, Home and End go to the first and last, and Escape clears the selection. On the wheel, drag to spin it. In the River view, Shift and the left or right arrow move the window, and + and - zoom. In the Map view,
        Shift and the arrow keys move the map, + and - zoom, and the list below the map gives every entry on it.
      </p>

      <div className="kc-stage">
        <div className="kc-canvas" ref={canvasRef} tabIndex={0} onKeyDown={onKey} role="group" aria-roledescription="timeline" aria-label="Kaalchakra" aria-describedby={keysId}>
          {s.view === 'wheel' ? (
            <>
              <Wheel items={visible} kinds={ringKinds} lens={s.lens} selectedId={markSel} cal={s.cal} onSelect={select} onHover={onHover} onStep={onWheelStep} onSettled={setSettledSel} />
              <WheelScaleNote onSegment={onSegment} />
            </>
          ) : s.view === 'river' ? (
            <River items={visible} kinds={ringKinds} lens={s.lens} selectedId={markSel} win={s.win} onWindow={onWindow} onSelect={select} onHover={onHover} />
          ) : isMap ? (
            <Suspense fallback={<p className="empty">Loading the map.</p>}>
              <LoadedMapView
                items={mapItems}
                overlayItems={overlayItems}
                unplaced={atMoment.length - mapItems.length}
                lens={s.lens}
                cal={s.cal}
                selectedId={markSel}
                selectedEntry={s.sel}
                t={s.t}
                zoom={s.zoom}
                region={s.region}
                view={mapView}
                size={mapSize}
                onSize={onMapSize}
                onTime={onTime}
                onZoom={onTimeZoom}
                onRegion={onRegion}
                onSelect={selectOnMap}
                onHover={onHover}
              />
            </Suspense>
          ) : (
            <ListView rows={rows} lens={s.lens} cal={s.cal} selectedId={s.sel} onSelect={select} />
          )}
          {hover && hoverItem ? (
            <div className="kc-tooltip" style={{ left: hover.x, top: hover.y }}>
              <strong lang={hoverItem.lang}>{hoverItem.name}</strong>
              {hoverItem.members ? <div>{hoverItem.members.length} entries</div> : null}
              {hoverDating ? <div>{formatDating(hoverDating, s.cal)}</div> : null}
            </div>
          ) : null}
        </div>
        <Panel
          item={selected}
          byId={byId}
          onSelect={select}
          version={version}
          lens={s.lens}
          cal={s.cal}
          level={level}
          onLevel={(l) => {
            update({ level: l });
            // Shares the choice with the rest of the site; this component writes its own URL.
            setReadingLevel(l, { url: false });
          }}
          onPrev={selIdx > 0 ? () => step(-1) : undefined}
          onNext={selIdx >= 0 && selIdx < shown.length - 1 ? () => step(1) : undefined}
          total={shownEntries}
          view={s.view}
          filteredOut={selected !== undefined && selIdx < 0}
          filteredNote={isMap && selected && !selected.place ? 'This entry has no recorded place, so it is not on the map.' : isMap ? 'Not on the map for the current filters, lens or moment.' : undefined}
          shareUrl={() => `${window.location.origin}${hrefFor(window.location.pathname, serialise(s, byId))}`}
        />
      </div>
    </div>
  );
}
