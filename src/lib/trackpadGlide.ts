// When the fingers leave the trackpad. The browser does not say: a page gets the glide macOS adds after a swipe (its
// momentum, about a second of it) as more of the same wheel events. Apple's own lists stop following there, so
// hooks/useSwipe.ts has to know. The glide gives itself away: it is even, each event as far as the one before
// or a little less, where fingers are jagged and stop short. It comes once per screen frame: 16.7 ms on most screens,
// after a gap that shows, and 8.3 ms on a 120 Hz one, as often as the fingers and with no gap (seen on a MacBook Air with
// such a screen, Dec 21, 2026).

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
  /** How far it goes per event now. */
  private pace = 0;
  /** Where the fingers left, and how fast (px/s), once `push` said `lift`. */
  lifted = { dx: 0, velocity: 0 };

  /** The last movement may be the glide's first: the next two tell. Nothing should follow it until then. */
  get unsure(): boolean {
    if (this.gliding) return false;
    const even = this.even();
    return (even.steps > 0 && even.steps >= even.needed - 2) || (this.mayStart(this.samples.length - 1) || this.mayStart(this.samples.length - 2));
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
      const back = delta * Math.sign(this.lifted.velocity) < 0;
      // Fingers put down stop the glide: a gap and a slow start. A push on top of it goes further than the glide would,
      // twice within a few events, since fingers are uneven.
      // Only events that come on time say anything: after the page was busy, the browser hands over many in one.
      const onTime = Math.abs(dt - this.every) <= this.every / 2;
      const stopped = dt > 30 && last.d >= 3 && d < last.d * 0.6 && d < this.pace;
      const frames = Math.max(1, Math.round(dt / this.every));
      const pushed = onTime && d > this.pace * 1.3 + 2;
      this.rising = pushed ? this.rising + 4 : Math.max(0, this.rising - 1);
      if (!pushed && frames === 1) this.pace = Math.min(this.pace, d); // a glide never picks up: uneven fingers show against their slowest
      this.samples = [last, next];
      if (!back && !stopped && this.rising < 6) return 'glide';
      this.samples = [{ ...next, sum: delta }];
      this.gliding = false;
      this.rising = 0;
      return 'again';
    }
    this.samples.push(next);
    if (this.samples.length > 24) this.samples.shift();
    const at = this.afterGap() ?? this.evenly();
    if (at === null) return 'fingers';
    const from = this.samples[at];
    const before = this.samples[at - 1] ?? from;
    this.lifted = { dx: before.sum, velocity: Math.sign(delta) * Math.max(before.speed, this.samples[Math.min(at + 1, this.samples.length - 1)].speed) * 1000 };
    const usual = this.samples.slice(-2).map((x) => x.dt);
    this.every = (usual[0] + usual[1]) / 2 < 12 ? FRAME / 2 : FRAME;
    this.pace = d;
    this.rising = 0;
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

  /** The same by its evenness alone. */
  private evenly(): number | null {
    const { steps, needed } = this.even();
    return steps > 0 && steps >= needed ? this.samples.length - 1 - steps : null;
  }

  /**
   * How many events up to the last went as far as the one before, give or take what whole pixels hide, or a little less;
   * and how many it takes to tell. Slow fingers are nearly as even as a slow glide, so those take longer.
   */
  private even(): { steps: number; needed: number } {
    const s = this.samples;
    const last = s[s.length - 1];
    if (!last || last.dt >= 12) return this.fading();
    const pace = (x: Sample) => x.d / Math.max(1, Math.round(x.dt / (FRAME / 2)));
    const now = pace(last);
    const needed = now >= 12 ? 4 : now >= 6 ? 5 : 7;
    let steps = 0;
    if (now < 2.5) return { steps, needed };
    for (let i = s.length - 1; i > 1 && steps < needed; i--) {
      const [a, b] = [pace(s[i - 1]), pace(s[i])];
      if (Math.abs(a - b) > Math.max(1, a * 0.1) || now > a * 1.1) break;
      steps++;
    }
    return { steps, needed };
  }

  /** On a 60 Hz screen, should the gap not show: events are fewer, and as even as two of the fingers' in one. So it has to fade. */
  private fading(): { steps: number; needed: number } {
    const run = this.samples.slice(-1 - STEPS);
    const no = { steps: 0, needed: STEPS };
    if (run.length <= STEPS || this.samples.length < STEPS + 2) return no;
    if (run.slice(1).some((x) => Math.abs(x.dt - FRAME) > 3.5) || run[0].d < SLOW * FRAME) return no;
    const left = run[STEPS].d / run[0].d;
    if (left > FADED || left < FASTEST ** STEPS) return no;
    // Evenly: it never picks up, and no one step takes most of it.
    return run.slice(1).every((x, k) => x.d <= run[k].d * 1.02 && x.d >= run[k].d * FASTEST - 1) ? { steps: STEPS, needed: STEPS } : no;
  }
}
