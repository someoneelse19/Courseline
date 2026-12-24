import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SearchField } from './SearchField';
import { FloatingBox } from './Menu';
import { useWentBack } from '../lib/pageLeft';

/**
 * A search field at the right of a title row (Search this course, Search settings): typing shows the results in a panel
 * under it. Esc or a click outside closes the panel, keeping the text; Esc again clears it. `children` draws the panel
 * and calls `done` once a result is opened, which clears the field.
 */
export function SearchBox({ label, text, onText, children }: { label: string; text: string; onText: (text: string) => void; children: (done: () => void) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // A click or tap outside the field and its panel closes the panel (the text stays, to come back to).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useWentBack(() => setOpen(false));
  const done = () => {
    onText('');
    setOpen(false);
  };

  return (
    <div ref={box} className="relative w-full sm:w-64">
      <SearchField
        label={label}
        value={text}
        onChange={(next) => {
          onText(next);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          if (open && text) return setOpen(false);
          onText('');
          e.currentTarget.blur();
        }}
      />
      {open && text.trim() && (
        <FloatingBox className="absolute right-0 top-full z-30 mt-2 max-h-[min(28rem,60vh)] w-[min(28rem,calc(100vw-2rem))] origin-top overflow-y-auto overscroll-contain p-3">
          {children(done)}
        </FloatingBox>
      )}
    </div>
  );
}
