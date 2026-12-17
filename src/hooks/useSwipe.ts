// Sideways swipes, as in Apple's Messages: a finger (or pen) dragged across an element, or two fingers on a trackpad
// (horizontal wheel events). Vertical movement is left to the page, so lists and threads still scroll. A mouse drag is
// not a swipe (it would fight clicks and text selection).
import { useEffect, useRef, type RefObject } from 'react';

export interface SwipeHandlers {
  /** A swipe begins; `target` is what it started on (a bubble, a row…). Return false to ignore this one. */
  onStart?: (target: EventTarget | null) => boolean | void;
  /** How far it has gone: negative to the left, positive to the right, in px. */
  onMove: (dx: number) => void;
  /** It ended at `dx`. */
  onEnd: (dx: number) => void;
}

/** Movement before a touch counts as a swipe or a scroll, in px. */
const SLOP = 10;
/** Quiet time that ends a trackpad swipe, in ms (the trackpad's momentum keeps it going until then). */
const WHEEL_END = 140;

/**
 * While any swipeable element is on screen, the browser's own two-finger swipe (back / forward a page in Chrome on a
 * Mac) is turned off: it acts on a sideways overscroll of the page, and would take the gesture before the element
 * could. `overscroll-behavior-x: none` on the root is what Chrome reads; counted, so the last one to go restores it.
 */
let holders = 0;
function holdBrowserSwipe(): () => void {
  if (holders++ === 0) for (const el of [document.documentElement, document.body]) el.style.overscrollBehaviorX = 'none';
  return () => {
    if (--holders === 0) for (const el of [document.documentElement, document.body]) el.style.overscrollBehaviorX = '';
  };
}

/** Whether a touch that moved (dx, dy) is a sideways swipe (true), a scroll (false) or still undecided (null). */
export function swipeAxis(dx: number, dy: number): boolean | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2;
}

/** Past `limit` a swipe moves less and less, so it feels held back rather than stopped. */
export function rubberBand(x: number, limit: number): number {
  const over = Math.abs(x) - limit;
  if (over <= 0) return x;
  return Math.sign(x) * (limit + over / (1 + over / 120));
}

/** The element must also have `touch-action: pan-y` (Tailwind `touch-pan-y`), so the browser leaves sideways touches to it. */
export function useSwipe(ref: RefObject<HTMLElement | null>, handlers: SwipeHandlers, enabled = true) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let touch: { id: number; x: number; y: number; on: boolean | null } | null = null;
    let swiped = false;
    let wheel: { dx: number; timer: number } | null = null;

    const down = (e: PointerEvent) => {
      swiped = false;
      if (e.pointerType === 'mouse' || touch) return;
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, on: null };
    };
    const move = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x;
      if (touch.on === null) {
        const axis = swipeAxis(dx, e.clientY - touch.y);
        if (axis === null) return;
        if (!axis || latest.current.onStart?.(e.target) === false) {
          touch = null;
          return;
        }
        touch.on = true;
        swiped = true;
        try {
          el.setPointerCapture(e.pointerId); // a touch already stays with what it started on; this keeps a pen too
        } catch {
          // an element without a box of its own (display: contents) cannot hold it; the events still bubble here
        }
      }
      latest.current.onMove(dx);
    };
    const up = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      if (touch.on) latest.current.onEnd(e.type === 'pointercancel' ? 0 : e.clientX - touch.x);
      touch = null;
    };
    // A finished swipe is not also a tap on the link or button it started on.
    const click = (e: MouseEvent) => {
      if (!swiped) return;
      swiped = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onWheel = (e: WheelEvent) => {
      // Mostly sideways: ours, from the very first event. Chrome decides on the first event of a gesture whether the page
      // or the browser (back / forward) has it, and later events of that gesture can no longer be taken back.
      if (!wheel && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (!wheel) {
        if (latest.current.onStart?.(e.target) === false) return;
        wheel = { dx: 0, timer: 0 };
      }
      window.clearTimeout(wheel.timer);
      wheel.dx -= e.deltaX;
      latest.current.onMove(wheel.dx);
      wheel.timer = window.setTimeout(() => {
        const dx = wheel?.dx ?? 0;
        wheel = null;
        latest.current.onEnd(dx);
      }, WHEEL_END);
    };

    const release = holdBrowserSwipe();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      if (wheel) window.clearTimeout(wheel.timer);
      release();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', onWheel);
    };
  }, [ref, enabled]);
}
