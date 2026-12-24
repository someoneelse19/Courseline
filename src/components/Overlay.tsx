import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFilePage } from '../context/FilePageContext';
import { useEscape } from '../hooks/useEscape';
import { t } from '../i18n';
import { useLeaveMotion } from '../lib/leaveMotion';
import { UiIcon } from './icons';
import { buttonClass } from './ui';

// The app's one overlay: a dimmed backdrop with a panel over the page. The file viewer, the full submission and the
// text-entry editor all open in it, so they look and close the same way (Escape, the ✕ button, a click on the backdrop).

/**
 * The backdrop: locks the page's scroll and closes on Escape or a click outside the panel. The focus goes to it as it
 * opens (unless a field in it takes it) and back to where it was as it closes. It is drawn in <body>, not where it is
 * used: the page area keeps its layers to itself (`isolate` in Layout.tsx), so in there it would be under the header and
 * the sidebar. It is then not inside a <form> it was opened from either: a submit button in it names it (`form`).
 */
export function Overlay({
  onClose,
  onPressOutside = onClose,
  children,
  label,
  describedBy,
  alert,
}: {
  onClose: () => void;
  /** A press on the backdrop, when it is not to close it as Escape does. */
  onPressOutside?: () => void;
  children: ReactNode;
  label?: string;
  describedBy?: string;
  /** It asks something that has to be answered first. */
  alert?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLeaveMotion(box, 'dialog');
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  // A file opened from inside it (phones) shows in the page: the overlay waits behind it, and is back when it closes.
  // One opened while a file is on screen (logging out) is over that.
  const file = useFilePage()?.file ?? null;
  const [over] = useState(file);
  const behind = !!file && file !== over;
  useEscape(onClose, !behind);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  useEffect(() => {
    if (!behind && !box.current!.contains(document.activeElement)) box.current!.focus({ preventScroll: true });
  }, [behind]);
  useEffect(
    () => () => {
      // What had the focus in it is gone by now, so nothing has it.
      if (document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    },
    [before],
  );

  return createPortal(
    <div
      ref={box}
      hidden={behind}
      role={alert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-label={label}
      aria-describedby={describedBy}
      tabIndex={-1}
      data-follows-viewport
      className="animate-dialog fixed inset-0 z-50 flex [&[hidden]]:hidden items-center justify-center bg-black/50 p-3 outline-none max-md:top-[var(--app-top,0px)] max-md:bottom-auto max-md:h-[var(--app-height,100dvh)] max-md:pt-[calc(0.75rem+env(safe-area-inset-top))] max-md:pb-[calc(0.75rem+var(--safe-bottom))]"
      onMouseDown={(e) => e.target === e.currentTarget && onPressOutside()}
    >
      <div className="w-full max-w-6xl">{children}</div>
    </div>,
    document.body,
  );
}

export const overlayButton = buttonClass('secondary', 'sm');

/**
 * The panel: a header bar (title, actions, Close) over a body that fills the rest. `tall` panels fill most of the
 * screen; `footer` sits under the body (the editor's word count and Submit).
 */
export function OverlayPanel({
  title,
  onClose,
  toolbar,
  tall,
  footer,
  bodyClassName = 'p-3',
  children,
}: {
  title: string;
  onClose: () => void;
  toolbar?: ReactNode;
  tall?: boolean;
  footer?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-follows-viewport
      className={`flex flex-col overflow-hidden rounded-xl border border-edge bg-surface shadow-xl ${
        tall ? 'h-[90dvh] max-md:h-[calc(var(--app-height,100dvh)-2rem-env(safe-area-inset-top)-var(--safe-bottom))]' : 'max-h-[90dvh] max-md:max-h-[calc(var(--app-height,100dvh)-2rem-env(safe-area-inset-top)-var(--safe-bottom))]'
      }`}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-separator px-4 py-2">
        <h2 className="min-w-32 flex-1 truncate text-sm font-semibold" title={title}>
          {title}
        </h2>
        {toolbar}
        <button type="button" onClick={onClose} aria-label={t('Close')} className={overlayButton}>
          <UiIcon name="close" className="h-3.5 w-3.5" />
          <span className="max-sm:hidden">{t('Close')}</span>
        </button>
      </header>
      <div className={`min-h-0 ${bodyClassName} ${tall ? 'flex-1' : 'overflow-auto'}`}>{children}</div>
      {footer && <footer className="shrink-0 border-t border-separator px-4 py-2">{footer}</footer>}
    </div>
  );
}
