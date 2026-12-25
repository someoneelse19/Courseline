import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAnswerWrite, QuizAttempt } from '../../api/canvas';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';

/** Where one question's answer is: waiting to be sent (typing), being sent, saved in Canvas, or refused. */
export type SaveState = 'waiting' | 'saving' | 'saved' | { error: string };

/** How long typing has to pause before the answer is sent. */
export const TYPING_PAUSE_MS = 800;

/** The promise's result, or a rejection once `ms` have passed: a request that hangs must not hold up the hand-in. */
export function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(t('Canvas did not answer.'))), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * Saves answers in the open attempt as the student gives them, each question on its own: one request in flight per
 * question, and while one is, only the newest answer waits behind it (so a slow request never overwrites a newer
 * answer). `flush` sends whatever is waiting and resolves when every answer is saved, with the ids Canvas refused (they
 * are tried again on the next flush). What is still waiting when the page closes is sent then. `lastChance` is for when the
 * time is up: it never waits longer than it is told to, and `notTaken` says afterwards which newest answers Canvas lacks.
 */
export function useAnswerSaver(attempt: QuizAttempt) {
  const api = useApi();
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const waiting = useRef(new Map<string, QuizAnswerWrite>());
  const failed = useRef(new Map<string, QuizAnswerWrite>());
  const flying = useRef(new Map<string, Promise<void>>());
  // Each question's newest answer given on this page, and the newest one Canvas took.
  const given = useRef(new Map<string, QuizAnswerWrite>());
  const taken = useRef(new Map<string, QuizAnswerWrite>());
  const closed = useRef(false);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const mark = (id: string, state: SaveState) => setStates((s) => ({ ...s, [id]: state }));

  const send = useCallback(
    (id: string): void => {
      const write = waiting.current.get(id);
      if (!write || flying.current.has(id)) return; // in flight: the newest waits, and goes when it lands
      waiting.current.delete(id);
      failed.current.delete(id);
      mark(id, 'saving');
      const request = api
        .answerQuizQuestions(attemptRef.current, [write])
        .then(
          () => {
            taken.current.set(id, write);
            if (!waiting.current.has(id)) mark(id, 'saved');
          },
          (err: unknown) => {
            if (waiting.current.has(id)) return; // a newer answer replaces the refused one
            failed.current.set(id, write);
            mark(id, { error: err instanceof Error ? err.message : String(err) });
          },
        )
        .finally(() => {
          flying.current.delete(id);
          if (waiting.current.has(id)) send(id);
        });
      flying.current.set(id, request);
    },
    [api],
  );

  /** Keeps a question's answer to send: at once (`delayMs` 0), or once typing pauses. */
  const save = useCallback(
    (id: string, write: QuizAnswerWrite, delayMs: number) => {
      given.current.set(id, write);
      if (closed.current) return; // too late (an upload that ended after the time): `notTaken` tells
      waiting.current.set(id, write);
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      mark(id, 'waiting');
      if (delayMs <= 0) send(id);
      else
        timers.current.set(
          id,
          setTimeout(() => {
            timers.current.delete(id);
            send(id);
          }, delayMs),
        );
    },
    [send],
  );

  const flush = useCallback(async (): Promise<string[]> => {
    for (const handle of timers.current.values()) clearTimeout(handle);
    timers.current.clear();
    for (const [id, write] of failed.current) if (!waiting.current.has(id)) waiting.current.set(id, write);
    for (const id of [...waiting.current.keys()]) send(id);
    while (flying.current.size) await Promise.allSettled([...flying.current.values()]);
    return [...failed.current.keys()];
  }, [send]);

  /**
   * The time is up: every answer given here gets one more try, in at most `ms` altogether, and nothing is sent after it.
   * The answers go together in one request, those Canvas refused before in another, and only when Canvas refuses a
   * request, each of its answers alone. Never side by side: Canvas writes all the attempt's answers back on each save, so
   * two at once can undo each other. For that reason answers it already took go along too. An answer it refuses leaves
   * the earlier one in Canvas as it was.
   */
  const lastChance = useCallback(
    async (ms: number): Promise<void> => {
      closed.current = true;
      for (const handle of timers.current.values()) clearTimeout(handle);
      timers.current.clear();
      waiting.current.clear(); // `given` has them; what is in flight sends nothing after it
      const until = Date.now() + ms;
      const put = async (writes: QuizAnswerWrite[]): Promise<boolean> => {
        const left = until - Date.now();
        if (!writes.length || left <= 0) return false;
        const request = api.answerQuizQuestions(attemptRef.current, writes).then(() => {
          for (const w of writes) {
            taken.current.set(String(w.id), w);
            mark(String(w.id), 'saved');
          }
        });
        return within(Math.min(left, ms / 3), request).then(
          () => true,
          () => false,
        );
      };
      const missing = ([id, write]: [string, QuizAnswerWrite]) => taken.current.get(id) !== write;

      if (flying.current.size) await within(ms / 3, Promise.allSettled([...flying.current.values()])).catch(() => {});
      const all = [...given.current];
      const refused = all.filter(([id]) => failed.current.has(id));
      for (const group of [all.filter(([id]) => !failed.current.has(id)), refused]) {
        if (await put(group.map(([, write]) => write))) continue;
        if (group.length > 1) for (const one of group.filter(missing)) await put([one[1]]);
      }
      for (const [id] of [...given.current].filter(missing)) mark(id, { error: t('Canvas did not save that.') });
    },
    [api],
  );

  /** The questions whose newest answer Canvas has not taken. */
  const notTaken = useCallback(() => [...given.current].filter(([id, write]) => taken.current.get(id) !== write).map(([id]) => id), []);

  // Leaving the page: what is still waiting for typing to pause goes now.
  useEffect(
    () => () => {
      for (const handle of timers.current.values()) clearTimeout(handle);
      timers.current.clear();
      for (const id of [...waiting.current.keys()]) send(id);
    },
    [send],
  );

  return useMemo(() => ({ states, save, flush, lastChance, notTaken }), [states, save, flush, lastChance, notTaken]);
}
