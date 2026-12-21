import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react';

/** How far from an edge the tabs start to fade, in px. */
const FADE = 32;

/** Which ends of a sideways strip have more to see. */
export function moreAt(el: { scrollLeft: number; clientWidth: number; scrollWidth: number }): { left: boolean; right: boolean } {
  return { left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 };
}

/**
 * The row of tabs (or pills): it scrolls sideways on its own when it does not fit, fading out at the end that has more,
 * and brings the selected one (`aria-selected` or `aria-current`) into view. `line` draws the baseline under
 * tabClass tabs. Other attributes (role, aria-label) go on the row itself.
 */
export function TabBar({ line = true, className = '', children, ...rest }: HTMLAttributes<HTMLElement> & { line?: boolean }) {
  const strip = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  // The selected tab stays in view, with a bit of the next one showing, until the student moves the strip: tabs that
  // load later push it along. Only the strip moves (scrollIntoView would move the page too).
  const shown = useRef<{ tab: Element; moved: boolean } | null>(null);
  const reveal = useCallback(() => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"], [aria-pressed="true"]');
    if (!el || !tab) return;
    const picked = shown.current !== null && shown.current.tab !== tab;
    if (shown.current?.tab !== tab) shown.current = { tab, moved: false };
    if (shown.current.moved) return;
    const box = el.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    const by = r.left < box.left + FADE ? r.left - box.left - FADE * 1.5 : r.right > box.right - FADE ? r.right - box.right + FADE * 1.5 : 0;
    if (by) el.scrollBy?.({ left: by, behavior: picked ? 'smooth' : 'auto' });
  }, []);
  useLayoutEffect(reveal);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const look = () =>
      setMore((was) => {
        const now = moreAt(el);
        return was.left === now.left && was.right === now.right ? was : now;
      });
    const moved = () => {
      if (shown.current) shown.current.moved = true;
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    el.addEventListener('touchmove', moved, { passive: true });
    el.addEventListener('wheel', moved, { passive: true });
    const size =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            reveal();
            look();
          });
    size?.observe(el);
    for (const tab of el.children) size?.observe(tab);
    return () => {
      el.removeEventListener('scroll', look);
      el.removeEventListener('touchmove', moved);
      el.removeEventListener('wheel', moved);
      size?.disconnect();
    };
  }, [children, reveal]);

  const stop = (on: boolean) => (on ? `transparent, #000 ${FADE}px` : '#000, #000');
  const mask = more.left || more.right ? `linear-gradient(to right, ${stop(more.left)}, ${more.right ? `#000 calc(100% - ${FADE}px), transparent` : '#000'})` : undefined;
  return (
    // The baseline is on the outside, so it does not fade with the tabs.
    <div className={`min-w-0 ${line ? 'shadow-[inset_0_-1px_0_var(--ui-separator)]' : ''} ${className}`}>
      <nav
        {...rest}
        ref={strip}
        className="flex gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        {children}
      </nav>
    </div>
  );
}
