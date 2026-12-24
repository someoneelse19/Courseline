import { dateKey, keyDate, monthGrid, weekOf, type CalendarView } from './calendar';

// The desktop calendar's place and its clicked day. The place (a view and a day) is in the address. The clicked day is
// one the student clicked, never one a swipe, an arrow or Today went to; it lasts until the calendar moves. It is kept
// in the state of the history entry, so a reload or coming back finds it, and opening an address does not make one.
// Days are "YYYY-MM-DD" keys; `weekStart` is 0 for Sunday to 6 for Saturday.

const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(keyDate(day).getTime());

/** The day in the address, or `today`. */
export const placeDay = (asked: string | null, today: string): string => (isDay(asked) ? asked : today);

/** The days a view shows, first and last, with the neighbouring months' days that fill a month's weeks. */
function daysShown(view: CalendarView, date: string, weekStart: number): [string, string] {
  if (view === 'day') return [date, date];
  if (view === 'year') return [`${date.slice(0, 4)}-01-01`, `${date.slice(0, 4)}-12-31`];
  const at = keyDate(date);
  const days = view === 'week' ? weekOf(date, weekStart) : monthGrid(at.getFullYear(), at.getMonth(), weekStart);
  return [dateKey(days[0]), dateKey(days[days.length - 1])];
}

/**
 * The clicked day kept in a history entry's `state`, or null. One that is not on screen does not count: an entry
 * without a day in its address is today's, and may be opened again on another day.
 */
export function clickedDay(state: unknown, view: CalendarView, date: string, weekStart: number): string | null {
  const day = (state as { clicked?: unknown } | null)?.clicked;
  if (!isDay(day)) return null;
  const [first, last] = daysShown(view, date, weekStart);
  return first <= day && day <= last ? day : null;
}

/** A day of the month that names what is on screen: a week belongs to the month most of its days are in, its fourth day's. */
export const namingDay = (view: CalendarView, date: string, weekStart: number): string => (view === 'week' ? dateKey(weekOf(date, weekStart)[3]) : date);

/**
 * The day view `to` opens on, coming from `from`: the clicked day, else the same day. A week without a clicked day opens
 * on today if today is in it; if not, Day opens on its first day, and Month and Year on the day that names it, so that
 * going back to Week returns to the same one.
 */
export function openingDay(from: CalendarView, to: CalendarView, { date, clicked, today, weekStart }: { date: string; clicked: string | null; today: string; weekStart: number }): string {
  if (from === to) return date;
  if (clicked) return clicked;
  if (from !== 'week') return date;
  const [first, last] = daysShown('week', date, weekStart);
  if (first <= today && today <= last) return today;
  return to === 'day' ? first : namingDay('week', date, weekStart);
}

/** The day New event starts on: the clicked day, else today if it is in the day, week, month or year on screen, else the first day of that. */
export function newEventDay(view: CalendarView, { date, clicked, today, weekStart }: { date: string; clicked: string | null; today: string; weekStart: number }): string {
  if (clicked) return clicked;
  // Of a month its own days only, not the dimmed ones around them.
  const [first, last] = view === 'month' ? [`${date.slice(0, 7)}-01`, `${date.slice(0, 7)}-31`] : daysShown(view, date, weekStart);
  return first <= today && today <= last ? today : first;
}
