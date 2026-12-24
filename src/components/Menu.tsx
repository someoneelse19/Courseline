import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLeaveMotion } from '../lib/leaveMotion';
import { UiIcon, type UiIconName } from './icons';
import { useWentBack } from '../lib/pageLeft';

// Everything that floats from a button: a menu of actions or views (`Menu`), a dropdown's list (Select.tsx, in a
// `FloatingLayer`) and a panel with more in it (`FloatingBox`). One look and one motion.

/** The look of what floats: put it on nothing else, and give it no other corner, border or shadow. */
const boxClass = 'rounded-lg border border-edge bg-surface text-sm text-label shadow-lg';

/** Space kept around what floats, in px. */
const GAP = 8;

/**
 * A floating panel drawn where it is used, inside its `relative` parent (Messages' filter, search results, the text
 * editor's menus). `className`: its place, its size and the corner it grows from (`origin-top-right`).
 */
export function FloatingBox({ className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<{ marginLeft: number; transformOrigin: string }>();
  useLeaveMotion(ref, 'menu');
  // Moved sideways to stay inside what would cut it off. From the layout's own numbers: it is still growing.
  useLayoutEffect(() => {
    const el = ref.current!;
    let clip = el.parentElement;
    while (clip && getComputedStyle(clip).overflowX === 'visible') clip = clip.parentElement;
    // A field in it that took the focus has already pulled a dialog sideways.
    if (clip && getComputedStyle(clip).overflowX === 'hidden') clip.scrollLeft = 0;
    const edges = clip?.getBoundingClientRect();
    const min = Math.max(0, edges?.left ?? 0) + GAP;
    const max = Math.min(innerWidth, edges?.right ?? innerWidth) - GAP;
    const left = (el.offsetParent?.getBoundingClientRect().left ?? 0) + el.offsetLeft;
    const by = Math.max(min, Math.min(left, max - el.offsetWidth)) - left;
    if (!by || !el.offsetWidth) return;
    const [x, y] = getComputedStyle(el).transformOrigin.split(' ');
    setMoved({ marginLeft: by, transformOrigin: `${parseFloat(x) - by}px ${y}` });
  }, []);
  return (
    <div ref={ref} style={moved} {...rest} className={`${boxClass} animate-menu ${className}`}>
      {children}
    </div>
  );
}

const MAX_HEIGHT = 320;

/** What it opens from: a button, or a place in the window (a right click). */
export type FloatingAnchor = HTMLElement | { x: number; y: number };

/**
 * A floating box over the whole page, under what it opened from, or over it where there is more room. It is in the
 * browser's top layer, so nothing cuts it off, and it covers the page: a tap outside only closes it. Its events stay in it.
 */
export function FloatingLayer({ at, align = 'start', matchWidth, onClose, children }: { at: FloatingAnchor; align?: 'start' | 'end'; matchWidth?: boolean; onClose: () => void; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = at instanceof HTMLElement ? at : null;
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const [origin, setOrigin] = useState('');
  useLeaveMotion(layer, 'menu');
  useLayoutEffect(() => {
    const el = layer.current!;
    if (el.showPopover) {
      el.setAttribute('popover', 'manual');
      el.showPopover();
    }
    const r = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
    const space = at instanceof HTMLElement ? 4 : 0;
    const { offsetWidth, offsetHeight } = box.current!;
    const below = innerHeight - r.bottom - GAP;
    const above = r.top - GAP;
    const up = offsetHeight + space > below && above > below;
    setPlace({
      left: Math.max(GAP, Math.min(align === 'end' ? r.right - offsetWidth : r.left, innerWidth - offsetWidth - GAP)),
      ...(up ? { bottom: innerHeight - r.top + space } : { top: r.bottom + space }),
      maxHeight: Math.min(MAX_HEIGHT, (up ? above : below) - space),
    });
    // The layer grows from the corner at the button, and the box with it.
    setOrigin(`${align === 'end' ? r.right : r.left}px ${up ? r.top : r.bottom}px`);
  }, [at, align]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const resized = () => close.current();
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  useWentBack(onClose);
  // It is drawn elsewhere, but React hands its events on to the form, row or dialog its button is in, and Escape would
  // close that too.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div
      ref={layer}
      style={{ transformOrigin: origin }}
      // `block`: seen while it fades, when it is no longer in the top layer.
      className="animate-menu fixed inset-0 z-[60] m-0 block h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0"
      onMouseDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
      }}
      onInput={stop}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        ref={box}
        style={{ minWidth: matchWidth ? button?.offsetWidth : undefined, ...(place ?? { opacity: 0, maxHeight: MAX_HEIGHT }) }}
        className={`${boxClass} absolute max-w-[min(28rem,calc(100vw-1rem))] overflow-y-auto py-1 pointer-coarse:text-base`}
      >
        {children}
      </div>
    </div>,
    // Inside the dialog it belongs to, if any: a press in it is then not one outside the dialog.
    button?.closest('[role="dialog"]') ?? document.body,
  );
}

export interface MenuItem {
  label: string;
  icon?: UiIconName;
  /** For a choice of views: a tick on the one in use. */
  checked?: boolean;
  onClick: () => void;
}

/**
 * A menu of actions, or of views with a tick on the one in use. The focus goes to it and back to its button (`onClose`
 * does that when it opened `at` a point). Arrows, Home and End move; Escape, Tab or a tap outside close it.
 */
export function Menu({ at, label, items, onClose }: { at: FloatingAnchor; label: string; items: readonly MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const all = () => [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
  const close = () => {
    onClose();
    if (at instanceof HTMLElement) at.focus({ preventScroll: true });
  };
  useEffect(() => {
    all()[Math.max(0, items.findIndex((i) => i.checked))]?.focus({ preventScroll: true });
    // Once, as it opens.
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      return close();
    }
    const list = all();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    list[(next + list.length) % list.length].focus();
  };
  const views = items.some((i) => i.checked !== undefined);
  // From a button on the right of the window it opens to the left.
  const r = at instanceof HTMLElement ? at.getBoundingClientRect() : null;
  return (
    <FloatingLayer at={at} align={r && r.left + r.right > innerWidth ? 'end' : 'start'} onClose={close}>
      <div ref={ref} role="menu" aria-label={label} onKeyDown={keys} className="min-w-44">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            role={views ? 'menuitemradio' : 'menuitem'}
            aria-checked={views ? !!it.checked : undefined}
            tabIndex={-1}
            onClick={() => {
              close();
              it.onClick();
            }}
            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-fill focus:bg-fill focus:outline-none pointer-coarse:py-2.5"
          >
            {views && <Tick on={!!it.checked} />}
            {it.icon && !views && <UiIcon name={it.icon} className="h-4 w-4 shrink-0 text-muted" />}
            <span className="min-w-0 flex-1">{it.label}</span>
            {it.icon && views && <UiIcon name={it.icon} className="h-5 w-5 shrink-0 text-muted" />}
          </button>
        ))}
      </div>
    </FloatingLayer>
  );
}

/** The tick before the choice in use, in every menu and dropdown; its space stays for the others. */
export function Tick({ on }: { on: boolean }) {
  return <UiIcon name="check" className={`h-4 w-4 shrink-0 ${on ? 'text-accent-600 dark:text-accent-400' : 'invisible'}`} />;
}
