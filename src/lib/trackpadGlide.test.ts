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

  it('is known as soon on a 120 Hz screen, where the glide comes as often as the fingers, and at any size of swipe', () => {
    for (const size of [1, 0.4]) {
      const swipe = fingers.map(([dt, d]): [number, number] => [dt, Math.round(d * size)]);
      const glide120 = Array.from({ length: 40 }, (_, i): [number, number] => [i ? 8 + (i % 3 ? 0 : 1) : 17, Math.round(30 * size * 0.975 ** i)]);
      const { glide, said } = play([...swipe, ...glide120]);
      expect(said.indexOf('lift')).toBe(fingers.length + 2);
      expect(said.slice(fingers.length + 3).every((x) => x === 'glide')).toBe(true);
      expect(glide.lifted.dx).toBe(swipe.reduce((sum, [, d]) => sum + d, 0));
    }
  });

  // From a MacBook Air with a 120 Hz screen: the glide follows with no gap, and only its evenness tells.
  const at8 = (px: string): [number, number][] => px.split(' ').map((d) => [8, Number(d)]);
  it.each([
    ['1 7 6 11 6 13 5 13 7 6 8 9', '10 10 10 10 9 10 10 10 9 9 9 8 8 8 7 7 6 6 6 6 6 6 5 5 5 5 5 4 4 4 4', 92],
    ['1 6 5 4 6 5 4 3 3 2', '4 4 4 4 4 4 4 4 4 3 4 4 4 3 3 3 3 3 3 3 3 3 3 3 3 3 3 2 2 2 2 2', 39],
    ['1 9 8 8 22 13 8 21 8 24 5 24 26 20 25 14 31 12 59 46 42 51 39 60 33 65', '61 66 66 68 65 66 66 64 62 62 60 56 53 49 48 44 44 43 40 39 37 37 35', 674],
  ])('is known where a real swipe had no gap: %s', (px, even, left) => {
    const { glide, said } = play([...at8(px), ...at8(even)]);
    const lift = said.indexOf('lift');
    expect(lift).toBeLessThan(at8(px).length + 9);
    expect(said.slice(lift + 1).every((x) => x === 'glide')).toBe(true);
    expect(Math.abs(glide.lifted.dx - left)).toBeLessThan(75);
  });

  it('gives the row back to fingers that were only even for a moment', () => {
    const { said } = play(at8('6 9 14 13 13 13 13 13 21 9 19 26 12 20'));
    expect(said).toContain('lift');
    expect(said.indexOf('again') - said.indexOf('lift')).toBeLessThan(8);
  });

  it('is suspected from its first event, which events that were only held up are not for long', () => {
    expect(play([...fingers, [17, 30]]).glide.unsure).toBe(true);
    expect(play([...fingers, [17, 60], [8, 18]]).glide.unsure).toBe(false); // two in one
    expect(play(fingers).glide.unsure).toBe(false);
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
