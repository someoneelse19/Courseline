import { useEffect, useRef, type ReactNode } from 'react';
import { UiIcon, type UiIconName } from '../icons';

/** The bar on top of each of the calendar's screens: the way back on the left, icons on the right. */
export function Bar({ left, children }: { left?: ReactNode; children?: ReactNode }) {
  return (
    <div className="relative z-20 flex h-12 shrink-0 items-center gap-2 px-3">
      <div className="min-w-0 flex-1">{left}</div>
      {children}
    </div>
  );
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-9 max-w-full items-center gap-0.5 rounded-full bg-fill pr-3.5 pl-1.5 font-medium active:bg-fill-strong">
      <UiIcon name="chevronLeft" className="h-5 w-5" />
      <span className="truncate">{label}</span>
    </button>
  );
}

/** The menu of a screen's views, with a tick on the one in use. */
export function ViewMenu<T extends string>({ label, options, value, onPick, onClose }: { label: string; options: { value: T; label: string; icon: UiIconName }[]; value: T; onPick: (value: T) => void; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return onClose();
    const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div ref={menu} role="menu" aria-label={label} onKeyDown={keys} className="absolute top-12 right-3 z-40 min-w-52 overflow-hidden rounded-2xl border border-edge bg-surface py-1 shadow-xl">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="menuitemradio"
            aria-checked={value === o.value}
            onClick={() => {
              onPick(o.value);
              onClose();
            }}
            className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-fill"
          >
            <UiIcon name="check" className={`h-4 w-4 ${value === o.value ? '' : 'invisible'}`} />
            <span className="flex-1">{o.label}</span>
            <UiIcon name={o.icon} className="h-5 w-5 text-muted" />
          </button>
        ))}
      </div>
    </>
  );
}
