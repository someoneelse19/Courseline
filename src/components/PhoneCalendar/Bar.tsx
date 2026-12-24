import type { ReactNode } from 'react';
import { UiIcon, type UiIconName } from '../icons';
import { Menu } from '../Menu';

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

/** The menu of a screen's views, from its button, with a tick on the one in use. */
export function ViewMenu<T extends string>({ at, label, options, value, onPick, onClose }: { at: HTMLElement; label: string; options: { value: T; label: string; icon: UiIconName }[]; value: T; onPick: (value: T) => void; onClose: () => void }) {
  return <Menu at={at} label={label} items={options.map((o) => ({ label: o.label, icon: o.icon, checked: value === o.value, onClick: () => onPick(o.value) }))} onClose={onClose} />;
}
