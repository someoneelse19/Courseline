import { createContext, useContext, useMemo } from 'react';
import { useCalendarRange, type CalendarSources } from '../../hooks/useCalendarRange';
import { isDone } from '../../lib/assignmentState';
import { calItems, type CalItem } from '../../lib/calendarLayout';
import { itemsByDay, monthRange } from './model';

/** What every part of the phone calendar needs. */
export interface PhoneCalendarValue {
  sources: CalendarSources;
  hidden: ReadonlySet<string>;
  /** Whether work handed in shows. */
  showDone: boolean;
  /** 0 = Sunday. */
  weekStart: number;
  today: string;
  /** Opens an item's own screen. */
  open: (item: CalItem) => void;
  openDay: (day: string) => void;
  /** The New event sheet, on this day and, from the timeline, from this minute of it. Not without a token. */
  add?: (day: string, minute?: number) => void;
}

export const CalendarContext = createContext<PhoneCalendarValue | null>(null);

export function usePhoneCalendar(): PhoneCalendarValue {
  const value = useContext(CalendarContext);
  if (!value) throw new Error('usePhoneCalendar outside PhoneCalendar');
  return value;
}

/** What shows between two days ("YYYY-MM-DD", `end` not included), without the hidden calendars. */
export function useItems(start: string, end: string) {
  const { sources, hidden, showDone } = usePhoneCalendar();
  const range = useCalendarRange(sources, start, end);
  const list = useMemo(() => calItems(range.items, hidden).filter((i) => showDone || i.kind !== 'work' || !isDone(i.work)), [range.items, hidden, showDone]);
  const byDay = useMemo(() => itemsByDay(list), [list]);
  return { ...range, list, byDay };
}

/** One month's items. Asked for month by month, so every view shares what another has loaded. */
export function useMonthItems(month: string) {
  const { start, end } = monthRange(month);
  return useItems(start, end);
}
