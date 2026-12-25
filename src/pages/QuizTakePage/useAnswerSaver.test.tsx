import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../../api/client';
import { forgetAttempts, SAVE_LIMIT_MS, useAnswerSaver } from './useAnswerSaver';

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
let readAt = 0;
let endsAt = Infinity;
let saver: ReturnType<typeof useAnswerSaver>;
function Probe() {
  saver = useAnswerSaver(attempt, readAt, endsAt);
  return null;
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  vi.useFakeTimers();
  forgetAttempts();
  endsAt = Infinity;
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
  const later0 = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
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
    expect(saver.states['1']).toBe('unanswered');
    calls[0].resolve(); // it did arrive
    calls[1].resolve();
    await settle();
    expect(saver.states).toEqual({ 1: 'saving', 2: 'saving' }); // side by side: one may have undone the other
    expect(ids()).toEqual([[1], [2], [1, 2]]);
    calls[2].resolve();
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

  it('flush says which answers Canvas refused, not those it has, and tries them again next time', async () => {
    act(() => saver.save('1', { id: 1, answer: 'x' }, 0));
    calls[0].resolve();
    await settle();
    act(() => saver.save('2', { id: 2, answer: 'y' }, 800));
    let refused: string[] | undefined;
    const flushed = saver.flush().then((r) => (refused = r));
    await settle();
    for (const i of [1, 2]) {
      calls[i].reject(new Error('Invalid validation token'));
      await settle();
    }
    await act(() => flushed);
    expect(ids()).toEqual([[1], [1, 2], [2]]);
    expect(refused).toEqual(['2']);
    expect(saver.states['1']).toBe('saved');
    expect(saver.states['2']).toEqual({ error: 'Invalid validation token' });

    const again = saver.flush().then((r) => (refused = r));
    await settle();
    calls[3].resolve();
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
    await later(SAVE_LIMIT_MS + 100);
    expect(saver.waiting).toBe(true);
    await later(120_000);
    expect(refused).toEqual(['1']);
    expect(saver.waiting).toBe(false);
    expect(saver.states['1']).toBe('unanswered');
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
      await act(async () => void (await vi.advanceTimersByTimeAsync(4500)));
      expect(calls.map((c) => c.answer)).toEqual(['old', 'new']);
      await act(async () => void (await vi.advanceTimersByTimeAsync(4500)));
      expect(done).toBe(true);
      expect(saver.unsure()).toEqual(['1']);
      act(() => saver.save('2', { id: 2, answer: 'late' }, 0));
      expect(calls).toHaveLength(2);
      expect(saver.notTaken()).toEqual(['2']);
    });
  });

  // Canvas as its code works: a save reads all the answers as it starts, and writes them all back when it ends.
  describe('with a Canvas whose saves take their time', () => {
    let stored: Record<string, unknown>;
    let took: (writes: { id: number; answer: unknown }[]) => number;
    const usual = api.answerQuizQuestions.getMockImplementation()!;
    beforeEach(() => {
      stored = {};
      took = () => 1600;
      api.answerQuizQuestions.mockImplementation((_attempt, writes) => {
        const read = { ...stored };
        return new Promise<void>((resolve) =>
          setTimeout(() => {
            stored = { ...read, ...Object.fromEntries(writes.map((w) => [w.id, w.answer])) };
            resolve();
          }, took(writes)),
        );
      });
    });
    afterEach(() => void api.answerQuizQuestions.mockImplementation(usual));
    const answer = (id: number, value: string, delay = 0) => act(() => saver.save(String(id), { id, answer: value }, delay));
    /** What Canvas lacks when the last chance is over (nothing counts after it), and what is said about it. */
    const lacking = (last: Record<string, string>) => Object.keys(last).filter((id) => stored[id] !== last[id]);

    it.each([4000, 10_000])('never loses an answer without naming it, with %i ms for the last chance', async (ms) => {
      for (const each of [200, 900, 1600, 2500, 6000]) {
        took = () => each;
        for (const id of [1, 2, 3, 4, 5, 6]) answer(id, `old ${each}`);
        await later(15_000);
        for (const id of [1, 2, 3, 4]) {
          answer(id, `new ${each}`);
          await later(150);
        }
        let over = false;
        void saver.lastChance(ms).then(() => (over = true));
        for (let t = 0; !over && t <= ms; t += 50) await later(50);
        expect(over).toBe(true);
        const last = { 1: `new ${each}`, 2: `new ${each}`, 3: `new ${each}`, 4: `new ${each}`, 5: `old ${each}`, 6: `old ${each}` };
        const named = [...saver.notTaken(), ...saver.unsure()];
        expect(named).toEqual(expect.arrayContaining(lacking(last)));
        if (each <= 1600) expect([lacking(last), named]).toEqual([[], []]);
        await later(20_000);
        await act(async () => root.unmount());
        forgetAttempts();
        root = createRoot(host);
        await act(async () => root.render(<Probe />));
      }
    });

    it('sends an answer a late save undid once more, and does not say "Saved" until then', async () => {
      answer(1, 'old');
      answer(2, 'old');
      await later(4000);
      took = (writes) => (writes[0].answer === 'slow' ? 15_000 : 100);
      answer(1, 'slow');
      await later(1000);
      answer(2, 'new'); // waits for the first one's ten seconds, then goes beside it
      await later(9500);
      expect(stored).toEqual({ 1: 'old', 2: 'new' });
      expect(saver.states['2']).toBe('saving');
      await later(4550);
      expect(stored).toEqual({ 1: 'slow', 2: 'old' }); // undone
      expect(saver.states).toEqual({ 1: 'saving', 2: 'saving' });
      await later(16_000);
      expect(stored).toEqual({ 1: 'slow', 2: 'new' });
      expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });
      const sent = ids().length;
      await later(120_000);
      expect(ids()).toHaveLength(sent);
    });

    it('does not go on for ever with a Canvas that is always slow, or that refuses the answers sent again', async () => {
      took = () => 14_000;
      answer(1, 'a');
      await later(1000);
      answer(2, 'b');
      await later(200_000);
      expect(ids().length).toBeLessThanOrEqual(3);
      expect(stored).toEqual({ 1: 'a', 2: 'b' });
      expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });

      answer(1, 'c');
      await later(1000);
      answer(2, 'd');
      await later(12_000);
      api.answerQuizQuestions.mockImplementation(() => Promise.reject(new Error('no')));
      const before = ids().length;
      await later(200_000);
      expect(ids().length - before).toBeLessThanOrEqual(3);
      expect(saver.states).toEqual({ 1: { error: 'no' }, 2: { error: 'no' } });
    });

    it('flush of 45 answers with one Canvas refuses: only that one is in red, and it does not take long', async () => {
      took = () => 900;
      for (let id = 1; id <= 45; id++) answer(id, 'a');
      await later(3000);
      const slow = api.answerQuizQuestions.getMockImplementation()!;
      api.answerQuizQuestions.mockImplementation((attempt, writes) => (writes.some((w) => w.answer === 'bad') ? later0(900).then(() => Promise.reject(new Error('no'))) : slow(attempt, writes)));
      answer(7, 'bad', 800);
      let refused: string[] | undefined;
      void saver.flush().then((r) => (refused = r));
      await later(3000);
      expect(refused).toEqual(['7']);
      expect(Object.values(saver.states).filter((state) => state === 'saved')).toHaveLength(44);
    });

    /** Canvas refuses 'bad', after as long as a save takes. */
    const refusingBad = () => {
      const saves = api.answerQuizQuestions.getMockImplementation()!;
      api.answerQuizQuestions.mockImplementation((attempt, writes) =>
        writes.some((w) => w.answer === 'bad') ? later0(took(writes)).then(() => Promise.reject(new Error('not a number'))) : saves(attempt, writes),
      );
    };

    it('a refusal that comes late is a refusal: in red with its reason, and named as not taken', async () => {
      refusingBad();
      took = () => 12_000;
      answer(1, 'bad');
      await later(11_000);
      expect(saver.states['1']).toBe('unanswered');
      await later(1500);
      expect(saver.states['1']).toEqual({ error: 'not a number' });
      expect(saver.notTaken()).toEqual(['1']);
      await later(60_000);
      expect(ids()).toEqual([[1]]); // not asked again
      let refused: string[] | undefined;
      void saver.flush().then((r) => (refused = r));
      await later(13_000);
      expect(refused).toEqual(['1']);
      expect([saver.notTaken(), saver.unsure()]).toEqual([['1'], []]);
      void saver.lastChance(10_000);
      await later(10_500);
      expect([saver.notTaken(), saver.unsure()]).toEqual([['1'], []]);
      expect(saver.states['1']).toMatchObject({ error: expect.any(String) });
    });

    it('of several answers refused late, finds the one at fault: each alone, nothing beside it', async () => {
      refusingBad();
      let most = 0;
      let open = 0;
      const saves = api.answerQuizQuestions.getMockImplementation()!;
      api.answerQuizQuestions.mockImplementation((attempt, writes) => {
        most = Math.max(most, ++open);
        return saves(attempt, writes).finally(() => open--);
      });
      took = () => 200;
      answer(9, 'first');
      answer(1, 'a');
      answer(2, 'bad');
      answer(3, 'c');
      took = () => 12_000;
      await later(120_000);
      expect(ids()).toEqual([[9], [1, 2, 3], [1], [2], [3]]);
      expect(most).toBe(1);
      expect(saver.states).toEqual({ 9: 'saved', 1: 'saved', 2: { error: 'not a number' }, 3: 'saved' });
      expect(stored).toEqual({ 9: 'first', 1: 'a', 3: 'c' });
    });

    it('a Submit with no time to try them all does not call the others refused, and finds out by itself', async () => {
      refusingBad();
      took = () => 12_000;
      for (const id of [1, 2, 3, 4, 5]) answer(id, id === 4 ? 'bad' : 'a', 800);
      let refused: string[] | undefined;
      void saver.flush().then((r) => (refused = r));
      for (let s = 0; !refused && s < 100; s++) await later(1000);
      expect(refused).toContain('4');
      expect(Object.values(saver.states).filter((s) => typeof s === 'object')).toEqual([]);
      await later(120_000);
      expect(saver.states).toEqual({ 1: 'saved', 2: 'saved', 3: 'saved', 4: { error: 'not a number' }, 5: 'saved' });
    });

    describe('when the student leaves and comes back', () => {
      const leave = () => act(async () => root.unmount());
      const comeBack = async () => {
        readAt = performance.now();
        root = createRoot(host);
        await act(async () => root.render(<Probe />));
      };
      /** Question 2's save takes 18 seconds; question 1 is changed, and goes beside it. */
      const slowOne = async () => {
        took = () => 100;
        answer(1, 'first');
        await later(500);
        took = (writes) => (writes[0].answer === 'slow' ? 18_000 : 100);
        answer(2, 'slow');
        answer(1, 'second');
        await later(10_500);
        expect(stored).toEqual({ 1: 'second' });
      };

      it.each(['lands', 'is refused', 'fails', 'never ends'])('the page left sends nothing more, and the newest answers stay: a late save that %s', async (how) => {
        const saves = api.answerQuizQuestions.getMockImplementation()!;
        let first = true;
        api.answerQuizQuestions.mockImplementation((attempt, writes) => {
          if (how === 'lands' || writes[0].answer !== 'slow' || !first) return saves(attempt, writes);
          first = false;
          if (how === 'never ends') return new Promise(() => {});
          return later0(18_000).then(() => Promise.reject(how === 'fails' ? new CanvasApiError('down', 500, 'server') : new Error('no')));
        });
        await slowOne();
        const before = ids().length;
        await leave();
        await later(1000);
        expect(ids()).toHaveLength(before);
        await comeBack();
        expect([...saver.kept.values()].map((w) => w.answer).sort()).toEqual(['second', 'slow']);
        expect(saver.states).toEqual({ 1: 'saving', 2: 'saving' }); // Canvas may lack them
        answer(1, 'third');
        await later(1000);
        expect(saver.states['1']).toBe('saving'); // the late save may still undo it
        took = () => 100;
        await later(80_000);
        expect(stored).toEqual({ 1: 'third', 2: 'slow' });
        expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });
        const sent = api.answerQuizQuestions.mock.calls.slice(before).flatMap(([, writes]) => writes.map((w) => w.answer));
        expect(sent).not.toContain('second');
      });

      const sentAfter = (n: number) => api.answerQuizQuestions.mock.calls.slice(n).flatMap(([, writes]) => writes.map((w) => w.answer));

      it.each([0, 12_000])('mends what the late save undid although the student does not come back, left after %i ms', async (ms) => {
        took = () => 300;
        answer(1, 'first');
        await later(1000);
        took = (writes) => (writes.length === 1 && writes[0].answer === 'slow' ? 18_000 : 300);
        answer(2, 'slow');
        answer(1, 'second');
        answer(4, 'typed', 800);
        await later(ms);
        await leave();
        await later(35_000);
        expect(stored).toEqual({ 1: 'second', 2: 'slow', 4: 'typed' });
        const sent = ids().length;
        await later(200_000);
        expect(ids()).toHaveLength(sent);
        await comeBack();
        expect(saver.kept.size).toBe(0);
      });

      it('tries each of several answers alone after a late refusal, although the student does not come back', async () => {
        refusingBad();
        took = () => 300;
        answer(1, 'first');
        answer(2, 'b');
        answer(3, 'bad');
        answer(4, 'd');
        await later(200);
        took = () => 13_000;
        await later(200);
        await leave();
        await later(100_000);
        expect(ids()).toEqual([[1], [2, 3, 4], [2], [3], [4]]);
        expect(stored).toEqual({ 1: 'first', 2: 'b', 4: 'd' });
      });

      it.each(['the time is over', 'it is handed in'])('the page left sends nothing once %s', async (why) => {
        if (why === 'the time is over') {
          endsAt = performance.now() + 15_000;
          await act(async () => root.render(<Probe />));
        }
        await slowOne();
        if (why === 'it is handed in') saver.handedIn();
        await leave();
        const before = ids().length;
        await later(100_000);
        expect(ids()).toHaveLength(before);
      });

      it('left twice: only the page left last mends', async () => {
        await slowOne();
        await leave();
        await comeBack();
        answer(1, 'third');
        await later(500);
        const before = ids().length;
        await leave();
        await later(60_000);
        expect(sentAfter(before).sort()).toEqual(['slow', 'third']);
        expect(stored).toEqual({ 1: 'third', 2: 'slow' });
      });

      it('come back while the page left is mending: the newest answers stay', async () => {
        await slowOne();
        await leave();
        took = () => 5000;
        const before = ids().length;
        for (let i = 0; ids().length === before && i < 200; i++) await later(100);
        expect(sentAfter(before).sort()).toEqual(['second', 'slow']); // on its way
        await comeBack();
        expect(saver.kept.get('1')?.answer).toBe('second');
        answer(1, 'third');
        await later(1000);
        expect(saver.states['1']).toBe('saving');
        await later(60_000);
        expect(stored).toEqual({ 1: 'third', 2: 'slow' });
        expect(saver.states).toEqual({ 1: 'saved', 2: 'saved' });
        expect(sentAfter(before + 1)).not.toContain('second');
      });

      it('what waited for its turn on the page left is not sent over a newer answer from the new one', async () => {
        took = (writes) => (writes[0].answer === 'slow' ? 9000 : 100);
        answer(2, 'slow');
        await later(1000);
        answer(1, 'older');
        await leave();
        await comeBack();
        answer(1, 'newer');
        await later(60_000);
        expect(sentAfter(0)).not.toContain('older');
        expect(stored).toEqual({ 1: 'newer', 2: 'slow' });
      });

      it('mends what a save given up on after a minute undoes when it does land', async () => {
        took = (writes) => (writes[0].answer === 'slow' ? 80_000 : 100);
        answer(2, 'slow');
        await later(30_000);
        took = () => 100;
        await leave();
        await later(35_000);
        await comeBack();
        answer(1, 'new');
        await later(5000);
        expect(saver.states).toEqual({ 1: 'saved' }); // the page left has sent the other again
        await later(20_000);
        expect(stored).toEqual({ 1: 'new', 2: 'slow' });
      });

      it('keeps an answer Canvas took while the new page was reading the questions, not one from before', async () => {
        took = () => 1000;
        answer(1, 'last');
        await leave();
        readAt = performance.now();
        await later(1500);
        root = createRoot(host);
        await act(async () => root.render(<Probe />));
        expect(saver.kept.get('1')?.answer).toBe('last');
        await later(3000);
        await leave();
        await comeBack();
        expect(saver.kept.size).toBe(0);
      });

      it('a hand-in begun on the page left stops once the attempt is open again', async () => {
        await slowOne();
        const old = saver;
        void old.flush();
        await leave();
        await comeBack();
        expect(old.replaced()).toBe(true);
        expect(saver.replaced()).toBe(false);
        answer(1, 'third');
        await later(60_000);
        expect(stored).toEqual({ 1: 'third', 2: 'slow' });
      });

      it('never says "Saved" for an answer Canvas lacks, nor "Not saved" for another than the refused ones, whenever the student leaves and comes back', async () => {
        refusingBad();
        for (let round = 0; round < 60; round++) {
          await leave();
          forgetAttempts();
          await comeBack();
          stored = {};
          const last: Record<string, string> = {};
          for (let step = 0; step < 14; step++) {
            const pace = [100, 900, 4000, 12_000, 18_000, 25_000][(round * 7 + step * 5) % 6];
            took = () => pace;
            const id = 1 + ((round + step * step) % 4);
            last[id] = round % 2 && (round + step) % 5 === 0 ? 'bad' : `${round}.${step}`;
            answer(id, last[id], step % 3 ? 0 : 800);
            await later([0, 300, 1500, 6000, 11_000][(round * 3 + step * 2) % 5]);
            if ((round + step) % 4 === 0) {
              await leave();
              await later([0, 700, 9000][(round + step) % 3]);
              await comeBack();
            }
          }
          took = () => 100;
          const away = round % 3 === 0;
          if (away) await leave();
          await later(200_000);
          if (away) await comeBack();
          for (const [id, value] of Object.entries(last)) {
            if (value !== 'bad') expect([round, id, stored[id]]).toEqual([round, id, value]);
            if (away) await later(1000);
            const state = saver.states[id];
            // No mark at all: saved before the page was opened again.
            expect([round, id, state]).toEqual([round, id, value === 'bad' ? { error: 'not a number' } : state && 'saved']);
          }
        }
      });
    });

    it('flush waits for a late save, sends nothing beside it, and goes on by itself', async () => {
      took = (writes) => (writes[0].answer === 'slow' ? 25_000 : 100);
      answer(1, 'slow');
      await later(11_000);
      expect(saver.states['1']).toBe('unanswered');
      let refused: string[] | undefined;
      void saver.flush().then((r) => (refused = r));
      await later(1000);
      expect(saver.waiting).toBe(true);
      answer(2, 'given meanwhile');
      await later(12_000);
      expect(ids()).toEqual([[1]]);
      await later(27_000); // the last request has the slow answer in it too
      expect(refused).toEqual([]);
      expect(saver.waiting).toBe(false);
      expect(ids()).toEqual([[1], [1, 2]]);
      expect(stored).toEqual({ 1: 'slow', 2: 'given meanwhile' });
    });
  });

  it('sends what is waiting when the page closes', () => {
    act(() => saver.save('1', { id: 1, answer: 'left behind' }, 800));
    act(() => root.unmount());
    expect(calls.map((c) => c.answer)).toEqual(['left behind']);
    root = createRoot(host); // for afterEach
  });
});
