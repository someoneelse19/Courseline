import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePhone } from '../hooks/usePhone';
import { useWentBack } from '../lib/pageLeft';
import { t } from '../i18n';
import { foldName } from '../lib/messages';
import { UiIcon } from './icons';
import { Sheet } from './Sheet';
import { fieldClass } from './ui';

// The app's one dropdown, in place of the browser's <select>: a button that opens a list under it, or on a phone a sheet
// from the bottom. Focus goes to the list and back to the button. Arrows, Home, End and Page Up / Down move, typing goes
// to what starts with it, Enter or Space picks, Escape and Tab close.

type Value = string | number;
export interface SelectOption<T extends Value> {
  value: T;
  label: string;
  /** What the button says once it is picked, when the label is too long for it. */
  short?: string;
  disabled?: boolean;
}

const SIZE = { sm: 'px-2 py-1', md: 'px-3 py-1.5', lg: 'px-3 py-2' };
/** Space kept around the list, in px. */
const GAP = 8;
const MAX_HEIGHT = 320;
/** From this many options on, a phone's sheet has a search field (the time zones). */
const SEARCH_FROM = 20;
/** Letters typed closer together than this (ms) are one word. */
const TYPING = 700;

export function Select<T extends Value>({
  label,
  title = label,
  value,
  options,
  onChange,
  size = 'md',
  inRow = false,
  id,
  disabled,
  className = '',
}: {
  /** What it picks: its name for screen readers, and the title of a phone's sheet unless `title` says it shorter. */
  label: string;
  title?: string;
  value: T | undefined;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  size?: keyof typeof SIZE;
  /** In a row of a phone's sheet: a gray fill instead of a field's outline. */
  inRow?: boolean;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const phone = usePhone();
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  /** Set while it is open: the letter it was opened with, if any. */
  const [open, setOpen] = useState<{ typed: string } | null>(null);
  const show = (typed = '') => {
    // Safari does not focus a button that is clicked, and the sheet gives the focus back to what had it.
    trigger.current?.focus({ preventScroll: true });
    setOpen({ typed });
  };
  const close = () => {
    setOpen(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const pick = (o: SelectOption<T>) => {
    close();
    if (o.value === value) return;
    // As a <select> does: forms that ask before discarding what was typed listen for it (Calendar/useTyped.ts).
    trigger.current?.dispatchEvent(new Event('input', { bubbles: true }));
    onChange(o.value);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && !isLetter(e)) return;
    e.preventDefault();
    show(isLetter(e) ? e.key : '');
  };
  // What happens in the list stays there: it is drawn elsewhere, but React hands its events on to the form, row or
  // dialog the button is in, and Escape would close that too.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const kept = {
    onClick: stop,
    onMouseDown: stop,
    onInput: stop,
    onKeyDown: (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
    },
  };
  const chosen = options.find((o) => o.value === value);
  const list = { id: listId, label, options, value, onPick: pick, onClose: close };

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={!!open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={keys}
        className={`inline-flex min-w-0 max-w-full items-center justify-between gap-1.5 text-left font-normal text-label disabled:cursor-not-allowed disabled:opacity-50 ${
          inRow ? 'rounded-md bg-fill px-2 py-1 text-base active:bg-fill-strong' : `${fieldClass} ${SIZE[size]} enabled:hover:tint pointer-coarse:min-h-11 pointer-coarse:text-base`
        } ${className}`}
      >
        <span className="truncate">{chosen?.short || chosen?.label || '\u00a0'}</span>
        <UiIcon name="chevronDown" className="h-4 w-4 shrink-0 text-muted" />
      </button>
      {open &&
        createPortal(
          <div className="contents" {...kept}>
            {phone ? <PhoneList {...list} typed={open.typed} title={title} /> : <Dropdown {...list} typed={open.typed} at={trigger.current!} />}
          </div>,
          // Inside the dialog it belongs to, if any: a press in the list is then not one outside the dialog.
          trigger.current?.closest('[role="dialog"]') ?? document.body,
        )}
    </>
  );
}

interface ListProps<T extends Value> {
  id: string;
  label: string;
  options: readonly SelectOption<T>[];
  value: T | undefined;
  typed: string;
  onPick: (o: SelectOption<T>) => void;
  onClose: () => void;
}

/** The list under the button (or over it, where there is more room), above everything else on the page. */
function Dropdown<T extends Value>({ at, ...list }: ListProps<T> & { at: HTMLElement }) {
  const layer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const el = layer.current!;
    // The browser's top layer, so a dialog that scrolls or a bar above it does not cut the list off.
    if (el.showPopover) {
      el.setAttribute('popover', 'manual');
      el.showPopover();
    }
    const button = at.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = box.current!;
    const below = innerHeight - button.bottom - GAP;
    const above = button.top - GAP;
    const up = offsetHeight + 4 > below && above > below;
    setPlace({
      left: Math.max(GAP, Math.min(button.left, innerWidth - offsetWidth - GAP)),
      ...(up ? { bottom: innerHeight - button.top + 4 } : { top: button.bottom + 4 }),
      maxHeight: Math.min(MAX_HEIGHT, (up ? above : below) - 4),
    });
  }, [at]);
  const close = useRef(list.onClose);
  close.current = list.onClose;
  useEffect(() => {
    const resized = () => close.current();
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  useWentBack(list.onClose);
  return (
    <div
      ref={layer}
      className="fixed inset-0 z-[60] m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && list.onClose()}
    >
      <div
        ref={box}
        style={{ minWidth: at.offsetWidth, ...(place ?? { opacity: 0, maxHeight: MAX_HEIGHT }) }}
        className="absolute max-w-[min(28rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-edge bg-surface py-1 text-sm text-label shadow-lg pointer-coarse:text-base"
      >
        <Options {...list} rowClass="gap-2 px-3 py-1.5 pointer-coarse:py-2.5" />
      </div>
    </div>
  );
}

/** The list in a sheet, with a search field when it is long. */
function PhoneList<T extends Value>({ title, ...list }: ListProps<T> & { title: string }) {
  const [query, setQuery] = useState('');
  const q = foldName(query.trim());
  // After the sheet, which takes the focus itself as it opens.
  useEffect(() => document.getElementById(list.id)?.focus({ preventScroll: true }), [list.id]);
  const shown = q ? list.options.filter((o) => foldName(o.label).includes(q)) : list.options;
  return (
    <Sheet title={title} onClose={list.onClose}>
      {list.options.length >= SEARCH_FROM && (
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search…')} aria-label={t('Search…')} className={`mb-3 w-full px-3 py-2 ${fieldClass}`} />
      )}
      {shown.length === 0 && <p className="px-4 text-sm text-muted">{t('Nothing matches “{query}”.', { query: query.trim() })}</p>}
      <div className="overflow-hidden rounded-xl bg-surface">
        <Options {...list} options={shown} quiet listClass="divide-y divide-separator" rowClass="min-h-12 gap-3 px-4 py-2.5 text-base active:bg-fill" />
      </div>
    </Sheet>
  );
}

/** The options themselves. `quiet` (a sheet): it leaves the focus to the sheet, and
 * marks the option the keys are on only once a key has moved it. */
function Options<T extends Value>({ id, label, options, value, typed, onPick, onClose, quiet, listClass = '', rowClass }: ListProps<T> & { quiet?: boolean; listClass?: string; rowClass: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const usable = (i: number) => !!options[i] && !options[i].disabled;
  const chosen = options.findIndex((o) => o.value === value && !o.disabled);
  const [active, setActive] = useState(() => {
    const found = typed ? findTyped(options, typed, chosen) : -1;
    return found >= 0 ? found : chosen >= 0 ? chosen : options.findIndex((o) => !o.disabled);
  });
  const [moved, setMoved] = useState(!quiet);
  const word = useRef({ text: typed, at: typed ? Date.now() : 0 });

  const reveal = (i: number, block: ScrollLogicalPosition) => ref.current?.children[i]?.scrollIntoView?.({ block });
  useEffect(() => {
    if (!quiet) ref.current?.focus({ preventScroll: true });
    reveal(active, 'center');
    // Once, as it opens.
  }, []);

  const go = (i: number) => {
    if (!usable(i)) return;
    setActive(i);
    setMoved(true);
    reveal(i, 'nearest');
  };
  /** The first usable option at `from` or on from it, `step` at a time. */
  const next = (from: number, step: 1 | -1) => {
    let i = Math.max(0, Math.min(options.length - 1, from));
    while (options[i] && !usable(i)) i += step;
    return i;
  };
  const keys = (e: KeyboardEvent) => {
    const typing = Date.now() - word.current.at < TYPING;
    if (e.key === 'Tab') onClose();
    else if (e.key === 'Enter' || (e.key === ' ' && !typing)) usable(active) && onPick(options[active]);
    else if (e.key === 'ArrowDown') go(next(active + 1, 1));
    else if (e.key === 'ArrowUp') go(next(active - 1, -1));
    else if (e.key === 'PageDown') go(next(active + 10, -1));
    else if (e.key === 'PageUp') go(next(active - 10, 1));
    else if (e.key === 'Home') go(next(0, 1));
    else if (e.key === 'End') go(next(options.length - 1, -1));
    else if (isLetter(e) || e.key === ' ') {
      word.current = { text: (typing ? word.current.text : '') + e.key, at: Date.now() };
      go(findTyped(options, word.current.text, active));
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={ref} id={id} role="listbox" aria-label={label} tabIndex={-1} aria-activedescendant={usable(active) ? `${id}-${active}` : undefined} onKeyDown={keys} className={`outline-none ${listClass}`}>
      {options.map((o, i) => (
        <div
          key={o.value}
          id={`${id}-${i}`}
          role="option"
          aria-selected={o.value === value}
          aria-disabled={o.disabled || undefined}
          onClick={() => !o.disabled && onPick(o)}
          onMouseMove={() => !quiet && i !== active && usable(i) && setActive(i)}
          className={`flex select-none items-center ${rowClass} ${o.disabled ? 'text-faint' : 'cursor-pointer'} ${moved && i === active ? 'bg-fill' : ''}`}
        >
          <UiIcon name="check" className={`h-4 w-4 shrink-0 ${o.value === value ? 'text-accent-600 dark:text-accent-400' : 'invisible'}`} />
          <span className="min-w-0 flex-1 break-words">{o.label}</span>
        </div>
      ))}
    </div>
  );
}

const isLetter = (e: KeyboardEvent) => e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey;

/**
 * Where typing `typed` goes from option `from`: the next one that starts with it, else one with a word that does
 * ("madrid" finds Europe/Madrid). The same letter again goes on to the next such option. -1 when there is none.
 */
export function findTyped(options: readonly { label: string; disabled?: boolean }[], typed: string, from: number): number {
  const folded = foldName(typed);
  const again = [...folded].every((c) => c === folded[0]);
  const q = again ? folded.slice(0, 1) : folded;
  const start = again ? from + 1 : Math.max(0, from);
  const order = options.map((_, i) => (start + i) % options.length).filter((i) => !options[i].disabled);
  const labels = options.map((o) => foldName(o.label));
  return order.find((i) => labels[i].startsWith(q)) ?? order.find((i) => labels[i].split(/[\s/(]+/).some((w) => w.startsWith(q))) ?? -1;
}
