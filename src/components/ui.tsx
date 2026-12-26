import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CanvasApiError } from '../api/client';
import { BarTitle } from '../context/BarContext';
import { useBack } from '../context/TrailContext';
import { t } from '../i18n';
import { Disclosure, UiIcon } from './icons';

// The shared pieces every screen is built from, so the same kind of control looks the same everywhere. Colors are the
// roles in index.css (bg-surface, bg-fill, text-muted…), never neutral-*.

export type ButtonKind = 'primary' | 'danger' | 'secondary' | 'remove' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

const BUTTON_KIND: Record<ButtonKind, string> = {
  /** The one main action of a form or a screen. */
  primary: 'bg-accent-600 text-white hover:bg-accent-700',
  /** The main action where it deletes or discards something (components/Question.tsx). */
  danger: 'bg-red-600 text-white hover:bg-red-700',
  /** Every other action, Cancel beside the main one included: a gray fill, no outline. */
  secondary: 'bg-fill text-label hover:bg-fill-strong',
  /** Delete beside other actions, where a question follows: `secondary` with red words. */
  remove: 'bg-fill text-red-700 hover:bg-fill-strong dark:text-red-400',
  /** Low-key actions in toolbars and lists: no background until hovered. */
  ghost: 'text-muted hover:bg-fill hover:text-label',
};
const BUTTON_SIZE: Record<ButtonSize, string> = {
  /** In dense places: the sidebar, a list row. */
  xs: 'gap-1 px-2 py-0.5 text-xs pointer-coarse:min-h-8',
  /** Toolbars (the file viewer, the overlay's header). */
  sm: 'gap-1.5 px-2.5 py-1 text-sm',
  md: 'gap-1.5 px-3 py-1.5 text-sm',
  lg: 'gap-2 px-4 py-2 text-sm',
};

/** Takes taps a little above and below too, on a touch screen: at least 36 px high in all, looking the same. */
const tallTapClass = "pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1 pointer-coarse:after:content-['']";

/**
 * A button's classes, for <button>, <Link> and <a> alike. The transparent border keeps a button the same height as a
 * text field (which has a visible one) beside it.
 */
export function buttonClass(kind: ButtonKind = 'secondary', size: ButtonSize = 'md'): string {
  return `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-transparent font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_KIND[kind]} ${BUTTON_SIZE[size]} ${tallTapClass}`;
}

/**
 * The row of buttons that ends a form, a question or a dialog: at the right, Cancel (`secondary`) first and the main button
 * last. Something said beside them takes `mr-auto`.
 */
export const actionsClass = 'flex flex-wrap items-center justify-end gap-2';

/**
 * For a small control that cannot grow (the × in a chip, a like under a bubble): on a touch screen it also takes the taps
 * just around it. Not for buttons side by side, whose areas would overlap.
 */
export const tapAreaClass = "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']";

/**
 * For the name that opens a list's row (a file, a unit item, a person): on a touch screen a tap anywhere on the row opens
 * it too. The row is `relative`, with nothing `relative` between the two; another control in the row comes after the
 * name and is `relative` itself, so it keeps its own taps. A table row cannot be `relative` everywhere: its first cell is.
 */
export const rowLinkClass = "pointer-coarse:after:absolute pointer-coarse:after:inset-0 pointer-coarse:after:content-['']";

/** An icon-only button: a square hit area (36 px on a touch screen), the icon centered, gray until hovered. Give it an aria-label. */
export function iconButtonClass(size: 'sm' | 'md' = 'md'): string {
  return `inline-grid shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-label disabled:pointer-events-none disabled:opacity-30 ${size === 'sm' ? 'h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9' : 'h-8 w-8 pointer-coarse:h-9 pointer-coarse:w-9'}`;
}

/** A text field or text area (add the size and width where it is used); a dropdown is components/Select.tsx, which looks the same. */
export const fieldClass = 'rounded-md border border-control bg-surface text-sm';

/** On a touch screen, the one height of a search field and a dropdown (SearchField, Select), which stand side by side. */
export const touchFieldClass = 'pointer-coarse:min-h-11 pointer-coarse:text-base';

/** Cards under each other: 24 px between them, 16 on a phone. For a grid of columns: `gap-4 md:gap-6`. */
export const stackClass = 'space-y-4 md:space-y-6';

/**
 * A page of two columns, the main one (`mainColumnClass`) and a narrow one beside it: thirds on a wide window. From `lg`
 * to `xl` (a tablet on its side) a third is too little for a form or a reply box, so the narrow one has a width of its own.
 */
export const columnsClass = 'grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-3';
export const mainColumnClass = `${stackClass} xl:col-span-2`;

/** A link inside text or a card: the accent color, underlined on hover. */
export const linkClass = 'text-accent-600 hover:underline dark:text-accent-400';

/** A tab in a TabBar (components/TabBar.tsx) (a course's tabs, Settings, All assignments, the submission form): the accent underline when selected. */
export function tabClass(selected: boolean): string {
  return `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
    selected ? 'border-accent-600 text-accent-700 dark:border-accent-400 dark:text-accent-300' : 'border-transparent text-muted hover:text-label'
  }`;
}

/** A filter or toggle pill (Grades' All / Graded / Missing, People's roles, picking recipients): accent-filled when on. */
export function pillClass(on: boolean): string {
  return `${tallTapClass} pointer-coarse:after:-inset-y-1.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
    on ? 'bg-accent-600 text-white' : 'bg-fill text-label hover:bg-fill-strong'
  }`;
}

/** A small gray label beside a name ("dropped"), the same size as a small NewPill. */
export const chipClass = 'inline-flex items-center rounded-full bg-fill px-2 py-0.5 text-[11px] text-muted';

/**
 * "Move up" and "Move down" for an item in a list the student orders (courses in Settings, sections of Pages).
 * `keepFocus`: the arrow just used keeps the focus also where it can go no further (a disabled button would lose it).
 */
export function MoveButtons({ name, onUp, onDown, size = 'md', keepFocus }: { name: string; onUp?: () => void; onDown?: () => void; size?: 'sm' | 'md'; keepFocus?: boolean }) {
  const off = (no: boolean) => (keepFocus ? { 'aria-disabled': no || undefined } : { disabled: no });
  const look = `${iconButtonClass(size)} aria-disabled:pointer-events-none aria-disabled:opacity-30`;
  return (
    <span className="flex shrink-0 items-center">
      <button type="button" className={look} {...off(!onUp)} onClick={onUp} aria-label={t('Move {name} up', { name })} title={t('Move up')}>
        <UiIcon name="chevronUp" />
      </button>
      <button type="button" className={look} {...off(!onDown)} onClick={onDown} aria-label={t('Move {name} down', { name })} title={t('Move down')}>
        <UiIcon name="chevronDown" />
      </button>
    </span>
  );
}

/**
 * The small × that takes something out of a list before it is sent (a file to hand in, an attachment, a recipient).
 * `onAccent`: on an accent-colored chip.
 */
export function RemoveButton({ label, onClick, disabled, onAccent }: { label: string; onClick: () => void; disabled?: boolean; onAccent?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`${tapAreaClass} inline-grid h-5 w-5 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-40 ${
        onAccent ? 'text-white/80 hover:bg-white/20 hover:text-white' : 'text-muted hover:bg-fill-strong hover:text-label'
      }`}
    >
      <UiIcon name="close" className="h-3.5 w-3.5" />
    </button>
  );
}

/**
 * Back to the screen the student came from (context/TrailContext.tsx): a chevron and that screen's name, above the
 * title. `to` and `children`: the list this screen belongs to, for when it was opened directly. Beside a title, use `BackRow`.
 * `onColor`: white, on a colored banner.
 */
export function BackLink({ to, children, arrow, onColor }: { to: string; children: ReactNode; arrow?: 'item' | 'page'; onColor?: boolean }) {
  const back = useBack(to);
  // after: a tap 36 px high, mostly above it, so that the title below keeps its own; on a phone, 44 px.
  const tap = "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-bottom-1 pointer-coarse:after:-top-3 pointer-coarse:after:content-['']";
  // As high as the first line of the title beside it, to stand in its middle.
  const alone = arrow
    ? `max-md:-ml-2 max-md:h-[1lh] max-md:w-8 max-md:shrink-0 max-md:justify-center max-md:pointer-coarse:after:-bottom-2.5 max-md:pointer-coarse:after:-left-2 max-md:pointer-coarse:after:-right-1 ${arrow === 'page' ? 'max-md:text-2xl' : 'max-md:text-lg max-md:leading-tight'}`
    : 'max-md:pointer-coarse:after:-bottom-3';
  return (
    <Link to={back.to} onClick={back.onClick} className={`relative -ml-1 inline-flex items-center gap-0.5 text-sm ${tap} ${alone} ${onColor ? 'text-white' : linkClass}`}>
      <UiIcon name="chevronLeft" className={arrow ? 'h-4 w-4 max-md:h-6 max-md:w-6' : 'h-4 w-4'} />
      <span className={arrow && 'max-md:sr-only'}>{back.label ?? children}</span>
    </Link>
  );
}

/**
 * The way back and the title row (`children`) of one thing inside a page. On a computer the link is above the title; on a
 * phone it is only an arrow at the start of the title's line, and the place's name is for a screen reader. `size`: 'page'
 * beside a title in `pageTitleClass`. The same elements either way, so nothing in the row starts anew when a phone is turned.
 */
export function BackRow({ to, label, size = 'item', children }: { to: string; label: ReactNode; size?: 'item' | 'page'; children: ReactNode }) {
  return (
    <div className="max-md:flex max-md:items-start max-md:gap-1">
      <BackLink to={to} arrow={size}>
        {label}
      </BackLink>
      <div className="max-md:min-w-0 max-md:flex-1">{children}</div>
    </div>
  );
}

/** "Open in Canvas" and other links that leave Courseline: the text, then the external-link icon. */
export function ExternalLabel({ children }: { children: ReactNode }) {
  // data-leave-label: a link with this label says it leaves, so it opens without asking first (context/LeaveContext.tsx).
  return (
    <span data-leave-label className="inline-flex items-center gap-1">
      {children}
      <UiIcon name="newWindow" className="h-3.5 w-3.5" />
    </span>
  );
}

/**
 * Something the student has not seen yet ("New", "New grade", "New feedback"): a dot and the words, in the accent.
 * `dot={false}` in a list whose rows already start with the unread dot (All assignments, Grades).
 */
export function NewPill({ children, small, dot = true, className = '' }: { children: string; small?: boolean; dot?: boolean; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-50 font-medium text-accent-700 dark:bg-accent-950 dark:text-accent-300 ${
        small ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-sm'
      } ${className}`}
    >
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent-600 dark:bg-accent-400" />}
      {children}
    </span>
  );
}

/** Something loading, centred in the space it will fill, with as much room above as below. */
export function Spinner({ label = t('Loading…') }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      {label}
    </div>
  );
}

/** What went wrong. `action`: something the student did failed, so a screen reader says it at once; not for what fails while a page loads. */
export function ErrorMessage({ error, onRetry, busy, action }: { error: Error; onRetry?: () => void; busy?: boolean; action?: boolean }) {
  // Not an error: the extension cannot see this part of the course (it is not in the course's Canvas menu).
  if (error instanceof CanvasApiError && error.kind === 'hidden') {
    return <p className="rounded-xl bg-surface p-4 text-sm text-muted">{error.message}</p>;
  }
  const hint =
    error instanceof CanvasApiError && error.kind === 'rate_limit'
      ? t('Canvas throttles heavy usage — give it a few seconds.')
      : null;
  return (
    <div role={action ? 'alert' : undefined} className="rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/60 dark:text-red-200">
      <p className="font-medium">{t('Something went wrong')}</p>
      <p className="mt-1">{error.message}</p>
      {hint && <p className="mt-1 opacity-80">{hint}</p>}
      {onRetry && (
        // Not `disabled` while busy: that would take the focus from it, and the next Enter with it.
        <button onClick={busy ? undefined : onRetry} aria-disabled={busy || undefined} className={`mt-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${buttonClass('secondary')}`}>
          {busy ? t('Checking…') : t('Try again')}
        </button>
      )}
    </div>
  );
}

/** All that a page inside another has to say when Canvas does not give it: the way back (as in `BackLink`), then what went wrong. */
export function LoadError({ to, label, error, onRetry }: { to: string; label: ReactNode; error: Error; onRetry: () => void }) {
  return (
    <>
      <BackLink to={to}>{label}</BackLink>
      <div className="mt-3">
        <ErrorMessage error={error} onRetry={onRetry} />
      </div>
    </>
  );
}

/** A card: white on the gray page in light mode (no outline), a step lighter than the black page in dark mode. */
export const cardClass = 'rounded-xl border border-edge bg-surface';

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`${cardClass} p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * The title of a <details>, with the app's arrow instead of the browser's triangle. Never a bare
 * <summary>. `className`: its size, weight and padding.
 */
export function FoldTitle({ children, className = 'text-sm font-medium' }: { children: ReactNode; className?: string }) {
  return (
    <summary className={`flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden ${className}`}>
      <Disclosure className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
    </summary>
  );
}

/** How many there are, after a title or a tab's name: "Undated · 3". The one way a count is written beside a name. `alert`: in red. */
export function Count({ n, alert }: { n: number; alert?: boolean }) {
  return <span className={`shrink-0 whitespace-pre font-normal tabular-nums ${alert ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}> · {n}</span>;
}

/** One part of a screen did not load, said in a plain line with Try again; the rest of it stays. The line goes while
 * that loads: a keyboard's focus goes from its button to the card around it (or the page), not back to the top. */
export function FailedLine({ error, onRetry, className = '', linkClassName = '', children }: { error?: Error; onRetry: () => void; className?: string; linkClassName?: string; children: ReactNode }) {
  const retry = (e: MouseEvent<HTMLButtonElement>) => {
    const around = e.currentTarget.closest<HTMLElement>('section, main');
    if (around && document.activeElement === e.currentTarget) {
      if (!around.hasAttribute('tabindex')) {
        around.tabIndex = -1;
        around.addEventListener('blur', () => around.removeAttribute('tabindex'), { once: true });
      }
      around.focus({ preventScroll: true });
    }
    onRetry();
  };
  return (
    <p className={`text-sm text-muted ${className}`} title={error?.message}>
      {children}{' '}
      <button type="button" onClick={retry} className={`${linkClassName} ${linkClass}`}>
        {t('Try again')}
      </button>
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

/** An empty state that is all a page (or its part under the title) has to say: in a card, as everything else on a page is. */
export function EmptyCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <EmptyState>{children}</EmptyState>
    </Card>
  );
}

/** The title of a page the sidebar opens, or of a course, a group or a community: an <h1>. */
export const pageTitleClass = 'text-2xl font-bold tracking-tight';

/** The title of one thing inside those (an assignment, a discussion, a quiz, a page): an <h2>, a step smaller, and smaller again on a phone. */
export const itemTitleClass = 'min-w-0 text-xl font-bold tracking-tight wrap-break-word max-md:text-lg max-md:leading-tight';

/** A title in a phone's top bar: one line. A long one is cut, and read in full by a screen reader. */
export const barTitleClass = 'max-md:min-w-0 max-md:truncate max-md:text-lg max-md:tracking-normal';

/** The title of a page the sidebar opens: in the top bar on a phone (context/BarContext.tsx). */
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <BarTitle>
      <h1 className={`${pageTitleClass} md:mb-4 ${barTitleClass}`}>{children}</h1>
    </BarTitle>
  );
}

/**
 * A list of rows with lines between them, inside a card. The rows have padding of their own (`py-2`, `py-2.5` or
 * `py-3`: say which), which is taken off at the list's two ends, so it does not add to the card's.
 */
export function rowsClass(padding: 2 | 2.5 | 3): string {
  return `divide-y divide-separator ${{ 2: '-my-2', 2.5: '-my-2.5', 3: '-my-3' }[padding]}`;
}

/** A ghost button (size `sm`) at the end of a card: its text, not its invisible edge, lines up with the card's text. */
export const ghostEndClass = `-mb-1 -ml-2.5 ${buttonClass('ghost', 'sm')}`;

/** The browser blocked the new tab a quiz or an external tool opens in (hooks/useCanvasTab.ts). */
export function TabBlocked() {
  return <p role="alert" className="mb-3 text-sm text-amber-700 dark:text-amber-400">{t('Your browser blocked the new tab. Allow pop-ups for Courseline and try again.')}</p>;
}
