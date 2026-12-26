import { useEffect, useRef } from 'react';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { barButton } from '../Sheet';
import { ErrorMessage, Spinner } from '../ui';
import { TODAY_TEXT } from '../Calendar/dayMark';
import { useCalendarSearch } from '../Calendar/useCalendarSearch';
import { usePhoneCalendar } from './CalendarContext';
import { dayText, ItemRow } from './ItemViews';

/** Finds events, work and notes by name, course or place, from half a year ago to half a year ahead. */
export function SearchView({ query, onQuery, onClose }: { query: string; onQuery: (query: string) => void; onClose: () => void }) {
  const { today, sources, hidden, showDone } = usePhoneCalendar();
  const field = useRef<HTMLInputElement>(null);
  const { asked, days, area, loading, error, refetch, eventsError, refetchEvents } = useCalendarSearch({ query, sources, hidden, showDone, today });
  useEffect(() => {
    if (!field.current?.value) field.current?.focus();
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{t('Search the calendar')}</h1>
      <div className="flex shrink-0 items-center gap-2 border-b border-separator px-3 py-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-fill px-3">
          <UiIcon name="search" className="h-4 w-4 text-muted" />
          <input ref={field} type="search" enterKeyHint="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t('Search the calendar')} aria-label={t('Search the calendar')} className="min-w-0 flex-1 bg-transparent text-base outline-none" />
        </label>
        <button type="button" onClick={onClose} aria-label={t('Close')} className={barButton}>
          <UiIcon name="close" />
        </button>
      </div>
      {!error && asked && eventsError && (
        <div className="p-4"><ErrorMessage error={eventsError} onRetry={refetchEvents} /></div>
      )}
      <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto pb-[calc(1rem+var(--safe-bottom))]">
        {error ? (
          <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div>
        ) : asked && loading ? (
          <Spinner />
        ) : asked && !days.length && !eventsError ? (
          <p className="px-4 py-10 text-center text-muted">{t('Nothing found for “{query}”.', { query: asked })}</p>
        ) : (
          days.map(([d, items]) => (
            <section key={d} data-day={d}>
              <h3 className={`sticky top-0 z-10 border-b border-separator bg-page px-4 py-1.5 text-[13px] font-semibold ${d === today ? TODAY_TEXT : 'text-muted'}`}>{dayText(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h3>
              <div className="divide-y divide-separator">
                {items.map((i) => (
                  <ItemRow key={i.key} item={i} day={d} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
