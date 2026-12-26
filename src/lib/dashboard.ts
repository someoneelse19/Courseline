// To Do (planner) and Recent activity: where each item leads in Courseline, and whether it is done. Pure logic.
import type { ActivityItem, PlannerItem } from '../api/types';
import { dateKey } from './calendar';

/** Days the dashboard's To do card looks ahead. */
export const TODO_DAYS = 7;

/** The days whose planner items the To do card asks for, from `now`'s. */
export const todoSpan = (now: Date) => ({ start: dateKey(now), end: dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + TODO_DAYS + 1)) });

/** The item's title, whatever kind of plannable it is. */
export function plannerTitle(item: PlannerItem): string {
  return item.plannable.title ?? item.plannable.name ?? '';
}

/** Ticked in Canvas's To Do: marked done by the student, or already submitted. */
export function isPlannerDone(item: PlannerItem): boolean {
  if (item.planner_override) return item.planner_override.marked_complete;
  return !!(item.submissions && (item.submissions.submitted || item.submissions.excused));
}

/** Where Courseline shows a To Do item, or null when only Canvas does (use its html_url). */
export function plannerRoute(item: PlannerItem): string | null {
  const course = item.course_id;
  const id = item.plannable_id;
  if (item.plannable_type === 'calendar_event' || item.plannable_type === 'planner_note') return '/calendar';
  if (course == null) return null;
  switch (item.plannable_type) {
    case 'assignment':
      return `/courses/${course}/assignments/${id}`;
    case 'quiz':
      return `/courses/${course}/quizzes/${id}`;
    case 'discussion_topic':
      return `/courses/${course}/discussions/${id}`;
    case 'announcement':
      return `/courses/${course}/announcements/${id}`;
    default:
      return null;
  }
}

/** To Do items due from `from` up to `days` days later, soonest first (notes and items without a date included by date). */
export function upcomingTodo(items: readonly PlannerItem[], from: Date, days = 7): PlannerItem[] {
  const end = from.getTime() + days * 24 * 3600e3;
  return items
    .filter((i) => i.plannable_type !== 'announcement' && !i.planner_override?.dismissed)
    .filter((i) => {
      const at = i.plannable_date ? new Date(i.plannable_date).getTime() : NaN;
      return at >= from.getTime() && at < end;
    })
    .sort((a, b) => (a.plannable_date ?? '').localeCompare(b.plannable_date ?? ''));
}

/** Where Courseline shows an activity entry, or null when only Canvas does. */
export function activityRoute(item: ActivityItem): string | null {
  const course = item.course_id;
  if (item.type === 'Conversation' && item.conversation_id) return `/messages/${item.conversation_id}`;
  if (course == null) return null;
  if (item.type === 'Announcement' && item.announcement_id) return `/courses/${course}/announcements/${item.announcement_id}`;
  if (item.type === 'DiscussionTopic' && item.discussion_topic_id) return `/courses/${course}/discussions/${item.discussion_topic_id}`;
  if (item.type === 'Submission') {
    const id = item.assignment_id ?? item.assignment?.id;
    if (id) return `/courses/${course}/assignments/${id}`;
  }
  return null;
}

/** An activity entry's headline: its title, else the assignment's name. */
export function activityTitle(item: ActivityItem): string {
  return item.title || item.assignment?.name || '';
}
