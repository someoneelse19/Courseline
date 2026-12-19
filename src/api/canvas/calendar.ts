// Calendar and dashboard (calendar-dashboard): calendar events, scheduler sign-ups, the planner, activity and
// account announcements.

import { type CanvasClient } from '../client';
import type { AccountNotification, ActivityItem, ActivitySummary, AppointmentGroup, CalendarEvent, NewPlannerNote, PersonalEventInput, PlannerNoteChange, PlannerItem, PlannerNote, ProfileWithFeed, SeriesScope } from '../types';
import { orHidden, orNull, orEmpty } from './shared';

// --- calendar-dashboard helpers ---
/** Canvas's limit on context_codes[] per /calendar_events request. */
export const CONTEXT_CODES_MAX = 10;

/** /calendar_events for these contexts, in groups of CONTEXT_CODES_MAX; a group Canvas refuses is left out. */
async function eventsOf(client: CanvasClient, contextCodes: string[], params: Record<string, string | boolean>): Promise<CalendarEvent[]> {
  const groups: string[][] = [];
  for (let i = 0; i < contextCodes.length; i += CONTEXT_CODES_MAX) groups.push(contextCodes.slice(i, i + CONTEXT_CODES_MAX));
  const lists = await Promise.all(groups.map((codes) => orEmpty(client.getAll<CalendarEvent>('/calendar_events', { type: 'event', ...params, context_codes: codes }))));
  const seen = new Set<number>();
  return lists.flat().filter((e) => e.workflow_state !== 'deleted' && !seen.has(e.id) && !!seen.add(e.id));
}

export function calendarApi(client: CanvasClient) {
  return {
    // --- Calendar and dashboard (calendar-dashboard): calendar events, planner, activity, account announcements ------

    /**
     * Calendar events (not assignments) between two dates for these contexts ("course_1", "user_42"…).
     * QUIRK: Canvas takes at most 10 context_codes per request, so the codes are asked in groups of 10.
     * A group Canvas refuses (a course that hides its calendar) is left out rather than failing the rest.
     */
    getCalendarEvents: (contextCodes: string[], startDate: string, endDate: string): Promise<CalendarEvent[]> =>
      eventsOf(client, contextCodes, { start_date: startDate, end_date: endDate }),

    /** Events with no date (Canvas's "Undated" list) for these contexts, asked the same way. */
    getUndatedEvents: (contextCodes: string[]): Promise<CalendarEvent[]> => eventsOf(client, contextCodes, { undated: true }),

    /** Personal events, in the student's own calendar (`user_<id>`). */
    createPersonalEvent: (userId: number, event: PersonalEventInput) =>
      client.send<CalendarEvent>('POST', '/calendar_events', { calendar_event: { context_code: `user_${userId}`, ...event } }),
    /** Change a personal event; for one of a series, `which` says which of the series change (Canvas's `which`). */
    updatePersonalEvent: (eventId: number, event: PersonalEventInput, which?: SeriesScope) =>
      client.send<CalendarEvent>('PUT', `/calendar_events/${eventId}`, { calendar_event: event, ...(which ? { which } : {}) }),
    /**
     * Deletes a personal event (for one of a series, `which`: this one, all, or this and the following), or cancels the
     * student's own scheduler booking (the booking is an event of its own).
     */
    deleteCalendarEvent: (eventId: number, which?: SeriesScope) => client.send<CalendarEvent>('DELETE', `/calendar_events/${eventId}${which ? `?which=${which}` : ''}`),

    /** The profile with the calendar feed address (`calendar.ics`), which works without a login: show it only on request. */
    getCalendarFeed: async (): Promise<string | null> => (await client.get<ProfileWithFeed>('/users/self/profile')).calendar?.ics ?? null,

    /** Scheduler sign-up sheets the student can book, with their slots and the student's bookings; null when refused. */
    getAppointmentGroups: () =>
      orNull(client.getAll<AppointmentGroup>('/appointment_groups', { scope: 'reservable', include: ['appointments', 'child_events', 'reserved_times'] })),
    /** Book a slot (a calendar event of an appointment group); for a group sheet, `groupId` is the group it is for. */
    reserveSlot: (slotId: number, groupId?: number) =>
      client.send<CalendarEvent>('POST', `/calendar_events/${slotId}/reservations${groupId != null ? `/${groupId}` : ''}`, {}),

    /** The To Do (planner items: assignments, quizzes, discussions, pages, notes…) between two dates; null when refused. */
    getPlannerItems: (startDate: string, endDate: string) => orNull(client.getAll<PlannerItem>('/planner/items', { start_date: startDate, end_date: endDate })),
    /** The same for these contexts only ("course_1"), their work handed in included; null when refused. */
    getPlannerItemsOf: (contextCodes: string[], startDate: string, endDate: string) =>
      orHidden(() => client.getAll<PlannerItem>('/planner/items', { context_codes: contextCodes, start_date: startDate, end_date: endDate })),
    getPlannerNotes: (startDate: string, endDate: string) => orNull(client.getAll<PlannerNote>('/planner_notes', { start_date: startDate, end_date: endDate })),
    createPlannerNote: (note: NewPlannerNote) => client.send<PlannerNote>('POST', '/planner_notes', note),
    deletePlannerNote: (noteId: number) => client.send<PlannerNote>('DELETE', `/planner_notes/${noteId}`),
    /** Change a note: its title, day, details or course (`course_id: null` takes it off its course). */
    updatePlannerNote: (noteId: number, change: PlannerNoteChange) => client.send<PlannerNote>('PUT', `/planner_notes/${noteId}`, change),
    /** Tick or untick a To Do item: updates its planner override, or makes one. */
    setPlannerDone: (item: Pick<PlannerItem, 'plannable_type' | 'plannable_id' | 'planner_override'>, done: boolean) =>
      item.planner_override
        ? client.send('PUT', `/planner/overrides/${item.planner_override.id}`, { marked_complete: done })
        : client.send('POST', '/planner/overrides', { plannable_type: item.plannable_type, plannable_id: item.plannable_id, marked_complete: done }),

    /** The student's recent activity across courses, newest first; null when refused. */
    getActivityStream: (count = 15) => orNull(client.get<ActivityItem[]>('/users/self/activity_stream', { per_page: count })),
    getActivitySummary: () => orNull(client.get<ActivitySummary[]>('/users/self/activity_stream/summary')),

    /** School-wide announcements shown to this student now (dismissed ones excluded); [] when refused. */
    getAccountNotifications: () => orEmpty(client.getAll<AccountNotification>('/accounts/self/account_notifications')),
    /** Dismiss one for this student only. */
    dismissAccountNotification: (id: number) => client.send('DELETE', `/accounts/self/account_notifications/${id}`),

    // --- end calendar-dashboard ---------------------------------------------------------------------------------
  };
}
