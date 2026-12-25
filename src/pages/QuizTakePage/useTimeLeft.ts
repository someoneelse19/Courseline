import { useEffect, useState } from 'react';
import type { QuizSubmission } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { passed, steadyTimeout } from '../../lib/steadyTimer';

/** How long to wait for Canvas to say how much time is left before asking again; the second one when it is asked anew. */
const ASK_AGAIN_MS = 15_000;
const ASK_ANEW_MS = 5000;
/** The computer's clock and the time that passed differ by more than this: the clock was set, or the computer slept. */
const JUMP_MS = 2000;
/** No tick for this long: the page was stopped (sleep, a phone's background). */
const GAP_MS = 10_000;

/**
 * Milliseconds left by Canvas's clock, then counted here; null for an attempt with no end, and until Canvas has said.
 *
 * The attempt is handed in at 0, which cannot be undone, so the computer's clock has no say in it: it may be off, or be
 * set meanwhile. Nothing is counted before Canvas has said how long is left (TimeLeft shows when it ends instead), and
 * then the time that really passed counts (`passed`). That may stand still while the computer sleeps. So after a jump
 * between the two clocks, or a pause, Canvas is asked anew; until it answers, the time that passed goes on counting.
 */
export function useTimeLeft(courseId: number, quizId: number, sub: QuizSubmission): number | null {
  const api = useApi();
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(passed);
  useEffect(() => {
    if (!sub.end_at) return;
    const difference = () => Date.now() - passed();
    let clocks = difference();
    let ticked = passed();
    let known = false;
    let asking = 0; // counts the times Canvas was asked anew: an answer from before a jump does not count
    let stopAsking = () => {};
    let stopTicking = () => {};
    const ask = (againMs: number) => {
      stopAsking();
      const mine = ++asking;
      const once = () => {
        stopAsking = steadyTimeout(once, againMs);
        api.getQuizTimeLeft(courseId, quizId, sub.id).then(
          (r) => {
            check();
            if (mine !== asking || typeof r.time_left !== 'number') return;
            asking++;
            stopAsking();
            known = true;
            setNow(passed());
            setEnd(passed() + r.time_left * 1000);
          },
          () => {},
        );
      };
      once();
    };
    const check = () => {
      const jumped = Math.abs(difference() - clocks) > JUMP_MS || passed() - ticked > GAP_MS;
      clocks = jumped ? difference() : clocks;
      ticked = passed();
      if (jumped) ask(ASK_ANEW_MS);
    };
    // On time in a tab in the background too, so the hand-in is.
    const tick = () => {
      stopTicking = steadyTimeout(tick, 1000);
      check();
      if (known) setNow(passed());
    };
    stopTicking = steadyTimeout(tick, 1000);
    ask(ASK_AGAIN_MS);
    return () => {
      asking++;
      stopAsking();
      stopTicking();
    };
  }, [api, courseId, quizId, sub.id, sub.end_at]);
  return end == null ? null : end - now;
}
