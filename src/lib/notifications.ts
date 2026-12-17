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

/** Known categories first in CATEGORY_LABELS order, then the rest by name. */
function sortCategoryKeys(keys: string[]): string[] {
  const order = Object.keys(CATEGORY_LABELS);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return keys.sort((a, b) => rank(a) - rank(b) || categoryLabel(a).localeCompare(categoryLabel(b)));
}

/** One row per category, known ones first in CATEGORY_LABELS order, then the rest by name. */
export function groupNotificationCategories(prefs: NotificationPreference[]): NotificationCategory[] {
  const groups = new Map<string, NotificationFrequency[]>();
  for (const p of prefs) {
    const key = categoryKey(p.category ?? '');
    if (!key || HIDDEN.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), p.frequency]);
  }
  return sortCategoryKeys([...groups.keys()]).map((key) => {
    const list = groups.get(key)!;
    return { key, frequency: list.every((f) => f === list[0]) ? list[0] : ('mixed' as const), count: list.length };
  });
}

/** One line under a category's name, saying when Canvas sends it (English, passed through t()). No entry: no line. */
export const CATEGORY_EXPLANATIONS: Record<string, string> = {
  due_date: "When an assignment's due date changes.",
  grading_policies: 'When the grading policies of a course change.',
  course_content: 'When pages, modules or other content are added or changed in a course.',
  files: 'When a file is added or changed in a course.',
  announcement: 'When an instructor posts an announcement.',
  announcement_created_by_you: 'When someone replies to an announcement you created.',
  grading: 'When one of your assignments is graded.',
  invitation: 'When you are invited to a course or group.',
  all_submissions: 'When a student submits an assignment in a course you teach.',
  late_grading: 'When a submission is still ungraded after its due date.',
  submission_comment: 'When someone comments on your submission.',
  discussion: 'When a new discussion topic is posted.',
  discussion_entry: 'When someone replies in a discussion you take part in.',
  discussion_mention: 'When someone mentions you in a discussion.',
  added_to_conversation: 'When someone adds you to a message conversation.',
  conversation_message: 'When you get a new message in Canvas Inbox.',
  conversation_created: 'When someone replies to a conversation you started.',
  membership_update: 'When your membership in a course or group changes.',
  calendar: 'When an event is added or changed on a course calendar.',
  student_appointment_signups: 'When a student signs up for one of your appointments.',
  appointment_signups: 'When someone signs up for an appointment slot.',
  appointment_cancelations: 'When an appointment is canceled.',
  appointment_availability: 'When appointment availability is added or changed.',
  other: 'Administrative notices from your school or Canvas.',
  content_link_error: 'When a link in course content stops working.',
  account_notification: 'When your school posts a notice for all accounts.',
  blueprint: 'When a blueprint course syncs new content to your course.',
  recording_ready: 'When a course recording is ready to watch.',
};

/** A channel's cell in the notification table: its category's frequency, as one channel's notifications give it. */
export interface NotificationRow {
  key: string;
  /** Empty when CATEGORY_EXPLANATIONS has no line for the category. */
  explanation: string;
  /** Per channel id: the category's frequency there; absent when Canvas does not offer the category for that channel. */
  cells: Map<number, NotificationCategory>;
}

/** The table's rows: every category any channel offers, in the same order as groupNotificationCategories. */
export function notificationRows(byChannel: Record<number, NotificationPreference[]>): NotificationRow[] {
  const cells = new Map<string, Map<number, NotificationCategory>>();
  for (const [id, prefs] of Object.entries(byChannel)) {
    for (const category of groupNotificationCategories(prefs)) {
      if (!cells.has(category.key)) cells.set(category.key, new Map());
      cells.get(category.key)!.set(Number(id), category);
    }
  }
  return sortCategoryKeys([...cells.keys()]).map((key) => ({ key, explanation: CATEGORY_EXPLANATIONS[key] ?? '', cells: cells.get(key)! }));
}
