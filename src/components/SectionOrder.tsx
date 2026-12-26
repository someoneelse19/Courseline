import type { RefObject } from 'react';
import { useDragReorder } from '../hooks/useDragReorder';
import { t } from '../i18n';
import { UiIcon, type UiIconName } from './icons';
import { cardClass, MoveButtons } from './ui';

export interface SectionRow {
  key: string;
  title: string;
  icon: UiIconName;
}

/**
 * The Pages tab on a phone while its order is changed: only the sections' names, each with a handle to drag it by. The
 * row follows the finger and a line shows where it will land; the arrows do the same without dragging. `cover`: the bar
 * that stays over the end of the list.
 */
export function SectionOrder({ sections, onMove, cover }: { sections: SectionRow[]; onMove: (from: number, to: number) => void; cover?: RefObject<HTMLElement> }) {
  const drag = useDragReorder<HTMLUListElement>(sections.length, onMove, (): { top: number; bottom: number } => ({
    // The course's tabs stay at the top (CourseLayout).
    top: drag.listRef.current?.closest('main')?.querySelector('[data-course-header]')?.getBoundingClientRect().bottom ?? -Infinity,
    bottom: cover?.current?.getBoundingClientRect().top ?? Infinity,
  }));
  return (
    // `overflow-anchor`: Chrome would follow a neighbor of the row that moved, and leave that row out of sight.
    <ul ref={drag.listRef} className={`[overflow-anchor:none] divide-y divide-separator overflow-hidden ${cardClass}`}>
      {sections.map((s, i) => {
        const { dragging, dropBefore, dropAfter, offset } = drag.rowState(i);
        return (
          <li key={s.key} data-reorder-row="" className={`relative ${dragging ? 'z-10' : ''}`}>
            {(dropBefore || dropAfter) && <div aria-hidden className={`pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-accent-500 ${dropBefore ? 'top-0' : 'bottom-0'}`} />}
            {/* What moves is inside the row, which keeps its place: the drop line is worked out from where the rows are. */}
            <div style={dragging ? { translate: `0 ${offset}px` } : undefined} className={`flex items-center gap-2 bg-surface pl-4 ${dragging ? 'opacity-90 shadow-lg' : ''}`}>
              <UiIcon name={s.icon} className="h-5 w-5 shrink-0 text-accent-600 dark:text-accent-400" />
              <span className="min-w-0 flex-1 py-3 font-medium">
                <span className="line-clamp-2">{s.title}</span>
              </span>
              <MoveButtons name={s.title} onUp={i > 0 ? () => onMove(i, i - 1) : undefined} onDown={i < sections.length - 1 ? () => onMove(i, i + 1) : undefined} />
              <button
                type="button"
                {...drag.handlers(i)}
                data-drag-handle=""
                aria-label={t('Drag {name} to reorder', { name: s.title })}
                className="grid h-12 w-11 shrink-0 cursor-grab touch-none select-none place-items-center text-muted [-webkit-touch-callout:none] active:cursor-grabbing"
              >
                <UiIcon name="grip" className="h-5 w-5" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
