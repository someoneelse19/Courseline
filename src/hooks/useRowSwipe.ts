// The movement of a swiped list row: one offset that follows the finger exactly, and settles with a spring that starts
// at the finger's speed. It is written straight to the elements, a frame at a time, never through React state or a CSS
// transition: neither can be caught halfway, and a catch goes on from where the row is. The decisions are in
// lib/swipeMotion.ts.
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { armedSide, calmed, OPEN, resist, rowRelease, springOf, springStep, SWIPE, unresist, type RowSide, type Spring } from '../lib/swipeMotion';
import { swipeSettings } from '../lib/swipeSettings';
import { SLOP, useSwipe } from './useSwipe';

export interface RowParts {
  /** The box everything is in; it takes the swipes. */
  box: RefObject<HTMLDivElement | null>;
  /** What slides. */
  content: RefObject<HTMLDivElement | null>;
  /** What is behind it, shown by a swipe left and right: two buttons each, the second drawn over the first. */
  left: RefObject<HTMLDivElement | null>;
  right: RefObject<HTMLDivElement | null>;
}

const OFFSET = { left: -OPEN, right: OPEN };
/** The icons come in over this much of a swipe, in px. */
const ICONS_IN = 40;
/** The row's height closing after it slid out, in ms. */
const COLLAPSE = 250;

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts the row and the buttons behind it where an offset `x` has them; `fill`: 1 with the edge button spread over the other, -1 the other over it. */
function paint({ content, left, right }: RowParts, x: number, width: number, fill: number) {
  if (!content.current) return;
  content.current.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  for (const [panel, out] of [[left.current, -1], [right.current, 1]] as const) {
    if (!panel) continue;
    const shown = x * out;
    panel.style.visibility = shown > 0 ? 'visible' : 'hidden';
    if (shown <= 0) continue;
    // The buttons are as wide as the row and stay put while they are uncovered; past their width they share the space.
    const space = Math.max(shown, OPEN);
    const half = space / 2;
    const filled = half * (1 + Math.max(-1, Math.min(1, fill)));
    const [inner, edge] = [...panel.children] as HTMLElement[];
    inner.style.transform = `translate3d(${out * (space - width)}px, 0, 0)`;
    edge.style.transform = `translate3d(${out * (filled - width)}px, 0, 0)`;
    const icons = Math.min(1, shown / ICONS_IN);
    for (const [button, size] of [[inner, half], [edge, half]] as const) {
      // Centered in its half, and beside the row once the button fills the space.
      const spread = Math.min(1, Math.max(0, button === edge ? fill : -fill));
      const middle = ((size - SWIPE.button) / 2) * (1 - spread);
      const label = button.firstElementChild as HTMLElement;
      label.style.transform = `translate3d(${-out * middle}px, 0, 0) scale(${0.6 + 0.4 * icons})`;
      label.style.opacity = String(icons);
    }
  }
}

/**
 * `open`: the side the row rests open on. `onOpen`: a swipe left it open (or closed). `onFull`: a side's first action,
 * done by a long swipe. `leaves`: the left one takes the row off this list, so it first slides out and the gap closes;
 * `onFull('left')` comes after that. `onGrab`: a swipe of this row begins. The `slideOut` it returns does the same for a
 * button: 'edge' or 'inner' spreads over the other, and `then` is what it does. `onEnd`: how far a swipe took it, in px.
 */
export function useRowSwipe(parts: RowParts, { open, onOpen, onFull, leaves, onGrab, onEnd, enabled }: { open: RowSide | null; leaves: boolean; onEnd?: (px: number) => void; onOpen: (side: RowSide | null) => void; onFull: (side: RowSide) => void; onGrab: () => void; enabled: boolean }) {
  const latest = useRef({ onOpen, onFull });
  latest.current = { onOpen, onFull };
  const partsRef = useRef(parts);
  partsRef.current = parts;
  // Everything that moves. `pull`: where the finger has it, before any resistance; `from`: where this swipe took it up.
  const row = useRef({
    at: { x: 0, v: 0 } as Spring,
    fill: { x: 0, v: 0 } as Spring,
    mode: 'rest' as 'rest' | 'drag' | 'settle' | 'leave' | 'gone',
    target: 0,
    armed: null as RowSide | null,
    // What the row slides out for when it is not the long swipe's action, and which button spreads.
    then: null as (() => void) | null,
    spread: 1 as 1 | -1,
    pull: 0,
    from: 0,
    slop: null as number | null,
    by: 'touch' as 'touch' | 'trackpad',
    width: 0,
    frame: 0,
    last: 0,
  }).current;

  // On a trackpad a long swipe left is only there if the student turned it on.
  const canFull = useCallback(() => row.by === 'touch' || swipeSettings().longLeft, [row]);
  /**
   * Where the row shows for a pull: exactly there inside its limits, held back past them. An open row stops at closed:
   * the other side's buttons take another swipe. A trackpad's row only gives a little past its buttons: its fingers go
   * much further than one on a screen, and the row would have to come all the way back.
   */
  const shownAt = useCallback(
    (pull: number) => {
      if (row.from < -OPEN / 2) pull = Math.min(pull, 0);
      else if (row.from > OPEN / 2) pull = Math.max(pull, 0);
      if (row.by === 'trackpad') return Math.abs(pull) <= OPEN ? pull : Math.sign(pull) * (OPEN + resist(Math.abs(pull) - OPEN, SWIPE.give));
      const min = canFull() ? -row.width : -OPEN;
      if (pull > OPEN) return OPEN + resist(pull - OPEN, row.width);
      if (pull < min) return min - resist(min - pull, row.width);
      return pull;
    },
    [row, canFull],
  );

  const leave = useCallback(() => {
    row.mode = 'gone';
    const done = () => {
      if (row.mode !== 'gone') return; // taken off the screen meanwhile, which finished it
      row.mode = 'rest';
      (row.then ?? (() => latest.current.onFull('left')))();
    };
    const box = partsRef.current.box.current;
    if (!box?.animate || reducedMotion()) return done();
    box.animate([{ height: `${box.offsetHeight}px` }, { height: '0px' }], { duration: COLLAPSE, easing: 'ease-out', fill: 'forwards' }).onfinish = done;
  }, [row]);

  const tick = useCallback(
    (now: number) => {
      row.frame = 0;
      const dt = Math.min(32, Math.max(0, now - row.last)) / 1000;
      row.last = now;
      const reduced = reducedMotion();
      let moving = false;
      if (row.mode === 'drag') row.at.x = shownAt(row.pull);
      else if (row.mode === 'settle' || row.mode === 'leave') {
        const before = row.at.x;
        const { settle, bounce } = swipeSettings();
        const spring = row.by === 'touch' || row.mode === 'leave' ? SWIPE.settle : springOf(settle, bounce);
        const settled = springStep(row.at, row.target, dt, reduced ? SWIPE.reduced : spring);
        // A hard flick shut stops at closed: going past it would show the other side's buttons.
        const shut = row.target === 0 && before * row.at.x < 0;
        if (settled || shut) {
          row.at.x = row.target;
          row.at.v = 0;
        } else moving = true;
      }
      if (springStep(row.fill, row.armed ? row.spread : 0, dt, reduced ? SWIPE.reduced : SWIPE.expand, { x: 0.005, v: 0.05 })) {
        row.fill.x = row.armed ? row.spread : 0;
        row.fill.v = 0;
      } else moving = true;
      paint(partsRef.current, row.at.x, row.width, row.fill.x);
      if (moving) row.frame = requestAnimationFrame(tick);
      else if (row.mode === 'leave') leave();
      else if (row.mode === 'settle') {
        row.mode = 'rest';
        if (partsRef.current.content.current) partsRef.current.content.current.style.willChange = '';
      }
    },
    [row, shownAt, leave],
  );

  const run = useCallback(() => {
    if (row.frame) return;
    row.last = performance.now();
    row.frame = requestAnimationFrame(tick);
  }, [row, tick]);

  const measure = useCallback(() => {
    row.width = partsRef.current.box.current?.offsetWidth || 320;
  }, [row]);

  const settle = useCallback(
    (side: RowSide | null) => {
      row.mode = 'settle';
      row.target = side ? OFFSET[side] : 0;
      row.armed = null;
      row.then = null;
      row.spread = 1;
      if (row.by === 'trackpad') row.at.v = calmed(row.at.x, row.at.v, row.target, swipeSettings().settle / 1000);
      run();
    },
    [row, run],
  );

  /** Slides the row out for what it was sliding out for, if it was caught on the way, else for the long swipe's action. */
  const leaveNow = useCallback(() => {
    if (row.mode === 'gone') return;
    measure();
    row.mode = 'leave';
    row.target = -row.width;
    row.armed = 'left';
    run();
  }, [row, measure, run]);

  const slideOut = useCallback(
    (button: 'edge' | 'inner', then: () => void) => {
      if (row.mode === 'gone') return;
      row.then = then;
      row.spread = button === 'edge' ? 1 : -1;
      leaveNow();
    },
    [row, leaveNow],
  );

  /** Takes the row up where it is, even halfway through an animation. */
  const grab = () => {
    measure();
    const x = row.at.x;
    const min = canFull() ? -row.width : -OPEN;
    if (row.by === 'trackpad') row.pull = Math.abs(x) <= OPEN ? x : Math.sign(x) * (OPEN + unresist(Math.min(Math.abs(x) - OPEN, SWIPE.give * 0.9), SWIPE.give));
    else row.pull = x > OPEN ? OPEN + unresist(x - OPEN, row.width) : x < min ? min - unresist(Math.min(min - x, row.width * 0.9), row.width) : x;
    row.from = row.pull;
    row.slop = null;
    row.at.v = 0;
    row.mode = 'drag';
    if (partsRef.current.content.current) partsRef.current.content.current.style.willChange = 'transform';
  };

  const release = (velocity: number, cancelled: boolean) => {
    const x = shownAt(row.pull);
    // Past a limit the row moves slower than the finger, so it is let go at its own speed.
    const v = (shownAt(row.pull + velocity / 1000) - x) * 1000;
    if (row.by === 'touch') row.at.x = x; // a trackpad's is a little further already: on from there
    row.at.v = v;
    // The system taking the touch away (a call, a notification) is not the student letting go: nothing is done.
    const end = rowRelease({ x, v, from: shownAt(row.from), width: row.width, armed: cancelled ? null : row.armed, canFull: canFull(), openAt: row.by === 'touch' ? undefined : swipeSettings().openAt });
    if (end === 'fullLeft' && (leaves || row.then)) return leaveNow();
    const full = end === 'fullLeft' || end === 'fullRight';
    if (full) latest.current.onFull(end === 'fullLeft' ? 'left' : 'right');
    const side = full ? null : end;
    settle(side);
    latest.current.onOpen(side);
  };

  useSwipe(
    parts.box,
    {
      onDown: (target) => {
        // A tap on an action button while the row still settles is a tap on the button.
        if ((row.mode !== 'settle' && row.mode !== 'leave') || !parts.content.current?.contains(target as Node)) return false;
        row.by = 'touch';
        grab();
        return true;
      },
      onNoSwipe: () => {
        if (row.mode === 'drag') release(0, false);
      },
      onStart: (_, by) => {
        if (row.mode === 'gone') return false;
        row.by = by;
        onGrab();
        if (row.mode !== 'drag') grab();
      },
      onMove: (dx, speed) => {
        // The row starts from where the finger was when this became a swipe, so it does not jump the first few px.
        row.slop ??= row.by === 'touch' ? Math.max(-SLOP, Math.min(SLOP, dx)) : 0;
        row.pull = row.from + dx - row.slop;
        const byFinger = row.by === 'touch';
        // A trackpad's distances are its fingers', and one that flies past them is a flick.
        const at = byFinger ? shownAt(row.pull) : Math.sign(shownAt(row.pull)) * Math.abs(row.pull);
        const armed = byFinger || row.armed || speed < SWIPE.calm ? armedSide(at, row.width, row.armed, canFull(), byFinger ? undefined : swipeSettings().longAt) : null;
        if (armed !== row.armed) {
          row.armed = armed;
          if (!armed) row.then = null; // dragged back: what it was sliding out for is off
          else if (!row.then) row.spread = 1;
          navigator.vibrate?.(10);
        }
        run();
      },
      onEnd: (dx, velocity, cancelled) => {
        if (row.by === 'trackpad') row.pull = row.from + dx;
        onEnd?.(Math.abs(Math.round(row.pull - row.from)));
        release(velocity, cancelled);
      },
    },
    enabled,
  );

  // Opened or closed from outside (another row taken up, the list scrolled, a tap on the open row).
  useLayoutEffect(() => {
    if (!enabled || row.mode === 'drag' || row.mode === 'leave' || row.mode === 'gone') return;
    if (row.target !== (open ? OFFSET[open] : 0)) settle(open);
  }, [open, enabled, row, settle]);

  // Gone from the screen halfway through leaving (the student went elsewhere): it is done all the same.
  useEffect(
    () => () => {
      cancelAnimationFrame(row.frame);
      row.frame = 0;
      if (row.mode === 'leave' || row.mode === 'gone') {
        row.mode = 'rest';
        (row.then ?? (() => latest.current.onFull('left')))();
      }
    },
    [row],
  );

  return { slideOut };
}
