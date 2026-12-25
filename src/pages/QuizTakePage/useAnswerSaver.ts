import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useUnsent } from '../../context/TrailContext';
import type { QuizAnswerWrite, QuizAttempt } from '../../api/canvas';
import type { QuizSubmission } from '../../api/types';
import { CanvasApiError } from '../../api/client';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';
import { passed, steadyTimeout } from '../../lib/steadyTimer';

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
/** Whether `within` gave up waiting, rather than the request failing. */
export const isLate = (err: unknown) => err instanceof Late;

/** Whether Canvas said no, rather than failing or being unreachable: asking again gives the same. */
export const isRefusal = (err: unknown) => !(err instanceof CanvasApiError) || (err.status >= 400 && err.status < 500 && err.kind !== 'rate_limit');

/** The promise's result, or a rejection once `ms` have passed: a request that hangs must not hold up the hand-in. */
export function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let cancel = () => {};
  const late = new Promise<never>((_, reject) => {
    cancel = steadyTimeout(() => reject(new Late(t('Canvas did not answer.'))), ms);
  });
  return Promise.race([promise, late]).finally(() => cancel());
}

const idOf = (w: QuizAnswerWrite) => String(w.id);

/** What outlives the page: a student can leave the attempt while a save is still on its way, and come back or not. */
export interface Attempted {
  open: Map<Promise<unknown>, { alone: boolean }>; // requests on their way, late ones too
  /** The page that has the attempt: the one that shows it, or the one left last, which still mends what a late save undoes. */
  page: {
    /** A request ended, and since when it may have undone answers. */
    ended: (undoneSince: number | null) => void;
    /** For the next page: the answers Canvas may lack, and those it took only after `readAt`. */
    kept: (readAt: number) => Map<string, QuizAnswerWrite>;
  } | null;
  /** The student's hand-in, until it fails or is given up on: a page opened meanwhile waits for it. */
  handIn: { request: Promise<QuizSubmission>; sentAt: number } | null;
  /** A hand-in was given up on, or failed without a refusal: Canvas may have taken it. */
  mayBeIn: boolean;
}
const attempts = new Map<string, Attempted>();
const attemptedOf = (a: QuizAttempt): Attempted => {
  const key = `${a.submissionId}.${a.attempt}`;
  let it = attempts.get(key);
  if (!it) attempts.set(key, (it = { open: new Map(), page: null, handIn: null, mayBeIn: false }));
  return it;
};
/** For tests: as after a reload. */
export const forgetAttempts = () => attempts.clear();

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
 * - `replaced`: the student left and came back, and another page has the attempt now: this one leaves the hand-in to it.
 * - `handedIn`: tells it that nothing is to be sent any more. `endsAt`, when the time is over, does so for a page left.
 * - `slowest`: how long a save took at most, in this attempt.
 *
 * What is still waiting when the page closes is sent then. The page left goes on mending, but sends nothing more once
 * another has the attempt: its answers may be older. The new page starts with the answers Canvas may lack (`kept`) and sends them itself; also with those it took
 * only after `readAt`, when the page began to read the questions, as they may show the answers from before.
 */
export function useAnswerSaver(attempt: QuizAttempt, readAt: number, endsAt = Infinity) {
  const api = useApi();
  const shared = useRef<Attempted>(null as never);
  shared.current ??= attemptedOf(attempt);
  const [kept] = useState(() => shared.current.page?.kept(readAt) ?? new Map<string, QuizAnswerWrite>());
  const [states, setStates] = useState<Record<string, SaveState>>(() => Object.fromEntries([...kept.keys()].map((id) => [id, 'saving'])));
  // Said at the sign-in form, should the sign-in end with answers Canvas lacks (lib/unsent.ts).
  const unsent = useUnsent();
  useEffect(() => unsent?.set(`quiz ${attempt.submissionId}.${attempt.attempt}`, () => !!shared.current.page?.kept(Infinity).size), [unsent, attempt.submissionId, attempt.attempt]);
  const [waiting, setWaiting] = useState(false);
  // Each question's newest answer given on this page, and the newest one Canvas took.
  const given = useRef(new Map(kept));
  const taken = useRef(new Map<string, QuizAnswerWrite>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ready = useRef(new Set<string>()); // to go in the next request
  const failed = useRef(new Set<string>());
  const lane = useRef<Promise<unknown> | null>(null); // the work under way: saves, or a flush
  const drainWaits = useRef(false);
  const doubtful = useRef(new Set(kept.keys())); // answers in a late request, or in one that another ran beside
  const mended = useRef(new Set<string>()); // doubtful answers sent once more already
  const suspects = useRef(new Set<string>()); // of a refused request with several answers: each goes alone, to find the one at fault
  const refusals = useRef(new Map<string, { write: QuizAnswerWrite; err: unknown }>()); // answers Canvas refused on their own
  const busy = useRef(false); // sending what is ready, or a flush
  const savedAt = useRef(new Map<string, number>());
  const slow = useRef(0);
  const closed = useRef(false);
  const over = useRef(false); // the last chance is over: what lands now may come after the hand-in, and not count
  const endRef = useRef(endsAt);
  endRef.current = endsAt;
  /** Nothing more is sent: the attempt is handed in, or its time is over (which a page left is not told). */
  const ended = () => closed.current || passed() >= endRef.current;
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const mark = (id: string, state: SaveState) => setStates((s) => ({ ...s, [id]: state }));
  const refuse = (id: string, err: unknown) => {
    failed.current.add(id);
    mark(id, { error: err instanceof Error ? err.message : String(err) });
  };
  const unanswered = (id: string) => {
    const refusal = refusals.current.get(id);
    if (refusal && refusal.write === given.current.get(id)) return refuse(id, refusal.err); // Canvas said no to this one before
    doubtful.current.add(id);
    failed.current.add(id);
    mark(id, 'unanswered');
  };
  /** Canvas refused the answer on its own: that is certain, whatever came before. */
  const reject = (id: string, err: unknown) => {
    if (isRefusal(err)) refusals.current.set(id, { write: given.current.get(id)!, err });
    suspects.current.delete(id);
    doubtful.current.delete(id);
    taken.current.delete(id);
    refuse(id, err);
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
    if (shared.current.open.size || busy.current || ended() || !doubtful.current.size) return;
    const suspect = [...suspects.current].find((id) => doubtful.current.has(id));
    if (suspect !== undefined) {
      suspects.current.delete(suspect);
      mended.current.add(suspect);
      ready.current.add(suspect);
      return drain(); // the next one when this one has its answer
    }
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

  /** The student came back, and another page shows the attempt: this one must not send older answers over its. */
  const me = useRef<Attempted['page']>(null);
  const replaced = useCallback(() => shared.current.page !== me.current, []);

  /** Starts a request, and keeps track of what runs beside it. `landed` is told whether nothing did. */
  const start = useCallback((write: () => Promise<unknown>, landed: (alone: boolean) => void, failedWith: (err: unknown) => void): Promise<void> => {
    const { open } = shared.current;
    const own = { alone: open.size === 0 };
    for (const other of open.values()) other.alone = false;
    const began = passed();
    const answer = write();
    open.set(answer, own);
    const gone = setTimeout(() => {
      open.delete(answer);
      own.alone = false;
      shared.current.page?.ended(null);
    }, GONE_MS);
    const settled = () => {
      clearTimeout(gone);
      open.delete(answer);
      slow.current = Math.max(slow.current, passed() - began);
    };
    return answer.then(
      () => {
        settled();
        if (!over.current) landed(own.alone);
        // It wrote back what it had read, so it may have undone what was saved since it began.
        shared.current.page?.ended(own.alone ? null : began);
      },
      (err: unknown) => {
        settled();
        failedWith(err);
        shared.current.page?.ended(null);
        throw err;
      },
    );
  }, []);

  /** Waits until nothing is on its way, for `ms` at most. */
  const quiet = useCallback(async (ms: number) => {
    const { open } = shared.current;
    if (open.size) await within(ms, Promise.allSettled([...open.keys()])).catch(() => {});
  }, []);

  /** One request. An error is only marked when it carried one answer, or is late: else each is tried alone. */
  const put = useCallback(
    async (writes: QuizAnswerWrite[], ms: number): Promise<'taken' | 'refused' | 'late'> => {
      const newest = (w: QuizAnswerWrite) => given.current.get(idOf(w)) === w;
      for (const w of writes) if (lacks(idOf(w)) && newest(w)) mark(idOf(w), 'saving');
      let late = false;
      const sent = start(
        () => api.answerQuizQuestions(attemptRef.current, writes),
        (alone) => {
          for (const w of writes) {
            taken.current.set(idOf(w), w);
            savedAt.current.set(idOf(w), passed());
            if (!newest(w)) continue;
            failed.current.delete(idOf(w));
            if (!alone) {
              doubt(idOf(w));
              continue;
            }
            doubtful.current.delete(idOf(w));
            mended.current.delete(idOf(w));
            mark(idOf(w), 'saved');
          }
        },
        (err) => {
          if (!late) return; // seen to below
          // A refusal counts however late it comes. Of several answers, one may be at fault.
          for (const w of writes) {
            const id = idOf(w);
            if (!newest(w) || !lacks(id)) continue;
            if (writes.length > 1) isRefusal(err) && suspects.current.add(id);
            else if (isRefusal(err) || mended.current.has(id)) reject(id, err);
          }
        },
      );
      try {
        await within(ms, sent);
        return 'taken';
      } catch (err) {
        late = err instanceof Late;
        for (const w of late || writes.length === 1 ? writes : []) {
          if (!newest(w) || !lacks(idOf(w))) continue; // a newer answer replaces it, or Canvas has it
          if (late) unanswered(idOf(w));
          else reject(idOf(w), err);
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
          start(write, () => {}, () => {}),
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
      busy.current = true;
      const stop = () => ended() || replaced();
      while (ready.current.size && !stop()) {
        const writes = [...ready.current].map((id) => given.current.get(id)!);
        ready.current.clear();
        if ((await put(writes, SAVE_LIMIT_MS)) !== 'refused' || writes.length === 1) continue;
        // One of them spoils the request: each alone, unless a newer answer came meanwhile (it goes by itself).
        for (const w of writes) if (!stop() && given.current.get(idOf(w)) === w && !ready.current.has(idOf(w))) await put([w], SAVE_LIMIT_MS);
      }
      busy.current = false;
      if (!replaced()) mendRef.current();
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
      suspects.current.delete(id);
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
      const until = passed() + ms;
      const next = async (writes: QuizAnswerWrite[]) => {
        const left = until - passed();
        return left <= 0 || stop() ? 'late' : slowly(SAVE_LIMIT_MS, put(writes, eachMs || left));
      };
      const all = [...given.current];
      const refused = all.filter(([id]) => failed.current.has(id));
      for (const group of [all.filter(([id]) => !failed.current.has(id)), refused]) {
        if (!group.length) continue;
        const result = await next(group.map(([, w]) => w));
        if (result === 'late') return;
        if (result === 'taken' || group.length === 1) continue;
        for (const [id, w] of group) {
          if (!lacks(id) || (await next([w])) !== 'late') continue;
          // No time for the rest: whether Canvas would take them is not known.
          if (!stop()) for (const [other] of group) if (lacks(other) && !failed.current.has(other)) [doubtful, suspects].forEach((set) => set.current.add(other));
          return;
        }
      }
    },
    [put, slowly],
  );

  const flush = useCallback(
    () =>
      inTurn(async (): Promise<string[]> => {
        busy.current = true;
        const stop = () => closed.current || replaced();
        do {
          // Nothing goes beside a late request here: the attempt is only handed in with answers it cannot undo.
          if (shared.current.open.size) await slowly(0, quiet(GONE_MS));
          stopWaiting();
          ready.current.clear(); // all of them go
          await sendAll(FLUSH_LIMIT_MS, GONE_MS, stop);
        } while (!stop() && timers.current.size + ready.current.size > 0); // answers given meanwhile
        busy.current = false;
        const lost = [...given.current.keys()].filter(lacks);
        for (const id of lost) {
          if (doubtful.current.has(id)) unanswered(id);
          else if (!failed.current.has(id)) refuse(id, t('Canvas did not save that.'));
        }
        if (suspects.current.size && !replaced()) mendRef.current(); // while the student looks at what is wrong
        return lost;
      }),
    [inTurn, quiet, sendAll, slowly, stopWaiting],
  );

  const lastChance = useCallback(
    async (ms: number): Promise<void> => {
      closed.current = true; // what is in turn stops after the request on its way
      const until = passed() + ms;
      stopWaiting();
      ready.current.clear();
      await quiet(ms / 2); // half for what is on its way, half for the answers
      await sendAll(until - passed(), 0, replaced);
      over.current = true;
      for (const id of given.current.keys()) if (lacks(id)) mark(id, { error: t('Canvas did not save that.') });
    },
    [quiet, sendAll, stopWaiting],
  );

  const notTaken = useCallback(() => [...given.current.keys()].filter((id) => missing(id) && !doubtful.current.has(id)), []);
  const unsure = useCallback(() => [...given.current.keys()].filter((id) => doubtful.current.has(id)), []);
  const handedIn = useCallback(() => {
    closed.current = over.current = true;
  }, []);
  const slowest = useCallback(() => slow.current, []);

  // Leaving the page: what is still waiting for typing to pause goes now.
  useEffect(() => {
    shared.current.page = me.current = {
      ended: (undoneSince) => {
        if (undoneSince !== null && !over.current) for (const [id, at] of savedAt.current) if (at >= undoneSince) doubt(id);
        mendRef.current();
      },
      kept: (since) => new Map(over.current ? [] : [...given.current].filter(([id]) => lacks(id) || (savedAt.current.get(id) ?? 0) >= since)),
    };
    mendRef.current(); // what an earlier page of this attempt left
    return () => {
      stopWaiting();
      drain();
    };
  }, [drain, stopWaiting]);

  return useMemo(() => ({ states, waiting, kept, save, flush, retry, other, lastChance, notTaken, unsure, replaced, handedIn, shared, slowest }), [states, waiting, kept, save, flush, retry, other, lastChance, notTaken, unsure, replaced, handedIn, shared, slowest]);
}
