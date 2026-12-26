import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, vi } from 'vitest';
import { act, bodyEnded, it } from './oneAtATime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let steps = 0;
const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const draws = async (text: string) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<p>{text}</p>));
  await pause(30); // long enough for an earlier body to get in between
  await act(async () => root.render(<p>{`${text}, again`}</p>));
  expect(host.textContent).toBe(`${text}, again`);
  act(() => root.unmount());
};

afterEach(async () => {
  await bodyEnded();
  vi.useRealTimers();
});

describe('a test that runs out of time', () => {
  it.fails('is reported', async () => {
    for (let i = 0; i < 100; i++) {
      await pause(20);
      steps++;
    }
  }, 50);

  it('has ended before the next one, whose page is drawn', async () => {
    const before = steps;
    await draws('One');
    expect([before < 10, steps]).toEqual([true, before]);
  });

  it.fails('is reported with a clock of its own too', async () => {
    vi.useFakeTimers();
    for (;;) await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
  }, 50);

  it('has not kept that clock, nor React waiting', async () => {
    expect(vi.isFakeTimers()).toBe(false);
    await draws('Two');
  });
});
