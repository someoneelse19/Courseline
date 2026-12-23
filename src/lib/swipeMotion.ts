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
  /** A release faster than this is a flick: the row goes the way it was flicked, wherever it is (WhatsApp's 50). */
  flick: 50,
  /** Flicked back faster than this, even an armed long swipe is called off; and a finger's long swipe can be this fast instead of far. */
  hard: 300,
  /** Slower, a row stays open once this part of its open width is uncovered, wherever it was heading (WhatsApp's 55%). */
  openAt: 0.55,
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
  /** A trackpad's flick on its way open or shut, before it is let go. */
  glide: { damping: 1, response: 0.35 },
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
  if (damping === 1) {
    // Critically damped, which every row's settling is: exactly, at any frame rate.
    const w = (2 * Math.PI) / response;
    const off = s.x - target;
    const b = s.v + w * off;
    const fade = Math.exp(-w * dt);
    s.x = target + (off + b * dt) * fade;
    s.v = (s.v - w * b * dt) * fade;
    return Math.abs(s.x - target) < rest.x && Math.abs(s.v) < rest.v;
  }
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

/** Where a long swipe arms, in px from closed: `longAt` past the open buttons on a trackpad, else half the row's width. */
export const armAt = (width: number, longAt?: number) => OPEN + (longAt ?? Math.max(SWIPE.armPast, width * SWIPE.arm - OPEN));

/** Where a row pulled `x` px shows, past `limit` (where the long swipe arms): slower and slower, on WhatsApp's log curve. */
export const stretch = (x: number, limit: number) => (x <= limit ? x : limit * (1 + Math.log(x / limit) / Math.log(20)));
/** The pull that shows a row `shown` px: grabbing a stretched row goes on from where it is. */
export const unstretch = (shown: number, limit: number) => (shown <= limit ? shown : limit * 20 ** (shown / limit - 1));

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
  const at = armAt(width, longAt);
  return Math.abs(x) >= at - (was === side ? width * (SWIPE.arm - SWIPE.disarm) : 0) ? side : null;
}

/** Where a released row goes: open on a side, closed (null), or a side's first action done at once. */
export type RowEnd = RowSide | 'fullLeft' | 'fullRight' | null;

/**
 * Let go at `x` with velocity `v`: a flick goes its way, else how far it came says (not where it would coast). `from` is
 * where this swipe took the row up, so a light flick of an open row does not count its open width as a long swipe. `flings`: a fast swipe of most of the way does the first action too (a finger's; a
 * trackpad's covers that distance by itself).
 */
export function rowRelease({ x, v, from, width, armed, flings }: { x: number; v: number; from: number; width: number; armed: RowSide | null; flings: boolean }): RowEnd {
  const side: RowSide = (x || v) < 0 ? 'left' : 'right';
  const out = side === 'left' ? -1 : 1;
  if (from * out < -OPEN / 2) return null; // it was open on the other side: closing it does not open this one
  const hard = Math.abs(v) > SWIPE.hard;
  if (hard && Math.sign(v) !== out) return null; // flicked back: closed, even from deep open or armed
  if (armed) return armed === 'left' ? 'fullLeft' : 'fullRight';
  const fast = Math.abs(v) >= SWIPE.flick;
  if (fast && Math.sign(v) !== out) return null;
  const reach = Math.max(width * SWIPE.travel, OPEN);
  if (flings && hard && x * out >= reach && (x - from) * out >= reach && project(x, v) * out > width * SWIPE.coast) return side === 'left' ? 'fullLeft' : 'fullRight';
  return fast || x * out > OPEN * SWIPE.openAt ? side : null;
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

/** How long a let-go row takes, in s, by its speed over the distance left (per s): WhatsApp's, measured. */
const DURATIONS: [below: number, seconds: number][] = [[-487, 0.8], [-75, 0.7], [1.85, 0.6], [17, 0.5], [20.8, 0.4], [22.4, 0.3], [24.5, 0.4], [38.7, 0.5], [115, 0.6], [527, 0.7]];

/**
 * The spring that takes a row let go at `x`, moving `v` px/s, to `target`: critically damped, as stiff as leaves 0.1% of
 * the way when its time is up (WhatsApp's). A fast flick close to its place passes it once and comes back.
 */
export function settleSpring(x: number, v: number, target: number): { damping: number; response: number } {
  const distance = target - x;
  const rel = Math.abs(distance) >= 0.5 ? v / distance : 0;
  const duration = v === 0 ? 0.8 : (DURATIONS.find(([below]) => rel < below)?.[1] ?? 0.8);
  // Solve |1 + u - s| * e^-u = 0.001 for u = omega * duration: from below the target, or after passing it.
  const s = rel * duration;
  let [low, high, sign] = s < 4.85 ? [Math.max(s, 0), 60, 1] : [0, s - 1, -1];
  for (let i = 0; i < 60; i++) {
    const u = (low + high) / 2;
    if (sign * (1 + u - s) * Math.exp(-u) > 0.001) low = u;
    else high = u;
  }
  return { damping: 1, response: (2 * Math.PI * duration) / Math.max(low, 1e-3) };
}

/**
 * The speed a spring may start with to reach `target` from `x` without passing it. A trackpad's flick is many times
 * faster than a finger's on a screen, and would throw a row past its place and back.
 */
export function calmed(x: number, v: number, target: number, response: number): number {
  const way = target - x;
  return v * way <= 0 ? 0 : Math.sign(v) * Math.min(Math.abs(v), (2 * Math.PI * Math.abs(way)) / response);
}
