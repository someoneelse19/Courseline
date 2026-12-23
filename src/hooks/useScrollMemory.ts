import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** How long a page gone back to may take to be tall enough again, in ms. */
const WAIT = 1500;
/** The student scrolls: from then on the page is theirs. */
const BY_HAND = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const;

/**
 * The app scrolls inside `area`, not in the window, so the browser neither starts a new screen at its top nor returns
 * to where the last one was. This does both.
 */
export function useScrollMemory(area: RefObject<HTMLElement | null>): void {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const places = useRef(new Map<string, number>());
  const screen = useRef('');

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const keep = () => places.current.set(key, el.scrollTop);
    if (type === 'REPLACE') keep(); // the same screen under a new key (a tab of it chosen)
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [area, key, type]);

  useLayoutEffect(() => {
    const el = area.current;
    const now = pathname + search;
    const was = screen.current;
    const moved = was !== '' && was !== now;
    screen.current = now;
    if (!el || !moved) return;
    // Another tab or view of the same screen stays put; another screen in this one's place starts at its top.
    if (type === 'REPLACE' && was.split('?')[0] === pathname) return;
    if (type !== 'POP') return void (el.scrollTop = 0);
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
      for (const e of BY_HAND) el.removeEventListener(e, stop);
    };
    const timer = setTimeout(stop, WAIT);
    for (const e of BY_HAND) el.addEventListener(e, stop, { passive: true });
    for (const child of el.children) grow.observe(child);
    return stop;
  }, [area, key, pathname, search, type]);
}
