import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../../hooks/useEscape';
import { useLeaveMotion } from '../../lib/leaveMotion';
import { useWentBack } from '../../lib/pageLeft';
import { useTyped } from './useTyped';

const GAP = 8;

/**
 * A small panel beside `at` (what was clicked): to its right, else its left, else over it, and always inside the window,
 * also after the window changes size (a tablet turned): `at` is then where the button was, perhaps outside the window.
 * Closes on Escape, or a press outside it, and gives the focus back to where it was. Once something is typed in a form
 * in it, a press outside does nothing, and Escape asks first.
 */
export function Popover({ at, label, onClose, children }: { at: DOMRect; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLeaveMotion(ref, 'menu');
  const [place, setPlace] = useState<{ left: number; top: number; transformOrigin: string } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const put = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const beside = at.right + GAP + w <= innerWidth - GAP ? at.right + GAP : at.left - GAP - w >= GAP ? at.left - GAP - w : at.left + at.width / 2 - w / 2;
      const left = Math.max(GAP, Math.min(beside, innerWidth - w - GAP));
      const top = Math.max(GAP, Math.min(at.top - 12, innerHeight - h - GAP));
      // It grows from what was clicked.
      setPlace({ left, top, transformOrigin: `${Math.max(0, Math.min(at.left + at.width / 2 - left, w))}px ${at.top + at.height / 2 - top}px` });
    };
    put();
    addEventListener('resize', put);
    // The form that replaces the details is taller.
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(put);
    sizes?.observe(el);
    return () => {
      removeEventListener('resize', put);
      sizes?.disconnect();
    };
  }, [at]);

  const { onInput, typed, leave } = useTyped(ref);
  const close = useRef(onClose);
  close.current = onClose;
  useEscape(() => leave(onClose));
  useWentBack(() => !typed() && onClose());
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    // A press in a dialog opened over it (a file from its details) is that one's.
    const outside = (e: Event) => !el.contains(e.target as Node) && !(e.target as Element).closest?.('[aria-modal="true"]');
    const press = (e: PointerEvent) => {
      if (outside(e) && !typed()) close.current();
    };
    // While something is typed, a click outside does not reach the calendar either: it would open another item here.
    const hold = (e: MouseEvent) => {
      if (!outside(e) || !typed()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('click', hold, true);
    document.addEventListener('dblclick', hold, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('click', hold, true);
      document.removeEventListener('dblclick', hold, true);
      if (el.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    };
  }, [typed]);
  // Not before it has its place: until then it is hidden, and the browser gives no focus to what is hidden.
  const placed = !!place;
  useEffect(() => {
    if (placed && !ref.current!.contains(document.activeElement)) ref.current!.focus({ preventScroll: true });
  }, [placed]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onInput={onInput}
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
      className="animate-menu fixed z-40 max-h-[calc(100dvh-1rem)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-separator bg-surface p-4 text-label shadow-xl outline-none"
    >
      {children}
    </div>,
    document.body,
  );
}
