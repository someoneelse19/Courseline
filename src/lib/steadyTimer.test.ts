import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Timers a background tab does not slow down: a worker's beside the page's own, whichever is first.

let posted: [number, number][];
type Fake = { onmessage?: (e: { data: number }) => void };
let made: Fake[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  posted = [];
  made = [];
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:clock', revokeObjectURL: () => {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const withWorker = () =>
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        made.push(this as Fake);
      }
      postMessage(m: [number, number]) {
        posted.push(m);
      }
    },
  );

describe('steadyTimeout', () => {
  it('runs once, when the worker says so although the page is slow, or by the page itself', async () => {
    withWorker();
    const { steadyTimeout } = await import('./steadyTimer');
    const run = vi.fn();
    steadyTimeout(run, 1000);
    expect(posted[0][1]).toBe(1000);
    made[0].onmessage!({ data: posted[0][0] });
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(run).toHaveBeenCalledTimes(1);
    steadyTimeout(run, 1000);
    vi.advanceTimersByTime(1000); // the worker is silent
    expect(run).toHaveBeenCalledTimes(2);
    expect(made).toHaveLength(1);
  });

  it('does nothing once cancelled, and works without workers', async () => {
    withWorker();
    let { steadyTimeout } = await import('./steadyTimer');
    const run = vi.fn();
    steadyTimeout(run, 1000)();
    made[0].onmessage!({ data: posted[0][0] });
    vi.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
    vi.resetModules();
    vi.stubGlobal('Worker', undefined);
    ({ steadyTimeout } = await import('./steadyTimer'));
    steadyTimeout(run, 1000);
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
