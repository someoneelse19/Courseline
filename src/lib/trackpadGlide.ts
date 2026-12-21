// When the fingers leave the trackpad. The browser does not say: a page gets the glide macOS adds after a swipe (its
// momentum, about a second of it) as more of the same wheel events. Apple's own lists stop following there, so
// hooks/useSwipe.ts has to know. The glide gives itself away: after a short gap it goes as far per screen frame as if
// there had been none, and it dies away evenly, where fingers are uneven and stop short. A frame is 16.7 ms on most
// screens and 8.3 ms on a 120 Hz one, which is as often as fingers report: how often it comes says nothing by itself.

interface Sample {
  t: number;
  /** Since the event before, in ms. */
  dt: number;
  /** How far this event went, and its speed in px/ms, without direction. */
  d: number;
  speed: number;
  /** How far the swipe had gone with it. */
  sum: number;
}

/** What an event is: the fingers moving; the glide (`lift`: just found out); or the fingers again, on the pad anew. */
export type Push = 'fingers' | 'lift' | 'glide' | 'again';

/** One frame of a 60 Hz screen, in ms: fades are per this. */
const FRAME = 16.7;
/** The glide has to have died away over this many frames to be told from fingers slowing down... */
const STEPS = 4;
/** ...by at least this much, and no faster than this per frame. */
const FADED = 0.97;
const FASTEST = 0.84;
/** Slower than this, in px/ms, whole pixels are too coarse to tell. */
const SLOW = 0.4;

export class TrackpadGlide {
  private samples: Sample[] = [];
  private gliding = false;
  private rising = 0;
  /** How often the glide comes, in ms. */
  private every = FRAME;
  /** Where the fingers left, and how fast (px/s), once `push` said `lift`. */
  lifted = { dx: 0, velocity: 0 };

  /** The last movement may be the glide's first: the next two tell. Nothing should follow it until then. */
  get unsure(): boolean {
    return !this.gliding && (this.mayStart(this.samples.length - 1) || this.mayStart(this.samples.length - 2));
  }

  /** How fast the fingers go, in px/s: over the last events, since single ones are uneven. */
  get speed(): number {
    const s = this.samples.slice(-5);
    return (s.reduce((a, x) => a + x.d, 0) / s.reduce((a, x) => a + x.dt, 0)) * 1000 || 0;
  }

  /** An event at time `t` (ms) that went `delta` px. */
  push(t: number, delta: number): Push {
    const last = this.samples.at(-1);
    const dt = last ? Math.max(1, t - last.t) : 16;
    const d = Math.abs(delta);
    const sum = (last?.sum ?? 0) + delta;
    const next: Sample = { t, dt, d, speed: d / dt, sum };
    if (this.gliding && last) {
      // Whole milliseconds are coarse next to 8.3: a frame is a frame.
      if (Math.abs(dt - this.every) < this.every / 4) next.speed = d / this.every;
      const back = delta * Math.sign(this.lifted.velocity) < 0;
      // Fingers put down stop the glide: a gap and a slow start. A push on top of it is faster, twice in a row.
      const stopped = dt > 30 && last.speed > 0.2 && next.speed < last.speed * 0.6;
      this.rising = next.speed > last.speed * 1.25 + 0.15 ? 2 : this.rising && next.speed >= last.speed ? this.rising + 1 : 0;
      this.samples = [last, next];
      if (!back && !stopped && this.rising < 3) return 'glide';
      this.samples = [{ ...next, sum: delta }];
      this.gliding = false;
      this.rising = 0;
      return 'again';
    }
    this.samples.push(next);
    if (this.samples.length > 24) this.samples.shift();
    const at = this.afterGap() ?? this.fading();
    if (at === null) return 'fingers';
    const from = this.samples[at];
    const before = this.samples[at - 1] ?? from;
    this.lifted = { dx: before.sum, velocity: Math.sign(delta) * Math.max(before.speed, this.samples[Math.min(at + 1, this.samples.length - 1)].speed) * 1000 };
    const usual = this.samples.slice(-2).map((x) => x.dt);
    this.every = (usual[0] + usual[1]) / 2 < 12 ? FRAME / 2 : FRAME;
    this.samples = this.samples.slice(-1);
    this.gliding = true;
    return 'lift';
  }

  /** Whether event `at` may be the glide's first: late after fingers that moved, and what came since went as far, or a little less. */
  private mayStart(at: number): boolean {
    const s = this.samples;
    if (at < 2) return false;
    const [before, gap] = [s[at - 1], s[at]];
    const every = s[at + 1]?.dt ?? Math.min(before.dt, FRAME);
    if (gap.dt > 60 || gap.dt < before.dt * 1.4 || gap.dt < every * 1.4 || before.speed < SLOW || gap.d < SLOW * every) return false;
    // Events held up on the way come late too, but then as one that went twice as far.
    const least = FASTEST ** (every / FRAME);
    return s.slice(at + 1).every((x, i) => x.dt > 6 && x.dt < 20 && Math.abs(x.dt - every) < 3.5 && x.d <= s[at + i].d * 1.05 + 1 && x.d >= s[at + i].d * least - 1);
  }

  /** The first event of the glide, told by its timing: no further than the two after it, which fade evenly. */
  private afterGap(): number | null {
    const at = this.samples.length - 3;
    return this.mayStart(at) ? at : null;
  }

  /**
   * The same by its fading alone, where the gap did not show. On a 120 Hz screen the glide comes as often as the fingers
   * do, and fingers that slow down gently look much like it: only a fast one is told there, over twice the events.
   */
  private fading(): number | null {
    const s = this.samples;
    const fine = (s[s.length - 1]?.dt ?? 0) < 12;
    const at = s.length - 1 - (fine ? 2 * STEPS : STEPS);
    if (at < 1) return null;
    const every = fine ? FRAME / 2 : FRAME;
    const run = s.slice(at);
    if (run.slice(1).some((x) => Math.abs(x.dt - every) > 3.5) || run[0].d < (fine ? 10 : SLOW * FRAME)) return null;
    const left = run[run.length - 1].d / run[0].d;
    if (left > (fine ? 0.9 : FADED) || left < FASTEST ** STEPS) return null;
    // Evenly: it never picks up, and no one step takes most of it.
    const least = FASTEST ** (every / FRAME);
    return run.slice(1).every((x, k) => x.d <= run[k].d * 1.02 + (fine ? 0.5 : 0) && x.d >= run[k].d * least - 1) ? at : null;
  }
}
