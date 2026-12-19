// Calendar and dashboard: calendar events, planner, activity, global announcements.

import type { CanvasId, UserProfile } from './core';

// --- Calendar and dashboard (calendar events, planner, activity, global announcements) ------------------------------

/** A Canvas calendar event (GET /calendar_events?type=event). Only the fields Courseline uses. */
export interface CalendarEvent {
  id: CanvasId;
  title: string;
  start_at: string | null;
  end_at: string | null;
  all_day?: boolean;
  /** "YYYY-MM-DD" for an all-day event, in the school's time zone. */
  all_day_date?: string | null;
  description?: string | null;
  location_name?: string | null;
  location_address?: string | null;
  /** "course_1", "user_42", "group_3"… */
  context_code: string;
  /** Where it shows when set (a section's event shows on the course). */
  effective_context_code?: string | null;
  html_url?: string;
  workflow_state?: string;
  /** Scheduler slots: the student booked this slot; how many places are left (absent = no limit). */
  reserved?: boolean;
  available_slots?: number | null;
  /** A slot's bookings; a student sees only their own (`own_reservation`). */
  child_events?: { id: CanvasId; own_reservation?: boolean; user?: { id: CanvasId } }[];
  /** The appointment group a slot or booking belongs to. */
  appointment_group_id?: CanvasId | null;
  /** A repeating event: every occurrence is an event of its own, sharing the series (and its RRULE). */
  series_uuid?: string | null;
  rrule?: string | null;
}

/** Which events of a series a change or delete applies to. */
export type SeriesScope = 'one' | 'all' | 'following';

/** Fields for a personal event (POST/PUT /calendar_events). */
export interface PersonalEventInput {
  title: string;
  start_at: string;
  end_at: string;
  all_day?: boolean;
  description?: string;
  location_name?: string;
  /** Repeats (new events only): an iCalendar RRULE with a COUNT, e.g. "FREQ=WEEKLY;INTERVAL=1;COUNT=8". */
  rrule?: string;
}

/** A scheduler sign-up sheet (GET /appointment_groups?scope=reservable). */
export interface AppointmentGroup {
  id: CanvasId;
  title: string;
  description?: string | null;
  location_name?: string | null;
  context_codes?: string[];
  participants_per_appointment?: number | null;
  max_appointments_per_participant?: number | null;
  html_url?: string;
  /** include[]=appointments: the slots, each with child_events (own bookings) when include[]=child_events. */
  appointments?: CalendarEvent[];
  /** include[]=reserved_times: the student's own bookings. */
  reserved_times?: { id: CanvasId; start_at: string; end_at: string }[];
  /** "Group": a slot is booked for a whole group, one of the group sets in `sub_context_codes` ("group_category_5"). */
  participant_type?: 'User' | 'Group' | string;
  sub_context_codes?: string[];
}

/** What Canvas's planner says about the student's own submission (false for items without one). */
export interface PlannerSubmissions {
  submitted?: boolean;
  excused?: boolean;
  graded?: boolean;
  missing?: boolean;
  late?: boolean;
  /** When the grade was released to the student; null while the teacher holds it back. */
  posted_at?: string | null;
}

export interface PlannerOverride {
  id: CanvasId;
  plannable_type: string;
  plannable_id: CanvasId;
  marked_complete: boolean;
  dismissed?: boolean;
}

/** One entry of the student's To Do (GET /planner/items). */
export interface PlannerItem {
  plannable_id: CanvasId;
  /** "assignment", "quiz", "discussion_topic", "wiki_page", "planner_note", "calendar_event", "announcement"… */
  plannable_type: string;
  plannable_date?: string | null;
  plannable: { id: CanvasId; title?: string; name?: string; due_at?: string | null; todo_date?: string | null; details?: string | null; assignment_id?: CanvasId | null; points_possible?: number | null };
  /** Something on it the student has not seen: a grade or comment, or a discussion's replies. */
  new_activity?: boolean;
  planner_override?: PlannerOverride | null;
  submissions?: PlannerSubmissions | false;
  course_id?: CanvasId | null;
  context_type?: string;
  context_name?: string;
  html_url?: string;
}

/** A personal to-do note (GET /planner_notes). */
export interface PlannerNote {
  id: CanvasId;
  title: string;
  description?: string | null;
  todo_date: string;
  course_id?: CanvasId | null;
  workflow_state?: string;
}

export interface NewPlannerNote {
  title: string;
  /** ISO date-time. */
  todo_date: string;
  course_id?: number;
  details?: string;
}

/** A change to a note (PUT /planner_notes/:id): only the fields given change; `course_id: null` takes it off its course. */
export type PlannerNoteChange = Partial<Omit<NewPlannerNote, 'course_id'>> & { course_id?: number | null };

/** One entry of the student's activity stream (GET /users/self/activity_stream). */
export interface ActivityItem {
  id: CanvasId;
  /** "Announcement", "DiscussionTopic", "Conversation", "Message", "Submission", "Conference", "Collaboration"… */
  type: string;
  title?: string | null;
  message?: string | null;
  read_state?: boolean;
  created_at: string;
  updated_at?: string;
  course_id?: CanvasId;
  html_url?: string;
  announcement_id?: CanvasId;
  discussion_topic_id?: CanvasId;
  conversation_id?: CanvasId;
  assignment_id?: CanvasId;
  grade?: string | null;
  assignment?: { id: CanvasId; name?: string };
}

/** GET /users/self/activity_stream/summary: counts per type. */
export interface ActivitySummary {
  type: string;
  count: number;
  unread_count: number;
}

/** A school-wide announcement (GET /accounts/self/account_notifications). */
export interface AccountNotification {
  id: CanvasId;
  subject: string;
  /** HTML. */
  message: string;
  start_at?: string;
  end_at?: string;
  icon?: 'warning' | 'information' | 'question' | 'error' | 'calendar' | string;
}

/** The profile as /users/self/profile sends it, with the calendar feed address. */
export type ProfileWithFeed = UserProfile & { calendar?: { ics?: string } | null };
