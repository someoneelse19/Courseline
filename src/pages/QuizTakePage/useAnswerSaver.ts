import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAnswerWrite, QuizAttempt } from '../../api/canvas';
import { useApi } from '../../context/AuthContext';

/** Where one question's answer is: waiting to be sent (typing), being sent, saved in Canvas, or refused. */
export type SaveState = 'waiting' | 'saving' | 'saved' | { error: string };

/** How long typing has to pause before the answer is sent. */
export const TYPING_PAUSE_MS = 800;

/**
 * Saves answers in the open attempt as the student gives them, each question on its own: one request in flight per
 * question, and while one is, only the newest answer waits behind it (so a slow request never overwrites a newer
 * answer). `flush` sends whatever is waiting and resolves when every answer is saved, with the ids Canvas refused (they
 * are tried again on the next flush). What is still waiting when the page closes is sent then.
 */
export function useAnswerSaver(attempt: QuizAttempt) {
  const api = useApi();
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const waiting = useRef(new Map<string, QuizAnswerWrite>());
  const failed = useRef(new Map<string, QuizAnswerWrite>());
  const flying = useRef(new Map<string, Promise<void>>());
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

  // Leaving the page: what is still waiting for typing to pause goes now.
  useEffect(
    () => () => {
      for (const handle of timers.current.values()) clearTimeout(handle);
      timers.current.clear();
      for (const id of [...waiting.current.keys()]) send(id);
    },
    [send],
  );

  return useMemo(() => ({ states, save, flush }), [states, save, flush]);
}
