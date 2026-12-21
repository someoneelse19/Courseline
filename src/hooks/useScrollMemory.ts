import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** How long a page gone back to may take to be tall enough again, in ms. */
const WAIT = 1500;

/**
 * The app scrolls inside `area`, not in the window, so the browser neither starts a new screen at its top nor returns
 * to where the last one was. With `on` (phones, where screens open one inside another), this does both.
 */
export function useScrollMemory(area: RefObject<HTMLElement | null>, on: boolean): void {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const places = useRef(new Map<string, number>());
  const screen = useRef('');

  useEffect(() => {
    const el = area.current;
    if (!el || !on) return;
    const keep = () => places.current.set(key, el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [area, on, key]);

  useLayoutEffect(() => {
    const el = area.current;
    const now = pathname + search;
    const moved = screen.current !== '' && screen.current !== now;
    screen.current = now;
    if (!el || !on || !moved || type === 'REPLACE') return;
    if (type === 'PUSH') return void (el.scrollTop = 0);
    const to = places.current.get(key) ?? 0;
    el.scrollTop = to;
    if (el.scrollTop >= to - 1 || typeof ResizeObserver === 'undefined') return;
    // Its data is still loading: go there once it is tall enough, unless the student scrolls first.
    const grow = new ResizeObserver(() => {
      el.scrollTop = to;
      if (el.scrollTop >= to - 1) stop();
    });
    const stop = () => {
      grow.disconnect();
      clearTimeout(timer);
      el.removeEventListener('touchstart', stop);
    };
    const timer = setTimeout(stop, WAIT);
    el.addEventListener('touchstart', stop, { passive: true });
    for (const child of el.children) grow.observe(child);
    return stop;
  }, [area, on, key, pathname, search, type]);
}
