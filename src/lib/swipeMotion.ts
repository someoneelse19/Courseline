// How a swiped list row moves (hooks/useRowSwipe.ts): the spring it settles with, the resistance past a
// limit, and where a release sends it. After Apple's "Designing Fluid Interfaces" (WWDC 2018, session 803). Offsets are
// in px, negative to the left; velocities in px/s. docs/subsystems/messages.md, "How a row moves", has the reasoning.

/** Starting points, to tune on a real phone (never with a mouse). A trackpad's own are in swipeSettings.ts. */
export const SWIPE = {
  /** One action button's width; two sit on each side. */
  button: 74,
  /** Friction per ms when projecting where a released row would coast to; nearer 1 coasts further. */
  deceleration: 0.998,
  /** A release faster than this is a flick: the row goes the way it was flicked, wherever it is. */
  flick: 300,
  /** Past these parts of the row's width the long swipe left is armed, and back before them it is not; the gap stops flicker. */
  arm: 0.5,
  disarm: 0.45,
  /** A flick counts as a long swipe left only when this much of the width was swiped and it would coast past `coast` of it. */
  travel: 0.4,
  coast: 0.6,
  /** How far past its open buttons a swipe right marks read / unread, and where it stops doing so. */
  armRight: 40,
  disarmRight: 30,
  /** The slope just past a limit: lower holds back more. */
  resistance: 0.55,
  /** On a trackpad: how far a row gives past its limit, and the speed (px/s) under which a long swipe counts: a flick only opens. */
  give: 6,
  calm: 2000,
  settle: { damping: 1, response: 0.35 },
  expand: { damping: 0.8, response: 0.25 },
  /** Both springs under prefers-reduced-motion. */
  reduced: { damping: 1, response: 0.2 },
} as const;

/** Both buttons of a side: where an open row rests. */
export const OPEN = SWIPE.button * 2;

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

/** Which way a row was swiped: 'left' shows what is behind its right edge. */
export type RowSide = 'left' | 'right';

/**
 * Which side's first action letting go now would do, for a row at `x`; `was` is the answer a moment ago. Narrow rows
 * (the desktop list) arm the left a clear pull past their open buttons, since half their width would be just past them.
 * `canFull`: a long swipe left is possible (on a trackpad only if the student turned it on: its momentum could do it).
 * `longAt`: the distance past the open buttons the student chose for a trackpad, on both sides.
 */
export function armedSide(x: number, width: number, was: RowSide | null, canFull: boolean, longAt?: number): RowSide | null {
  const gap = SWIPE.armRight - SWIPE.disarmRight;
  const left = longAt === undefined ? Math.max(width * SWIPE.arm, OPEN + SWIPE.armRight) : OPEN + longAt;
  if (canFull && -x >= left - (was !== 'left' ? 0 : longAt === undefined ? width * (SWIPE.arm - SWIPE.disarm) : gap)) return 'left';
  if (x >= OPEN + (longAt ?? SWIPE.armRight) - (was === 'right' ? gap : 0)) return 'right';
  return null;
}

/** Where a released row goes: open on a side, closed (null), or a side's first action done at once. */
export type RowEnd = RowSide | 'fullLeft' | 'fullRight' | null;

/**
 * Let go at `x` with velocity `v`: momentum says where the row was meant to go. `from` is where this swipe
 * took the row up, so a light flick of an open row does not count its open width as a long swipe. `openAt`: how far it
 * has to have come to stay open.
 */
export function rowRelease({ x, v, from, width, armed, canFull, openAt = OPEN / 2 }: { x: number; v: number; from: number; width: number; armed: RowSide | null; canFull: boolean; openAt?: number }): RowEnd {
  const side: RowSide = (x || v) < 0 ? 'left' : 'right';
  const out = side === 'left' ? -1 : 1;
  if (from * out < -OPEN / 2) return null; // it was open on the other side: closing it does not open this one
  const fast = Math.abs(v) > SWIPE.flick;
  if (fast && Math.sign(v) !== out) return null; // flicked back: closed, even from deep open or armed
  if (armed) return armed === 'left' ? 'fullLeft' : 'fullRight';
  const coast = project(x, v);
  const reach = Math.max(width * SWIPE.travel, OPEN);
  if (canFull && fast && side === 'left' && -x >= reach && from - x >= reach && -coast > width * SWIPE.coast) return 'fullLeft';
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
