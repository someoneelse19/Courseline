import { useEffect, useState } from 'react';
import type { QuizSubmission } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { passed, steadyTimeout } from '../../lib/steadyTimer';

/** How long to wait for Canvas to say how much time is left before asking again; the second one when it is asked anew. */
const ASK_AGAIN_MS = 15_000;
const ASK_ANEW_MS = 5000;
/** The computer's clock and the time that passed differ by more than this: the clock was set, or the computer slept. */
const JUMP_MS = 2000;
/** An answer that took longer is not exact: it counts, but Canvas is asked again for a better one, so many times at most. */
const QUICK_MS = 2000;
const ASK_BETTER = 3;
/** Canvas may give whole seconds. */
const ROUNDED_MS = 1000;
/** From here on the end is not put off any more: the hand-in is near, and may start up to 15 seconds before the end. */
const SOON_MS = 25_000;
/** No tick for this long: the page was stopped (sleep, a phone's background). */
const GAP_MS = 10_000;

/**
 * Milliseconds left by Canvas's clock, then counted here; null for an attempt with no end, and until Canvas has said.
 *
 * The attempt is handed in at 0, which cannot be undone, so the computer's clock has no say in it: it may be off, or be
 * set meanwhile. Nothing is counted before Canvas has said how long is left (TimeLeft shows when it ends instead), and
 * then the time that really passed counts (`passed`). That may stand still while the computer sleeps. So after a jump
 * between the two clocks, or a pause, Canvas is asked anew; until it answers, the time that passed goes on counting.
 *
 * What Canvas says is counted from when it was asked: with a slow answer the end is then too early by that at most, never
 * too late, when a quiz that closes would refuse the hand-in. Where the attempt ends by its time limit (not `closes`),
 * Canvas takes the hand-in for some minutes more. So there an answer slower than the time it leaves for sure gives no
 * end: nothing is counted until a better one comes, or its end counted from its arrival, which is not too early, has passed.
 */
export function useTimeLeft(courseId: number, quizId: number, sub: QuizSubmission, closes: boolean): number | null {
  const api = useApi();
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(passed);
  useEffect(() => {
    if (!sub.end_at) return;
    const difference = () => Date.now() - passed();
    let clocks = difference();
    let ticked = passed();
    let ends = Infinity;
    let over = Infinity; // while there is no end: from here on the time is up for sure
    let asking = 0; // counts the times Canvas was asked anew: an answer from before a jump does not count
    let stopAsking = () => {};
    let stopTicking = () => {};
    /** Canvas said that `left` ms were left, to a question sent at `sent`; the first answer after a jump, or a further one. */
    const take = (sent: number, left: number, first: boolean) => {
      const now = passed();
      const earliest = sent + left;
      const latest = now + left;
      if (!closes && left > 0 && now - sent > QUICK_MS && earliest - now < now - sent) {
        over = first ? latest : Math.min(over, latest);
        if (first || latest + ROUNDED_MS < ends) {
          ends = Infinity;
          setEnd(null);
        }
        return;
      }
      // Of the ends that are sure not to be late, the last is the most exact. After a jump the end from before may be late.
      const earlier = first ? earliest < ends : latest + ROUNDED_MS < ends;
      const later = earliest > ends && ends - now > SOON_MS;
      if (ends === Infinity || earlier || later) ends = earliest;
      setNow(now);
      setEnd(ends);
    };
    const ask = (againMs: number) => {
      stopAsking();
      const mine = ++asking;
      let heard = false;
      let more = ASK_BETTER;
      const once = () => {
        stopAsking();
        if (heard && more-- <= 0) return;
        const sent = passed();
        stopAsking = steadyTimeout(once, againMs);
        api.getQuizTimeLeft(courseId, quizId, sub.id).then(
          (r) => {
            check();
            if (mine !== asking || typeof r.time_left !== 'number') return;
            take(sent, r.time_left * 1000, !heard);
            heard = true;
            if (passed() - sent > QUICK_MS) return once();
            asking++;
            stopAsking();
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
      if (ends === Infinity && passed() >= over) setEnd((ends = over));
      if (ends !== Infinity) setNow(passed());
    };
    stopTicking = steadyTimeout(tick, 1000);
    ask(ASK_AGAIN_MS);
    return () => {
      asking++;
      stopAsking();
      stopTicking();
    };
  }, [api, courseId, quizId, sub.id, sub.end_at, closes]);
  return end == null ? null : end - now;
}
