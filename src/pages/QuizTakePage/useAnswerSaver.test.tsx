import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnswerSaver } from './useAnswerSaver';

// Answers saved as they are given: once typing pauses, one request per question at a time, the newest answer last.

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

  it('flushes what is waiting, says which Canvas refused, and tries those again next time', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 800));
    act(() => saver.save('2', { id: 2, answer: 'y' }, 0));
    let refused: string[] | undefined;
    const flushed = saver.flush().then((r) => (refused = r));
    await settle();
    expect(calls.map((c) => c.answer)).toEqual(['y', 'x']); // the typed one did not wait for the pause
    calls[0].resolve();
    calls[1].reject(new Error('Invalid validation token'));
    await act(() => flushed);
    expect(refused).toEqual(['1']);
    expect(saver.states['1']).toEqual({ error: 'Invalid validation token' });

    const again = saver.flush().then((r) => (refused = r));
    await settle();
    expect(calls.map((c) => c.answer)).toEqual(['y', 'x', 'x']);
    calls[2].resolve();
    await act(() => again);
    expect(refused).toEqual([]);
    expect(saver.states['1']).toBe('saved');
  });

  it('sends what is waiting when the page closes', () => {
    act(() => saver.save('1', { id: 1, answer: 'left behind' }, 800));
    act(() => root.unmount());
    expect(calls.map((c) => c.answer)).toEqual(['left behind']);
    root = createRoot(host); // for afterEach
  });
});
