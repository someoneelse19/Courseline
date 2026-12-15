// Canvas notification preferences, grouped the way Canvas's own Notifications page shows them: one row per category,
// each with one frequency (the category's notifications can disagree; then it is "mixed" until the student picks one).
import type { NotificationFrequency, NotificationPreference } from '../api/types';

export const FREQUENCIES: NotificationFrequency[] = ['immediately', 'daily', 'weekly', 'never'];

/** English labels (passed through t()) for the categories students usually see, in the order they are listed. */
export const CATEGORY_LABELS: Record<string, string> = {
  due_date: 'Due date',
  grading_policies: 'Grading policies',
  course_content: 'Course content',
  files: 'Files',
  announcement: 'Announcement',
  announcement_created_by_you: 'Announcement created by you',
  grading: 'Grading',
  invitation: 'Invitation',
  all_submissions: 'All submissions',
  late_grading: 'Late grading',
  submission_comment: 'Submission comment',
  discussion: 'Discussion',
  discussion_entry: 'Discussion post',
  discussion_mention: 'Discussion mention',
  added_to_conversation: 'Added to conversation',
  conversation_message: 'Conversation message',
  conversation_created: 'Conversations created by me',
  membership_update: 'Membership update',
  calendar: 'Calendar',
  student_appointment_signups: 'Student appointment sign-ups',
  appointment_signups: 'Appointment sign-ups',
  appointment_cancelations: 'Appointment cancellations',
  appointment_availability: 'Appointment availability',
  other: 'Administrative notifications',
  content_link_error: 'Content link error',
  account_notification: 'Account notification',
  blueprint: 'Blueprint sync',
  recording_ready: 'Recording ready',
};

/** Categories Canvas keeps for itself (sign-up mail, daily digests, course copies): not offered to students. */
const HIDDEN = new Set(['registration', 'summaries', 'migration']);

/** Canvas's "parameterized" category name, as the category endpoint wants it: "Due Date" → "due_date". */
export function categoryKey(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** A category's English name: ours when known, else Canvas's own made readable ("peer_review" → "Peer review"). */
export function categoryLabel(key: string): string {
  if (CATEGORY_LABELS[key]) return CATEGORY_LABELS[key];
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface NotificationCategory {
  key: string;
  frequency: NotificationFrequency | 'mixed';
  /** How many Canvas notifications the category covers. */
  count: number;
}

/** One row per category, known ones first in CATEGORY_LABELS order, then the rest by name. */
export function groupNotificationCategories(prefs: NotificationPreference[]): NotificationCategory[] {
  const groups = new Map<string, NotificationFrequency[]>();
  for (const p of prefs) {
    const key = categoryKey(p.category ?? '');
    if (!key || HIDDEN.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), p.frequency]);
  }
  const order = Object.keys(CATEGORY_LABELS);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...groups]
    .map(([key, list]) => ({ key, frequency: list.every((f) => f === list[0]) ? list[0] : ('mixed' as const), count: list.length }))
    .sort((a, b) => rank(a.key) - rank(b.key) || categoryLabel(a.key).localeCompare(categoryLabel(b.key)));
}
