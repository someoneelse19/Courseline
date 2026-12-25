import { useCallback, useEffect, useRef, useState } from 'react';
import type { QuizAttempt } from '../../api/canvas';
import { CanvasApiError } from '../../api/client';
import type { Quiz, QuizSubmission } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { t, tn } from '../../i18n';
import { steadyTimeout } from '../../lib/steadyTimer';
import { isLate, isRefusal, within, type Attempted, type useAnswerSaver } from './useAnswerSaver';

// Handing an attempt in. By the student: a refused answer stops it, there is still time to correct it. When the time is
// up: always, with what Canvas took. What Canvas allows at the end is in docs/canvas-quirks.md ("The end of a quiz").

/** From this long before the hand-in, what is typed is sent without waiting for a pause, and refused answers again. */
const HURRY_MS = 10_000;
/** The answers' last try once a time limit has run out: Canvas still takes answers and the hand-in for some minutes. */
const LAST_CHANCE_MS = 10_000;
/**
 * When the quiz closes at that moment Canvas refuses everything after it, so the hand-in starts this long before: 6
 * seconds, or more where saves have been slow in this attempt. There must be time for a save on its way, the answers'
 * last request and the hand-in itself.
 */
const beforeClosing = (slowestMs: number) => Math.min(15_000, Math.max(6000, Math.ceil((3 * slowestMs + 1500) / 1000) * 1000));
/** The part of it that is left for the hand-in itself. */
const forHandIn = (slowestMs: number, early: number) => Math.min(early / 3, Math.max(2000, slowestMs + 500));
/** How long Canvas gets to answer a hand-in, or whether the attempt is handed in. */
const ANSWER_MS = 10_000;
/** How long the student's own hand-in may take before they can submit again: a second one is harmless, Canvas refuses it. */
const OWN_LIMIT_MS = 30_000;
/** The pauses between tries at handing in; after them the student is told, and it goes on at the last one's pace. */
const PAUSES_MS = [1000, 2000, 4000, 8000];
const SLOW_PAUSE_MS = 30_000;

const asError = (err: unknown) => (err instanceof Error ? err : new Error(String(err)));

/** Whether the quiz closes as the attempt ends (or so soon after it that nothing could be sent in between). */
export function closesAtEnd(quiz: Pick<Quiz, 'lock_at' | 'time_limit'>, endAt: string | null | undefined): boolean {
  if (!endAt) return false;
  if (!quiz.time_limit) return true; // nothing else ends an attempt: the quiz's or the course's last day
  return !!quiz.lock_at && Date.parse(quiz.lock_at) - Date.parse(endAt) < LAST_CHANCE_MS + ANSWER_MS;
}

type Options = {
  courseId: number;
  quizId: number;
  quiz: Quiz;
  endAt: string | null | undefined;
  attempt: QuizAttempt;
  saver: ReturnType<typeof useAnswerSaver>;
  /** Milliseconds left; null when there is no end, or Canvas has not said. */
  timeLeft: number | null;
  /** Once, when the attempt is handed in. `forTime`: because the time was up. Some answers may not be in it. */
  onHandedIn: (result: QuizSubmission, forTime: boolean) => void;
};

export function useHandIn({ courseId, quizId, quiz, endAt, attempt, saver, timeLeft, onHandedIn }: Options) {
  const api = useApi();
  const [handingIn, setHandingIn] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [problem, setProblem] = useState<Error | null>(null);
  const forTime = useRef(false);
  const finished = useRef(false);
  const onItsWay = useRef(false);
  const own = useRef<Attempted['handIn']>(null); // the student's hand-in, while Canvas has not answered it
  const onHandedInRef = useRef(onHandedIn);
  onHandedInRef.current = onHandedIn;
  const saverRef = useRef(saver);
  saverRef.current = saver;
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  const finish = useCallback((result: QuizSubmission) => {
    if (finished.current) return;
    finished.current = true;
    saverRef.current.handedIn();
    onHandedInRef.current(result, forTime.current);
  }, []);

  /**
   * The attempt as Canvas has it, if it is handed in: by a request whose answer was lost, or by Canvas itself. `err`: what
   * it said to a hand-in; "already complete" is enough, also when the attempt cannot be read.
   */
  const alreadyIn = useCallback(
    async (err?: unknown): Promise<QuizSubmission | null> => {
      const said = err instanceof Error && /already complete/i.test(err.message);
      const complete = said ? ({ id: attempt.submissionId, attempt: attempt.attempt, workflow_state: 'complete' } as QuizSubmission) : null;
      try {
        // Asking also makes Canvas hand in an attempt whose time is over, soon after.
        const subs = await within(ANSWER_MS, api.getMyQuizSubmissions(courseId, quizId));
        return subs.find((s) => s.attempt === attempt.attempt && (s.workflow_state === 'complete' || s.workflow_state === 'pending_review')) ?? complete;
      } catch {
        return complete;
      }
    },
    [api, attempt, courseId, quizId],
  );

  /** Waits for the student's hand-in, OWN_LIMIT_MS from when it was sent; then asks whether Canvas has it, else they can submit again. */
  const settle = useCallback(
    async (handIn: NonNullable<Attempted['handIn']>) => {
      const { shared } = saverRef.current;
      own.current = handIn;
      onItsWay.current = true;
      setHandingIn(true);
      handIn.request.then(finish, () => {}); // also when its answer comes after the wait for it
      try {
        await within(Math.min(OWN_LIMIT_MS, Math.max(0, handIn.sentAt + OWN_LIMIT_MS - Date.now())), handIn.request);
      } catch (err) {
        if (shared.current.handIn === handIn) shared.current.handIn = null; // a page opened from now on need not wait for it
        // Only Canvas's own no is sure: it may have taken one whose answer was lost, or was not Canvas's.
        if (!(err instanceof CanvasApiError) || !isRefusal(err)) shared.current.mayBeIn = true;
        if (forTime.current || finished.current) return;
        const result = await alreadyIn(err);
        if (result) return finish(result);
        if (forTime.current || finished.current) return;
        setProblem(isLate(err) ? new Error(t('Canvas has not confirmed that the quiz is submitted. Your answers are saved. Submit again.')) : asError(err));
        setHandingIn(false);
      } finally {
        own.current = null;
        onItsWay.current = false;
      }
    },
    [alreadyIn, finish],
  );

  // Handed in from an earlier page of this attempt, whose answer had not come when the student left: this one waits for it.
  useEffect(() => {
    const { handIn } = saverRef.current.shared.current;
    if (handIn) void settle(handIn);
  }, [settle]);

  /** The student hands it in. Never two at once, and once the time is up that hand-in takes over. */
  const handIn = async () => {
    if (onItsWay.current || forTime.current) return;
    onItsWay.current = true;
    setHandingIn(true);
    setProblem(null);
    try {
      // Else Canvas would refuse the answers of an attempt it has already, and the student could never submit.
      const result = saver.shared.current.mayBeIn && (await alreadyIn());
      if (result) return finish(result);
      if (forTime.current || finished.current) return;
      const lost = await saver.flush();
      if (forTime.current || finished.current || saver.replaced()) return;
      // Those Canvas refused come first; else those it has not answered for, which it may have.
      const missing = saver.notTaken().length;
      if (missing) throw new Error(tn(missing, 'Canvas did not save 1 answer. Look at the question marked in red, then submit again.', 'Canvas did not save {n} answers. Look at the questions marked in red, then submit again.'));
      if (lost.length)
        throw new Error(
          tn(
            lost.length,
            'Canvas has not answered yet for 1 question, so it may not have your last answer to it. Submit again in a moment.',
            'Canvas has not answered yet for {n} questions, so it may not have your last answers to them. Submit again in a moment.',
          ),
        );
      const sent = { request: api.completeQuizAttempt(courseId, quizId, attempt), sentAt: Date.now() };
      saver.shared.current.handIn = sent;
      await settle(sent);
    } catch (err) {
      if (forTime.current || finished.current) return;
      setProblem(asError(err));
      setHandingIn(false);
    } finally {
      onItsWay.current = false;
    }
  };

  const handInForTime = async (lastChanceMs: number) => {
    forTime.current = true;
    setTimeUp(true);
    setHandingIn(true);
    setProblem(null);
    // The student's own hand-in gets what is left of its ten seconds; when the quiz closes, no more than half the time the answers have.
    const asked = Date.now();
    if (own.current) await within(Math.max(0, Math.min(own.current.sentAt + ANSWER_MS - asked, closing ? lastChanceMs / 2 : ANSWER_MS)), own.current.request).catch(() => {});
    if (finished.current) return;
    await saver.lastChance(closing ? lastChanceMs - (Date.now() - asked) : lastChanceMs);
    if (finished.current) return;
    if (saver.replaced()) return; // its time is up as well
    for (let i = 0; !finished.current; i++) {
      try {
        const request = api.completeQuizAttempt(courseId, quizId, attempt);
        request.then(finish, () => {}); // also when its answer comes after the wait for it
        await within(ANSWER_MS, request);
        return;
      } catch (err) {
        const result = await alreadyIn(err);
        if (result) return finish(result);
        if (i >= PAUSES_MS.length) {
          if (!onPage.current) return;
          setProblem(asError(err));
        }
        await new Promise<void>((resolve) => steadyTimeout(resolve, PAUSES_MS[i] ?? SLOW_PAUSE_MS));
      }
    }
  };

  const closing = closesAtEnd(quiz, endAt);
  const early = useRef(beforeClosing(0));
  // Not in the last seconds: the clock must not jump then.
  if (closing && (timeLeft ?? Infinity) - early.current > HURRY_MS) early.current = beforeClosing(saver.slowest());
  const left = timeLeft == null ? Infinity : timeLeft - (closing ? early.current : 0);
  const hurry = left <= HURRY_MS;
  useEffect(() => {
    if (left <= 0 && !forTime.current) void handInForTime(closing ? early.current - forHandIn(saver.slowest(), early.current) : LAST_CHANCE_MS);
  });
  const { retry } = saver;
  useEffect(() => {
    if (hurry && !forTime.current) retry();
  }, [hurry, retry]);

  return { handIn, handingIn, timeUp, closing, problem, hurry, early: early.current, timeLeft: timeLeft == null ? null : left };
}

/** Under the clock when the attempt ends with the quiz: the time shown is the time there is to answer. */
export const closingText = (early: number) => t('The quiz closes {n} seconds after that. Courseline submits it before, because Canvas takes nothing once it is closed.', { n: early / 1000 });

/** What the student sees while the attempt is handed in because the time is up. */
export const timeUpText = (closing: boolean) => (closing ? t('The quiz is closing. Submitting your answers…') : t('Time is up. Submitting your answers…'));
