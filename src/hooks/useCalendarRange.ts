import { useCallback, useMemo } from 'react';
import type { Assignment, CalendarEvent, Course, Group, PlannerNote, SeriesScope } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { addDays, byDayOf, calendarContexts, dateKey, eventDays, groupIdFromContext, ownBookings, withBookings } from '../lib/calendar';
import { NEUTRAL_COURSE_COLOR } from '../lib/courseColor';
import { courseIdFromContext } from '../lib/format';
import { splitGroups } from '../lib/groups';
import type { PlannedAssignment } from '../lib/plannerWork';
import { useAppointmentGroups, useCalendarEvents, useCourseColors, useCourses, useDatedWork, useMyGroups, usePlannerNotes, useUnreadWork, useWithScores } from './useCanvasData';

const NO_WORK: PlannedAssignment[] = [];

/** What a view needs about the items: each map keyed by local day ("YYYY-MM-DD"). */
export interface DayItems {
  assignments: ReadonlyMap<string, Assignment[]>;
  events: ReadonlyMap<string, CalendarEvent[]>;
  notes: ReadonlyMap<string, PlannerNote[]>;
  courseName: (courseId: number) => string | undefined;
  colorOf: (courseId: number) => string;
  eventColor: (e: CalendarEvent) => string;
}

/** Whose calendars there are: the visible courses, the student's own, and their current groups (token mode). */
export function useCalendarSources(courses: Course[]) {
  const { user, source } = useAuth();
  const myGroups = useMyGroups(source === 'token');
  const allCourses = useCourses();
  const colorOf = useCourseColors();
  const groups: Group[] = useMemo(() => splitGroups(myGroups.data ?? [], new Set((allCourses.data ?? []).map((c) => c.id))).current, [myGroups.data, allCourses.data]);
  const names = useMemo(() => new Map(courses.map((c) => [c.id, c.name ?? c.course_code ?? `Course ${c.id}`])), [courses]);
  const contexts = useMemo(() => calendarContexts(courses.map((c) => c.id), user?.id, groups.map((g) => g.id)), [courses, user?.id, groups]);
  const groupOf = useCallback((e: CalendarEvent) => groups.find((g) => g.id === groupIdFromContext(e.effective_context_code ?? e.context_code)), [groups]);
  // A group's event takes its course's color; the student's own and other groups' events are gray.
  const eventColor = useCallback(
    (e: CalendarEvent) => {
      const id = courseIdFromContext(e.effective_context_code ?? e.context_code) ?? groupOf(e)?.course_id ?? null;
      return id != null ? colorOf(id) : NEUTRAL_COURSE_COLOR;
    },
    [colorOf, groupOf],
  );
  const eventPlace = useCallback((e: CalendarEvent) => names.get(courseIdFromContext(e.effective_context_code ?? e.context_code) ?? -1) ?? groupOf(e)?.name, [names, groupOf]);
  return { userId: user?.id, groups, names, contexts, colorOf, eventColor, eventPlace };
}

export type CalendarSources = ReturnType<typeof useCalendarSources>;

/**
 * Everything the calendar shows from `start` up to `end` ("YYYY-MM-DD", `end` not included): work due, events with the
 * student's sign-up bookings among them, and their notes. As lists, and by day in `items`.
 */
export function useCalendarRange(sources: CalendarSources, start: string, end: string) {
  const { names, contexts, colorOf, eventColor } = sources;
  const courseIds = useMemo(() => [...names.keys()], [names]);
  // A day more at each end: Canvas reads the dates in the student's Canvas time zone, which may not be the computer's.
  const dated = useDatedWork(courseIds, addDays(start, -1), addDays(end, 1));
  const work = useWithScores(dated.data);
  const unread = useUnreadWork(work ?? NO_WORK);
  const events = useCalendarEvents(contexts, start, end);
  const slots = useAppointmentGroups();
  const notes = usePlannerNotes(start, end);
  const bookings = useMemo(() => ownBookings(slots.data ?? []), [slots.data]);
  // The bookings show as events; `cancels` says which booking each such event cancels.
  const merged = useMemo(() => withBookings(events.data ?? [], bookings), [events.data, bookings]);
  const items: DayItems = useMemo(
    () => ({
      assignments: byDayOf(work ?? NO_WORK, (a) => (a.due_at ? [dateKey(new Date(a.due_at))] : [])),
      events: byDayOf(merged.events, eventDays),
      notes: byDayOf<PlannerNote>(notes.data ?? [], (n) => [dateKey(new Date(n.todo_date))]),
      courseName: (id) => names.get(id),
      colorOf,
      eventColor,
    }),
    [work, merged.events, notes.data, names, colorOf, eventColor],
  );
  return {
    items,
    work,
    events: merged.events,
    cancels: merged.cancels,
    /** null: this school has no notes. */
    notes: notes.data,
    slots: slots.data,
    bookings,
    unread,
    /** Without the work there is no calendar; the events' error is shown next to what did load. */
    error: dated.error,
    eventsError: events.error,
    loading: dated.loading || events.loading || notes.loading,
    refetch: dated.refetch,
    refetchEvents: events.refetch,
  };
}

/** Reloads events, bookings and notes in every range loaded so far (after adding, changing or deleting one). */
export function useCalendarRefresh(): () => void {
  const store = useQueryStore();
  return useCallback(() => store.refreshStartingWith('calendarEvents:', 'plannerNotes:', 'plannerItems:', 'appointmentGroups'), [store]);
}

/** Deletes an event, or cancels the booking it shows. `cancels` is useCalendarRange's. */
export function useRemoveEvent(cancels: ReadonlyMap<number, number>): (e: CalendarEvent, which?: SeriesScope) => Promise<void> {
  const api = useApi();
  const refresh = useCalendarRefresh();
  return useCallback(
    async (e, which) => {
      await api.deleteCalendarEvent(cancels.get(e.id) ?? e.id, which);
      refresh();
    },
    [api, cancels, refresh],
  );
}
