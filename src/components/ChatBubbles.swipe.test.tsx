// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { threadDays } from '../lib/messages';
import { setSwipeSettings } from '../lib/swipeSettings';
import { ChatBubbles } from './ChatBubbles';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const days = threadDays(
  [
    { id: 1, author_id: 7, created_at: '2026-10-04T10:00:00Z' },
    { id: 2, author_id: 42, created_at: '2026-10-04T10:05:00Z' },
  ],
  42,
);
const replied: (number | string)[] = [];
let draws = 0;
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
function Thread() {
  const area = useRef<HTMLDivElement>(null);
  return (
    <div ref={area}>
      <ChatBubbles days={days} nameOf={() => null} onReply={(m) => replied.push(m.id)} swipeArea={area}>
        {(m) => (draws++, (<p id={`m${m.id}`}>Text {m.id}</p>))}
      </ChatBubbles>
    </div>
  );
}
const frame = () => act(() => new Promise((r) => setTimeout(r, 40)));
beforeEach(async () => {
  replied.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Thread />));
  draws = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  setSwipeSettings(null);
});

let clock = 0;
const finger = (type: string, id: number, clientX: number) => {
  const e = new MouseEvent(type, { clientX, clientY: 10, bubbles: true, cancelable: true });
  Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, timeStamp: { value: (clock += 200) } });
  host.querySelector(`#m${id}`)!.dispatchEvent(e);
};
const drag = (id: number, from: number, to: number, end = 'pointerup') => {
  finger('pointerdown', id, from);
  finger('pointermove', id, (from + to) / 2);
  finger('pointermove', id, to);
  finger(end, id, to);
};
const slide = (id: number) => host.querySelector<HTMLElement>(`[data-message="${id}"] [data-slide]`)!.style.transform;

it("answers the message swiped right far enough, the student's own too", () => {
  drag(1, 100, 180);
  drag(2, 100, 180);
  drag(1, 100, 140); // not far enough
  drag(1, 100, 180, 'pointercancel'); // taken by the system
  expect(replied).toEqual([1, 2]);
});

it("moves the student's own bubbles aside for the times, without drawing the thread again", async () => {
  finger('pointerdown', 1, 200);
  finger('pointermove', 1, 150);
  finger('pointermove', 1, 100);
  await frame();
  expect(slide(1)).toBe('');
  expect(slide(2)).toMatch(/^translate3d\(-\d/);
  expect(host.querySelector<HTMLElement>('[data-message="1"] [data-time]')!.style.opacity).toBe('1');
  expect(draws).toBe(0);
});

it('takes the distance set for the trackpad', () => {
  vi.useFakeTimers();
  try {
    const wheel = (deltaX: number) => {
      host.querySelector('#m1')!.dispatchEvent(new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true }));
      vi.advanceTimersByTime(500);
    };
    setSwipeSettings({ replyAt: 100 });
    wheel(-80);
    expect(replied).toEqual([]);
    setSwipeSettings({ speed: 2 });
    wheel(-80);
    expect(replied).toEqual([1]);
  } finally {
    vi.useRealTimers();
  }
});
