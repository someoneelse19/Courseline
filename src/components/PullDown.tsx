import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePhone } from '../hooks/usePhone';

/** How far down a finger goes, at the top of the page, before what is hidden there comes out. */
const PULL = 36;
/** A wheel (a narrow window on a computer) has to rest at the top this long first, in ms. */
const REST = 250;

/** Whether everything that scrolls around `el` is at its top. */
function atTop(el: Element | null): boolean {
  for (let at = el; at; at = at.parentElement) if (at.scrollTop > 0) return false;
  return true;
}

/**
 * A search field on a phone, out of the way until it is asked for, as in the iPhone's own apps: scroll up to the top,
 * then pull down once more. It goes away again when the page scrolls down, unless something is typed in it. Reaching it
 * with a keyboard or a screen reader brings it out too. Wider screens always show it.
 *
 * The pull counts anywhere in the closest `data-pull-area` (a list with its field above it), else in the page.
 */
export function PullDown({ children, className = '' }: { children: ReactNode; className?: string }) {
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!phone || !el) return;
    const area = el.closest<HTMLElement>('[data-pull-area]') ?? el.closest('main') ?? document.body;
    let start: { x: number; y: number } | null = null;
    let leftTop = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;

    const down = (e: TouchEvent) => {
      const dragging = (e.target as Element).closest?.('[data-drag-handle]'); // a row being moved, not the page pulled
      start = !dragging && e.touches.length === 1 && atTop(e.target as Element) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!start || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - start.y;
      if (dy < -8) start = null; // on its way down the page
      else if (dy > PULL && dy > 1.5 * Math.abs(e.touches[0].clientX - start.x)) {
        start = null;
        setShown(true);
      }
    };
    const wheel = (e: WheelEvent) => {
      if (e.deltaY < 0 && atTop(e.target as Element) && Date.now() - leftTop > REST) setShown(true);
    };
    const scroll = (e: Event) => {
      const by = e.target as HTMLElement;
      if (!(by instanceof HTMLElement) || by.scrollHeight <= by.clientHeight) return;
      if (by.scrollTop > 0) leftTop = Date.now();
      clearTimeout(idle);
      // Once the page rests, so taking the field out does not fight the scroll. What is on screen stays where it is.
      idle = setTimeout(() => {
        const field = el.querySelector('input');
        const height = el.offsetHeight;
        if (!height || by.scrollTop <= height || field?.value || el.contains(document.activeElement)) return;
        const inside = by.contains(el);
        setShown(false);
        if (inside) requestAnimationFrame(() => (by.scrollTop -= height));
      }, 150);
    };
    area.addEventListener('touchstart', down, { passive: true });
    area.addEventListener('touchmove', move, { passive: true });
    area.addEventListener('wheel', wheel, { passive: true });
    area.addEventListener('scroll', scroll, { passive: true, capture: true });
    return () => {
      clearTimeout(idle);
      area.removeEventListener('touchstart', down);
      area.removeEventListener('touchmove', move);
      area.removeEventListener('wheel', wheel);
      area.removeEventListener('scroll', scroll, { capture: true });
    };
  }, [phone]);

  if (!phone) return <div className={className}>{children}</div>;
  // Hidden, it still takes the whole line, so what comes after it in a row does not slide in beside it.
  return (
    <div ref={box} data-pulled={shown} onFocus={() => setShown(true)} className={shown ? `animate-pulldown ${className}` : 'h-0 w-full overflow-hidden'}>
      {children}
    </div>
  );
}
