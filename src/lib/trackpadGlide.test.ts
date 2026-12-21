import { describe, expect, it } from 'vitest';
import { TrackpadGlide, type Push } from './trackpadGlide';

/** Events as [ms since the one before, px], played one after the other; what each was. */
function play(events: [number, number][], glide = new TrackpadGlide()) {
  let t = 0;
  return { glide, said: events.map(([dt, d]) => glide.push((t += dt), d)) };
}
/** A flick as a Mac sends it: uneven, every 8 ms, then a gap and a glide that fades once per frame. */
const fingers: [number, number][] = [[8, 3], [8, 8], [8, 7], [8, 14], [8, 12], [8, 24], [8, 29], [8, 25], [8, 33]];
const glideFrom = (d: number, n = 20): [number, number][] => Array.from({ length: n }, (_, i) => [i ? 16.7 : 25, Math.round(d * 0.95 ** i)]);
const count = (said: Push[], what: Push) => said.filter((x) => x === what).length;

describe('when the fingers leave the trackpad', () => {
  it('is known within three events of the glide, with where and how fast they left', () => {
    const { glide, said } = play([...fingers, ...glideFrom(60)]);
    expect(said.indexOf('lift')).toBe(fingers.length + 2);
    expect(said.slice(fingers.length + 3).every((x) => x === 'glide')).toBe(true);
    expect(glide.lifted.dx).toBe(155); // none of the glide in it
    expect(glide.lifted.velocity).toBeGreaterThan(3000);
  });

  it('is known by the fading alone where events come once per frame, to the left too', () => {
    const { glide, said } = play([[16, -20], [17, -45], [17, -38], [16, -64], ...glideFrom(-60).map(([, d]): [number, number] => [16.7, d])]);
    expect(count(said, 'lift')).toBe(1);
    expect(said.indexOf('lift')).toBeLessThan(11);
    expect(glide.lifted.velocity).toBeLessThan(-3000);
  });

  it('is not seen in a slow uneven drag, or in fingers that stop short', () => {
    const drag = Array.from({ length: 80 }, (_, i): [number, number] => [8, [9, 13, 8, 12, 11, 7, 15, 10][i % 8]]);
    expect(count(play(drag).said, 'fingers')).toBe(80);
    expect(count(play([[16, 30], [17, 34], [17, 31], [16, 18], [17, 7], [17, 2], [16, 1]]).said, 'fingers')).toBe(7);
  });

  it('takes a second swipe over the glide of the first, and one the other way', () => {
    const first: [number, number][] = [...fingers, ...glideFrom(40, 8)];
    expect(play([...first, [39, 2], [8, 9], [8, 12]]).said.slice(-3)).toEqual(['again', 'fingers', 'fingers']);
    expect(play([...first, [16, -4]]).said.at(-1)).toBe('again');
  });
});
