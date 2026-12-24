// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWeekSwipe, weekTurn } from './useWeekSwipe';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const turned: number[] = [];
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
function Week() {
  const box = useRef<HTMLDivElement>(null);
  const slide = useRef<HTMLDivElement>(null);
  useWeekSwipe(box, slide, (n) => turned.push(n), true);
  return (
    <div ref={box} id="box">
      <div ref={slide} id="slide" />
    </div>
  );
}
// The test's own clock: the swipe's quiet and frames go exactly as far as the events say.
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  turned.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Week />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

let clock = 0;
/** Two fingers' events, [ms since the one before, px], to the right as positive; then the trackpad goes quiet. */
async function swipe(events: [number, number][]) {
  clock += 1000;
  for (const [dt, px] of events) {
    act(() => void vi.advanceTimersByTime(dt));
    const e = new WheelEvent('wheel', { deltaX: -px, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: (clock += dt) });
    act(() => void host.querySelector('#box')!.dispatchEvent(e));
  }
  act(() => void vi.advanceTimersByTime(500));
}
/** The same, without the quiet after it. */
async function swipeNow(events: [number, number][]) {
  clock += 1000;
  for (const [dt, px] of events) {
    act(() => void vi.advanceTimersByTime(dt));
    const e = new WheelEvent('wheel', { deltaX: -px, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: (clock += dt) });
    act(() => void host.querySelector('#box')!.dispatchEvent(e));
  }
  act(() => void vi.advanceTimersByTime(45)); // just past the quiet that ends it
}
/** A flick as a Mac sends it, then the glide it adds, which must not turn a second week. */
const flick = (way: 1 | -1): [number, number][] => [
  ...[3, 8, 7, 14, 12, 24, 29, 25, 33].map((px): [number, number] => [8, way * px]),
  ...Array.from({ length: 40 }, (_, i): [number, number] => [i ? 16.7 : 25, way * Math.round(60 * 0.95 ** i)]),
];
/** Fingers in control, uneven, `px` far at about 1000 px/s. */
const pull = (px: number): [number, number][] => Array.from({ length: Math.abs(px) / 10 }, (_, i) => [10, Math.sign(px) * (i % 2 ? 12 : 8)]);

it('turns one week per swipe: left the next, right the one before, the glide after it doing nothing', async () => {
  await swipe(flick(-1));
  expect(turned).toEqual([1]);
  await swipe(flick(1));
  expect(turned).toEqual([1, -1]);
  await swipe(pull(-100));
  expect(turned).toEqual([1, -1, 1]);
});

it('turns one week for a swipe cut in two, and two for two flicks', async () => {
  const halves = (gap: number) => async () => {
    await swipeNow(pull(-100));
    act(() => void vi.advanceTimersByTime(gap));
    await swipeNow(pull(-100));
  };
  await halves(100)();
  expect(turned).toEqual([1]);
  act(() => void vi.advanceTimersByTime(1000));
  await halves(400)();
  expect(turned).toEqual([1, 1, 1]);
});

it('stays on the week for a short slow swipe, and comes back to its place', async () => {
  await swipe(pull(-30));
  expect(turned).toEqual([]);
  expect(host.querySelector<HTMLElement>('#slide')!.style.transform).toBe('');
});

it('turns from the distance, or from a shorter flick the same way', () => {
  expect(weekTurn(-70, 0)).toBe(1);
  expect(weekTurn(70, 0)).toBe(-1);
  expect(weekTurn(-30, -800)).toBe(1); // a flick
  expect(weekTurn(-30, 800)).toBe(0); // flicked back
  expect(weekTurn(-10, -3000)).toBe(0);
});
