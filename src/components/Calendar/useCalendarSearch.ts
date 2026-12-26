import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { useCalendarRange, type CalendarSources } from '../../hooks/useCalendarRange';
import { calItems, type CalItem } from '../../lib/calendarLayout';
import { addMonths, matchesSearch, monthOf, monthRange, placeOf } from '../PhoneCalendar/model';

/** How many months a search looks at, back and ahead. */
const AROUND = 6;

/**
 * Events, work and notes by name, course or place, from half a year ago to half a year ahead, by day; on the computer and
 * the phone alike. Without the hidden calendars and, unless `showDone`, the work handed in. `area` is for the box that
 * scrolls, whose days have `data-day`.
 */
export function useCalendarSearch({ query, sources, hidden, showDone, today }: { query: string; sources: CalendarSources; hidden: ReadonlySet<string>; showDone: boolean; today: string }) {
  const month = monthOf(today);
  const range = useCalendarRange(sources, monthRange(addMonths(month, -AROUND)).start, monthRange(addMonths(month, AROUND)).end);
  const list = useMemo(() => calItems(range.items, hidden, showDone), [range.items, hidden, showDone]);
  const asked = useDeferredValue(query.trim());
  const days = useMemo(() => {
    const found = new Map<string, CalItem[]>();
    if (asked) for (const i of list) if (i.days.length && matchesSearch(i, placeOf(i, sources), asked)) found.set(i.days[0], [...(found.get(i.days[0]) ?? []), i]);
    return [...found].sort(([a], [b]) => a.localeCompare(b));
  }, [list, asked, sources]);
  const area = useRef<HTMLDivElement>(null);
  // What is still to come is what one usually looks for: the results start there.
  useEffect(() => {
    const next = days.find(([d]) => d >= today)?.[0];
    const to = next && area.current?.querySelector<HTMLElement>(`[data-day="${next}"]`);
    if (area.current) area.current.scrollTop = to ? to.offsetTop : area.current.scrollHeight;
  }, [days, today]);
  return {
    asked,
    days,
    area,
    loading: !range.work || (range.loading && !days.length),
    error: range.error,
    refetch: range.refetch,
    /** The events did not load: shown above what else was found, and never "Nothing found". */
    eventsError: range.eventsError,
    refetchEvents: range.refetchEvents,
  };
}
