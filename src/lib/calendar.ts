import type { AppointmentGroup, Assignment, CalendarEvent, PersonalEventInput } from '../api/types';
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

/** The calendar's views, as in Apple's Calendar. */
export type CalendarView = 'day' | 'week' | 'month' | 'year';
export const CALENDAR_VIEWS: readonly CalendarView[] = ['day', 'week', 'month', 'year'];

/** A "YYYY-MM-DD" key as a local date (noon, so no time zone moves it to another day). */
export const keyDate = (key: string): Date => new Date(`${key}T12:00:00`);

/** `n` days from `key`, `n` negative for before. */
export function addDays(key: string, n: number): string {
  const d = keyDate(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** The seven days of the week `key` is in, starting on `weekStart`. */
export function weekOf(key: string, weekStart: number): Date[] {
  const d = keyDate(key);
  const offset = (d.getDay() - weekStart + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset + i));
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

/** The last day of an event that lasts whole days, from one midnight to another a day or more later; null for others. */
export function lastWholeDay(e: { start_at: string | null; end_at: string | null }): string | null {
  if (!e.start_at || !e.end_at) return null;
  const [start, end] = [new Date(e.start_at), new Date(e.end_at)];
  const midnight = (d: Date) => d.getHours() === 0 && d.getMinutes() === 0;
  return midnight(start) && midnight(end) && dateKey(end) > dateKey(start) ? addDays(dateKey(end), -1) : null;
}

/** Whether a day ("2026-10-05") is in the year it is now. */
export const thisYear = (day: string) => keyDate(day).getFullYear() === new Date().getFullYear();

/** "Mon, Oct 5", with the year when it is not this one (or always, or never: `year`). */
export const dayText = (day: string, year = !thisYear(day)) =>
  keyDate(day).toLocaleDateString(getLocale(), { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });

/** The days of an event that lasts several whole ones ("Mon, Oct 5, 2026 – Wed, Oct 7, 2026"; its time is "All day"); null for others. */
export function daysText(e: { start_at: string | null; end_at: string | null }, year = true): string | null {
  const [first, last] = [e.start_at && dateKey(new Date(e.start_at)), lastWholeDay(e)];
  if (!first || !last || first === last) return null;
  const text = (day: string) => dayText(day, year || !(thisYear(first) && thisYear(last)));
  return `${text(first)} – ${text(last)}`;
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

/** Context codes for the calendar: each course, the student's own calendar, then each of their (current) groups. */
export function calendarContexts(courseIds: readonly number[], userId: number | null | undefined, groupIds: readonly number[] = []): string[] {
  return [...courseIds.map((id) => `course_${id}`), ...(userId != null ? [`user_${userId}`] : []), ...groupIds.map((id) => `group_${id}`)];
}

/** The group an event belongs to ("group_3" → 3), or null. */
export function groupIdFromContext(code: string | null | undefined): number | null {
  const m = /^group_(\d+)$/.exec(code ?? '');
  return m ? Number(m[1]) : null;
}

/** "All day" (from one midnight to another too: `daysText`), or "10:00 – 11:30" (with the day when it ends on another one). */
export function eventTime(e: Pick<CalendarEvent, 'all_day' | 'start_at' | 'end_at'>): string {
  if (e.all_day || !e.start_at || lastWholeDay(e)) return t('All day');
  const locale = getLocale();
  const start = new Date(e.start_at);
  const time = (d: Date) => d.toLocaleTimeString(locale, withClock({ hour: 'numeric', minute: '2-digit' }));
  if (!e.end_at || e.end_at === e.start_at) return time(start);
  const end = new Date(e.end_at);
  const endText = dateKey(end) === dateKey(start) ? time(end) : `${end.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time(end)}`;
  return `${time(start)} – ${endText}`;
}


// --- calendar-dashboard (finish): scheduler sign-up slots and personal events ---------------------------------------

/** One slot of a sign-up sheet, with the sheet it belongs to. */
export interface SheetSlot {
  group: AppointmentGroup;
  slot: CalendarEvent;
}

/** The student's own booking of a slot, as an event of its own (`id` is what DELETE /calendar_events/:id cancels). */
export interface Booking extends SheetSlot {
  bookingId: number;
}

/** The student's booking of this slot: its own child event, else a reserved time at the same start. */
function bookingOf(group: AppointmentGroup, slot: CalendarEvent): number | null {
  const own = slot.child_events?.find((c) => c.own_reservation);
  if (own) return own.id;
  const time = group.reserved_times?.find((r) => slot.start_at && new Date(r.start_at).getTime() === new Date(slot.start_at).getTime());
  return time?.id ?? null;
}

/** Slots still open to book: not started yet, not full, not already booked by the student; soonest first. */
export function openSlots(groups: readonly AppointmentGroup[], now: Date): SheetSlot[] {
  return groups
    .flatMap((group) => (group.appointments ?? []).map((slot) => ({ group, slot })))
    .filter(({ group, slot }) => slot.start_at && new Date(slot.start_at) > now && slot.available_slots !== 0 && !slot.reserved && bookingOf(group, slot) == null)
    .sort((a, b) => new Date(a.slot.start_at!).getTime() - new Date(b.slot.start_at!).getTime());
}

/** The student's own bookings across the sheets. */
export function ownBookings(groups: readonly AppointmentGroup[]): Booking[] {
  return groups.flatMap((group) =>
    (group.appointments ?? []).flatMap((slot) => {
      const id = bookingOf(group, slot);
      return id != null || slot.reserved ? [{ group, slot, bookingId: id ?? slot.id }] : [];
    }),
  );
}

/**
 * For a sheet booked by groups: the student's groups it can be booked for (those in one of its group sets). Empty for
 * a sheet booked by people, or when the student is in none of its sets.
 */
export function sheetGroups<G extends { id: number; group_category_id?: number | null }>(sheet: AppointmentGroup, groups: readonly G[]): G[] {
  if (sheet.participant_type !== 'Group') return [];
  const sets = new Set(sheet.sub_context_codes ?? []);
  return groups.filter((g) => g.group_category_id != null && sets.has(`group_category_${g.group_category_id}`));
}

/** A sheet where the student already holds as many bookings as it allows. */
export function sheetFull(group: AppointmentGroup, bookings: readonly Booking[]): boolean {
  const max = group.max_appointments_per_participant;
  return max != null && max > 0 && bookings.filter((b) => b.group.id === group.id).length >= max;
}

/**
 * The calendar's events with the student's bookings added (as events titled by their sheet), and which event ids
 * cancel which booking. A booking Canvas already listed among the events (as itself or as its slot) is not doubled.
 */
export function withBookings(events: readonly CalendarEvent[], bookings: readonly Booking[]): { events: CalendarEvent[]; cancels: Map<number, number> } {
  const ids = new Set(events.map((e) => e.id));
  const cancels = new Map<number, number>();
  const added: CalendarEvent[] = [];
  for (const b of bookings) {
    cancels.set(b.bookingId, b.bookingId);
    cancels.set(b.slot.id, b.bookingId);
    if (ids.has(b.bookingId) || ids.has(b.slot.id)) continue;
    added.push({
      ...b.slot,
      id: b.bookingId,
      title: b.slot.title || b.group.title,
      location_name: b.slot.location_name ?? b.group.location_name,
      html_url: b.slot.html_url ?? b.group.html_url,
      appointment_group_id: b.group.id,
    });
  }
  return { events: [...events, ...added], cancels };
}

/** How a new personal event repeats ("none": once). */
export type Repeat = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';
export const REPEATS: readonly Repeat[] = ['none', 'daily', 'weekly', 'biweekly', 'monthly'];
/** Canvas makes a series of at most this many events (it has no endless ones). */
export const REPEAT_MAX = 50;

/**
 * What the personal event form holds: a day, start and end times ("HH:MM", local) or all day, an optional place, and
 * for a new event how it repeats and how many times in all.
 */
export interface PersonalEventFields {
  title: string;
  date: string;
  start: string;
  end: string;
  /** How long it is to last, which `end` cannot always say (cut off at midnight); none: the end stays when the start moves. */
  minutes?: number;
  location: string;
  allDay?: boolean;
  repeat?: Repeat;
  count?: number;
}

/** The iCalendar RRULE Canvas makes a series from, or undefined for a single event. */
export function repeatRule(repeat: Repeat | undefined, count: number | undefined): string | undefined {
  if (!repeat || repeat === 'none' || !count || count < 2) return undefined;
  const [freq, interval] = ({ daily: ['DAILY', 1], weekly: ['WEEKLY', 1], biweekly: ['WEEKLY', 2], monthly: ['MONTHLY', 1] } as const)[repeat];
  return `FREQ=${freq};INTERVAL=${interval};COUNT=${Math.min(Math.round(count), REPEAT_MAX)}`;
}

/** An event that is one of a repeating series. */
export const inSeries = (e: Pick<CalendarEvent, 'series_uuid' | 'rrule'>): boolean => !!(e.series_uuid || e.rrule);

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** The minutes from `start` to `end`; undefined when one is empty (half typed) or the end is not after the start. */
const lasting = (start: string, end: string) => (start && end > start ? toMinutes(end) - toMinutes(start) : undefined);

/** The form's fields for an existing event (an all-day one gets 09:00 – 10:00 to start from). */
export function personalEventFields(e: Pick<CalendarEvent, 'title' | 'start_at' | 'end_at' | 'all_day' | 'all_day_date' | 'location_name'>): PersonalEventFields {
  const time = (iso: string | null | undefined, fallback: string) => (iso && !e.all_day ? localInputValue(new Date(iso)).slice(11) : fallback);
  const date = e.all_day && e.all_day_date ? e.all_day_date : e.start_at ? dateKey(new Date(e.start_at)) : dateKey(new Date());
  const [start, end] = [time(e.start_at, '09:00'), time(e.end_at ?? e.start_at, '10:00')];
  return { title: e.title, date, start, end, minutes: lasting(start, end), location: e.location_name ?? '', allDay: !!e.all_day };
}

/** "14:30"; what would be past midnight is the day's last minute. */
const toTime = (minutes: number) => {
  const m = Math.min(24 * 60 - 1, minutes);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** The New event form's two tabs, Event and Note, which share the title and the day. */
export type NewItemFields = PersonalEventFields & { kind: 'event' | 'note'; course: string };

/** What a new event starts with: an hour on `day`, from `start` ("14:30") or, as on the iPhone, from the next full hour. */
export function newEventFields(day: string, start = toTime(Math.min(23, new Date().getHours() + 1) * 60)): PersonalEventFields {
  return { title: '', date: day, start, end: toTime(toMinutes(start) + 60), minutes: 60, location: '', allDay: false, repeat: 'none', count: 8 };
}
export const newItemFields = (day: string, start?: string): NewItemFields => ({ ...newEventFields(day, start), kind: 'event', course: '' });

/**
 * Another start keeps how long the event lasts: as it was opened, or since the student set the end (`moveEnd`). A time
 * field passes through others while it is typed in (empty, 11 PM on the way to 11 AM), and those never change it.
 */
export const moveStart = (f: PersonalEventFields, start: string): Partial<PersonalEventFields> => ({ start, ...(start && f.minutes ? { end: toTime(toMinutes(start) + f.minutes) } : {}) });
/** Another end: how long the event lasts from now on. */
export const moveEnd = (f: PersonalEventFields, end: string): Partial<PersonalEventFields> => ({ end, minutes: lasting(f.start, end) });

/**
 * The request body for the form's fields (local times to ISO), or null when the title is empty or it ends before it
 * starts. An all-day event starts and ends at the day's local midnight, which is how Canvas tells one; a repeating
 * one carries its RRULE.
 */
export function personalEventInput(f: PersonalEventFields): PersonalEventInput | null {
  const rrule = repeatRule(f.repeat, f.count);
  const extra = rrule ? { rrule } : {};
  if (f.allDay) {
    const day = new Date(`${f.date}T00:00`);
    if (!f.title.trim() || Number.isNaN(day.getTime())) return null;
    return { title: f.title.trim(), start_at: day.toISOString(), end_at: day.toISOString(), all_day: true, location_name: f.location.trim(), ...extra };
  }
  const start = new Date(`${f.date}T${f.start}`);
  const end = new Date(`${f.date}T${f.end}`);
  if (!f.title.trim() || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  return { title: f.title.trim(), start_at: start.toISOString(), end_at: end.toISOString(), all_day: false, location_name: f.location.trim(), ...extra };
}

/** A personal event the student made (not a booking): one they can edit and delete. */
export function isOwnPersonalEvent(e: Pick<CalendarEvent, 'context_code' | 'appointment_group_id'>, userId: number | null | undefined): boolean {
  return userId != null && e.context_code === `user_${userId}` && e.appointment_group_id == null;
}

// --- Syllabus: the course summary (Canvas's own syllabus page lists the course's dates under the syllabus) ----------

/** One line of the course summary: an assignment due, or an event. */
export interface SummaryItem {
  kind: 'assignment' | 'event';
  id: number;
  title: string;
  /** When it is due or starts (ISO); null for an undated assignment. */
  at: string | null;
  allDay?: boolean;
  event?: CalendarEvent;
  assignment?: Assignment;
}

/** The course summary's days, oldest first, each with its items by time (all-day events first); an event of several days once, on its first; undated work last, day "". */
export function summaryDays(assignments: readonly Assignment[], events: readonly CalendarEvent[]): { day: string; items: SummaryItem[] }[] {
  const byDay = new Map<string, SummaryItem[]>();
  const add = (day: string, item: SummaryItem) => byDay.set(day, [...(byDay.get(day) ?? []), item]);
  for (const a of assignments) add(a.due_at ? dateKey(new Date(a.due_at)) : '', { kind: 'assignment', id: Number(a.id), title: a.name, at: a.due_at ?? null, assignment: a });
  for (const e of events) for (const day of eventDays(e).slice(0, 1)) add(day, { kind: 'event', id: Number(e.id), title: e.title, at: e.start_at, allDay: !!e.all_day || !!lastWholeDay(e), event: e });
  const order = (x: SummaryItem) => (x.allDay ? '' : (x.at ?? '~'));
  return [...byDay.entries()]
    .map(([day, items]) => ({ day, items: items.sort((a, b) => order(a).localeCompare(order(b)) || a.title.localeCompare(b.title)) }))
    .sort((a, b) => (a.day === '' ? 1 : b.day === '' ? -1 : a.day.localeCompare(b.day)));
}

/** The dates to ask Canvas for a course's events: its own dates, widened to its first and last due dates; else a year around now. */
export function summaryRange(course: { start_at?: string | null; end_at?: string | null } | undefined, assignments: readonly Assignment[], now = new Date()): { start: string; end: string } {
  const dues = assignments.map((a) => a.due_at).filter((d): d is string => !!d).sort();
  const starts = [course?.start_at, dues[0]].filter((d): d is string => !!d).sort();
  const ends = [course?.end_at, dues[dues.length - 1]].filter((d): d is string => !!d).sort();
  const start = starts[0] ? new Date(starts[0]) : new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
  const end = ends.length ? new Date(ends[ends.length - 1]) : new Date(now.getFullYear(), now.getMonth() + 6, now.getDate());
  return { start: dateKey(start), end: dateKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1)) };
}
