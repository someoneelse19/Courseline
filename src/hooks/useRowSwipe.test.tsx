// @vitest-environment jsdom
import { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SwipeButton } from '../components/SwipeButton';
import { OPEN, type RowSide } from '../lib/swipeMotion';
import { useRowSwipe } from './useRowSwipe';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const did: string[] = [];
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
function Row() {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<RowSide | null>(null);
  const onOpen = (side: RowSide | null) => (did.push(side ?? 'closed'), setOpen(side));
  useRowSwipe({ box, content, left, right }, { open, onOpen, onFull: (side) => did.push(`full ${side}`), onGrab: () => {}, leaves: false, enabled: true });
  const button = (side: RowSide, label: string) => <SwipeButton side={side} open={open} icon={null} tone="" onClick={() => {}}>{label}</SwipeButton>;
  return (
    <div ref={box}>
      <div ref={right}>{button('right', 'Star')}{button('right', 'Read')}</div>
      <div ref={left}>{button('left', 'Delete')}{button('left', 'Archive')}</div>
      <div ref={content} id="row">A conversation</div>
    </div>
  );
}
// The clock is the test's: the swipe's quiet (40 ms), its springs and its frames go exactly as far as the events say,
// however slow the machine (a real 20 ms wait once took over 40 on CI, and the swipe ended halfway).
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  did.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Row />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const row = () => host.querySelector<HTMLElement>('#row')!;
const at = () => Number(/translate3d\((-?[\d.]+)/.exec(row().style.transform)?.[1] ?? 0);
const wait = async (ms: number) => act(() => void vi.advanceTimersByTime(ms));
let clock = 0;
/** Two fingers' events, [ms since the one before, px]: to the right as positive, like the row. */
async function swipe(events: [number, number][]) {
  clock += 1000;
  let seen = [at(), at()];
  for (const [dt, px] of events) {
    await wait(dt); // the time since the event before passes, frames and all
    const e = new WheelEvent('wheel', { deltaX: -px, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: (clock += dt) });
    act(() => void row().dispatchEvent(e));
    seen = [Math.min(seen[0], at()), Math.max(seen[1], at())];
  }
  await wait(200);
  return seen;
}
/** A hard flick as a Mac sends it: about 460 px by the fingers, then the glide it adds. */
const flick = (way: 1 | -1): [number, number][] => [
  ...[3, 8, 7, 14, 12, 24, 29, 25, 33].map((px): [number, number] => [8, way * 3 * px]),
  ...Array.from({ length: 25 }, (_, i): [number, number] => [i ? 16.7 : 25, way * Math.round(180 * 0.95 ** i)]),
];
/** Fingers in control, `px` far at about 1000 px/s. */
const pull = (px: number): [number, number][] => Array.from({ length: Math.abs(px) / 10 }, (_, i) => [10, Math.sign(px) * (i % 2 ? 12 : 8)]);

it('opens on a hard flick, no further than its buttons and with nothing done', async () => {
  const [least, most] = await swipe(flick(-1));
  expect(did).toEqual(['left']);
  expect(least).toBeGreaterThanOrEqual(-OPEN);
  expect(most).toBeLessThanOrEqual(0);
});

it('only closes on a hard flick back, never past closed, and does nothing', async () => {
  for (const way of [-1, 1] as const) {
    await swipe(flick(way));
    did.length = 0;
    const [least, most] = await swipe(flick(way === 1 ? -1 : 1));
    expect(did).toEqual(['closed']);
    expect(way === 1 ? least : -most).toBeGreaterThanOrEqual(0);
  }
});

it('does the first action where fingers in control take it past the buttons on the right, and only opens on the left', async () => {
  await swipe(pull(240));
  expect(did).toEqual(['full right', 'closed']);
  await wait(600);
  await swipe(pull(-240));
  expect(did.slice(2)).toEqual(['left']);
});

it('stays open on a shorter pull, its buttons shown', async () => {
  await swipe(pull(-100));
  expect(did).toEqual(['left']);
  await wait(900);
  expect(at()).toBe(-OPEN);
  expect(host.querySelector<HTMLElement>('#row')!.previousElementSibling!.getAttribute('style')).toContain('visible');
});

it('follows a fast swipe on from an open row, as far as the fingers take it', async () => {
  await swipe(pull(100));
  expect(did).toEqual(['right']);
  const fast = [22, 38, 30, 17, 43, 24, 34, 41, 19, 33, 28, 36].map((px): [number, number] => [8, px]); // about 3800 px/s, uneven, as the owner's
  const [, most] = await swipe(fast);
  expect(most).toBeGreaterThan(220);
  expect(did).toEqual(['right', 'full right', 'closed']);
});
