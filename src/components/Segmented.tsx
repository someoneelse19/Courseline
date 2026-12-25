import type { ReactNode } from 'react';

/**
 * One view out of a few, side by side in a gray track (the calendar's Day, Week, Month, Year; By date or By unit). Pills
 * are for filters, underlined tabs for the parts of a page. The choices share the width that `className` gives it.
 * On a touch screen each is 36 px high itself: the track scrolls sideways, so it would cut off a larger tap area.
 * For the same reason the focus ring is drawn inside the choice.
 */
export function Segmented<T extends string>({ label, options, value, onChange, disabled, className = '' }: { label: string; options: readonly { value: T; label: ReactNode }[]; value: T; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex max-w-full overflow-x-auto rounded-lg bg-fill p-0.5 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`flex-auto whitespace-nowrap rounded-md px-3 py-1 text-sm max-md:px-2.5 pointer-coarse:min-h-9 focus-visible:-outline-offset-2 ${value === o.value ? 'bg-surface font-medium shadow-sm dark:bg-fill-strong' : 'text-muted enabled:hover:text-label'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
