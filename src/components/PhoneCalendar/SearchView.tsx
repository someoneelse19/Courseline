import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { barButton } from '../Sheet';
import { ErrorMessage, Spinner } from '../ui';
import { TODAY_TEXT } from '../Calendar/dayMark';
import { useItems, usePhoneCalendar } from './CalendarContext';
import { dayText, ItemRow } from './ItemViews';
import { addMonths, matchesSearch, monthOf, monthRange, placeOf } from './model';

/** How many months a search looks at, back and ahead. */
const AROUND = 6;

/** Finds events, work and notes by name, course or place, from half a year ago to half a year ahead. */
export function SearchView({ query, onQuery, onClose }: { query: string; onQuery: (query: string) => void; onClose: () => void }) {
  const { today, sources } = usePhoneCalendar();
  const field = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const month = monthOf(today);
  const { list, work, error, refetch } = useItems(monthRange(addMonths(month, -AROUND)).start, monthRange(addMonths(month, AROUND)).end);
  const asked = useDeferredValue(query.trim());
  const days = useMemo(() => {
    const found = new Map<string, typeof list>();
    if (asked) for (const i of list) if (i.days.length && matchesSearch(i, placeOf(i, sources), asked)) found.set(i.days[0], [...(found.get(i.days[0]) ?? []), i]);
    return [...found].sort(([a], [b]) => a.localeCompare(b));
  }, [list, asked, sources]);

  useEffect(() => {
    if (!field.current?.value) field.current?.focus();
  }, []);
  // What is still to come is what one usually looks for: the results start there.
  useEffect(() => {
    const next = days.find(([d]) => d >= today)?.[0];
    const to = next && area.current?.querySelector<HTMLElement>(`[data-day="${next}"]`);
    if (area.current) area.current.scrollTop = to ? to.offsetTop : area.current.scrollHeight;
  }, [days, today]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-separator px-3 py-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-fill px-3">
          <UiIcon name="search" className="h-4 w-4 text-muted" />
          <input ref={field} type="search" enterKeyHint="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t('Search the calendar')} aria-label={t('Search the calendar')} className="min-w-0 flex-1 bg-transparent text-base outline-none" />
        </label>
        <button type="button" onClick={onClose} aria-label={t('Close')} className={barButton}>
          <UiIcon name="close" />
        </button>
      </div>
      <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto pb-[calc(1rem+var(--safe-bottom))]">
        {error ? (
          <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div>
        ) : asked && !work ? (
          <Spinner />
        ) : asked && !days.length ? (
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
