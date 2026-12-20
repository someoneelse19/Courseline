import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { UiIcon } from './icons';
import { cardClass, fieldClass } from './ui';

/**
 * A search field at the right of a title row (Search this course, Search settings): typing shows the results in a panel
 * under it. Esc or a click outside closes the panel, keeping the text; Esc again clears it. `children` draws the panel
 * and calls `done` once a result is opened, which clears the field.
 */
export function SearchBox({ label, text, onText, children }: { label: string; text: string; onText: (text: string) => void; children: (done: () => void) => ReactNode }) {
  const fieldId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // A click or tap outside the field and its panel closes the panel (the text stays, to come back to).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const done = () => {
    onText('');
    setOpen(false);
  };

  return (
    <div ref={box} className="relative w-full sm:w-64">
      <label htmlFor={fieldId} className="sr-only">
        {label}
      </label>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted">
        <UiIcon name="search" />
      </span>
      <input
        id={fieldId}
        type="search"
        value={text}
        onChange={(e) => {
          onText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          if (open && text) return setOpen(false);
          onText('');
          e.currentTarget.blur();
        }}
        placeholder={label}
        className={`w-full py-1.5 pl-8 pr-3 text-sm ${fieldClass}`}
      />
      {open && text.trim() && (
        <div className={`absolute right-0 top-full z-30 mt-2 max-h-[min(28rem,60vh)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 shadow-lg ${cardClass}`}>
          {children(done)}
        </div>
      )}
    </div>
  );
}
