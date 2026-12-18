import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rubberBand, swipeAxis, useSwipe } from './useSwipe';
import { rowSwipeEnd } from '../pages/MessagesPage/SwipeRow';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('swipe decisions', () => {
  it('tells a sideways swipe from a scroll once the touch has moved enough', () => {
    expect(swipeAxis(4, 3)).toBeNull();
    expect(swipeAxis(-30, 5)).toBe(true);
    expect(swipeAxis(8, 40)).toBe(false);
  });

  it('holds a swipe back past its limit instead of stopping it', () => {
    expect(rubberBand(50, 64)).toBe(50);
    expect(rubberBand(-200, 64)).toBeLessThan(-64);
    expect(rubberBand(-200, 64)).toBeGreaterThan(-200);
  });

  it('settles a conversation row: open on either side, closed, or a long swipe right that acts at once', () => {
    expect(rowSwipeEnd(20)).toBeNull();
    expect(rowSwipeEnd(-20)).toBeNull();
    expect(rowSwipeEnd(100)).toBe('right');
    expect(rowSwipeEnd(-100)).toBe('left');
    expect(rowSwipeEnd(-400)).toBe('left'); // never deletes without a tap
    expect(rowSwipeEnd(260)).toBe('full');
  });
});

describe('useSwipe', () => {
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const moves: number[] = [];
  const ends: number[] = [];
  function Box() {
    const ref = useRef<HTMLDivElement>(null);
    useSwipe(ref, { onMove: (dx) => moves.push(dx), onEnd: (dx) => ends.push(dx) });
    return <div ref={ref} id="box" />;
  }
  beforeEach(() => {
    vi.useFakeTimers();
    moves.length = 0;
    ends.length = 0;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('follows a two-finger trackpad swipe and ends it once the trackpad is quiet', async () => {
    await act(async () => root.render(<Box />));
    const box = host.querySelector('#box')!;
    const wheel = (deltaX: number, deltaY = 0) => {
      const e = new WheelEvent('wheel', { deltaX, deltaY, bubbles: true, cancelable: true });
      box.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(wheel(1, 30)).toBe(false); // a scroll is left to the page
    act(() => vi.advanceTimersByTime(200));
    expect(wheel(20)).toBe(true); // fingers moving left
    wheel(25);
    expect(moves).toEqual([-20, -45]);
    expect(ends).toEqual([]);
    act(() => vi.advanceTimersByTime(200));
    expect(ends).toEqual([-45]);
  });

  it("holds a gesture's undecided first event, so Chrome cannot take the rest of it for back / forward", async () => {
    await act(async () => root.render(<Box />));
    const box = host.querySelector('#box')!;
    const wheel = (deltaX: number, deltaY = 0, cancelable = true) => {
      const e = new WheelEvent('wheel', { deltaX, deltaY, bubbles: true, cancelable });
      box.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(wheel(0, 0)).toBe(true); // which way is not known yet: not let through
    expect(moves).toEqual([]);
    expect(wheel(15, 2)).toBe(true);
    expect(moves).toEqual([-15]);
    act(() => vi.advanceTimersByTime(200));
    expect(ends).toEqual([-15]);

    // A gesture that began as a scroll stays one, even when it turns sideways.
    expect(wheel(1, 20)).toBe(false);
    expect(wheel(30, 0)).toBe(false);
    act(() => vi.advanceTimersByTime(200));
    // An event Chrome no longer lets the page cancel is not the start of a swipe: Chrome acts on it already.
    wheel(30, 0, false);
    wheel(30, 0);
    act(() => vi.advanceTimersByTime(200));
    expect(moves).toEqual([-15]);
    expect(ends).toEqual([-15]);
  });

  it("takes the trackpad's first small sideways event, and keeps the browser's back/forward swipe off while shown", async () => {
    await act(async () => root.render(<Box />));
    expect(document.documentElement.style.overscrollBehaviorX).toBe('none');
    const e = new WheelEvent('wheel', { deltaX: 0.5, deltaY: 0, bubbles: true, cancelable: true });
    host.querySelector('#box')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    act(() => root.unmount());
    expect(document.documentElement.style.overscrollBehaviorX).toBe('');
    root = createRoot(host); // for afterEach
  });
});
