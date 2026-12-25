import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_LIMIT_MS, useAnswerSaver } from './useAnswerSaver';

// Answers saved as they are given: once typing pauses, one request at a time, the newest answer last.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Call = { answer: unknown; resolve: () => void; reject: (e: Error) => void };
let calls: Call[] = [];
const api = {
  answerQuizQuestions: vi.fn(
    (_attempt: unknown, writes: { id: number; answer: unknown }[]) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ answer: writes[0].answer, resolve, reject });
      }),
  ),
};
vi.mock('../../context/AuthContext', () => ({ useApi: () => api }));

const attempt = { submissionId: 9, attempt: 1, validationToken: 'tok' };
let saver: ReturnType<typeof useAnswerSaver>;
function Probe() {
  saver = useAnswerSaver(attempt);
  return null;
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  vi.useFakeTimers();
  calls = [];
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root.render(<Probe />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.clearAllMocks();
});

const settle = () => act(async () => {});

describe('useAnswerSaver', () => {
  it('sends a typed answer once typing pauses, only the last one', async () => {
    act(() => saver.save('1', { id: 1, answer: 'a' }, 800));
    act(() => saver.save('1', { id: 1, answer: 'ab' }, 800));
    expect(saver.states['1']).toBe('waiting');
    act(() => vi.advanceTimersByTime(799));
    expect(calls).toHaveLength(0);
    act(() => vi.advanceTimersByTime(1));
    expect(calls.map((c) => c.answer)).toEqual(['ab']);
    expect(saver.states['1']).toBe('saving');
    calls[0].resolve();
    await settle();
    expect(saver.states['1']).toBe('saved');
  });

  it('holds a newer answer until the one in flight lands, then sends only the newest', async () => {
    act(() => saver.save('1', { id: 1, answer: 1 }, 0));
    act(() => saver.save('1', { id: 1, answer: 2 }, 0));
    act(() => saver.save('1', { id: 1, answer: 3 }, 0));
    expect(calls.map((c) => c.answer)).toEqual([1]);
    calls[0].resolve();
    await settle();
    expect(calls.map((c) => c.answer)).toEqual([1, 3]);
    expect(saver.states['1']).toBe('saving');
  });

  const ids = () => api.answerQuizQuestions.mock.calls.map(([, writes]) => writes.map((w) => w.id));
  const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it('has one request on its way for the whole attempt, and sends what was given meanwhile together', async () => {
    act(() => saver.save('1', { id: 1, answer: 'a' }, 0));
    act(() => saver.save('2', { id: 2, answer: 'b' }, 0));
    act(() => saver.save('3', { id: 3, answer: 'c' }, 0));
    expect(ids()).toEqual([[1]]);
    calls[0].resolve();
    await settle();
    expect(ids()).toEqual([[1], [2, 3]]);
    calls[1].reject(new Error('one of them')); // each alone then, one after the other
    await settle();
    expect(ids()).toEqual([[1], [2, 3], [2]]);
    calls[2].reject(new Error('no'));
    await settle();
    calls[3].resolve();
    await settle();
    expect(ids()).toEqual([[1], [2, 3], [2], [3]]);
    expect(saver.states).toEqual({ 1: 'saved', 2: { error: 'no' }, 3: 'saved' });
  });

  it('gives up waiting for a save that hangs, and goes on with the others', async () => {
    act(() => saver.save('1', { id: 1, answer: 'a' }, 0));
    act(() => saver.save('2', { id: 2, answer: 'b' }, 0));
    await later(SAVE_LIMIT_MS - 1);
    expect(ids()).toEqual([[1]]);
    await later(1);
    expect(ids()).toEqual([[1], [2]]);
    expect(saver.states['1']).toMatchObject({ error: expect.any(String) });
    calls[0].resolve(); // it did arrive
    calls[1].resolve();
    await settle();
    expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });
  });

  it('flush waits its turn, then sends every answer in one request, those already saved too', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 0));
    calls[0].resolve();
    await settle();
    act(() => saver.save('2', { id: 2, answer: 'y' }, 0));
    act(() => saver.save('3', { id: 3, answer: 'z' }, 800));
    let refused: string[] | undefined;
    const flushed = saver.flush().then((r) => (refused = r));
    await settle();
    expect(ids()).toEqual([[1], [2]]);
    calls[1].resolve();
    await settle();
    expect(ids()).toEqual([[1], [2], [1, 2, 3]]); // the typed one did not wait for the pause
    calls[2].resolve();
    await act(() => flushed);
    expect(refused).toEqual([]);
    expect(saver.states).toEqual({ 1: 'saved', 2: 'saved', 3: 'saved' });
  });

  it('flush says which answers Canvas refused, a saved one too, and tries them again next time', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 0));
    calls[0].resolve();
    await settle();
    act(() => saver.save('2', { id: 2, answer: 'y' }, 800));
    let refused: string[] | undefined;
    const flushed = saver.flush().then((r) => (refused = r));
    await settle();
    for (const i of [1, 2, 3]) {
      calls[i].reject(new Error('Invalid validation token'));
      await settle();
    }
    await act(() => flushed);
    expect(ids()).toEqual([[1], [1, 2], [2], [1]]);
    expect(refused).toEqual(['2', '1']);
    expect(saver.states['1']).toMatchObject({ error: expect.any(String) });
    expect(saver.states['2']).toEqual({ error: 'Invalid validation token' });

    const again = saver.flush().then((r) => (refused = r));
    await settle();
    calls[4].resolve();
    await act(() => again);
    expect(refused).toEqual([]);
    expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });
  });

  it('a flag waits for the save on its way, and the next save for the flag', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 0));
    let flagged!: () => void;
    const flag = vi.fn(() => new Promise<void>((resolve) => (flagged = resolve)));
    void saver.other(flag);
    await settle();
    expect(flag).not.toHaveBeenCalled();
    calls[0].resolve();
    await settle();
    expect(flag).toHaveBeenCalledTimes(1);
    act(() => saver.save('1', { id: 1, answer: 'y' }, 0));
    await settle();
    expect(calls).toHaveLength(1);
    flagged();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('flush ends although nothing answers', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 0));
    let refused: string[] | undefined;
    void saver.flush().then((r) => (refused = r));
    await later(2 * SAVE_LIMIT_MS);
    expect(refused).toEqual(['1']);
  });

  describe('the last chance', () => {
    it('sends every answer in one request, then each missing one alone if Canvas refuses it, never two at once', async () => {
      act(() => saver.save('1', { id: 1, answer: 'a' }, 0));
      calls[0].resolve();
      await settle();
      act(() => saver.save('2', { id: 2, answer: 'b' }, 800));
      act(() => saver.save('3', { id: 3, answer: 'c' }, 800));
      const done = saver.lastChance(9000);
      await settle();
      const sent = () => api.answerQuizQuestions.mock.calls.slice(1).map(([, writes]) => writes.map((w) => w.id));
      expect(sent()).toEqual([[1, 2, 3]]);
      calls[1].reject(new Error('no'));
      await settle();
      expect(sent()).toEqual([[1, 2, 3], [2]]);
      calls[2].reject(new Error('no'));
      await settle();
      expect(sent()).toEqual([[1, 2, 3], [2], [3]]);
      calls[3].resolve();
      await act(() => done);
      expect(saver.notTaken()).toEqual(['2']);
      expect(saver.states['3']).toBe('saved');
      expect(saver.states['2']).toMatchObject({ error: expect.any(String) });
    });

    it('waits for the answer in flight, but never longer than it may, and sends nothing afterwards', async () => {
      act(() => saver.save('1', { id: 1, answer: 'old' }, 0));
      act(() => saver.save('1', { id: 1, answer: 'new' }, 800));
      let done = false;
      void saver.lastChance(9000).then(() => (done = true));
      await settle();
      expect(calls.map((c) => c.answer)).toEqual(['old']);
      await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
      expect(calls.map((c) => c.answer)).toEqual(['old', 'new']);
      await act(async () => void (await vi.advanceTimersByTimeAsync(6000)));
      expect(done).toBe(true);
      expect(saver.notTaken()).toEqual(['1']);
      act(() => saver.save('2', { id: 2, answer: 'late' }, 0));
      expect(calls).toHaveLength(2);
      expect(saver.notTaken()).toEqual(['1', '2']);
    });
  });

  it('sends what is waiting when the page closes', () => {
    act(() => saver.save('1', { id: 1, answer: 'left behind' }, 800));
    act(() => root.unmount());
    expect(calls.map((c) => c.answer)).toEqual(['left behind']);
    root = createRoot(host); // for afterEach
  });
});
