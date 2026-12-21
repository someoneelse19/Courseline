import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const GAP = 8;

/**
 * A small panel beside `at` (what was clicked): to its right, else its left, else over it, and always inside the window.
 * Closes on Escape, or a press outside it, and gives the focus back to where it was.
 */
export function Popover({ at, label, onClose, children }: { at: DOMRect; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const put = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const left = at.right + GAP + w <= innerWidth - GAP ? at.right + GAP : at.left - GAP - w >= GAP ? at.left - GAP - w : Math.max(GAP, Math.min(at.left + at.width / 2 - w / 2, innerWidth - w - GAP));
      setPlace({ left, top: Math.max(GAP, Math.min(at.top - 12, innerHeight - h - GAP)) });
    };
    put();
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(put); // the form that replaces the details is taller
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [at]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    const press = (e: PointerEvent) => !el.contains(e.target as Node) && close.current();
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press, true);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press, true);
      if (el.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-40 max-h-[calc(100dvh-1rem)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-separator bg-surface p-4 text-label shadow-xl outline-none"
    >
      {children}
    </div>,
    document.body,
  );
}
