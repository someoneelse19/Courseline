import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { UiIcon, type UiIconName } from './icons';
import { cardClass, iconButtonClass, MoveButtons } from './ui';

export interface SectionRow {
  key: string;
  title: string;
  icon: UiIconName;
  /** How many items a unit has. */
  count?: number;
  status?: ReactNode;
}

/** The Pages tab on a phone: a course's units and pages as one list, each opening as a screen (?open=<key>). */
export function SectionRows({ sections, onMove }: { sections: SectionRow[]; onMove: (from: number, to: number) => void }) {
  const [ordering, setOrdering] = useState(false);
  return (
    <>
      <ul className={`divide-y divide-separator overflow-hidden ${cardClass}`}>
        {sections.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2 pr-3">
            <Link to={`?open=${encodeURIComponent(s.key)}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 active:bg-fill">
              <UiIcon name={s.icon} className="h-5 w-5 shrink-0 text-accent-600 dark:text-accent-400" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium">{s.title}</span>
                {s.status}
              </span>
              {!ordering && s.count !== undefined && <span className="shrink-0 text-sm tabular-nums text-muted">{s.count}</span>}
              {!ordering && <UiIcon name="chevronRight" className="h-4 w-4 shrink-0 text-faint" />}
            </Link>
            {ordering && <MoveButtons name={s.title} onUp={i > 0 ? () => onMove(i, i - 1) : undefined} onDown={i < sections.length - 1 ? () => onMove(i, i + 1) : undefined} />}
          </li>
        ))}
      </ul>
      {sections.length > 1 && (
        <div className="mt-2 flex justify-end">
          <button type="button" aria-pressed={ordering} aria-label={t('Change the order')} title={t('Change the order')} onClick={() => setOrdering(!ordering)} className={`${iconButtonClass()} ${ordering ? 'bg-fill text-label' : ''}`}>
            <UiIcon name={ordering ? 'check' : 'grip'} />
          </button>
        </div>
      )}
    </>
  );
}
