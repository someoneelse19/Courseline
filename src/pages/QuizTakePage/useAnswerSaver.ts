import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAnswerWrite, QuizAttempt } from '../../api/canvas';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';

/** Where one question's answer is: waiting to be sent (typing), being sent, saved in Canvas, or refused. */
export type SaveState = 'waiting' | 'saving' | 'saved' | { error: string };

/** How long typing has to pause before the answer is sent. */
export const TYPING_PAUSE_MS = 800;
/** How long Canvas gets to answer a save before the next one goes. */
export const SAVE_LIMIT_MS = 10_000;
/** How long the student's own hand-in goes on with the answers in all. */
const FLUSH_LIMIT_MS = 30_000;

class Late extends Error {}

/** The promise's result, or a rejection once `ms` have passed: a request that hangs must not hold up the hand-in. */
export function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Late(t('Canvas did not answer.'))), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

const idOf = (w: QuizAnswerWrite) => String(w.id);

/**
 * Saves answers in the open attempt as the student gives them, one request at a time for the whole attempt: Canvas
 * writes all the attempt's answers back on each save, so two at once can undo each other (docs/canvas-quirks.md, "The
 * end of a quiz"). What is given while a request is on its way goes together in the next one, each question's newest
 * answer only. A request that hangs holds the others up for SAVE_LIMIT_MS at most.
 *
 * - `flush`, for the student's hand-in: sends every answer given here once more, and resolves with the ids Canvas refused.
 * - `retry`: what waits for typing to pause goes now, and refused answers again.
 * - `lastChance`, for when the time is up: never waits longer than it is told to, and nothing is sent after it.
 * - `other`: a flag's write, in turn with the answers.
 * - `notTaken`: the questions whose newest answer Canvas lacks.
 *
 * What is still waiting when the page closes is sent then.
 */
export function useAnswerSaver(attempt: QuizAttempt) {
  const api = useApi();
  const [states, setStates] = useState<Record<string, SaveState>>({});
  // Each question's newest answer given on this page, and the newest one Canvas took.
  const given = useRef(new Map<string, QuizAnswerWrite>());
  const taken = useRef(new Map<string, QuizAnswerWrite>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ready = useRef(new Set<string>()); // to go in the next request
  const failed = useRef(new Set<string>());
  const lane = useRef<Promise<unknown> | null>(null); // the work under way: saves, or a flush
  const drainWaits = useRef(false);
  const request = useRef<Promise<unknown> | null>(null); // the one on its way
  const overlapped = useRef(false); // a request was given up on, and may have run beside a later one
  const closed = useRef(false);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const mark = (id: string, state: SaveState) => setStates((s) => ({ ...s, [id]: state }));
  const refuse = (id: string, err: unknown) => {
    failed.current.add(id);
    mark(id, { error: err instanceof Error ? err.message : String(err) });
  };
  const missing = (id: string) => taken.current.get(id) !== given.current.get(id);

  /** One request. An error is only marked when it carried one answer: else each is tried alone. */
  const put = useCallback(
    async (writes: QuizAnswerWrite[], ms: number): Promise<boolean> => {
      const newest = (w: QuizAnswerWrite) => given.current.get(idOf(w)) === w;
      for (const w of writes) if (taken.current.get(idOf(w)) !== w && newest(w)) mark(idOf(w), 'saving');
      const sent = api.answerQuizQuestions(attemptRef.current, writes).then(() => {
        for (const w of writes) {
          taken.current.set(idOf(w), w);
          if (!newest(w)) continue;
          failed.current.delete(idOf(w));
          mark(idOf(w), 'saved');
        }
      });
      const answer = within(ms, sent);
      request.current = answer.catch(() => {});
      try {
        await answer;
        return true;
      } catch (err) {
        if (err instanceof Late) overlapped.current = true;
        const [w] = writes;
        if (writes.length === 1 && newest(w) && missing(idOf(w))) refuse(idOf(w), err); // else a newer answer replaces it
        return false;
      } finally {
        request.current = null;
      }
    },
    [api],
  );

  /** Runs `work` after the work before it, or at once: never two requests side by side. */
  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const turn = lane.current ? lane.current.then(work) : work();
    const done: Promise<unknown> = turn.catch(() => {}).then(() => {
      if (lane.current === done) lane.current = null;
    });
    lane.current = done;
    return turn;
  }, []);

  /** Another write to the attempt (a flag), in its turn: Canvas writes the answers back with it as well. */
  const other = useCallback(
    (write: () => Promise<unknown>): Promise<unknown> =>
      inTurn(() => {
        const answer = within(SAVE_LIMIT_MS, write());
        request.current = answer.catch(() => {});
        return answer.finally(() => (request.current = null));
      }),
    [inTurn],
  );

  /** Sends what is ready, until nothing is. */
  const drain = useCallback(() => {
    if (drainWaits.current || !ready.current.size) return;
    drainWaits.current = true;
    void inTurn(async () => {
      drainWaits.current = false;
      while (ready.current.size && !closed.current) {
        const writes = [...ready.current].map((id) => given.current.get(id)!);
        ready.current.clear();
        if ((await put(writes, SAVE_LIMIT_MS)) || writes.length === 1) continue;
        // One of them may spoil the request: each alone, unless a newer answer came meanwhile (it goes by itself).
        for (const w of writes) if (!closed.current && given.current.get(idOf(w)) === w && !ready.current.has(idOf(w))) await put([w], SAVE_LIMIT_MS);
      }
    });
  }, [inTurn, put]);

  /** What waits for typing to pause is ready now. */
  const stopWaiting = useCallback(() => {
    for (const [id, handle] of timers.current) {
      clearTimeout(handle);
      ready.current.add(id);
    }
    timers.current.clear();
  }, []);

  /** Keeps a question's answer to send: at once (`delayMs` 0), or once typing pauses. */
  const save = useCallback(
    (id: string, write: QuizAnswerWrite, delayMs: number) => {
      given.current.set(id, write);
      if (closed.current) return; // too late (an upload that ended after the time): `notTaken` tells
      failed.current.delete(id);
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      ready.current.delete(id);
      mark(id, 'waiting');
      const go = () => {
        timers.current.delete(id);
        ready.current.add(id);
        drain();
      };
      if (delayMs <= 0) go();
      else timers.current.set(id, setTimeout(go, delayMs));
    },
    [drain],
  );

  const retry = useCallback(() => {
    stopWaiting();
    for (const id of failed.current) ready.current.add(id);
    drain();
  }, [drain, stopWaiting]);

  /**
   * Every answer given here in one request, those Canvas took too, which mends what was undone; those it refused before
   * in another, so that they do not spoil it. If Canvas refuses a request, each of its answers alone, the missing ones
   * first (`again`: the others as well). Resolves with the questions whose answer Canvas did not take this time.
   */
  const sendAll = useCallback(
    async (ms: number, eachMs: number, again: boolean, stop: () => boolean): Promise<string[]> => {
      const until = Date.now() + ms;
      const next = async (writes: QuizAnswerWrite[]) => {
        const left = until - Date.now();
        return left > 0 && !stop() && put(writes, Math.min(left, eachMs));
      };
      const all = [...given.current];
      const lost: string[] = [];
      const refused = all.filter(([id]) => failed.current.has(id));
      for (const group of [all.filter(([id]) => !failed.current.has(id)), refused]) {
        if (!group.length || (await next(group.map(([, w]) => w)))) continue;
        if (group.length === 1) {
          lost.push(group[0][0]);
          continue;
        }
        const alone = [...group.filter(([id]) => missing(id)), ...(again || overlapped.current ? group.filter(([id]) => !missing(id)) : [])];
        for (const [id, w] of alone) if (!(await next([w]))) lost.push(id);
      }
      return lost;
    },
    [put],
  );

  const flush = useCallback(
    () =>
      inTurn(async (): Promise<string[]> => {
        let lost: string[];
        do {
          stopWaiting();
          ready.current.clear(); // all of them go
          lost = await sendAll(FLUSH_LIMIT_MS, SAVE_LIMIT_MS, true, () => closed.current);
        } while (!closed.current && timers.current.size + ready.current.size > 0); // answers given meanwhile
        for (const id of lost) if (!failed.current.has(id)) refuse(id, t('Canvas did not save that.'));
        return lost;
      }),
    [inTurn, sendAll, stopWaiting],
  );

  const lastChance = useCallback(
    async (ms: number): Promise<void> => {
      closed.current = true; // what is in turn stops after the request on its way
      const until = Date.now() + ms;
      stopWaiting();
      ready.current.clear();
      if (request.current) await within(ms / 3, request.current).catch(() => (overlapped.current = true));
      await sendAll(until - Date.now(), ms / 3, false, () => false);
      for (const id of given.current.keys()) if (missing(id)) mark(id, { error: t('Canvas did not save that.') });
    },
    [sendAll, stopWaiting],
  );

  const notTaken = useCallback(() => [...given.current.keys()].filter(missing), []);

  // Leaving the page: what is still waiting for typing to pause goes now.
  useEffect(
    () => () => {
      stopWaiting();
      drain();
    },
    [drain, stopWaiting],
  );

  return useMemo(() => ({ states, save, flush, retry, other, lastChance, notTaken }), [states, save, flush, retry, other, lastChance, notTaken]);
}
