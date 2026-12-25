import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { useFilePage } from '../context/FilePageContext';
import { useEscape } from '../hooks/useEscape';
import { t } from '../i18n';
import { useLeaveMotion } from '../lib/leaveMotion';
import { useWentBack } from '../lib/pageLeft';
import { useTyped } from './Calendar/useTyped';
import { UiIcon } from './icons';

/** How far its top is pulled down before letting go closes it. */
const FAR = 90;

/** A round icon button for the ends of a sheet's or a screen's bar. */
export const barButton = 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-fill text-label active:bg-fill-strong disabled:opacity-40';

/**
 * A panel that comes up from the bottom of a phone, as on the iPhone: ✕ on the left, its title, and one `action` on the
 * right. Closes with ✕, Escape, a tap outside, or by pulling its top down. Once something is typed in a form in it, a tap
 * outside does nothing and the others ask first; Back within the page then leaves it open, with the text.
 */
export function Sheet({ title, label, onClose, action, children }: { title: ReactNode; /** Its name, when `title` is not a text. */ label?: string; onClose: () => void; action?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLeaveMotion(box, 'sheet');
  const panel = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const { onInput, typed, leave: discard } = useTyped(panel);
  const leave = () => discard(onClose);
  useEscape(leave);
  const file = useFilePage(); // opened from the sheet: Back closes only that
  useWentBack(() => !file && !typed() && onClose());

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  const bar = {
    onTouchStart: (e: TouchEvent) => (from.current = e.touches[0].clientY),
    onTouchMove: (e: TouchEvent) => from.current !== null && setPull(Math.max(0, e.touches[0].clientY - from.current)),
    onTouchEnd: () => {
      from.current = null;
      setPull(0);
      if (pull > FAR) leave();
    },
  };

  return createPortal(
    <div ref={box} data-follows-viewport className="fixed inset-x-0 top-[var(--app-top,0px)] z-50 flex h-[var(--app-height,100dvh)] flex-col justify-end bg-black/40 pt-[calc(2.5rem+env(safe-area-inset-top))]" onMouseDown={(e) => e.target === e.currentTarget && !typed() && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        tabIndex={-1}
        onInput={onInput}
        style={pull ? { translate: `0 ${pull}px` } : undefined}
        className={`animate-sheet flex min-h-0 flex-col overflow-hidden rounded-t-2xl bg-page outline-none ${pull ? '' : 'transition-[translate] motion-reduce:transition-none'}`}
      >
        <header {...bar} className="flex shrink-0 touch-none items-center gap-2 px-3 py-3">
          <button type="button" onClick={leave} aria-label={t('Close')} className={barButton}>
            <UiIcon name="close" />
          </button>
          <div className="min-w-0 flex-1 truncate text-center font-semibold">{title}</div>
          {action ?? <span className="w-9" />}
        </header>
        <div className="min-h-0 overflow-y-auto px-4 pb-[calc(1.5rem+var(--safe-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** A group of rows in a sheet or a settings-like screen, with lines between them. */
export function RowGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      {title && <h3 className="mb-1.5 px-4 text-xs text-muted">{title}</h3>}
      <div className="divide-y divide-separator overflow-hidden rounded-xl bg-surface">{children}</div>
    </section>
  );
}
