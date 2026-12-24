// The small parts the toolbar is built from: buttons, dropdowns and the form fields inside them.
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { t } from '../../i18n';
import { UiIcon, type UiIconName } from '../icons';
import { buttonClass, fieldClass } from '../ui';
import { COLORS, type MenuId } from './options';
import { FloatingBox, Tick } from '../Menu';

const btnClass = (active?: boolean) =>
  `inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-sm hover:bg-fill-strong disabled:opacity-40 disabled:hover:bg-transparent ${
    active ? 'bg-fill-strong text-accent-700 dark:text-accent-300' : ''
  }`;

export function Btn({ title, active, disabled, onClick, children }: { title: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      // mousedown would move focus (and the selection) out of the editor before the click fires.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={btnClass(active)}
    >
      {children}
    </button>
  );
}

export const Sep = () => <span aria-hidden className="mx-1 h-5 w-px bg-separator" />;

/** The small arrow on a toolbar button that opens a menu. */
export const Caret = () => <UiIcon name="chevronDown" className="h-3 w-3 opacity-70" />;

export const ALIGN_ICONS = { left: 'alignLeft', center: 'alignCenter', right: 'alignRight', justify: 'alignJustify' } as const satisfies Record<string, UiIconName>;

/**
 * A toolbar button that opens a dropdown. One open at a time; a click outside or Escape closes it (Escape stops there,
 * so it does not also close the editor). `panel` dropdowns hold a form.
 */
export function Menu({
  id,
  menu,
  setMenu,
  title,
  label,
  active,
  panel,
  wide,
  align = 'left',
  up,
  children,
}: {
  id: MenuId;
  menu: MenuId | null;
  setMenu: (m: MenuId | null) => void;
  title: string;
  label: ReactNode;
  active?: boolean;
  panel?: boolean;
  wide?: boolean;
  align?: 'left' | 'right';
  up?: boolean;
  children: ReactNode;
}) {
  const open = menu === id;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(null);
    };
    // Before the editor's dialog sees it, wherever the focus is: Escape closes the menu alone.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (ref.current?.contains(document.activeElement)) ref.current.querySelector('button')!.focus({ preventScroll: true });
      setMenu(null);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open, setMenu]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="true"
        aria-expanded={open}
        onMouseDown={(e) => !panel && e.preventDefault()}
        onClick={() => setMenu(open ? null : id)}
        className={btnClass(active || open)}
      >
        {label}
      </button>
      {open && (
        <FloatingBox
          role={panel ? 'dialog' : 'menu'}
          aria-label={title}
          className={`absolute z-20 ${
            up ? `bottom-full mb-1 ${align === 'right' ? 'origin-bottom-right' : 'origin-bottom-left'}` : `top-full mt-1 ${align === 'right' ? 'origin-top-right' : 'origin-top-left'}`
          } ${align === 'right' ? 'right-0' : 'left-0'} ${panel ? `${wide ? 'w-96' : 'w-72'} max-w-[85vw] p-3` : 'min-w-36 py-1'}`}
        >
          {children}
        </FloatingBox>
      )}
    </div>
  );
}

export function MenuItem({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={!!active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-fill pointer-coarse:py-2"
    >
      <Tick on={!!active} />
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}

/** A list button: the main part toggles the list, the arrow picks the marker style. */
export function SplitMenu({ id, menu, setMenu, title, active, onMain, main, children }: { id: MenuId; menu: MenuId | null; setMenu: (m: MenuId | null) => void; title: string; active: boolean; onMain: () => void; main: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center">
      <Btn title={title} active={active} onClick={onMain}>
        {main}
      </Btn>
      <Menu id={id} menu={menu} setMenu={setMenu} title={`${title}: ${t('style')}`} label={<Caret />}>
        {children}
      </Menu>
    </span>
  );
}

export function ColorMenu({ id, menu, setMenu, title, current, onPick, children }: { id: MenuId; menu: MenuId | null; setMenu: (m: MenuId | null) => void; title: string; current?: string; onPick: (color: string | null) => void; children: ReactNode }) {
  const pick = (c: string | null) => {
    onPick(c);
    setMenu(null);
  };
  return (
    <Menu id={id} menu={menu} setMenu={setMenu} title={title} label={<span className="border-b-[3px] px-0.5 leading-tight" style={{ borderColor: current ?? 'transparent' }}>{children}</span>} panel>
      <div className="grid grid-cols-6 gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            aria-label={c}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(c)}
            className={`h-7 w-7 rounded border ${current === c ? 'ring-2 ring-accent-500' : 'border-control'}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <label className="flex items-center gap-2">
          {t('Custom')}
          <input type="color" value={current && /^#[0-9a-f]{6}$/i.test(current) ? current : '#000000'} onChange={(e) => onPick(e.target.value)} className="h-7 w-10 cursor-pointer" />
        </label>
        <button type="button" onClick={() => pick(null)} className="rounded px-2 py-1 hover:bg-fill">
          {t('Remove color')}
        </button>
      </div>
    </Menu>
  );
}

export function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  // Not a <form>: the editor sits inside the submission form, and forms cannot nest.
  return (
    <div
      className="space-y-2.5"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          onSubmit();
        }
      }}
    >
      {/* The primary button submits through this context. */}
      <FormContext.Provider value={onSubmit}>{children}</FormContext.Provider>
    </div>
  );
}

const FormContext = createContext<() => void>(() => {});

export function PrimaryButton({ disabled, children }: { disabled?: boolean; children: ReactNode }) {
  const submit = useContext(FormContext);
  return (
    <div className="flex justify-end">
      <button type="button" disabled={disabled} onClick={submit} className={buttonClass('primary', 'sm')}>
        {children}
      </button>
    </div>
  );
}

export function SecondaryButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={buttonClass('secondary', 'sm')}>
      {children}
    </button>
  );
}

export function Field({ label, value, onChange, placeholder, autoFocus, disabled }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; disabled?: boolean }) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block text-muted">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        className={`w-full px-2 py-1 disabled:opacity-50 ${fieldClass}`}
      />
    </label>
  );
}

export function NumberInput({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="block flex-1 text-xs">
      <span className="mb-1 block text-muted">{label}</span>
      <input
        type="number"
        min={1}
        max={20}
        value={value}
        onChange={(e) => onChange(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
        className={`w-full px-2 py-1 ${fieldClass}`}
      />
    </label>
  );
}
