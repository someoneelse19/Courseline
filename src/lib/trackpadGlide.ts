// When the fingers leave the trackpad. The browser does not say: a page gets the glide macOS adds after a swipe (its
// momentum, about a second of it) as more of the same wheel events. Apple's own lists stop following there, so
// hooks/useSwipe.ts has to know. The glide gives itself away: it comes once per screen frame after a short gap, where
// fingers report more often, and it dies away evenly, where fingers are uneven and stop short.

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

/** One frame of a 60 Hz screen, which is how often the glide comes, give or take. */
const isFrame = (dt: number) => dt > 13.5 && dt < 20;
/** The glide has to have died away this long to be told from fingers slowing down, in ms... */
const WINDOW = 62;
/** ...by at least this much, and no faster than this per frame. */
const FADED = 0.97;
const FASTEST = 0.84;
/** Slower than this, in px/ms, whole pixels are too coarse to tell. */
const SLOW = 0.4;

export class TrackpadGlide {
  private samples: Sample[] = [];
  private gliding = false;
  private rising = 0;
  /** Where the fingers left, and how fast (px/s), once `push` said `lift`. */
  lifted = { dx: 0, velocity: 0 };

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
    this.lifted = { dx: before.sum, velocity: Math.sign(delta) * Math.max(before.speed, this.samples[at + 1].speed) * 1000 };
    this.gliding = true;
    return 'lift';
  }

  /** The first event of the glide, told by its timing: events that came faster than frames, a gap, then one per frame. */
  private afterGap(): number | null {
    const s = this.samples;
    const at = s.length - 3;
    if (at < 4) return null;
    const usual = s.slice(at - 4, at).map((x) => x.dt).sort((a, b) => a - b)[2];
    const [gap, one, two] = s.slice(at);
    if (usual > 13 || gap.dt < usual * 1.6 || !isFrame(one.dt) || !isFrame(two.dt) || gap.d < 2) return null;
    return one.d <= gap.d * 1.05 && two.d <= one.d * 1.05 && two.d >= gap.d * FASTEST ** 2 ? at : null;
  }

  /** The same by its speed alone, where the browser hands over all events once per frame. */
  private fading(): number | null {
    const s = this.samples;
    const end = s.length - 1;
    let at = end;
    while (at > 0 && s[end].t - s[at].t < WINDOW && s[at].speed <= s[at - 1].speed * 1.02) at--;
    if (at === 0 && s[end].t - s[at].t < WINDOW) return null;
    const took = s[end].t - s[at].t;
    if (took < WINDOW || end - at < 4 || s[at].speed < SLOW) return null;
    const left = s[end].speed / s[at].speed;
    if (left > FADED || left < FASTEST ** (took / 16.7)) return null;
    // Evenly: no one step takes most of it.
    for (let i = at + 1; i <= end; i++) if (s[i].speed < s[i - 1].speed * FASTEST ** Math.max(1, s[i].dt / 16.7) - 0.5 / s[i].dt) return null;
    return at;
  }
}
