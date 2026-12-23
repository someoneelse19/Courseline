import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pager, swipeEnd } from './Pager';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let time = 0;
const onPage = vi.fn();

const show = (page: string) =>
  act(async () => root.render(<Pager page={page} step={(p, by) => String(Number(p) + by)} onPage={onPage} render={(p) => <p>{p}</p>} />));
const current = () => [...host.querySelectorAll('p')].filter((p) => !(p.parentElement as HTMLElement).inert).map((p) => p.textContent);

/** One touch event, `after` ms after the last one. */
function touch(type: string, after: number, at?: [number, number]) {
  time += after;
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'timeStamp', { value: time });
  Object.assign(e, { touches: at ? [{ clientX: at[0], clientY: at[1] }] : [] });
  act(() => void host.querySelector('p')!.dispatchEvent(e));
  return e;
}
function swipe(to: [number, number], ms: number) {
  touch('touchstart', 20, [200, 200]);
  const moved = [1, 2, 3, 4].map((i) => touch('touchmove', ms / 4, [200 + (to[0] * i) / 4, 200 + (to[1] * i) / 4]));
  touch('touchend', 5);
  return moved[3];
}

beforeEach(() => {
  onPage.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Pager', () => {
  it('counts every one of several quick swipes, before `page` has followed', async () => {
    await show('10');
    swipe([-120, 5], 80);
    swipe([-120, 5], 80);
    swipe([-120, 5], 80);
    expect(onPage.mock.calls.flat()).toEqual(['11', '12', '13']);
    expect(current()).toEqual(['13']);
    // `page` comes behind, and does not take it back.
    await show('11');
    expect(current()).toEqual(['13']);
    await show('13');
    expect(current()).toEqual(['13']);
    swipe([120, 0], 80);
    expect(current()).toEqual(['12']);
  });

  it('goes where `page` says when someone else changes it', async () => {
    await show('10');
    await show('40');
    expect(current()).toEqual(['40']);
    expect(onPage).not.toHaveBeenCalled();
  });

  it('leaves scrolling up and down to the browser', async () => {
    await show('10');
    expect(swipe([-30, 150], 80).defaultPrevented).toBe(false);
    expect(swipe([-150, 30], 80).defaultPrevented).toBe(true);
    expect(onPage.mock.calls.flat()).toEqual(['11']);
  });
});

describe('swipeEnd()', () => {
  it('turns the page for a fast swipe, or one past the middle', () => {
    expect(swipeEnd(-1, -20, 390)).toBe(1);
    expect(swipeEnd(1, -20, 390)).toBe(-1);
    expect(swipeEnd(0, -200, 390)).toBe(1);
    expect(swipeEnd(0.1, 100, 390)).toBe(0);
  });
});
