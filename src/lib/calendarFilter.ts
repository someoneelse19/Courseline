import type { CalendarEvent } from '../api/types';

// Which calendars the Calendar hides: each course, the student's own events, each group, and their notes, ticked on
// and off in its list as in Apple's Calendar. Kept in this browser.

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

export function onHiddenCalendars(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
