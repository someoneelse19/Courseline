import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { UiIcon } from '../../components/icons';

// A conversation row's menu (SwipeRow): its swipe actions for mouse, keyboard and screen reader. Drawn over the page,
// not in the row, which cuts off what does not fit in it. Arrow keys move, Escape closes.

export function RowMenu({
  at,
  label,
  items,
  onClose,
}: {
  /** Where it opens, in the window. */
  at: { x: number; y: number };
  label: string;
  items: { label: string; icon: Parameters<typeof UiIcon>[0]['name']; onClick: () => void }[];
  /** `refocus`: the keyboard goes back to the row (not after a click somewhere else). */
  onClose: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  const close = useRef(onClose);
  close.current = onClose;

  // Kept inside the window, once its size is known.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPlace({ x: Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8)), y: Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8)) });
    el.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close.current(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      return onClose(true);
    }
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    all[(next + all.length) % all.length].focus();
  };

  return createPortal(
    <div ref={ref} role="menu" aria-label={label} onKeyDown={onKeyDown} style={{ left: place.x, top: place.y }} className="fixed z-40 min-w-44 rounded-lg border border-edge bg-surface py-1 text-sm shadow-lg">
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            onClose(true);
            it.onClick();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-fill focus:bg-fill max-md:py-2.5 focus:outline-none"
        >
          <UiIcon name={it.icon} className="h-4 w-4 text-muted" />
          {it.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
