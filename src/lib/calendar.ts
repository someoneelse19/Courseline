import type { CalendarEvent } from '../api/types';
import { getLocale, t } from '../i18n';
import { withClock } from './systemClock';

/** Local-time "YYYY-MM-DD" for a date (what a calendar cell stands for; never converts to UTC). */
export function dateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The days shown for one month: whole weeks, starting on `weekStart` (0 = Sunday, 1 = Monday ... 6 = Saturday),
 * including the neighbouring months' days that fill the first and last week.
 */
export function monthGrid(year: number, month: number, weekStart: number): Date[] {
  const offset = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => new Date(year, month, 1 - offset + i));
}

// --- calendar-dashboard: Canvas calendar events -------------------------------------------------------------------

/** The first day shown and the day after the last (both "YYYY-MM-DD"), for asking Canvas about a month's grid. */
export function gridRange(year: number, month: number, weekStart: number): { start: string; end: string } {
  const days = monthGrid(year, month, weekStart);
  const last = days[days.length - 1];
  return { start: dateKey(days[0]), end: dateKey(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)) };
}

/** The days ("YYYY-MM-DD", local) an event shows on: an all-day event on its date, a timed one on every day it spans. */
export function eventDays(e: { start_at: string | null; end_at: string | null; all_day?: boolean; all_day_date?: string | null }): string[] {
  if (e.all_day && e.all_day_date) return [e.all_day_date];
  if (!e.start_at) return [];
  const start = new Date(e.start_at);
  const end = e.end_at ? new Date(e.end_at) : start;
  const days: string[] = [];
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  // An event ending exactly at midnight does not show on the day it ends; a runaway range stops after six weeks.
  while (days.length < 42 && (d < end || days.length === 0)) {
    days.push(dateKey(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

/** Items under each day they fall on. */
export function byDayOf<T>(items: readonly T[], daysOf: (item: T) => string[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) for (const key of daysOf(item)) map.set(key, [...(map.get(key) ?? []), item]);
  return map;
}

/** "2026-10-05T14:30" in local time, what an <input type="datetime-local"> holds. */
export function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Context codes for the calendar: each course, then the student's own calendar. */
export function calendarContexts(courseIds: readonly number[], userId: number | null | undefined): string[] {
  return [...courseIds.map((id) => `course_${id}`), ...(userId != null ? [`user_${userId}`] : [])];
}

/** "All day", or "10:00 – 11:30" (with the day when it ends on another one). */
export function eventTime(e: Pick<CalendarEvent, 'all_day' | 'start_at' | 'end_at'>): string {
  if (e.all_day || !e.start_at) return t('All day');
  const locale = getLocale();
  const start = new Date(e.start_at);
  const time = (d: Date) => d.toLocaleTimeString(locale, withClock({ hour: 'numeric', minute: '2-digit' }));
  if (!e.end_at || e.end_at === e.start_at) return time(start);
  const end = new Date(e.end_at);
  const endText = dateKey(end) === dateKey(start) ? time(end) : `${end.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time(end)}`;
  return `${time(start)} – ${endText}`;
}

