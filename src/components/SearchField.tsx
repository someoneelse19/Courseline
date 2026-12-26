import type { ComponentPropsWithRef } from 'react';
import { UiIcon } from './icons';
import { fieldClass, touchFieldClass } from './ui';

/**
 * The app's one search field: a magnifier, and what it searches as its name and placeholder ("Search files", no
 * dots). `short`: the placeholder where that would be cut; the name stays. `className` places it (width, margin). For results in a panel under the field, use `SearchBox`.
 */
export function SearchField({ label, short, value, onChange, className = '', ...input }: Omit<ComponentPropsWithRef<'input'>, 'value' | 'onChange' | 'type'> & { label: string; short?: string; value: string; onChange: (text: string) => void }) {
  return (
    <div className={`relative ${className}`}>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted">
        <UiIcon name="search" />
      </span>
      <input {...input} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={short ?? label} aria-label={label} className={`w-full py-1.5 pl-8 ${short ? 'pr-1' : 'pr-3'} ${fieldClass} ${touchFieldClass}`} />
    </div>
  );
}
