import type { ReactNode } from 'react';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { iconButtonClass } from '../ui';

/**
 * The viewer as a screen of its own (phones; components/FilePage.tsx): back, the file's name and Download on one row,
 * zoom and page on the next (`toolbar`), then the document to the edges of the screen. A workbook puts its sheet tabs
 * under them (ExcelViewer).
 */
export function PagePanel({ title, onClose, toolbar, action, tall, children }: { title: string; onClose: () => void; toolbar?: ReactNode; action?: ReactNode; tall?: boolean; children: ReactNode }) {
  return (
    <>
      <header className="shrink-0 border-b border-separator bg-surface px-2 py-1">
        <div className="flex items-center gap-1">
          <button type="button" onClick={onClose} aria-label={t('Back')} title={t('Back')} className={iconButtonClass()}>
            <UiIcon name="chevronLeft" className="h-5 w-5" />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
            {title}
          </h2>
          {action}
        </div>
        {toolbar && <div className="flex items-center justify-between gap-3 px-1 pb-0.5 pt-1">{toolbar}</div>}
      </header>
      <div className={`min-h-0 flex-1 ${tall ? 'pb-[var(--safe-bottom)] [&_[data-scroll-frame]]:rounded-none [&_[data-scroll-frame]]:border-0' : 'overflow-y-auto p-4'}`}>{children}</div>
    </>
  );
}
