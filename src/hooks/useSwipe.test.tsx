import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rubberBand, swipeAxis, useSwipe } from './useSwipe';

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
});

describe('useSwipe', () => {
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const moves: number[] = [];
  const ends: number[] = [];
  const log: string[] = [];
  function Box() {
    const ref = useRef<HTMLDivElement>(null);
    useSwipe(ref, {
      onMove: (dx) => moves.push(dx),
      onEnd: (dx, velocity, cancelled) => {
        ends.push(dx);
        log.push(cancelled ? 'cancelled' : `end ${Math.round(velocity)}`);
      },
      onNoSwipe: () => log.push('no swipe'),
    });
    return (
      <div ref={ref} id="box">
        <input id="field" />
      </div>
    );
  }
  beforeEach(() => {
    vi.useFakeTimers();
    moves.length = 0;
    ends.length = 0;
    log.length = 0;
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

  it('ends a flick where the fingers left the trackpad, and lets the glide after it move nothing', async () => {
    await act(async () => root.render(<Box />));
    let t = 1000;
    const wheel = (dt: number, deltaX: number) => {
      const e = new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: (t += dt) });
      host.querySelector('#box')!.dispatchEvent(e);
      return e.defaultPrevented;
    };
    for (const d of [3, 8, 7, 14, 12, 24, 29]) wheel(8, d);
    const glide = Array.from({ length: 30 }, (_, i) => wheel(i ? 16.7 : 25, 60 * 0.93 ** i));
    expect(ends).toEqual([-97]);
    expect(log[0]).toMatch(/^end -\d{4}$/);
    expect(moves.length).toBe(7); // the fingers' alone: the glide's first two wait until it is known for one
    expect(glide.every(Boolean)).toBe(true); // Chrome never gets it, to go back a page with
    act(() => vi.advanceTimersByTime(500));
    expect(ends).toEqual([-97]);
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

  it('gives a finger its speed at the end, and nothing for one that scrolled or was taken away', async () => {
    await act(async () => root.render(<Box />));
    const box = host.querySelector('#box')!;
    const finger = (type: string, clientX: number, clientY: number, at: number) => {
      const e = new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true });
      Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, timeStamp: { value: at } });
      box.dispatchEvent(e);
    };
    finger('pointerdown', 200, 10, 1000);
    finger('pointermove', 180, 10, 1020);
    finger('pointermove', 160, 10, 1040);
    finger('pointerup', 160, 10, 1040);
    expect(ends).toEqual([-40]);
    finger('pointerdown', 200, 10, 2000); // dragged, then held still before letting go
    finger('pointermove', 140, 10, 2050);
    finger('pointerup', 140, 10, 2400);
    finger('pointerdown', 200, 10, 3000);
    finger('pointermove', 200, 40, 3020);
    finger('pointerdown', 200, 10, 4000);
    finger('pointermove', 100, 10, 4020);
    finger('pointercancel', 0, 0, 4030);
    expect(log).toEqual(['end -1000', 'end 0', 'no swipe', 'cancelled']);
    expect(ends).toEqual([-40, -60, 0]);
  });

  it("keeps the page from scrolling under a swipe, and leaves the phone's edge and a text field alone", async () => {
    await act(async () => root.render(<Box />));
    const send = (on: string, type: string, clientX: number) => {
      const e = new MouseEvent(type, { clientX, clientY: 10, bubbles: true, cancelable: true });
      Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
      host.querySelector(on)!.dispatchEvent(e);
      return e.defaultPrevented;
    };
    send('#box', 'pointerdown', 100);
    expect(send('#box', 'touchmove', 100)).toBe(false); // may still be a scroll
    send('#box', 'pointermove', 140);
    expect(send('#box', 'touchmove', 140)).toBe(true);
    send('#box', 'pointerup', 140);
    expect(send('#box', 'touchmove', 140)).toBe(false);
    moves.length = 0;
    send('#box', 'pointerdown', 5); // the way back a page
    send('#box', 'pointermove', 60);
    send('#box', 'pointerup', 60);
    send('#field', 'pointerdown', 100);
    send('#field', 'pointermove', 160);
    expect(moves).toEqual([]);
  });

  it('keeps a trackpad swipe on the element it began on when the pointer moves over another, until its glide is over', async () => {
    const got: Record<string, number[]> = { a: [], b: [] };
    function Two() {
      const a = useRef<HTMLDivElement>(null);
      const b = useRef<HTMLDivElement>(null);
      useSwipe(a, { onMove: (dx) => got.a.push(dx), onEnd: () => {} });
      useSwipe(b, { onMove: (dx) => got.b.push(dx), onEnd: () => {} });
      return (
        <>
          <div ref={a} id="a" />
          <div ref={b} id="b" />
        </>
      );
    }
    await act(async () => root.render(<Two />));
    let t = 1000;
    const wheel = (id: string, dt: number, deltaX: number) => {
      const e = new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: (t += dt) });
      host.querySelector(`#${id}`)!.dispatchEvent(e);
    };
    for (const d of [3, 8, 7, 14]) wheel('a', 8, d);
    for (const d of [12, 24, 29, 25, 33]) wheel('b', 8, d); // the pointer is over the next row now
    for (let i = 0; i < 20; i++) wheel('b', i ? 16.7 : 25, 60 * 0.93 ** i); // and the glide
    expect(got.a.length).toBeGreaterThan(6);
    expect(got.b).toEqual([]);
    act(() => vi.advanceTimersByTime(500));
    for (const d of [2, 6, 9, 12]) wheel('b', 600, d); // a new swipe, over the other row
    expect(got.b.length).toBeGreaterThan(0);
  });

  it("takes a sideways gesture anywhere on the page from Chrome while a swipe is shown, from its first event, but not a scroll", async () => {
    const outside = document.createElement('div');
    const wide = document.createElement('div'); // something that scrolls sideways itself
    wide.style.overflowX = 'auto';
    Object.defineProperty(wide, 'scrollWidth', { value: 500 });
    Object.defineProperty(wide, 'clientWidth', { value: 100 });
    document.body.append(outside, wide);
    let t = 5000;
    const gesture = (on: Element, events: [number, number][]) => {
      t += 1000; // a new gesture
      return events.map(([dx, dy]) => {
        const e = new WheelEvent('wheel', { deltaX: dx, deltaY: dy, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: (t += 8) });
        on.dispatchEvent(e);
        return e.defaultPrevented;
      });
    };
    const sideways: [number, number][] = [[0, 0], [3, 1], [8, 2], [12, 1]];
    expect(gesture(outside, sideways)).toEqual([false, false, false, false]); // nothing swipeable shown: the browser's
    await act(async () => root.render(<Box />));
    expect(gesture(outside, sideways)).toEqual([true, true, true, true]);
    expect(gesture(outside, [[1, 6], [3, 9], [9, 2]])).toEqual([false, false, false]); // a scroll stays one
    expect(gesture(wide, [[4, 1], [9, 0]])).toEqual([false, false]);
    act(() => root.unmount());
    root = createRoot(host);
    expect(gesture(outside, sideways)).toEqual([false, false, false, false]);
    outside.remove();
    wide.remove();
  });

  /** Wheel events with their own times, the timers running along; `cancelable` false: Chrome has let the page have no say. */
  const wheels = (start: number) => {
    let t = start;
    return (on: Element, dt: number, deltaX: number, deltaY: number, cancelable = true) => {
      act(() => void vi.advanceTimersByTime(dt));
      const e = new WheelEvent('wheel', { deltaX, deltaY, bubbles: true, cancelable });
      Object.defineProperty(e, 'timeStamp', { value: (t += dt) });
      act(() => void on.dispatchEvent(e));
      return e.defaultPrevented;
    };
  };

  it.each([20, 60, 80, 110, 200])('lets the page scroll up and down %i ms after the glide of a swipe', async (gap) => {
    await act(async () => root.render(<Box />));
    const beside = document.createElement('div');
    document.body.append(beside);
    const wheel = wheels(100_000 + gap * 1000);
    for (const on of [host.querySelector('#box')!, beside]) {
      for (const step of [1, 12]) {
        for (const d of [3, 8, 7, 14, 12, 24, 29, 25, 33]) wheel(on, 1000 / 120, d, 0);
        for (let i = 0; i < 60; i++) wheel(on, i ? 16.7 : 25, Math.max(1, Math.round(60 * 0.93 ** i)), 0);
        const held = [gap, ...Array<number>(40).fill(8)].filter((dt) => wheel(on, dt, 0, step));
        expect({ step, few: held.length <= 8 }).toEqual({ step, few: true });
        expect(wheel(on, 8, 0, step)).toBe(false);
        // Another swipe straight after it is still not Chrome's (after a pause the scroll was Chrome's from its start).
        if (on === beside && gap < 120) expect([wheel(on, 60, 9, 0), wheel(on, 8, 14, 1)]).toEqual([true, true]);
        wheel(on, 1000, 0, 0);
        wheel(on, 1000, 0, 0);
      }
    }
    beside.remove();
  });

  it('takes a sideways swipe that begins in the glide of a scroll, anywhere on the page', async () => {
    await act(async () => root.render(<Box />));
    const beside = document.createElement('div');
    document.body.append(beside);
    const wheel = wheels(500_000);
    for (const [on, gap] of [[beside, 20], [beside, 80], [host.querySelector('#box')!, 20], [host.querySelector('#box')!, 80]] as const) {
      expect(wheel(on, 1000, 0, 5)).toBe(false);
      for (let i = 0; i < 20; i++) wheel(on, 16, i % 5 ? 0 : 30, 20 - i, false); // Chrome's own now, even when it goes sideways
      // Cancelable again: another gesture.
      expect([gap, 8, 8].map((dt) => wheel(on, dt, 9, 0))).toEqual([true, true, true]);
    }
    beside.remove();
  });

  it('takes a trackpad swipe over a field from Chrome, unless the text in it is what scrolls', async () => {
    await act(async () => root.render(<Box />));
    const wheel = wheels(900_000);
    const field = document.createElement('input');
    document.body.append(field);
    expect(wheel(host.querySelector('#field')!, 1000, 9, 0)).toBe(true);
    expect(wheel(field, 1000, 9, 0)).toBe(true);
    Object.defineProperties(field, { scrollWidth: { value: 500 }, clientWidth: { value: 100 } });
    expect(wheel(field, 1000, 9, 0)).toBe(false);
    expect(wheel(field, 1000, -9, 0)).toBe(true); // at its start already: nothing more that way
    field.remove();
  });
});
