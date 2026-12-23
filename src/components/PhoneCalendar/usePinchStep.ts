import { useEffect, useRef, type RefObject } from 'react';

/**
 * Two fingers on `area`: `onScale` gets how far apart they are compared with when it last returned true (or they came
 * down). Returning true starts counting again from there.
 */
export function usePinchStep(area: RefObject<HTMLElement | null>, onScale: (scale: number) => boolean): void {
  const act = useRef(onScale);
  act.current = onScale;
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let from = 0;
    const apart = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const start = (e: TouchEvent) => (from = e.touches.length === 2 ? apart(e) : 0);
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !from) return;
      if (e.cancelable) e.preventDefault(); // not a scroll, and not the page's own zoom
      const now = apart(e);
      if (act.current(now / from)) from = now;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', start, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', start);
    };
  }, [area]);
}
