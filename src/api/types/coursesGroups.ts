// Courses and groups: past and future courses, the catalogue, ePub copies, student groups, personal files.

import type { CanvasId, Course } from './core';

// --- Courses and groups (past and future courses, favorites, student groups, personal files) -----------------------

/** Which of the student's courses a course list asks Canvas for (GET /courses?enrollment_state=…). */
export type CourseState = 'completed' | 'invited_or_pending';

/** A course from a past or future list. `invitation`: the student's pending invitation to it, which they can accept. */
export interface OtherCourse extends Course {
  invitation?: { enrollmentId: CanvasId };
}

/** A course in the school's public course catalogue (`GET /search/all_courses`), where the school has one. */
export interface CatalogueCourse {
  id: CanvasId;
  name: string;
  course_code?: string | null;
  /** The plain-text description its teacher wrote for the catalogue. */
  public_description?: string | null;
  /** Anyone at the school may read its content. */
  is_public?: boolean;
  /** Anyone may join it (Canvas's open enrollment, or self sign-up with a code). */
  open_enrollment?: boolean;
  self_enrollment?: boolean;
  self_enrollment_code?: string | null;
  start_at?: string | null;
  conclude_at?: string | null;
}

/** An ePub copy of a course that Canvas makes for reading offline, where the school has ePub exports on. */
export interface EpubExport {
  id: CanvasId;
  created_at?: string;
  /** `created`, `exporting`, `exported`, `generating`, then `generated` (ready); or `failed`. */
  workflow_state: string;
  /** The ePub file, once generated. */
  attachment?: { url?: string | null; display_name?: string; size?: number | null } | null;
}

/** A course the student may have Canvas make an ePub of, with the latest one they asked for. */
export interface EpubCourse {
  id: CanvasId;
  name?: string;
  epub_export?: EpubExport | null;
}

/** One of Canvas's menu entries for a group (include[]=tabs): "home", "announcements", "pages", "people", "discussions", "files"… */
export interface GroupTab {
  id: string;
  label?: string;
  hidden?: boolean;
}

/** A student group (GET /users/self/groups, /courses/:id/groups). */
export interface Group {
  id: CanvasId;
  name: string;
  description?: string | null;
  members_count?: number;
  context_type?: 'Course' | 'Account' | string;
  course_id?: CanvasId;
  context_name?: string; // not always sent
  group_category_id?: CanvasId | null;
  concluded?: boolean; // some Canvas versions say when the group's course has ended
  tabs?: GroupTab[]; // include[]=tabs
  /** Who may join: anyone in the course (a self sign-up group), anyone who asks, or only whom the teacher invites. */
  join_level?: 'parent_context_auto_join' | 'parent_context_request' | 'invitation_only' | string;
  max_membership?: number | null; // a full self sign-up group takes no one else
}

/** A group the student starts (POST /groups). */
export interface NewGroupInput {
  name: string;
  description?: string;
  join_level: 'parent_context_auto_join' | 'parent_context_request' | 'invitation_only';
}

/** Canvas's own nickname, color and dashboard position of the student's courses, by course id. */
export interface CanvasCourseStyles {
  nicknames: Record<number, string>;
  colors: Record<number, string>;
  positions: Record<number, number>;
}

/** The student's membership after asking to join a group: in it, or waiting for the teacher. */
export interface GroupMembership {
  id: CanvasId;
  group_id: CanvasId;
  workflow_state: 'accepted' | 'requested' | 'invited' | string;
}

/** Someone in a group (GET /groups/:id/users). */
export interface GroupMember {
  id: CanvasId;
  name: string;
  sortable_name?: string;
  avatar_url?: string;
  pronouns?: string | null;
}

/** What GET /users/:id/profile tells the student about someone (often refused for anyone but themselves). */
export interface PersonProfile {
  id: CanvasId;
  name: string;
  short_name?: string;
  title?: string | null;
  bio?: string | null; // plain text
  pronouns?: string | null;
  primary_email?: string;
  avatar_url?: string;
}

/** A folder of the student's own files or of a group's (GET /folders/:id). */
/** The student's file space (GET /users/self/files/quota), in bytes. */
export interface FileQuota {
  quota: number;
  quota_used: number;
}

export interface Folder {
  id: CanvasId;
  name: string;
  full_name?: string; // "my files/Notes"
  parent_folder_id?: CanvasId | null;
  files_count?: number;
  folders_count?: number;
  locked_for_user?: boolean;
  hidden_for_user?: boolean;
  updated_at?: string;
}
