// How a swiped list row moves (hooks/useRowSwipe.ts): the spring it settles with, the resistance past a
// limit, and where a release sends it. After Apple's "Designing Fluid Interfaces" (WWDC 2018, session 803). Offsets are
// in px, negative to the left; velocities in px/s. docs/subsystems/messages.md, "How a row moves", has the reasoning.

/**
 * Measured on a recording of Apple's Messages on a Mac (macOS 27, Dec 21, 2026), except the flick's, which are to tune on
 * a real phone. A trackpad's own are `TRACKPAD` in swipeSettings.ts.
 */
export const SWIPE = {
  /** The round action buttons: how wide, and the room around each. Two sit on each side. */
  button: 50,
  gap: 10,
  /** Friction per ms when projecting where a released row would coast to; nearer 1 coasts further. */
  deceleration: 0.998,
  /** A release faster than this is a flick: the row goes the way it was flicked, wherever it is. */
  flick: 300,
  /** Past these parts of the row's width a long swipe is armed, and back before them it is not; the gap stops flicker. */
  arm: 0.5,
  disarm: 0.45,
  /** On a narrow row (the desktop list) it takes at least this much past the open buttons, in px. */
  armPast: 30,
  /** A finger's flick counts as a long swipe only when this much of the width was swiped and it would coast past `coast` of it. */
  travel: 0.4,
  coast: 0.6,
  /** The slope just past a limit: lower holds back more. */
  resistance: 0.55,
  /** On a trackpad: how far things give past their limit, in px; and from what speed (px/s) a swipe is a flick. */
  give: 6,
  flung: 2000,
  settle: { damping: 1, response: 0.5 },
  /** A button growing in, a little behind the row. */
  appear: { damping: 0.85, response: 0.35 },
  expand: { damping: 0.8, response: 0.25 },
  /** All of them under prefers-reduced-motion. */
  reduced: { damping: 1, response: 0.2 },
} as const;

/** Both buttons of a side: where an open row rests. */
export const OPEN = 2 * (SWIPE.button + SWIPE.gap) + SWIPE.gap;

/** How big the edge button and the inner one are on their way to being with the row `shown` px open: 0 not there, 1 whole. */
export function buttonsIn(shown: number): [edge: number, inner: number] {
  const part = (from: number) => Math.min(1, Math.max(0, (shown - from) / 50));
  return [part(20), part(45)];
}

/** The most a button centered `center` px from the row's edge can be scaled to without reaching into what the row shows. */
export function buttonFit(shown: number, center: number): number {
  const margin = 12; // the row's own empty edge
  return Math.max(0, (shown + margin - center) / (SWIPE.button / 2));
}

export interface Spring {
  x: number;
  v: number;
}

/** The longest step the spring takes at once, in s: a slow frame is cut into these, or a stiff spring would blow up. */
const MAX_STEP = 0.008;

/** Moves a spring (mass 1) `dt` seconds toward `target`, in place. True once it has settled, within `rest` of it. */
export function springStep(s: Spring, target: number, dt: number, { damping, response }: { damping: number; response: number }, rest = { x: 0.5, v: 5 }): boolean {
  const k = ((2 * Math.PI) / response) ** 2;
  const c = (4 * Math.PI * damping) / response;
  for (let left = dt; left > 0; left -= MAX_STEP) {
    const step = Math.min(left, MAX_STEP);
    s.v += (-k * (s.x - target) - c * s.v) * step;
    s.x += s.v * step;
  }
  return Math.abs(s.x - target) < rest.x && Math.abs(s.v) < rest.v;
}

/** How far a row gives when pulled `over` px past its limit: less and less, never more than `size` (UIScrollView's curve). */
export function resist(over: number, size: number): number {
  return (1 - 1 / ((over * SWIPE.resistance) / size + 1)) * size;
}

/** The pull that gives `shown` px: grabbing a row past its limit goes on from where it is. */
export function unresist(shown: number, size: number): number {
  return ((size / SWIPE.resistance) * shown) / (size - shown);
}

/** Where something let go at `x` would coast to. */
export function project(x: number, v: number): number {
  return x + ((v / 1000) * SWIPE.deceleration) / (1 - SWIPE.deceleration);
}

/**
 * How far a trackpad has pulled a row that was at `pull`, after `step` px more at `speed` px/s. A flick covers hundreds of
 * px: past the open buttons it takes the row no further, until the fingers slow down. `flung`: it is one; passed in, the
 * answer a moment ago.
 */
export function trackpadPull(pull: number, step: number, speed: number, flung: boolean): { pull: number; flung: boolean } {
  const next = pull + step;
  if (step === 0) return { pull, flung };
  const fast = Math.abs(speed) >= (flung ? SWIPE.flung / 4 : SWIPE.flung);
  const held = fast && Math.abs(next) > OPEN && Math.abs(next) > Math.abs(pull);
  return { pull: held ? Math.sign(next) * Math.max(OPEN, Math.abs(pull)) : next, flung: fast };
}

/** Which way a row was swiped: 'left' shows what is behind its right edge. */
export type RowSide = 'left' | 'right';

/**
 * Which side's first action letting go now would do, for a row at `x`; `was` is the answer a moment ago. `canFull`: a long
 * swipe left is possible (on a trackpad it can be turned off). `longAt`: the distance past the open buttons the student
 * chose for a trackpad.
 */
export function armedSide(x: number, width: number, was: RowSide | null, canFull: boolean, longAt?: number): RowSide | null {
  const side: RowSide = x < 0 ? 'left' : 'right';
  if (side === 'left' && !canFull) return null;
  const at = OPEN + (longAt ?? Math.max(SWIPE.armPast, width * SWIPE.arm - OPEN));
  return Math.abs(x) >= at - (was === side ? width * (SWIPE.arm - SWIPE.disarm) : 0) ? side : null;
}

/** Where a released row goes: open on a side, closed (null), or a side's first action done at once. */
export type RowEnd = RowSide | 'fullLeft' | 'fullRight' | null;

/**
 * Let go at `x` with velocity `v`: momentum says where the row was meant to go. `from` is where this swipe
 * took the row up, so a light flick of an open row does not count its open width as a long swipe. `openAt`: how far it
 * has to have come to stay open. `flings`: a fast swipe of most of the way does the first action too (a finger's; a
 * trackpad's covers that distance by itself).
 */
export function rowRelease({ x, v, from, width, armed, flings, openAt = OPEN / 2 }: { x: number; v: number; from: number; width: number; armed: RowSide | null; flings: boolean; openAt?: number }): RowEnd {
  const side: RowSide = (x || v) < 0 ? 'left' : 'right';
  const out = side === 'left' ? -1 : 1;
  if (from * out < -OPEN / 2) return null; // it was open on the other side: closing it does not open this one
  const fast = Math.abs(v) > SWIPE.flick;
  if (fast && Math.sign(v) !== out) return null; // flicked back: closed, even from deep open or armed
  if (armed) return armed === 'left' ? 'fullLeft' : 'fullRight';
  const coast = project(x, v);
  const reach = Math.max(width * SWIPE.travel, OPEN);
  if (flings && fast && x * out >= reach && (x - from) * out >= reach && coast * out > width * SWIPE.coast) return side === 'left' ? 'fullLeft' : 'fullRight';
  return fast || coast * out > openAt ? side : null;
}

/** The last `VELOCITY_WINDOW` ms of a movement. */
export type Sample = { t: number; x: number };
const VELOCITY_WINDOW = 100;

/** The speed at the newest sample, over the window before it: one frame is too noisy, older ones lag behind. */
export function velocityOf(samples: readonly Sample[]): number {
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= VELOCITY_WINDOW);
  if (!first || last.t - first.t < 5) return 0;
  return ((last.x - first.x) / (last.t - first.t)) * 1000;
}

/** The spring for a student's "settles in" (ms) and "bounce" (0 none). */
export const springOf = (settle: number, bounce: number) => ({ damping: 1 - bounce, response: settle / 1000 });

/**
 * The speed a spring may start with to reach `target` from `x` without passing it. A trackpad's flick is many times
 * faster than a finger's on a screen, and would throw a row past its place and back.
 */
export function calmed(x: number, v: number, target: number, response: number): number {
  const way = target - x;
  return v * way <= 0 ? 0 : Math.sign(v) * Math.min(Math.abs(v), (2 * Math.PI * Math.abs(way)) / response);
}
