import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { UiIcon } from '../../components/icons';
import { pillClass } from '../../components/ui';
import { usePhone } from '../../hooks/usePhone';
import { t } from '../../i18n';

export type Filter = 'all' | 'graded' | 'missing' | 'pending';
export interface FilterOption {
  key: Filter;
  label: string;
  n: number;
  /** Something in it has feedback not looked at yet. */
  unread: boolean;
}
interface Props {
  options: FilterOption[];
  value: Filter;
  onPick: (f: Filter) => void;
}

/** Which assignments the Grades table shows: pills, or on a phone, where they do not fit, a menu. */
export function GradeFilter(props: Props) {
  return usePhone() ? <FilterMenu {...props} /> : <FilterPills {...props} />;
}

function FilterPills({ options, value, onPick }: Props) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={t('Filter assignments')}>
      {options.map((f) => (
        <button key={f.key} type="button" aria-pressed={value === f.key} onClick={() => onPick(f.key)} className={pillClass(value === f.key)}>
          {f.label} · {f.n}
          {f.unread && (
            <span className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${value === f.key ? 'bg-white' : 'bg-accent-600 dark:bg-accent-400'}`} title={t('New feedback')}>
              <span className="sr-only">{t('New feedback')}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function FilterMenu({ options, value, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const chosen = options.find((f) => f.key === value)!;
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      return close();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...menu.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length].focus();
  };
  return (
    <div className="relative min-w-0">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('Filter assignments')}: ${chosen.label} (${chosen.n})`}
        onClick={() => setOpen(!open)}
        className="flex h-9 max-w-full items-center gap-1.5 rounded-full bg-fill pl-3.5 pr-2.5 text-sm font-medium active:bg-fill-strong"
      >
        <span className="truncate">{chosen.label}</span>
        <span className="tabular-nums text-muted">{chosen.n}</span>
        {options.some((f) => f.unread) && <UnreadDot />}
        <UiIcon name="chevronDown" className="h-4 w-4 shrink-0 text-muted" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={close} />
          <div ref={menu} role="menu" aria-label={t('Filter assignments')} onKeyDown={keys} className="absolute right-0 top-full z-40 mt-1 w-60 overflow-hidden rounded-2xl border border-edge bg-surface py-1 shadow-xl">
            {options.map((f) => (
              <button
                key={f.key}
                type="button"
                role="menuitemradio"
                aria-checked={value === f.key}
                onClick={() => {
                  onPick(f.key);
                  close();
                }}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-fill"
              >
                <UiIcon name="check" className={`h-4 w-4 shrink-0 ${value === f.key ? 'text-accent-600 dark:text-accent-400' : 'invisible'}`} />
                <span className="min-w-0 flex-1">{f.label}</span>
                {f.unread && <UnreadDot />}
                <span className="text-sm tabular-nums text-muted">{f.n}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function UnreadDot() {
  return (
    <span className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400">
      <span className="sr-only">{t('New feedback')}</span>
    </span>
  );
}
