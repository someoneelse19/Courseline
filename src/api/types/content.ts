// Discussions, announcements and their replies; course pages and their history.

import type { FileAttachment } from './assignments';
import type { CanvasId } from './core';

// A discussion topic or an announcement (an announcement is a discussion topic with is_announcement).
export interface DiscussionTopic {
  id: CanvasId;
  title: string;
  message?: string | null; // HTML written by the instructor: render it through HtmlContent
  posted_at?: string | null;
  last_reply_at?: string | null;
  html_url?: string;
  is_announcement?: boolean;
  discussion_subentry_count?: number; // replies
  unread_count?: number; // replies the student has not read in Canvas
  locked?: boolean; // closed for replies
  locked_for_user?: boolean;
  permissions?: { reply?: boolean; attach?: boolean; update?: boolean; delete?: boolean }; // what the student may do here (update and delete: normally their own topic)
  discussion_type?: string; // "not_threaded": replies cannot be answered one by one
  group_category_id?: CanvasId | null; // each group talks in its own copy of the topic
  author?: { display_name?: string };
  context_code?: string; // "course_123"; on /announcements results
  attachments?: FileAttachment[];
  read_state?: 'read' | 'unread'; // the student's own read state in Canvas
  // --- discussions: more of what Canvas sends on a topic ---
  root_topic_id?: CanvasId | null; // set on a group's own copy of a course's group discussion
  group_topic_children?: { id: CanvasId; group_id: CanvasId }[]; // the copies of a group discussion the student is in
  allow_rating?: boolean; // replies can be liked
  /** An anonymous discussion: names are hidden (partial: each student chooses). Its replies come from GraphQL. */
  anonymous_state?: 'full_anonymity' | 'partial_anonymity' | null;
  only_graders_can_rate?: boolean;
  subscribed?: boolean; // the student gets a notification for new replies
  subscription_hold?: string; // why the student cannot subscribe ("initial_post_required", …)
  assignment_id?: CanvasId | null; // a graded discussion
  reply_to_entry_required_count?: number; // with checkpoints: replies to classmates the student must write
  assignment?: { id: CanvasId; due_at?: string | null; has_sub_assignments?: boolean; checkpoints?: DiscussionCheckpoint[] };
}

/** Where a discussion lives: a course (a bare id, the default) or a group. Its API paths start `/courses/:id` or `/groups/:id`. */
export type TopicContext = number | { groupId: CanvasId };

/** One part of a graded discussion with checkpoints: replying to the topic, or replying to classmates. */
export interface DiscussionCheckpoint {
  tag: 'reply_to_topic' | 'reply_to_entry' | string;
  name?: string;
  due_at?: string | null;
  points_possible?: number | null;
}

/** A reply to an announcement or discussion (see getTopicReplies). */
export interface TopicReply {
  id: CanvasId;
  author_id?: CanvasId; // left out, like the name, when Canvas does not say who (an anonymous discussion)
  author?: string;
  created_at: string;
  message: string; // HTML written by whoever replied: render it through HtmlContent
  attachments: FileAttachment[];
  unread?: boolean; // the student has not read it in Canvas
  parent_id?: CanvasId; // the reply this one answers; not in the list when that one was deleted
  rating_sum?: number; // likes, where the topic allows them
  liked?: boolean; // the student liked it
  /** The student's own (an anonymous discussion says so instead of giving the author's id). */
  mine?: boolean;
}

// Page content (HTML) with embedded files and links.
export interface Page {
  page_id?: CanvasId;
  url?: string; // the slug, not the full path
  html_url?: string; // opens the page inside Canvas
  title?: string;
  body?: string; // HTML content, may contain embedded files/links
  created_at?: string;
  updated_at?: string;
  front_page?: boolean; // the course home page
  /** Who may edit it, comma-separated: "teachers", "students", "members" (a group's), "public". */
  editing_roles?: string | null;
  locked_for_user?: boolean;
}

/** One saved version of a page (GET …/pages/:url/revisions; the body only when one is asked for by itself). */
export interface PageRevision {
  revision_id: CanvasId;
  updated_at: string;
  latest?: boolean;
  edited_by?: { id: CanvasId; display_name: string } | null;
  title?: string;
  body?: string | null;
}
