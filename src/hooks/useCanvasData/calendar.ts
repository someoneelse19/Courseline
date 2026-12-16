import { useApi, useAuth } from '../../context/AuthContext';
import { useQuery } from '../useQuery';

// --- Calendar and dashboard (calendar-dashboard). Token mode only: in extension mode these answer empty. -----------

/** Canvas calendar events between two "YYYY-MM-DD" dates for these contexts ("course_1", "user_42"). */
export function useCalendarEvents(contextCodes: string[], startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`calendarEvents:${contextCodes.join(',')}:${startDate}:${endDate}`, async () =>
    token && contextCodes.length ? api.getCalendarEvents(contextCodes, startDate, endDate) : [],
  );
}

/** Events with no date, for the calendar's Undated list. Token mode only: [] otherwise. */
export function useUndatedEvents(contextCodes: string[]) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`undatedEvents:${contextCodes.join(',')}`, async () => (token && contextCodes.length ? api.getUndatedEvents(contextCodes) : []));
}

/** Scheduler sign-up sheets the student can book (null: the school does not offer them to this student). */
export function useAppointmentGroups() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery('appointmentGroups', async () => (token ? api.getAppointmentGroups() : null));
}

/** The To Do between two dates (null: no planner at this school, or extension mode). */
export function usePlannerItems(startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`plannerItems:${startDate}:${endDate}`, async () => (token ? api.getPlannerItems(startDate, endDate) : null));
}

/** The student's own To Do notes between two dates. */
/** Past-due work not handed in, every course (the To do card). Token mode only: [] otherwise. */
export function useMissingSubmissions() {
  const api = useApi();
  const { source } = useAuth();
  const ask = source === 'token';
  return useQuery(ask ? 'missingSubmissions' : 'missingSubmissions:none', async () => (ask ? api.getMissingSubmissions() : []));
}

export function usePlannerNotes(startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`plannerNotes:${startDate}:${endDate}`, async () => (token ? api.getPlannerNotes(startDate, endDate) : null));
}

/** Recent activity and its counts per kind (null when refused or in extension mode). */
export function useActivity() {
  const api = useApi();
  const token = useAuth().source === 'token';
  const stream = useQuery('activity', async () => (token ? api.getActivityStream() : null));
  const summary = useQuery('activity:summary', async () => (token ? api.getActivitySummary() : null));
  return { stream, summary };
}

/** School-wide announcements for this student. */
export function useAccountNotifications() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery('accountNotifications', async () => (token ? api.getAccountNotifications() : []));
}
