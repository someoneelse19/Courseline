import type { Assignment } from '../api/types';
import { isPast } from './format';

/**
 * Done = turned in, graded or excused. Everything else (including missing/past due) is still pending. Missing work
 * Canvas gave an automatic zero is "graded" but still missing, so `missing` is checked before `graded`.
 */
export function isDone(a: Assignment): boolean {
  const s = a.submission;
  if (!s) return false;
  if (s.excused === true || s.workflow_state === 'submitted' || s.workflow_state === 'pending_review') return true;
  if (s.missing) return false;
  return s.workflow_state === 'graded';
}

export type Tone = 'missing' | 'closed' | 'todo' | 'done';

/**
 * It can no longer be handed in: the availability window ended (`lock_at`, the student's own date when the teacher
 * gave them one: Canvas applies it), or Canvas locks it for the student after its due date.
 */
export const isClosed = (a: Assignment, now = Date.now()): boolean =>
  (!!a.lock_at && new Date(a.lock_at).getTime() < now) || (!!a.locked_for_user && !!a.due_at && new Date(a.due_at).getTime() < now);

/**
 * What an assignment looks like on the calendar: red = missing, gray with red text = missing and closed (too late to
 * hand in), blue = still to do, green = handed in.
 */
export function assignmentTone(a: Assignment, now = Date.now()): Tone {
  if (isDone(a)) return 'done';
  if (!a.submission?.missing) return 'todo';
  return isClosed(a, now) ? 'closed' : 'missing';
}

/** Canvas marked it missing and it is still not handed in, closed or not (red everywhere). */
export const isMissing = (a: Assignment): boolean => {
  const tone = assignmentTone(a);
  return tone === 'missing' || tone === 'closed';
};

export const TONE_CLASSES: Record<Tone, string> = {
  missing: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  closed: 'bg-fill-strong text-red-800 dark:text-red-300',
  todo: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  done: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
};

/** The same states as a small dot, where the pale background of a label could not be seen. */
export const TONE_DOTS: Record<Tone, string> = {
  missing: 'bg-red-600 dark:bg-red-500',
  closed: 'bg-red-900 dark:bg-red-300',
  todo: 'bg-sky-600 dark:bg-sky-400',
  done: 'bg-green-600 dark:bg-green-500',
};

/** Finished work with no due date: it is placed (and shown) by when it was handed in. */
export const isSubmittedUndated = (a: Assignment): boolean => !a.due_at && isDone(a) && !!a.submission?.submitted_at;

/** In a computer's month and week grids, finished work whose due date has passed, or that never had one, fades back so what still needs attention stands out. */
export const isFaded = (a: Assignment): boolean => isDone(a) && (isPast(a.due_at) || !a.due_at);
/** How finished work fades in a list, from the moment it is handed in: its name is as gray as its date. Not the row's opacity, which left the date too pale to read. */
export const FADED_NAME = 'text-muted';

/** The date an assignment is placed by: its due date; handed in with none, the day it was handed in; else the day it was posted (or becomes available). */
export const assignmentDate = (a: Assignment): string | null =>
  a.due_at ?? (isSubmittedUndated(a) ? a.submission!.submitted_at! : null) ?? a.created_at ?? a.unlock_at ?? null;

/**
 * Most relevant first: what is coming up, soonest first, then what already passed, most recent
 * first. Undated assignments go last. Applies the same way to pending and finished work.
 * `missingFirst` puts missing work (most recent first) ahead of all that, as the Pending tab does.
 */
export function sortAssignments(list: Assignment[], now = Date.now(), { missingFirst = false } = {}): Assignment[] {
  const time = (a: Assignment) => {
    const d = assignmentDate(a);
    return d ? new Date(d).getTime() : null;
  };
  const rank = (a: Assignment) => {
    const x = time(a);
    return x === null ? 2 : x >= now ? 0 : 1;
  };
  return [...list].sort((a, b) => {
    if (missingFirst && isMissing(a) !== isMissing(b)) return isMissing(a) ? -1 : 1;
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    const ta = time(a) ?? 0;
    const tb = time(b) ?? 0;
    return (ra === 0 ? ta - tb : tb - ta) || a.name.localeCompare(b.name);
  });
}

/** Upcoming: not handed in and due from now on, soonest first (undated work is left out). */
export function upcomingOf(list: Assignment[], now = Date.now()): Assignment[] {
  return list
    .filter((a) => a.due_at && new Date(a.due_at).getTime() >= now && !isDone(a))
    .sort((a, b) => new Date(a.due_at!).getTime() - new Date(b.due_at!).getTime() || a.name.localeCompare(b.name));
}
