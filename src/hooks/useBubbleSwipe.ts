// The swipes of a thread of bubbles (components/ChatBubbles.tsx), as in Apple's Messages: swiped left, the time of every
// message shows, the student's own bubbles moving aside for it; a bubble swiped right answers it. Like a list row
// (useRowSwipe.ts) it is one offset written straight to the elements, a frame at a time: a thread can be long, and
// drawing it again with React for every movement drops frames on a phone. It finds its parts by their data- names:
// data-message (a bubble's place), and in it data-slide, data-time, data-arrow, data-still and data-action.
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { calmed, resist, settleSpring, springStep, SWIPE, type Spring } from '../lib/swipeMotion';
import { TRACKPAD } from '../lib/swipeSettings';
import { reducedMotion } from './useRowSwipe';
import { rubberBand, SLOP, useSwipe } from './useSwipe';

/** How far the student's own bubbles move aside for the times, in px. */
const TIMES = 64;
/** How far a finger takes a bubble right to answer it, in px (a trackpad: `TRACKPAD.replyAt`). */
const REPLY = 56;

interface Parts {
  id: string;
  mine: boolean;
  slide: HTMLElement | null;
  time: HTMLElement | null;
  arrow: HTMLElement | null;
  /** What makes room for the times: the time under a run, the Reply control. */
  fades: HTMLElement[];
}

function partsOf(place: HTMLElement): Parts {
  const part = (name: string) => place.querySelector<HTMLElement>(`[data-${name}]`);
  return {
    id: place.dataset.message ?? '',
    mine: place.dataset.mine !== undefined,
    slide: part('slide'),
    time: part('time'),
    arrow: part('arrow'),
    fades: [part('still'), part('action')].filter((el) => el !== null),
  };
}

/** `onReply` null: nothing can be answered here. */
export function useBubbleSwipe(area: RefObject<HTMLElement | null>, onReply: ((id: string) => void) | null) {
  const answer = useRef(onReply);
  answer.current = onReply;
  const s = useRef({
    at: { x: 0, v: 0 } as Spring,
    dragging: false,
    pull: 0,
    from: 0,
    slop: null as number | null,
    by: 'touch' as 'touch' | 'trackpad',
    /** The bubbles on screen, and the one the swipe started on. */
    shown: [] as Parts[],
    on: null as Parts | null,
    armed: false,
    spring: SWIPE.settle as { damping: number; response: number },
    frame: 0,
    last: 0,
  }).current;

  const replyAt = useCallback(() => (s.by === 'touch' ? REPLY : TRACKPAD.replyAt), [s]);

  const paint = useCallback(() => {
    const { x } = s.at;
    const times = Math.min(1, Math.max(0, -x / TIMES));
    for (const { mine, slide, time, fades } of s.shown) {
      if (mine && slide) slide.style.transform = x < 0 ? `translate3d(${x}px, 0, 0)` : '';
      if (time) time.style.opacity = times ? String(times) : '';
      for (const el of fades) el.style.filter = times ? `opacity(${1 - times})` : ''; // over its own opacity: Reply is hidden until pointed at
    }
    if (!s.on) return;
    const { slide, arrow } = s.on;
    if (slide && x > 0) slide.style.transform = `translate3d(${x}px, 0, 0)`;
    else if (slide && !s.on.mine) slide.style.transform = '';
    if (!arrow) return;
    const near = Math.min(1, Math.max(0, x / replyAt()));
    arrow.style.opacity = near ? String(near) : '';
    arrow.style.transform = near ? `scale(${s.armed ? 1.15 : 0.6 + 0.4 * near})` : '';
    arrow.toggleAttribute('data-armed', s.armed);
  }, [s, replyAt]);

  const tick = useCallback(
    (now: number) => {
      s.frame = 0;
      const dt = Math.min(32, Math.max(0, now - s.last)) / 1000;
      s.last = now;
      let moving = false;
      if (!s.dragging) {
        const before = s.at.x;
        const spring = s.spring;
        // It stops at its place: past it would be the other swipe.
        if (springStep(s.at, 0, dt, reducedMotion() ? SWIPE.reduced : spring) || before * s.at.x < 0) s.at = { x: 0, v: 0 };
        else moving = true;
      }
      paint();
      if (moving) s.frame = requestAnimationFrame(tick);
    },
    [s, paint],
  );
  const run = useCallback(() => {
    if (s.frame) return;
    s.last = performance.now();
    s.frame = requestAnimationFrame(tick);
  }, [s, tick]);

  /** Where things show for a pull: with it up to the limit, held back past that; nowhere for a bubble that cannot be answered. */
  const shownAt = (pull: number) => {
    if (pull > 0 && !(s.on && answer.current)) return 0;
    const limit = pull < 0 ? TIMES : replyAt() + 16;
    if (s.by === 'touch' || Math.abs(pull) <= limit) return rubberBand(pull, limit);
    return Math.sign(pull) * (limit + resist(Math.abs(pull) - limit, SWIPE.give)); // as a row on a trackpad
  };

  useSwipe(area, {
    onStart: (target, by) => {
      const place = (target as Element | null)?.closest?.<HTMLElement>('[data-message]') ?? null;
      // Taken up while it still goes back: on from there, unless it is another bubble now.
      if (s.on && s.on.id !== place?.dataset.message && s.at.x > 0) s.at.x = 0;
      paint();
      s.by = by;
      s.on = place && partsOf(place);
      s.shown = [...(area.current?.querySelectorAll<HTMLElement>('[data-message]') ?? [])]
        .filter((el) => {
          const { top, bottom } = el.getBoundingClientRect();
          return bottom >= 0 && top <= window.innerHeight;
        })
        .map(partsOf);
      s.from = s.at.x;
      s.at.v = 0;
      s.slop = null;
      s.armed = false;
      s.dragging = true;
    },
    onMove: (dx) => {
      s.slop ??= s.by === 'touch' ? Math.max(-SLOP, Math.min(SLOP, dx)) : 0; // no jump over the first few px
      s.pull = s.from + dx - s.slop;
      s.at.x = shownAt(s.pull);
      const armed = s.at.x >= replyAt();
      if (armed !== s.armed) {
        s.armed = armed;
        if (armed) navigator.vibrate?.(10);
      }
      run();
    },
    onEnd: (dx, velocity, cancelled) => {
      const { on } = s;
      const finger = s.by === 'touch';
      const armed = finger ? s.armed : shownAt(s.from + dx) >= replyAt(); // where the fingers left it
      s.at.v = cancelled ? 0 : finger ? (shownAt(s.pull + velocity / 1000) - s.at.x) * 1000 : calmed(s.at.x, velocity, 0, SWIPE.glide.response);
      s.spring = finger ? settleSpring(s.at.x, s.at.v, 0) : SWIPE.glide;
      s.dragging = false;
      s.armed = false;
      run();
      if (!armed || cancelled || !on || velocity < -SWIPE.hard) return; // flicked back: changed their mind
      // At once, not in React's own time: iOS opens the keyboard only for a focus made while the finger's event is handled.
      flushSync(() => answer.current?.(on.id));
    },
  });

  useEffect(
    () => () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    },
    [s],
  );
}
