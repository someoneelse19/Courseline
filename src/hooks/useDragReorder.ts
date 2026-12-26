import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// Drag to reorder a list of rows, with Pointer Events (mouse, pen and touch alike; the HTML5 drag API does not work on
// touch). Put `listRef` on the list element; each row is a direct child marked `data-reorder-row`, and its handle gets
// `handlers(i)`.
// The drop line is shown from `rowState(i)`. Keyboard: Alt+ArrowUp / Alt+ArrowDown on the focused handle.
// Dropping calls `onMove(from, to)`; the caller saves the order (CoursePagesPage's and CoursesTab's `move`).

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

/** As CSS `clamp`, `low` winning when they cross. */
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** The nearest ancestor that scrolls vertically (the page's <main>), else the document. */
function scrollParent(el: HTMLElement | null): HTMLElement {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

/**
 * Makes a change to the page (drawn at once) and scrolls so that `row` stays where it is on the screen, under the finger
 * that is on it. Returns how far from there it still is, in px: at an end of the page it cannot all be scrolled.
 */
export function holdInPlace(row: HTMLElement | null | undefined, change: () => void): number {
  const area = scrollParent(row ?? null);
  const top = () => row?.getBoundingClientRect().top ?? 0;
  const was = top();
  flushSync(change);
  area.scrollTop += top() - was;
  return top() - was;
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
  /** How far the drop line is drawn from its place, in px, so that no bar covers it. */
  lineShift: number;
}

interface Session {
  id: number;
  from: number;
  startY: number;
  active: boolean;
  /** The scrolling area and where it was when the drag started. */
  area: HTMLElement | null;
  scroll: number;
  /** Whether the pointer has been away from the top and the bottom edge: until then it scrolls that way only when moved nearer. */
  left: { top: boolean; bottom: boolean };
  /** The final index the row would land at (null: nothing would move). */
  to: number | null;
}

/** How thick the drop line is, in px. */
const LINE = 2;

/**
 * The course's title and tabs stay over the start of the list (CourseLayout), and `cover` is a bar over its end: while
 * dragging, the list scrolls before the pointer is on one of them, and the row and the drop line stay between them.
 * `gap`: how far outside its row the caller draws the drop line, in px. `onStart`: a drag began, to close what is open in
 * the list. Until the drop the list keeps its height, so that the page can scroll the row back under the pointer, with
 * what it still cannot scroll as space above the rows.
 */
export function useDragReorder<T extends HTMLElement = HTMLDivElement>(count: number, onMove: (from: number, to: number) => void, { cover, gap = 0, onStart }: { cover?: RefObject<HTMLElement>; gap?: number; onStart?: () => void } = {}) {
  const listRef = useRef<T>(null);
  const session = useRef<Session | null>(null);
  // Only what the screen draws: the row being dragged and the slot the drop line is at (null: no line).
  const [view, setView] = useState<{ from: number; drop: number | null; offset: number; lineShift: number } | null>(null);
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
  const slotAt = (y: number) => {
    const all = rows();
    const i = all.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i === -1 ? all.length : i;
  };

  // From where to where the screen shows the list.
  const shown = (area: HTMLElement | null) => {
    const box = area && area !== document.scrollingElement ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const header = listRef.current?.closest('main')?.querySelector('[data-course-header]')?.getBoundingClientRect().bottom ?? 0;
    return { top: Math.max(0, box.top, header), bottom: Math.min(window.innerHeight, box.bottom, cover?.current?.getBoundingClientRect().top ?? Infinity) };
  };

  // The drop line goes at the slot under the pointer; the row lands one place up when it moves down past its own slot.
  const place = (s: Session) => {
    const { top, bottom } = shown(s.area);
    const slot = slotAt(clamp(lastY.current, top, bottom));
    const to = slot > s.from ? slot - 1 : slot;
    s.to = to === s.from ? null : to;
    const all = rows();
    const row = all[s.from]?.getBoundingClientRect();
    const moved = lastY.current - s.startY + (s.area?.scrollTop ?? 0) - s.scroll;
    const offset = row ? clamp(moved, Math.max(all[0].getBoundingClientRect().top, top) - row.top, Math.min(all.at(-1)!.getBoundingClientRect().bottom, bottom) - row.bottom) : 0;
    const line = slot < all.length ? all[slot].getBoundingClientRect().top - gap : (all[slot - 1]?.getBoundingClientRect().bottom ?? 0) + gap - LINE;
    setView({ from: s.from, drop: s.to === null ? null : slot, offset, lineShift: clamp(line, top, bottom - LINE) - line });
  };

  const leave = (s: Session, y: number) => {
    const { top, bottom } = shown(s.area);
    if (y >= top + EDGE) s.left.top = true;
    if (y <= bottom - EDGE) s.left.bottom = true;
  };

  // The page stays where it is when a row lands: Chrome would follow a neighbor of the row that moved, and leave that
  // row out of sight. Only a row that would start under the title and tabs, or below the screen, is scrolled to.
  const land = (s: Session, to: number) => {
    const area = s.area!;
    const row = rows()[s.from];
    area.style.overflowAnchor = 'none';
    onMove(s.from, to);
    requestAnimationFrame(() => {
      if (row?.isConnected) {
        const { top, bottom } = shown(area);
        const at = row.getBoundingClientRect().top;
        if (at < top + gap) area.scrollTop -= top + gap - at;
        else if (at > bottom - EDGE) area.scrollTop += at - (bottom - EDGE);
      }
      requestAnimationFrame(() => {
        area.style.overflowAnchor = '';
      });
    });
  };

  const end = () => {
    session.current = null;
    stopScroll();
    setView(null);
    if (onStart && listRef.current) Object.assign(listRef.current.style, { minHeight: '', paddingTop: '' });
  };

  const handlers = (i: number): ReorderHandlers => ({
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!e.isPrimary) return; // a second finger does not take over the drag
      session.current = { id: e.pointerId, from: i, startY: e.clientY, active: false, area: null, scroll: 0, left: { top: false, bottom: false }, to: null };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e) => {
      const s = session.current;
      if (!s || e.pointerId !== s.id) return;
      if (!s.active) {
        if (Math.abs(e.clientY - s.startY) < DRAG_THRESHOLD) return;
        s.active = true;
        s.area = scrollParent(listRef.current);
        if (onStart) {
          const { style } = listRef.current!;
          style.minHeight = `${listRef.current!.getBoundingClientRect().height}px`;
          const off = holdInPlace(rows()[s.from], onStart);
          if (off < 0) style.paddingTop = `${-off}px`;
        }
        s.scroll = s.area.scrollTop;
        leave(s, s.startY);
      }
      lastY.current = e.clientY;
      leave(s, e.clientY);
      place(s);
      if (!frame.current) {
        const area = s.area!;
        const tick = () => {
          const live = session.current;
          if (!live?.active) return stopScroll();
          const { top, bottom } = shown(area);
          const y = lastY.current;
          // Only as far as the list goes: past its first or last row there is nowhere to drop.
          const all = rows();
          const speed = edgeScroll(y, top, bottom);
          const step = clamp(speed, Math.min(0, all[0].getBoundingClientRect().top - top - EDGE), Math.max(0, all.at(-1)!.getBoundingClientRect().bottom - bottom + EDGE));
          // A row picked up near an edge and pulled away from it does not scroll the page the other way first.
          if (step < 0 ? live.left.top || y < live.startY : step > 0 && (live.left.bottom || y > live.startY)) {
            area.scrollTop += step;
            flushSync(() => place(live)); // the rows moved under the pointer; drawn with the scroll, not a frame after it
          }
          frame.current = requestAnimationFrame(tick);
        };
        frame.current = requestAnimationFrame(tick);
      }
    },
    onPointerUp: (e) => {
      const s = session.current;
      if (!s || e.pointerId !== s.id) return;
      end();
      if (s.active && s.to !== null) land(s, s.to);
    },
    onPointerCancel: (e) => {
      if (session.current?.id !== e.pointerId) return;
      end();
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
    lineShift: view?.lineShift ?? 0,
  });

  return { listRef, handlers, rowState };
}
