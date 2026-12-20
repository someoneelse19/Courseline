// Inbox (conversations), recipients, a course's people and new messages.

import type { CanvasId } from './core';

// Inbox (Canvas "conversations"). A conversation has a subject and a thread of plain-text messages between people.
export interface ConversationParticipant {
  id: CanvasId;
  name: string;
  avatar_url?: string;
}

export interface ConversationMessage {
  id: CanvasId | string; // a number from the API; a string id from Canvas's GraphQL (extension mode)
  created_at: string;
  body: string; // plain text with newlines (never HTML)
  author_id: CanvasId;
  /** Extension mode: the author's name as Canvas's GraphQL gave it (the API gives participants instead). */
  author_name?: string;
  attachments?: MessageAttachment[];
  /** Messages forwarded with this one, from another conversation (their authors are among the participants). */
  forwarded_messages?: ConversationMessage[];
}

/** A file attached to a message. The API gives a signed `url` (works without a token) and, for images, a thumbnail. */
export interface MessageAttachment {
  id: CanvasId;
  display_name: string;
  url?: string;
  thumbnail_url?: string | null;
  'content-type'?: string;
  mime_class?: string; // "image", "pdf", "doc", "ppt", "xls", "code", "video", "audio", ...
  size?: number;
}

export interface Conversation {
  id: CanvasId;
  subject: string | null;
  workflow_state: 'read' | 'unread' | 'archived' | string;
  last_message: string | null;
  last_message_at: string | null;
  message_count: number;
  participants: ConversationParticipant[];
  context_name?: string;
  context_code?: string; // "course_123"
  /** Newest first, as the API answers; only on a single conversation (GET /conversations/:id). */
  messages?: ConversationMessage[];
  // messages area: the student's star (token mode; the extension's captured mail may not say).
  starred?: boolean;
  /** A conversation between two people only: Canvas adds no one to it (people can be added to a group one). */
  private?: boolean;
}

/**
 * A Canvas Inbox folder (GET /conversations?scope=). `inbox` is Canvas's default: everything not archived.
 * messages area: `unread`, `starred` and `archived` are read with a token only.
 */
export type MailScope = 'inbox' | 'sent' | 'unread' | 'starred' | 'archived';

/** messages area: what the student can change on a conversation (PUT /conversations/:id). */
export interface ConversationChange {
  workflow_state?: 'read' | 'unread' | 'archived';
  starred?: boolean;
}

/** Someone the student can write to in a course: a teacher, a TA or a classmate. */
export interface Recipient {
  id: CanvasId;
  name: string;
  role?: 'teacher' | 'ta' | 'student' | string;
}


/** Someone in a course, for its People tab. Email and student id only when Canvas shows them to the student. */
export interface CoursePerson extends Recipient {
  avatar_url?: string;
  email?: string;
  student_id?: string; // SIS id, else login id
  pronouns?: string; // when the school has pronouns turned on
}

/** A course's class list, and how sure it is to be everyone. */
export interface CourseRoster {
  people: CoursePerson[];
  /** Known to be everyone: a list read to its end. */
  complete: boolean;
  /** Known to be cut short: Canvas had more students than were loaded (`everyone` loads them). */
  more: boolean;
}

export interface NewMessage {
  recipients: number[];
  /** Groups to write to as a whole ("group_<id>" recipients, token mode). */
  groups?: number[];
  /** Messages of another conversation sent along (a forward), token mode. */
  forwardedMessageIds?: string[];
  subject: string;
  body: string;
  contextCode?: string; // "course_123": which course the message is about
  files?: File[]; // attached: uploaded to the student's "conversation attachments" folder first
}

/** One of the student's submissions with comments, as the inbox's "Submission comments" lists it: its newest comment. */
export interface CommentThread {
  submissionId: number;
  courseId: number;
  courseName: string;
  assignmentId: number;
  assignmentName: string;
  unread: boolean;
  /** Who wrote the newest comment; null when Canvas does not say (an anonymous peer review). */
  authorId: number | null;
  author: string | null;
  text: string;
  at: string;
}
