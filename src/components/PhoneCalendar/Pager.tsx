import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

/** The pages in sight in the middle: the strip is as many pages to the left (as wide as what is in sight). */
export const MIDDLE = 'translateX(-100%)';
const SLIDE = 'transform 320ms cubic-bezier(0.2, 0.8, 0.3, 1)';
/** The finger has to go this far, in px, to tell a swipe from a scroll or a tap. */
const START = 8;
/** A swipe this fast when the finger lifts, in px per ms, turns the page however short it was. */
const FAST = 0.3;
/** Only the last moments before the finger lifts say how fast it went, in ms. */
const RECENT = 100;
/** With more than one page in sight, a swipe goes on this long at the speed it had, in ms, before it stops on a page. */
const THROW = 150;

/**
 * How many pages a swipe turns: back (negative), none or on. `offset`: how far the strip is moved; `width`: what is in
 * sight, `visible` pages. One page in sight: one at most, for a fast swipe or one past the middle. More: the page the
 * strip would stop on if it went on a moment, at least one for a fast swipe, and no more than are in sight.
 */
export function swipeEnd(speed: number, offset: number, width: number, visible = 1): number {
  const fast = Math.abs(speed) > FAST ? (speed > 0 ? -1 : 1) : 0;
  const page = width / visible;
  if (visible === 1 || !(page > 0)) {
    if (fast) return fast;
    if (width > 0 && Math.abs(offset) > width / 2) return offset > 0 ? -1 : 1;
    return 0;
  }
  const by = -Math.round((offset + speed * THROW) / page) || 0;
  return Math.max(-visible, Math.min(visible, fast && Math.sign(by) !== fast ? fast : by));
}

/** The pages a strip holds for `at`: `visible` before, those in sight, `visible` after. */
export const stripPages = (at: string, step: (page: string, by: number) => string, visible: number) => Array.from({ length: 3 * visible }, (_, i) => step(at, i - visible));

/**
 * Three pages side by side, moved with a finger: the one before `page`, itself and the one after (`step`). A swipe
 * counts as soon as the finger lifts, and the next can start while the page still slides: a strip that the browser
 * scrolls and snaps would take a quick second swipe as part of the first. The address follows a moment later, so the
 * pager has its own current page and `onPage` tells the others.
 */
export function Pager({
  page,
  step,
  render,
  strips,
  visible = 1,
  onPage,
  className = '',
}: {
  page: string;
  step: (page: string, by: number) => string;
  /** One page, for a pager whose strip is its own. */
  render?: (page: string) => ReactNode;
  /**
   * Or the pager's content, laid out by the caller: each element marked `data-strip` (as wide as what is in sight, its
   * pages `100% / visible` wide, `transform: MIDDLE`) holds `pages` and moves together with the others.
   */
  strips?: (pages: string[]) => ReactNode;
  /** How many pages are in sight at once. With more than one, a swipe turns as many as it went over. */
  visible?: number;
  onPage: (page: string) => void;
  className?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(page);
  /** The pages told to the others and not come back as `page` yet. */
  const told = useRef<string[]>([]);
  const latest = useRef({ at, step, onPage, visible });
  latest.current = { at, step, onPage, visible };
  const all = () => [...(frame.current?.querySelectorAll<HTMLElement>('[data-strip]') ?? [])];

  useLayoutEffect(() => {
    const i = told.current.indexOf(page);
    told.current = i < 0 ? [] : told.current.slice(i + 1);
    if (i >= 0) return;
    // Someone else changed it (Today, a day of the week's strip): there at once.
    for (const el of all()) Object.assign(el.style, { transition: 'none', transform: MIDDLE });
    setAt(page);
  }, [page]);

  useEffect(() => {
    const area = frame.current;
    const el = all()[0];
    // What is in sight: the strips' box (beside the hours in the 2-day view), else the whole pager.
    const box = el?.parentElement;
    if (!area || !el || !box) return;
    let swipe: { x: number; y: number; from: number; way: 'x' | 'y' | null; points: { x: number; t: number }[] } | null = null;
    /** How far the page is from its place now, also halfway through a slide. */
    const offset = () => el.getBoundingClientRect().left - box.getBoundingClientRect().left + box.clientWidth;
    const hold = (px: number) => {
      const most = box.clientWidth;
      const transform = `translateX(calc(-100% + ${Math.min(most, Math.max(-most, px))}px))`;
      for (const s of all()) Object.assign(s.style, { transition: 'none', transform });
    };
    const slide = () => {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      for (const s of all()) Object.assign(s.style, { transition: still ? 'none' : SLIDE, transform: MIDDLE });
    };
    const turn = (by: number) => {
      if (by) {
        const from = offset();
        const next = latest.current.step(latest.current.at, by);
        told.current.push(next);
        flushSync(() => setAt(next));
        latest.current.onPage(next);
        // The new page is now in the middle: first where it was seen, then to its place.
        hold(from + (by * box.clientWidth) / latest.current.visible);
        void el.offsetWidth;
      }
      slide();
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (swipe) slide();
        swipe = null; // two fingers are for the hours' height
        return;
      }
      const { clientX: x, clientY: y } = e.touches[0];
      swipe = { x, y, from: offset(), way: null, points: [{ x, t: e.timeStamp }] };
      if (Math.abs(swipe.from) > 1) hold(swipe.from); // caught while it slides
    };
    const move = (e: TouchEvent) => {
      if (!swipe || swipe.way === 'y') return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (!swipe.way) {
        const [dx, dy] = [Math.abs(x - swipe.x), Math.abs(y - swipe.y)];
        if (Math.max(dx, dy) < START) return;
        swipe.way = dx > dy ? 'x' : 'y';
        if (swipe.way === 'y') return slide();
      }
      if (e.cancelable) e.preventDefault(); // neither a scroll nor a tap on what is under the finger
      swipe.points = [...swipe.points.filter((p) => e.timeStamp - p.t <= RECENT), { x, t: e.timeStamp }];
      hold(swipe.from + x - swipe.x);
    };
    const end = (e: TouchEvent) => {
      if (!swipe || e.touches.length) return;
      const { way, points } = swipe;
      swipe = null;
      if (way !== 'x') return way ? undefined : slide();
      const recent = points.filter((p) => e.timeStamp - p.t <= RECENT);
      const [first, last] = [recent[0], recent[recent.length - 1]];
      const speed = first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
      turn(swipeEnd(speed, offset(), box.clientWidth, latest.current.visible));
    };
    const cancel = () => {
      if (swipe) slide();
      swipe = null;
    };

    // A trackpad, in a narrow window: one page for each push, however long it goes on.
    let push = { sum: 0, t: 0, done: false };
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp - push.t > 150) push = { sum: 0, t: 0, done: false };
      push.t = e.timeStamp;
      push.sum += e.deltaX;
      if (push.done || Math.abs(push.sum) < 40) return;
      push.done = true;
      turn(push.sum > 0 ? 1 : -1);
    };

    area.addEventListener('touchstart', start, { passive: true });
    area.addEventListener('touchmove', move, { passive: false });
    area.addEventListener('touchend', end);
    area.addEventListener('touchcancel', cancel);
    area.addEventListener('wheel', wheel, { passive: false });
    return () => {
      area.removeEventListener('touchstart', start);
      area.removeEventListener('touchmove', move);
      area.removeEventListener('touchend', end);
      area.removeEventListener('touchcancel', cancel);
      area.removeEventListener('wheel', wheel);
    };
  }, []);

  return (
    <div ref={frame} className={`flex touch-pan-y overflow-clip ${className}`}>
      {strips ? (
        strips(stripPages(at, step, visible))
      ) : (
        <div data-strip="" className="flex w-full" style={{ transform: MIDDLE }}>
          {stripPages(at, step, 1).map((p, i) => (
            // `inert`: the pages out of sight are not for the keyboard or a screen reader.
            <div key={p} ref={(el) => void (el && (el.inert = i !== 1))} className="min-w-full max-w-full">
              {render?.(p)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
