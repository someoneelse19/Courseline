import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAnswerWrite, QuizAttempt } from '../../api/canvas';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';
import { steadyTimeout } from '../../lib/steadyTimer';

/** Where one question's answer is: waiting to be sent (typing), being sent, sent with no answer yet, saved in Canvas, or refused. */
export type SaveState = 'waiting' | 'saving' | 'unanswered' | 'saved' | { error: string };

/** How long typing has to pause before the answer is sent. */
export const TYPING_PAUSE_MS = 800;
/** How long Canvas gets to answer a save before the next one goes. */
export const SAVE_LIMIT_MS = 10_000;
/** A request with no answer after this long is not coming any more: so a Submit waits for one this long at most. */
const GONE_MS = 60_000;
/** How long the student's own hand-in goes on with the answers in all. */
const FLUSH_LIMIT_MS = 30_000;

class Late extends Error {}

/** The promise's result, or a rejection once `ms` have passed: a request that hangs must not hold up the hand-in. */
export function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let cancel = () => {};
  const late = new Promise<never>((_, reject) => {
    cancel = steadyTimeout(() => reject(new Late(t('Canvas did not answer.'))), ms);
  });
  return Promise.race([promise, late]).finally(() => cancel());
}

const idOf = (w: QuizAnswerWrite) => String(w.id);

/**
 * Saves answers in the open attempt as the student gives them, one request at a time for the whole attempt: Canvas
 * writes all the attempt's answers back on each save, so two at once can undo each other (docs/canvas-quirks.md, "The
 * end of a quiz"). What is given while a request is on its way goes together in the next one, each question's newest
 * answer only. A request that hangs holds the others up for SAVE_LIMIT_MS at most; then it is late, not gone, and may
 * still undo what goes beside it. So an answer only counts as Canvas's once a request that nothing ran beside has taken it.
 *
 * - `flush`, for the student's hand-in: waits for late requests, sends every answer given here once more, and resolves
 *   with the ids Canvas lacks or may lack. `waiting` meanwhile: Canvas has not answered for a while.
 * - `retry`: what waits for typing to pause goes now, and refused answers again.
 * - `lastChance`, for when the time is up: never waits longer than it is told to, and nothing is sent after it.
 * - `other`: a flag's write, in turn with the answers.
 * - `notTaken`: the questions whose newest answer Canvas refused or was never sent. `unsure`: those where it may have an
 *   earlier one, as a request was given up on.
 * - `slowest`: how long a save took at most, in this attempt.
 *
 * What is still waiting when the page closes is sent then.
 */
export function useAnswerSaver(attempt: QuizAttempt) {
  const api = useApi();
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [waiting, setWaiting] = useState(false);
  // Each question's newest answer given on this page, and the newest one Canvas took.
  const given = useRef(new Map<string, QuizAnswerWrite>());
  const taken = useRef(new Map<string, QuizAnswerWrite>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ready = useRef(new Set<string>()); // to go in the next request
  const failed = useRef(new Set<string>());
  const lane = useRef<Promise<unknown> | null>(null); // the work under way: saves, or a flush
  const drainWaits = useRef(false);
  const open = useRef(new Map<Promise<unknown>, { alone: boolean }>()); // requests on their way, late ones too
  const doubtful = useRef(new Set<string>()); // answers in a late request, or in one that another ran beside
  const mended = useRef(new Set<string>()); // doubtful answers sent once more already
  const flushing = useRef(false);
  const savedAt = useRef(new Map<string, number>());
  const slow = useRef(0);
  const closed = useRef(false);
  const over = useRef(false); // the last chance is over: what lands now may come after the hand-in, and not count
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const mark = (id: string, state: SaveState) => setStates((s) => ({ ...s, [id]: state }));
  const refuse = (id: string, err: unknown) => {
    failed.current.add(id);
    mark(id, { error: err instanceof Error ? err.message : String(err) });
  };
  const unanswered = (id: string) => {
    doubtful.current.add(id);
    failed.current.add(id);
    mark(id, 'unanswered');
  };
  /** Canvas may have an earlier answer: not "Saved" until it has gone once more. */
  const doubt = (id: string) => {
    doubtful.current.add(id);
    mark(id, 'saving');
  };
  const missing = (id: string) => taken.current.get(id) !== given.current.get(id);

  const lacks = (id: string) => missing(id) || doubtful.current.has(id);

  // Once nothing is on its way any more, the answers that may have been undone go once more, and again only when others
  // came into doubt since: a Canvas that is always slow is not asked for ever. (A flush and the last chance see to them themselves.)
  const mendRef = useRef(() => {});
  mendRef.current = () => {
    if (open.current.size || flushing.current || closed.current || !doubtful.current.size) return;
    const again = [...doubtful.current].some((id) => !mended.current.has(id));
    for (const id of doubtful.current) {
      if (!again) {
        if (!failed.current.has(id)) refuse(id, t('Canvas did not save that.'));
        continue;
      }
      mended.current.add(id);
      ready.current.add(id);
    }
    drain();
  };

  /** Starts a request, and keeps track of what runs beside it. `landed` is told which answers this one
   *  may have undone, writing back what it had read: those saved since it began. Null when nothing ran beside it. */
  const start = useCallback((write: () => Promise<unknown>, landed: (undone: string[] | null) => void): Promise<void> => {
    const own = { alone: open.current.size === 0 };
    for (const other of open.current.values()) other.alone = false;
    const began = Date.now();
    const answer = write();
    open.current.set(answer, own);
    const gone = setTimeout(() => {
      open.current.delete(answer);
      own.alone = false;
      mendRef.current();
    }, GONE_MS);
    const settled = () => {
      clearTimeout(gone);
      open.current.delete(answer);
      slow.current = Math.max(slow.current, Date.now() - began);
    };
    return answer.then(
      () => {
        settled();
        if (!over.current) landed(own.alone ? null : [...savedAt.current].filter(([, at]) => at >= began).map(([id]) => id));
        mendRef.current();
      },
      (err: unknown) => {
        settled();
        mendRef.current();
        throw err;
      },
    );
  }, []);

  /** Waits until nothing is on its way, for `ms` at most. */
  const quiet = useCallback(async (ms: number) => {
    if (open.current.size) await within(ms, Promise.allSettled([...open.current.keys()])).catch(() => {});
  }, []);

  /** One request. An error is only marked when it carried one answer, or is late: else each is tried alone. */
  const put = useCallback(
    async (writes: QuizAnswerWrite[], ms: number): Promise<'taken' | 'refused' | 'late'> => {
      const newest = (w: QuizAnswerWrite) => given.current.get(idOf(w)) === w;
      for (const w of writes) if (lacks(idOf(w)) && newest(w)) mark(idOf(w), 'saving');
      const sent = start(
        () => api.answerQuizQuestions(attemptRef.current, writes),
        (undone) => {
          for (const id of undone ?? []) doubt(id);
          for (const w of writes) {
            taken.current.set(idOf(w), w);
            savedAt.current.set(idOf(w), Date.now());
            if (!newest(w)) continue;
            failed.current.delete(idOf(w));
            if (undone) {
              doubt(idOf(w));
              continue;
            }
            doubtful.current.delete(idOf(w));
            mended.current.delete(idOf(w));
            mark(idOf(w), 'saved');
          }
        },
      );
      try {
        await within(ms, sent);
        return 'taken';
      } catch (err) {
        const late = err instanceof Late;
        for (const w of late || writes.length === 1 ? writes : []) {
          if (!newest(w) || !lacks(idOf(w))) continue; // a newer answer replaces it, or Canvas has it
          if (late) unanswered(idOf(w));
          else refuse(idOf(w), err);
        }
        return late ? 'late' : 'refused';
      }
    },
    [api, start],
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
      inTurn(() =>
        within(
          SAVE_LIMIT_MS,
          start(write, (undone) => {
            for (const id of undone ?? []) doubt(id);
          }),
        ),
      ),
    [inTurn, start],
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
        if ((await put(writes, SAVE_LIMIT_MS)) !== 'refused' || writes.length === 1) continue;
        // One of them spoils the request: each alone, unless a newer answer came meanwhile (it goes by itself).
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
      doubtful.current.delete(id); // about the answer before
      mended.current.delete(id);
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

  /** The same promise; `waiting` shows once it has taken `ms`. */
  const slowly = useCallback(async <T,>(ms: number, promise: Promise<T>): Promise<T> => {
    const handle = setTimeout(() => setWaiting(true), ms);
    try {
      return await promise;
    } finally {
      clearTimeout(handle);
      setWaiting(false);
    }
  }, []);

  /**
   * Every answer given here in one request, those Canvas took too, which mends what was undone; those it refused before
   * in another, so that they do not spoil it. If Canvas refuses a request, each answer it may lack alone. A late request
   * ends it: anything sent beside it could be undone by it, or undo it.
   */
  const sendAll = useCallback(
    async (ms: number, eachMs: number, stop: () => boolean): Promise<void> => {
      const until = Date.now() + ms;
      const next = async (writes: QuizAnswerWrite[]) => {
        const left = until - Date.now();
        return left <= 0 || stop() ? 'late' : slowly(SAVE_LIMIT_MS, put(writes, eachMs || left));
      };
      const all = [...given.current];
      const refused = all.filter(([id]) => failed.current.has(id));
      for (const group of [all.filter(([id]) => !failed.current.has(id)), refused]) {
        if (!group.length) continue;
        const result = await next(group.map(([, w]) => w));
        if (result === 'late') return;
        if (result === 'taken' || group.length === 1) continue;
        for (const [id, w] of group) if (lacks(id) && (await next([w])) === 'late') return;
      }
    },
    [put, slowly],
  );

  const flush = useCallback(
    () =>
      inTurn(async (): Promise<string[]> => {
        flushing.current = true;
        do {
          // Nothing goes beside a late request here: the attempt is only handed in with answers it cannot undo.
          if (open.current.size) await slowly(0, quiet(GONE_MS));
          stopWaiting();
          ready.current.clear(); // all of them go
          await sendAll(FLUSH_LIMIT_MS, GONE_MS, () => closed.current);
        } while (!closed.current && timers.current.size + ready.current.size > 0); // answers given meanwhile
        flushing.current = false;
        const lost = [...given.current.keys()].filter(lacks);
        for (const id of lost) {
          if (doubtful.current.has(id)) unanswered(id);
          else if (!failed.current.has(id)) refuse(id, t('Canvas did not save that.'));
        }
        return lost;
      }),
    [inTurn, quiet, sendAll, slowly, stopWaiting],
  );

  const lastChance = useCallback(
    async (ms: number): Promise<void> => {
      closed.current = true; // what is in turn stops after the request on its way
      const until = Date.now() + ms;
      stopWaiting();
      ready.current.clear();
      await quiet(ms / 2); // half for what is on its way, half for the answers
      await sendAll(until - Date.now(), 0, () => false);
      over.current = true;
      for (const id of given.current.keys()) if (lacks(id)) mark(id, { error: t('Canvas did not save that.') });
    },
    [quiet, sendAll, stopWaiting],
  );

  const notTaken = useCallback(() => [...given.current.keys()].filter((id) => missing(id) && !doubtful.current.has(id)), []);
  const unsure = useCallback(() => [...given.current.keys()].filter((id) => doubtful.current.has(id)), []);
  const slowest = useCallback(() => slow.current, []);

  // Leaving the page: what is still waiting for typing to pause goes now.
  useEffect(
    () => () => {
      stopWaiting();
      drain();
    },
    [drain, stopWaiting],
  );

  return useMemo(() => ({ states, waiting, save, flush, retry, other, lastChance, notTaken, unsure, slowest }), [states, waiting, save, flush, retry, other, lastChance, notTaken, unsure, slowest]);
}
