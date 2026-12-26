import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

// Drag to reorder a list of rows, with Pointer Events (mouse, pen and touch alike; the HTML5 drag API does not work on
// touch). Put `listRef` on the list element; each row is a direct child marked `data-reorder-row`, and its handle gets
// `handlers(i)`.
// The drop line is shown from `rowState(i)`. Keyboard: Alt+ArrowUp / Alt+ArrowDown on the focused handle.
// Dropping calls `onMove(from, to)`; the caller saves the order (CoursePagesPage's `move`).

/** The list with the item at `from` moved to index `to` (the item ends up at `to`). A new array; the input is not changed. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from === to || from < 0 || from >= next.length || to < 0 || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Pixels the pointer must move before a press on the handle becomes a drag (a tap does nothing). */
const DRAG_THRESHOLD = 5;
/** Near the top or bottom of the scrolling area, this close in px, a drag scrolls it; faster the closer it gets. */
const EDGE = 64;
const MAX_SPEED = 18; // px per frame

/** How far to scroll this frame for a pointer at `y` in an area from `top` to `bottom`: negative up, 0 away from the edges. */
export function edgeScroll(y: number, top: number, bottom: number): number {
  if (y < top + EDGE) return -Math.ceil(MAX_SPEED * Math.min(1, (top + EDGE - y) / EDGE));
  if (y > bottom - EDGE) return Math.ceil(MAX_SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE));
  return 0;
}

/** The nearest ancestor that scrolls vertically (the page's <main>), else the document. */
function scrollParent(el: HTMLElement | null): HTMLElement {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

export interface ReorderHandlers {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

export interface RowState {
  dragging: boolean;
  /** The drop line goes above this row. */
  dropBefore: boolean;
  /** The drop line goes below this row (only the last one). */
  dropAfter: boolean;
  /** How far the row being dragged is from its place, in px, kept inside the list: for a row that follows the finger. */
  offset: number;
}

interface Session {
  id: number;
  from: number;
  startY: number;
  active: boolean;
  /** The scrolling area and where it was when the drag started. */
  area: HTMLElement | null;
  scroll: number;
  /** The final index the row would land at (null: nothing would move). */
  to: number | null;
}

/**
 * `seen`: from where to where the screen shows the list, when bars stay over its start or end. While dragging, the list
 * scrolls before the finger is on a bar, and the row and the drop line stay between them.
 */
export function useDragReorder<T extends HTMLElement = HTMLDivElement>(count: number, onMove: (from: number, to: number) => void, seen?: () => { top: number; bottom: number }) {
  const listRef = useRef<T>(null);
  const session = useRef<Session | null>(null);
  // Only what the screen draws: the row being dragged and the slot the drop line is at (null: no line).
  const [view, setView] = useState<{ from: number; drop: number | null; offset: number } | null>(null);
  // While dragging: the last pointer height and the frame loop that scrolls near the edges.
  const lastY = useRef(0);
  const frame = useRef(0);
  const stopScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };
  useEffect(() => stopScroll, []);

  const rows = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>(':scope > [data-reorder-row]') ?? []);
  // The slot whose top half the pointer is in, counting rows whose middle is above the pointer.
  const slotAt = (at: number) => {
    const all = rows();
    const { top, bottom } = shown();
    const y = Math.min(Math.max(at, top), bottom);
    const i = all.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    const slot = i === -1 ? all.length : i;
    // Half a row is under a bar: its drop line would be too, so the next one is taken.
    const line = all[slot]?.getBoundingClientRect().top ?? all[slot - 1]?.getBoundingClientRect().bottom ?? 0;
    return line < top ? slot + 1 : line > bottom ? slot - 1 : slot;
  };

  const shown = () => seen?.() ?? { top: -Infinity, bottom: Infinity };

  // The drop line goes at the slot under the pointer; the row lands one place up when it moves down past its own slot.
  const place = (s: Session) => {
    const { top, bottom } = shown();
    const slot = slotAt(lastY.current);
    const to = slot > s.from ? slot - 1 : slot;
    s.to = to === s.from ? null : to;
    const list = listRef.current?.getBoundingClientRect();
    const row = rows()[s.from]?.getBoundingClientRect();
    const moved = lastY.current - s.startY + (s.area?.scrollTop ?? 0) - s.scroll;
    const offset = list && row ? Math.max(Math.max(list.top, top) - row.top, Math.min(Math.min(list.bottom, bottom) - row.bottom, moved)) : 0;
    setView({ from: s.from, drop: s.to === null ? null : slot, offset });
  };

  const handlers = (i: number): ReorderHandlers => ({
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!e.isPrimary) return; // a second finger does not take over the drag
      session.current = { id: e.pointerId, from: i, startY: e.clientY, active: false, area: null, scroll: 0, to: null };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e) => {
      const s = session.current;
      if (!s || e.pointerId !== s.id) return;
      if (!s.active) {
        if (Math.abs(e.clientY - s.startY) < DRAG_THRESHOLD) return;
        s.active = true;
        s.area = scrollParent(listRef.current);
        s.scroll = s.area.scrollTop;
      }
      lastY.current = e.clientY;
      place(s);
      if (!frame.current) {
        const area = s.area!;
        const tick = () => {
          const live = session.current;
          if (!live?.active) return stopScroll();
          const box = area === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : area.getBoundingClientRect();
          const { top, bottom } = shown();
          const step = edgeScroll(lastY.current, Math.max(0, box.top, top), Math.min(window.innerHeight, box.bottom, bottom));
          if (step) {
            area.scrollTop += step;
            place(live); // the rows moved under the pointer
          }
          frame.current = requestAnimationFrame(tick);
        };
        frame.current = requestAnimationFrame(tick);
      }
    },
    onPointerUp: (e) => {
      const s = session.current;
      if (!s || e.pointerId !== s.id) return;
      session.current = null;
      stopScroll();
      setView(null);
      if (s.active && s.to !== null) onMove(s.from, s.to);
    },
    onPointerCancel: (e) => {
      if (session.current?.id !== e.pointerId) return;
      session.current = null;
      stopScroll();
      setView(null);
    },
    onKeyDown: (e) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowUp' && i > 0) {
        e.preventDefault();
        onMove(i, i - 1);
      } else if (e.key === 'ArrowDown' && i < count - 1) {
        e.preventDefault();
        onMove(i, i + 1);
      }
    },
  });

  const rowState = (i: number): RowState => ({
    dragging: view?.from === i,
    dropBefore: view?.drop === i,
    dropAfter: view?.drop === count && i === count - 1,
    offset: view?.from === i ? view.offset : 0,
  });

  return { listRef, handlers, rowState };
}
