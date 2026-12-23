import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';

/** How long the strip has to rest before it counts as moved, in ms. */
const REST = 90;

/**
 * Three pages side by side, moved with a finger: the one before, the current one and the one after. The browser does
 * the moving (a scrolling strip that snaps), so it feels like any other; once it rests on another page, `onMove` makes
 * that one the current.
 */
export function Pager({ pages, render, onMove, className = '' }: { pages: [string, string, string]; render: (page: string, current: boolean) => ReactNode; onMove: (by: -1 | 1) => void; className?: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const move = useRef(onMove);
  move.current = onMove;
  const current = pages[1];

  useLayoutEffect(() => {
    const el = strip.current;
    if (el) el.scrollLeft = el.clientWidth;
  }, [current]);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    let held = false;
    let width = el.clientWidth;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (held || !el.clientWidth) return;
        const at = Math.round(el.scrollLeft / el.clientWidth);
        if (at !== 1) move.current(at < 1 ? -1 : 1);
      }, REST);
    };
    const hold = (e: TouchEvent) => {
      held = e.touches.length > 0;
      if (!held) settle();
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      el.scrollLeft = width;
    });
    resize?.observe(el);
    el.addEventListener('scroll', settle, { passive: true });
    el.addEventListener('touchstart', hold, { passive: true });
    el.addEventListener('touchend', hold, { passive: true });
    el.addEventListener('touchcancel', hold, { passive: true });
    return () => {
      clearTimeout(idle);
      resize?.disconnect();
      el.removeEventListener('scroll', settle);
      el.removeEventListener('touchstart', hold);
      el.removeEventListener('touchend', hold);
      el.removeEventListener('touchcancel', hold);
    };
  }, []);

  return (
    <div ref={strip} className={`flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
      {pages.map((page, i) => (
        // `inert`: the pages out of sight are not for the keyboard or a screen reader.
        <div key={page} ref={(el) => void (el && (el.inert = i !== 1))} className="min-w-full max-w-full snap-start snap-always">
          {render(page, i === 1)}
        </div>
      ))}
    </div>
  );
}
