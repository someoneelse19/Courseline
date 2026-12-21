import type { CalendarSources } from '../../hooks/useCalendarRange';
import { dateKey, monthGrid } from '../../lib/calendar';
import { byTime, type CalItem } from '../../lib/calendarLayout';
import { foldText } from '../../lib/courseSearch';

// What the phone calendar works out apart from how it draws it (where bars and events go is in lib/calendarLayout.ts).

/** The course or group an item is from. */
export function placeOf(item: CalItem, sources: Pick<CalendarSources, 'names' | 'eventPlace'>): string | undefined {
  if (item.kind === 'event') return sources.eventPlace(item.event);
  const course = item.kind === 'work' ? item.work.course_id : item.note.course_id;
  return course != null ? sources.names.get(course) : undefined;
}

/** Items by day, each day in order. */
export function itemsByDay(items: readonly CalItem[]): Map<string, CalItem[]> {
  const map = new Map<string, CalItem[]>();
  for (const item of [...items].sort(byTime))
    for (const day of item.days) {
      const list = map.get(day);
      if (list) list.push(item);
      else map.set(day, [item]);
    }
  return map;
}

/** Whether an item answers a search: every word of it, in the title, the course or where it is, accents aside. */
export function matchesSearch(item: CalItem, place: string | undefined, query: string): boolean {
  const text = foldText([item.title, place, item.kind === 'event' ? item.event.location_name : null].filter(Boolean).join(' '));
  return foldText(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

// --- Months ("YYYY-MM") ---------------------------------------------------------------------------------------------

export const monthOf = (day: string): string => day.slice(0, 7);
export const monthDate = (month: string): Date => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);

export function addMonths(month: string, n: number): string {
  const d = monthDate(month);
  return monthOf(dateKey(new Date(d.getFullYear(), d.getMonth() + n, 1)));
}

/** Months from `a` to `b` (negative when `b` is earlier). */
export function monthsBetween(a: string, b: string): number {
  const [x, y] = [monthDate(a), monthDate(b)];
  return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth();
}

/** The month's first day, and the next month's. */
export const monthRange = (month: string): { start: string; end: string } => ({ start: `${month}-01`, end: `${addMonths(month, 1)}-01` });

/** A month's weeks of seven days, with '' for the days of the months around it (which the phone leaves blank). */
export function monthWeeks(month: string, weekStart: number): string[][] {
  const d = monthDate(month);
  const cells = monthGrid(d.getFullYear(), d.getMonth(), weekStart).map((day) => (day.getMonth() === d.getMonth() ? dateKey(day) : ''));
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** The day a month opens on: today in this month, else its first. */
export const dayIn = (month: string, today: string): string => (monthOf(today) === month ? today : `${month}-01`);
