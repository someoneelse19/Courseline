import type { CalendarEvent } from '../api/types';

// Which calendars the Calendar hides: each course, the student's own events, each group, and their notes, ticked on
// and off in its list as in Apple's Calendar, and whether that list is open. Kept in this browser.

const KEY = 'courseline.calendar.hidden';
/** The student's To Do notes, which have no calendar of their own in Canvas. */
export const NOTES_CALENDAR = 'notes';

export const courseCalendar = (courseId: number): string => `course_${courseId}`;
/** The calendar an event is on: a section's event is on its course's. */
export const eventCalendar = (e: Pick<CalendarEvent, 'context_code' | 'effective_context_code'>): string => e.effective_context_code ?? e.context_code;

const parse = (saved: string | null): ReadonlySet<string> => {
  try {
    const list: unknown = JSON.parse(saved ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
};

let last: { saved: string | null; hidden: ReadonlySet<string> } | null = null;
const listeners = new Set<() => void>();

/** The hidden calendars' codes ("course_1", "user_42", "group_7", "notes"); the same set until it changes. */
export function hiddenCalendars(): ReadonlySet<string> {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    if (last) return last.hidden; // no storage: what was chosen on this visit
  }
  if (!last || last.saved !== saved) last = { saved, hidden: parse(saved) };
  return last.hidden;
}

export function setHiddenCalendars(next: Iterable<string>): void {
  const saved = JSON.stringify([...new Set(next)].sort());
  try {
    localStorage.setItem(KEY, saved);
  } catch {
    /* ignore: still applied for this visit */
  }
  last = { saved, hidden: parse(saved) };
  listeners.forEach((l) => l());
}

/** What Show all and Hide all make of the hidden calendars: with any of `codes` hidden all of them show, else none do. */
export function showOrHideAll(codes: readonly string[], hidden: ReadonlySet<string>): { some: boolean; next: Set<string> } {
  const some = codes.some((c) => hidden.has(c));
  return { some, next: some ? new Set([...hidden].filter((c) => !codes.includes(c))) : new Set([...hidden, ...codes]) };
}

export function onHiddenCalendars(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const LIST_KEY = 'courseline.calendar.list';

/** Whether the list of calendars is open beside the calendar: until the student chose, on a screen with room for it. */
export function calendarListShown(): boolean {
  try {
    const saved = localStorage.getItem(LIST_KEY);
    if (saved) return saved === 'on';
  } catch {
    /* no storage */
  }
  return window.innerWidth >= 1024;
}

export function showCalendarList(on: boolean): void {
  try {
    localStorage.setItem(LIST_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore: still applied for this visit */
  }
}
