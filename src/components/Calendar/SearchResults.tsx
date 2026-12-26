import type { CalendarSources } from '../../hooks/useCalendarRange';
import { t } from '../../i18n';
import { assignmentTone } from '../../lib/assignmentState';
import { keyDate } from '../../lib/calendar';
import type { CalItem } from '../../lib/calendarLayout';
import { placeOf } from '../PhoneCalendar/model';
import { ErrorMessage, Spinner } from '../ui';
import { TODAY_TEXT } from './dayMark';
import { clockTime, dayLabel, ItemMark, type OpenItem } from './pieces';
import { useCalendarSearch } from './useCalendarSearch';

/** What a search of the calendar finds, by day, in a column beside it. Where the calendar's own column has no room for one, it lies over it, under the title. */
export function SearchResults({ query, sources, hidden, showDone, today, openKey, onOpen }: { query: string; sources: CalendarSources; hidden: ReadonlySet<string>; showDone: boolean; today: string; openKey: string | null; onOpen: OpenItem }) {
  const { asked, days, area, loading, error, refetch, eventsError, refetchEvents } = useCalendarSearch({ query, sources, hidden, showDone, today });
  return (
    <aside aria-label={t('Search the calendar')} className="z-30 col-start-1 row-start-2 flex min-h-0 w-72 flex-col justify-self-end rounded-tl-lg border-l border-t border-separator bg-surface shadow-xl @3xl:z-auto @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1 @3xl:rounded-none @3xl:shadow-none">
      <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto">
        {!error && eventsError && (
          <div className="p-3">
            <ErrorMessage error={eventsError} onRetry={refetchEvents} />
          </div>
        )}
        {error ? (
          <div className="p-3">
            <ErrorMessage error={error} onRetry={refetch} />
          </div>
        ) : loading ? (
          <Spinner />
        ) : asked && !days.length && !eventsError ? (
          <p className="px-4 py-10 text-center text-sm text-muted">{t('Nothing found for “{query}”.', { query: asked })}</p>
        ) : (
          days.map(([day, items]) => (
            <section key={day} data-day={day}>
              <h3 className={`sticky top-0 z-10 border-b border-separator bg-surface-2 px-3 py-1 text-xs font-semibold first-letter:uppercase ${day === today ? TODAY_TEXT : 'text-muted'}`}>
                {dayLabel(keyDate(day), { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}
              </h3>
              <ul className="p-1">
                {items.map((item) => (
                  <li key={item.key}>
                    <Result item={item} place={placeOf(item, sources)} open={openKey === item.key} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </aside>
  );
}

function Result({ item, place, open, onOpen }: { item: CalItem; place?: string; open: boolean; onOpen: OpenItem }) {
  const tone = item.kind === 'work' ? assignmentTone(item.work) : null;
  const late = tone !== null && tone !== 'done' && tone !== 'todo';
  const where = item.kind === 'event' ? item.event.location_name : item.kind === 'note' ? t('Note') : null;
  return (
    <button type="button" data-item={item.key} onClick={(e) => onOpen(item, e.currentTarget.getBoundingClientRect())} className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm ${open ? 'bg-fill-strong' : 'hover:bg-fill'}`}>
      <span className="grid h-5 place-items-center">
        <ItemMark item={item} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`line-clamp-2 leading-5 ${tone === 'done' ? 'text-muted' : ''}`}>{item.title}</span>
        <span className="block truncate text-xs text-muted">
          {tone === 'done' && `${t('Submitted')} · `}
          {late && <span className="text-red-700 dark:text-red-400">{`${t('Missing')} · `}</span>}
          {[place, where].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="shrink-0 text-xs leading-5 tabular-nums text-muted">{item.bar ? t('All day') : item.start !== null && clockTime(item.start)}</span>
    </button>
  );
}
