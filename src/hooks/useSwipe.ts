// Sideways swipes, as in Apple's Messages: a finger (or pen) dragged across an element, or two fingers on a trackpad
// (horizontal wheel events). Vertical movement is left to the page, so lists and threads still scroll. A mouse drag is
// not a swipe (it would fight clicks and text selection).
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { velocityOf, type Sample } from '../lib/swipeMotion';
import { TRACKPAD } from '../lib/swipeSettings';
import { TrackpadGlide } from '../lib/trackpadGlide';

export interface SwipeHandlers {
  /** A finger is down, before it is known to be a swipe. Return true when it caught something moving: then it is no tap. */
  onDown?: (target: EventTarget | null) => boolean | void;
  /** That finger turned out to scroll, or left without swiping. */
  onNoSwipe?: () => void;
  /** A swipe begins; `target` is what it started on (a bubble, a row…). Return false to ignore this one. */
  onStart?: (target: EventTarget | null, by: 'touch' | 'trackpad') => boolean | void;
  /** How far it has gone: negative to the left, positive to the right, in px. `speed`: on a trackpad, in px/s. */
  onMove: (dx: number, speed: number) => void;
  /**
   * It ended at `dx`, moving at `velocity` px/s. On a trackpad that is where the fingers left it, a little before the
   * last `onMove`. `cancelled`: the system took the touch, and `dx` is 0.
   */
  onEnd: (dx: number, velocity: number, cancelled: boolean) => void;
}

/** Movement before a touch counts as a swipe or a scroll, in px. */
export const SLOP = 10;
/** How soon after a swipe its own click comes, in ms. */
const CLICK_AFTER = 400;
/** A swipe right from this close to the screen's left edge is the phone's own way back a page (Safari, Android), in px. */
const EDGE = 20;

/**
 * Whether something between what was touched and the swipeable element uses sideways movement itself: a wide table, a
 * field, a player. `anyField` false: a field only when its text is wider than it, so that there is something to scroll.
 */
function keepsSideways(target: EventTarget | null, el: HTMLElement, dx: number, anyField = true): boolean {
  for (let at = target instanceof Element ? target : null; at && at !== el; at = at.parentElement) {
    if (anyField && at.matches('input, textarea, select, audio, video, [contenteditable="true"]')) return true;
    const room = at.scrollWidth - at.clientWidth;
    // A one-line field scrolls its text whatever its overflow says.
    if (room <= 1 || (!at.matches('input') && !/auto|scroll/.test(getComputedStyle(at).overflowX))) continue;
    if (dx < 0 ? at.scrollLeft < room - 1 : at.scrollLeft > 0) return true; // at its end it lets go
  }
  return false;
}

/**
 * While any swipeable element is on screen, the browser's own two-finger swipe (back / forward a page in Chrome on a
 * Mac) is turned off: it acts on a sideways overscroll of the page, and would take the gesture before the element
 * could. `overscroll-behavior-x: none` on the root is what Chrome reads; counted, so the last one to go restores it.
 */
let holders = 0;

/**
 * The element a trackpad swipe is on, while it or its glide goes on. The browser sends wheel events to whatever is under
 * the pointer, so a pointer moved mid-swipe would swipe every row it passed: they go on to this one instead. `take`
 * answers false when the event begins something new, which is then for the element under the pointer.
 */
let latched: { take: (e: WheelEvent) => boolean; at: number } | null = null;
function holdBrowserSwipe(): () => void {
  if (holders++ === 0) {
    for (const el of [document.documentElement, document.body]) el.style.overscrollBehaviorX = 'none';
    window.addEventListener('wheel', guardWheel, { passive: false });
  }
  return () => {
    if (--holders > 0) return;
    for (const el of [document.documentElement, document.body]) el.style.overscrollBehaviorX = '';
    window.removeEventListener('wheel', guardWheel);
  };
}

/** Events further apart than this are two trackpad gestures, in ms (a glide's come at most 70 ms apart). */
const GESTURE_GAP = 120;
/**
 * `letGo`: Chrome has it for good, its events can no longer be cancelled. `upDown`: how many events in a row went mostly
 * up or down. `scrolls`: one that was taken turned out to go on as a scroll.
 */
const newGesture = (at: number) => ({ at, taken: null as boolean | null, letGo: false, upDown: 0, scrolls: false });
let gesture = newGesture(-Infinity);
/** This many of those in a row are a scroll begun in the glide of a swipe, not a finger's wobble. */
const SCROLLS = 3;
/**
 * The style alone does not always stop Chrome's back / forward swipe (the owner's Mac, Dec 17 and Dec 24, 2026): what
 * does is cancelling the gesture's wheel events from its first, as a swipeable element does with its own. So while one
 * is on screen, a sideways gesture anywhere else on the page (a header, a list beside it, the gaps) is taken from the
 * browser too, decided on its first event as the swipes are: one that goes neither way is held, one mostly up or down is
 * left to scroll, and so is one over something that scrolls sideways itself. A gesture that begins in the glide of the
 * last one leaves no gap: after a scroll it shows by an event that can be cancelled again, after a swipe by going up or
 * down: those events are let through from then on, and the sideways ones still are not.
 */
function guardWheel(e: WheelEvent) {
  const [sideways, upDown] = [Math.abs(e.deltaX), Math.abs(e.deltaY)];
  if (e.timeStamp - gesture.at > GESTURE_GAP || (gesture.letGo && e.cancelable)) gesture = newGesture(e.timeStamp);
  gesture.at = e.timeStamp;
  gesture.upDown = upDown > sideways ? gesture.upDown + 1 : 0;
  if (!e.cancelable) gesture.letGo = true;
  if (gesture.taken === null) {
    if (sideways === upDown) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    gesture.taken = sideways > upDown && !keepsSideways(e.target, document.documentElement, -e.deltaX, false);
  }
  if (gesture.taken && gesture.upDown >= SCROLLS) gesture.scrolls = true;
  if (gesture.taken && e.cancelable && !(gesture.scrolls && upDown > sideways)) e.preventDefault();
}

/** Keeps the browser's own swipe off while `on`, also when nothing swipeable is on screen: a page still loading, or an error. */
export function useNoBrowserSwipe(on: boolean) {
  useLayoutEffect(() => (on ? holdBrowserSwipe() : undefined), [on]);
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
    let touch: { id: number; x: number; y: number; on: boolean | null; path: Sample[] } | null = null;
    let swiped = false;
    let left = 0; // when the finger did
    let wheel: { dx: number; timer: number; on: boolean | null; glide: TrackpadGlide; over: boolean; last: number } | null = null;

    const down = (e: PointerEvent) => {
      if (touch) return;
      swiped = false;
      if (e.pointerType === 'mouse') return;
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, on: null, path: [{ t: e.timeStamp, x: e.clientX }] };
      swiped = latest.current.onDown?.(e.target) === true;
    };
    const move = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x;
      touch.path.push({ t: e.timeStamp, x: e.clientX });
      if (touch.path.length > 60) touch.path.shift();
      if (touch.on === null) {
        const axis = swipeAxis(dx, e.clientY - touch.y);
        if (axis === null) return;
        if (!axis || (dx > 0 && touch.x < EDGE) || keepsSideways(e.target, el, dx) || latest.current.onStart?.(e.target, 'touch') === false) {
          touch = null;
          latest.current.onNoSwipe?.();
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
      latest.current.onMove(dx, 0);
    };
    const up = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      const { on, x, path } = touch;
      touch = null;
      left = e.timeStamp;
      if (!on) latest.current.onNoSwipe?.();
      else if (e.type === 'pointercancel') latest.current.onEnd(0, 0, true);
      else latest.current.onEnd(e.clientX - x, velocityOf([...path, { t: e.timeStamp, x: e.clientX }]), false);
    };
    // Once it is a swipe the page must not start to scroll under it when the finger drifts up or down: iOS would, and
    // takes the touch away halfway. Refused from the first movement on, so it never begins.
    const hold = (e: TouchEvent) => {
      if (touch?.on && e.cancelable) e.preventDefault();
    };
    // A finished swipe is not also a tap on the link or button it started on. That click comes right after it; a later
    // one is the keyboard's or a screen reader's, which press nothing first.
    const click = (e: MouseEvent) => {
      if (!swiped) return;
      swiped = false;
      if (e.timeStamp - left > CLICK_AFTER) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // A trackpad gesture is decided on its first events, and stays decided until it is quiet: ours (a swipe), the
    // page's (a scroll), or not yet known. Chrome gives the rest of a gesture to whoever had its first event: only that
    // one can be cancelled, and once the page lets it go, Chrome scrolls or swipes back / forward a page with it.
    // So an event that does not say which way it goes (the first of a gesture can be 0, 0) is held, never let through, and
    // a swipe never starts from an event that can no longer be cancelled: Chrome would act on it too.
    // The swipe ends when the fingers leave (lib/trackpadGlide.ts); the glide after it is held and moves nothing, until
    // it is quiet or the fingers are back for another. Fingers that stop first leave no glide: then the quiet ends it.
    // A glide that outlasts the quiet (the page was busy) is still the glide, not a swipe of its own.
    let glided: { glide: TrackpadGlide; at: number } | null = null;
    let upDown = 0; // events in a row that went mostly up or down
    const endWheel = () => {
      const done = wheel;
      wheel = null;
      glided = done?.over ? { glide: done.glide, at: done.last } : null;
      if (done?.on && !done.over && done.glide.unsure) latest.current.onMove(done.dx, 0); // it was the fingers after all
      if (done?.on && !done.over) latest.current.onEnd(done.dx, 0, false);
    };
    const take = (e: WheelEvent) => onWheel(e, true);
    const mine = (e: WheelEvent) => {
      latched = { take, at: e.timeStamp };
      if (e.cancelable) e.preventDefault();
    };
    /** `away`: the event is over another element; only what goes on with this one's swipe is taken (true). */
    const onWheel = (e: WheelEvent, away = false): boolean => {
      if (!away && latched && latched.take !== take && e.timeStamp - latched.at < 250) {
        if (latched.take(e)) return true;
        latched = null;
      }
      const [x, y] = [Math.abs(e.deltaX), Math.abs(e.deltaY)];
      upDown = y > x ? upDown + 1 : 0;
      const scrolls = y > x + 1 || upDown >= SCROLLS; // a scroll, not the glide of a swipe
      if (!wheel && glided) {
        const still = !scrolls && e.timeStamp - glided.at < 250 && glided.glide.push(e.timeStamp, e.deltaX) === 'glide';
        glided = still ? { glide: glided.glide, at: e.timeStamp } : null;
        if (still) {
          mine(e);
          return true;
        }
      }
      if (away && !wheel?.on) return false;
      wheel ??= { dx: 0, timer: 0, on: null, glide: new TrackpadGlide(), over: false, last: 0 };
      wheel.last = e.timeStamp;
      window.clearTimeout(wheel.timer);
      wheel.timer = window.setTimeout(endWheel, TRACKPAD.pause);
      if (wheel.on === false) return false;
      const push = wheel.on ? wheel.glide.push(e.timeStamp, e.deltaX) : null;
      if (wheel.over) {
        if (push !== 'again' && !scrolls) {
          mine(e);
          return true;
        }
        if (away) {
          window.clearTimeout(wheel.timer);
          wheel = null;
          return false;
        }
        wheel = { dx: 0, timer: wheel.timer, on: null, glide: new TrackpadGlide(), over: false, last: e.timeStamp }; // the next one, from here
      }
      if (wheel.on === null) {
        const sideways = Math.abs(e.deltaX);
        const upDown = Math.abs(e.deltaY);
        if (sideways === upDown) {
          if (e.cancelable) e.preventDefault();
          return true;
        }
        if (sideways < upDown || !e.cancelable || keepsSideways(e.target, el, -e.deltaX) || latest.current.onStart?.(e.target, 'trackpad') === false) {
          wheel.on = false;
          return false;
        }
        wheel.on = true;
        wheel.glide.push(e.timeStamp, e.deltaX);
      }
      mine(e);
      const { speed } = TRACKPAD;
      if (push === 'lift') {
        wheel.over = true;
        const { dx, velocity } = wheel.glide.lifted;
        latest.current.onEnd(-dx * speed, -velocity * speed, false);
        return true;
      }
      wheel.dx -= e.deltaX * speed;
      if (!wheel.glide.unsure) latest.current.onMove(wheel.dx, wheel.glide.speed * speed);
      return true;
    };
    const wheelEvent = (e: WheelEvent) => void onWheel(e);

    const release = holdBrowserSwipe();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('touchmove', hold, { passive: false });
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheelEvent, { passive: false });
    return () => {
      if (wheel) window.clearTimeout(wheel.timer);
      release();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchmove', hold);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', wheelEvent);
      if (latched?.take === take) latched = null;
    };
  }, [ref, enabled]);
}
