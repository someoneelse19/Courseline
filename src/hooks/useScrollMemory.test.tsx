import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useScrollMemory } from './useScrollMemory';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let go: NavigateFunction;
function Shell() {
  const area = useRef<HTMLDivElement>(null);
  go = useNavigate();
  useScrollMemory(area);
  return <div id="area" ref={area} />;
}
const area = () => host.querySelector('#area')!;
const scroll = (to: number) =>
  act(async () => {
    area().scrollTop = to;
    area().dispatchEvent(new Event('scroll'));
  });

beforeEach(async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={['/grades']}><Shell /></MemoryRouter>));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('starts a new screen at its top, and goes back to where the last one was', async () => {
  await scroll(700);
  await act(async () => go('/assignments/5'));
  expect(area().scrollTop).toBe(0);
  await scroll(120);
  await act(async () => go(-1));
  expect(area().scrollTop).toBe(700);
  await act(async () => go(1));
  expect(area().scrollTop).toBe(120);
});

it('stays put when a tab of the screen is chosen, and still remembers the place', async () => {
  await scroll(300);
  await act(async () => go('/grades?period=2', { replace: true }));
  expect(area().scrollTop).toBe(300);
  await act(async () => go('/assignments/5'));
  await act(async () => go(-1));
  expect(area().scrollTop).toBe(300);
});

it("starts at the top when another screen opens in this one's place", async () => {
  await scroll(300);
  await act(async () => go('/assignments', { replace: true }));
  expect(area().scrollTop).toBe(0);
});
