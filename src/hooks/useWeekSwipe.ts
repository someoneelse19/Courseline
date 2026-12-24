// Two fingers sideways on a trackpad over the desktop calendar's week: the week before or after, one per swipe. The week
// follows the fingers a little, held back as it goes, and the next one slides in from the side it was pushed to. It is
// useSwipe's trackpad swipe, as on a Messages row: it ends when the fingers leave (lib/trackpadGlide.ts), so the glide
// macOS adds never turns a second week, and while it is on screen Chrome's own back / forward swipe is off.
import { useRef, type RefObject } from 'react';
import { reducedMotion } from './useRowSwipe';
import { rubberBand, useSwipe } from './useSwipe';

/** How far the week follows the fingers before holding back, and how far it has to go, in px. */
const FOLLOW = 90;
const TURN = 60;
/** A flick this fast turns the week from a shorter swipe, in px/s. */
const FLICK = 400;
const FLICKED = 20;
/** How far the new week slides in from, in px, and how long that and the way back take, in ms. */
const ENTER = 48;
const DURATION = 220;
/**
 * A swipe that starts this soon after a turn turns nothing, in ms: very even slow fingers can look like a glide for a
 * moment, and a swipe cut in two would turn two weeks. A second flick takes longer than this to begin.
 */
const AGAIN = 250;

/** Whether a swipe that went `dx` px and left at `velocity` px/s turns the week: 1 the next, -1 the one before, 0 neither. */
export function weekTurn(dx: number, velocity: number): -1 | 0 | 1 {
  const far = Math.abs(dx) >= TURN || (Math.abs(dx) >= FLICKED && Math.abs(velocity) >= FLICK && Math.sign(velocity) === Math.sign(dx));
  return !far ? 0 : dx < 0 ? 1 : -1;
}

/** `box` takes the swipes (it needs `touch-pan-y`); `slide`, inside it, is what moves. */
export function useWeekSwipe(box: RefObject<HTMLElement | null>, slide: RefObject<HTMLElement | null>, onTurn: (weeks: -1 | 1) => void, enabled: boolean) {
  const latest = useRef(onTurn);
  latest.current = onTurn;
  const turned = useRef({ at: -Infinity, still: false });
  const move = (x: number) => {
    if (slide.current) slide.current.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  };
  const settle = (from: number) => {
    const el = slide.current;
    move(0);
    if (!el?.animate || reducedMotion() || !from) return;
    el.animate([{ transform: `translate3d(${from}px, 0, 0)` }, { transform: 'none' }], { duration: DURATION, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  };
  useSwipe(
    box,
    {
      // Only a trackpad's: a finger or pen on the grid makes events and drags them.
      onStart: (_, by) => {
        if (by !== 'trackpad') return false;
        turned.current.still = performance.now() - turned.current.at < AGAIN; // taken, so the page does not scroll, and moves nothing
      },
      onMove: (dx) => !turned.current.still && move(rubberBand(dx, FOLLOW)),
      onEnd: (dx, velocity, cancelled) => {
        if (turned.current.still) return;
        const turn = cancelled ? 0 : weekTurn(dx, velocity);
        if (turn) turned.current.at = performance.now();
        if (!turn) return settle(rubberBand(dx, FOLLOW));
        latest.current(turn);
        settle(turn * ENTER); // the new week, from the side it was pushed to
      },
    },
    enabled,
  );
}
