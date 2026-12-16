// Minimal Canvas API types — only the fields this app reads.
// Canvas responses contain many more fields; add them here as you need them.
// Reference: https://canvas.instructure.com/doc/api/

// QUIRK: Canvas IDs are JSON numbers, but they are 64-bit and in some sharded
// installs can exceed Number.MAX_SAFE_INTEGER (cross-shard IDs look like
// "10000000000123"). If you ever see IDs mangled, send the header
// `Accept: application/json+canvas-string-ids` to get them as strings.
export type CanvasId = number;

export interface UserProfile {
  id: CanvasId;
  name: string;
  short_name?: string;
  primary_email?: string;
  login_id?: string; // the student's own login (at some schools, their student ID)
  avatar_url?: string;
}

export interface Enrollment {
  type: 'student' | 'teacher' | 'ta' | 'observer' | 'designer' | string;
  enrollment_state: string;
  // QUIRK: these only appear when you request include[]=total_scores, and are
  // null when the instructor hides totals or no work has been graded yet.
  computed_current_score?: number | null; // percent, based on graded work only
  computed_final_score?: number | null; // percent, ungraded work counts as 0
  computed_current_grade?: string | null; // letter grade, if the course uses a scheme
  computed_final_grade?: string | null;
  estimated?: boolean; // extension mode only: worked out by Courseline, not Canvas's own total
  // Grades area: with include[]=current_grading_period_scores (and total_scores), on courses that have grading periods.
  has_grading_periods?: boolean;
  totals_for_all_grading_periods_option?: boolean; // whether students may see the "All grading periods" total
  current_grading_period_id?: CanvasId | null;
  current_grading_period_title?: string | null;
  current_period_computed_current_score?: number | null;
  current_period_computed_current_grade?: string | null;
  // GET /courses/:id/enrollments (grading_period_id=… gives that period's figures).
  grades?: { current_score?: number | null; final_score?: number | null; current_grade?: string | null; final_grade?: string | null };
}

export interface Term {
  id: CanvasId;
  name: string;
}

export interface Course {
  id: CanvasId;
  // QUIRK: courses restricted by date (e.g. a past term) come back WITHOUT a
  // name and with access_restricted_by_date: true. We filter those out.
  name?: string;
  // Canvas's own name when `name` is a nickname (Canvas sends it for its own nicknames; Courseline sets it for the
  // nicknames chosen in Settings).
  original_name?: string;
  course_code?: string;
  workflow_state?: string;
  access_restricted_by_date?: boolean;
  start_at?: string | null; // the course's own dates, when the school sets them (classes do; communities usually not)
  end_at?: string | null;
  term?: Term; // include[]=term
  // Whether the instructor weights assignment groups (vs. a plain points total).
  apply_assignment_group_weights?: boolean;
  enrollments?: Enrollment[]; // present on /users/self/courses
  syllabus_body?: string | null; // HTML; only with include[]=syllabus_body
  default_view?: 'wiki' | 'modules' | 'syllabus' | 'assignments' | 'feed' | string; // the course's Canvas home page
  // Grades area.
  hide_final_grades?: boolean; // the teacher hides the course total from students (Canvas then sends no total)
  restrict_quantitative_data?: boolean; // include[]=restrict_quantitative_data: students see letters, not points or percents
  grading_standard_id?: CanvasId | null; // the course's letter grading scheme (null: none chosen; Canvas's default if letters are on)
}

export interface SubmissionComment {
  id: CanvasId;
  author_id?: CanvasId;
  author_name: string;
  comment: string; // plain text
  created_at: string;
  attachments?: FileAttachment[];
}

export interface FileAttachment {
  id: CanvasId;
  display_name: string;
  url: string; // pre-signed (includes a verifier), so it opens without a session
  size?: number;
  'content-type'?: string;
  mime_class?: string;
  thumbnail_url?: string | null;
}

export interface Submission {
  workflow_state: 'unsubmitted' | 'submitted' | 'graded' | 'pending_review' | string;
  score?: number | null;
  grade?: string | null;
  submitted_at?: string | null;
  graded_at?: string | null;
  attempt?: number | null;
  /** Attempts a teacher granted on top of the assignment's allowed_attempts. */
  extra_attempts?: number | null;
  late?: boolean;
  missing?: boolean;
  excused?: boolean | null;
  body?: string | null; // online_text_entry submissions (HTML)
  url?: string | null; // online_url submissions; for basic_lti_launch, the address that reopens the tool's result
  submission_type?: string | null; // online_upload, online_text_entry, online_url, basic_lti_launch (New Quizzes, other tools)…
  attachments?: FileAttachment[]; // online_upload submissions
  // Only present with include[]=submission_comments / rubric_assessment on the submission endpoint.
  submission_comments?: SubmissionComment[];
  rubric_assessment?: Record<string, { points?: number; comments?: string; rating_id?: string }>;
  // Only with include[]=submission_history: every attempt, oldest first. A quiz attempt carries, per question,
  // whether it was right (submission_data), when the quiz lets the student see their results.
  submission_history?: SubmissionAttempt[];
}

export interface SubmissionAttempt {
  attempt?: number | null;
  score?: number | null;
  submitted_at?: string | null;
  submission_data?: QuizAnswerData[];
  attachments?: FileAttachment[]; // the files handed in with this attempt
}

/** A file the student handed in to one of a course's assignments (getSubmittedFiles). */
export interface SubmittedFile {
  file: FileAttachment;
  assignmentId: number;
  attempt: number | null;
  submittedAt: string | null;
}

/**
 * One question of a classic-quiz attempt, as the submission's history carries it. `correct` is true, false,
 * "partial", or "undefined" (an essay or file question nobody has graded). The student's answer sits in
 * `answer_id` (multiple choice, true/false), `text` (typed answers), or keys like `answer_for_<blank>` and
 * `answer_<id>`, depending on the question type.
 */
export interface QuizAnswerData {
  question_id: CanvasId;
  correct?: boolean | 'partial' | 'undefined' | string;
  points?: number | null;
  answer_id?: CanvasId | null;
  text?: string | null;
  [key: string]: unknown;
}

// A classic quiz (/courses/:id/quizzes). New Quizzes are an external tool and do not appear here.
export interface Quiz {
  id: CanvasId;
  title: string;
  html_url?: string;
  quiz_type?: 'assignment' | 'practice_quiz' | 'graded_survey' | 'survey' | string;
  assignment_id?: CanvasId | null; // graded quizzes are also assignments
  points_possible?: number | null;
  question_count?: number;
}

// The student's own quiz submission: one per student, `attempt` is their latest.
export interface QuizSubmission {
  id: CanvasId;
  quiz_id: CanvasId;
  attempt?: number | null;
  score?: number | null;
  kept_score?: number | null;
  quiz_points_possible?: number | null;
  finished_at?: string | null;
  workflow_state?: 'untaken' | 'pending_review' | 'complete' | 'settings_only' | 'preview' | string;
}

/**
 * A quiz question. From /quizzes/:id/questions the answers can carry `weight` (100 = a right answer); from a quiz
 * submission's questions they don't, but `answer` is what the student chose.
 */
export interface QuizQuestion {
  id: CanvasId;
  position?: number | null;
  question_name?: string | null;
  question_type?: string | null;
  question_text?: string | null; // HTML
  points_possible?: number | null;
  answers?: { id: CanvasId; text?: string | null; html?: string | null; weight?: number | null; blank_id?: string | null; match_id?: CanvasId | null; left?: string | null; right?: string | null; exact?: number | null; margin?: number | null }[] | null;
  matches?: { match_id: CanvasId; text: string }[] | null;
  answer?: unknown; // a quiz submission's question: the student's answer
  correct?: boolean | 'partial' | string; // present on some Canvas versions
}

export interface RubricRating {
  id: string;
  description: string;
  long_description?: string;
  points: number;
}

export interface RubricCriterion {
  id: string; // keys rubric_assessment
  description: string;
  long_description?: string;
  points: number;
  ratings: RubricRating[];
}

export interface Assignment {
  id: CanvasId;
  course_id: CanvasId;
  name: string;
  // QUIRK: due_at is null for assignments with no due date. It is also the
  // *default* due date; per-section/student overrides live in `all_dates`.
  due_at: string | null; // ISO 8601, UTC
  points_possible: number | null;
  html_url: string;
  submission_types?: string[];
  has_submitted_submissions?: boolean;
  // QUIRK: `description` is instructor-authored HTML. Never inject it unsanitized
  // (see components/HtmlContent.tsx). Links/images inside are often root-relative.
  description?: string | null;
  grading_type?: string;
  created_at?: string | null; // when the assignment was posted
  unlock_at?: string | null;
  lock_at?: string | null;
  locked_for_user?: boolean;
  lock_explanation?: string; // HTML
  allowed_extensions?: string[];
  rubric?: RubricCriterion[]; // only present when the assignment has a rubric
  submission?: Submission; // include[]=submission (only for the current user)
  assignment_group_id?: CanvasId;
  omit_from_final_grade?: boolean;
  // include[]=score_statistics (needs include[]=submission); absent when the instructor hides distributions.
  score_statistics?: ScoreStatistics;
  quiz_id?: CanvasId; // present when the assignment is a classic quiz
  is_quiz_lti_assignment?: boolean; // a New Quiz (an external tool)
  instructions_unknown?: boolean; // extension mode only: no captured source carried the description (not "there is none")
  description_removed?: boolean; // extension mode only: the instructions held a link that works without a login, so were not kept
}

export interface ScoreStatistics {
  min: number;
  max: number;
  mean: number;
  lower_q?: number;
  median: number;
  upper_q?: number;
}

// A gradebook category ("Homework 30%"). Returned with its assignments (and your submissions) inline.
export interface AssignmentGroup {
  id: CanvasId;
  name: string;
  position: number;
  group_weight: number | null; // percent; only meaningful when the course applies group weights
  rules?: { drop_lowest?: number; drop_highest?: number; never_drop?: CanvasId[] };
  assignments?: Assignment[];
}

export interface ModuleItem {
  id: CanvasId;
  module_id: CanvasId;
  position: number;
  title: string;
  indent?: number; // nesting level inside the unit
  type: 'File' | 'Page' | 'Discussion' | 'Assignment' | 'Quiz' | 'SubHeader' | 'ExternalUrl' | 'ExternalTool' | string;
  content_id?: CanvasId; // id of the underlying file/assignment/etc. (absent for SubHeader/ExternalUrl)
  html_url?: string; // opens the item inside Canvas
  external_url?: string; // ExternalUrl items
  page_url?: string; // Page items: the wiki page slug (html_url points at /modules/items/:id, NOT the page)
  content_details?: { locked_for_user?: boolean; lock_explanation?: string; unlock_at?: string | null; size?: number; due_at?: string | null };
  completion_requirement?: ModuleCompletionRequirement; // what completes the item, for the module's progress
  /** Only with include[]=mastery_paths on a unit's items, and only on an item that has them. */
  mastery_paths?: MasteryPaths | null;
}

/**
 * The mastery paths after one unit item (Canvas's conditional release): the sets of assignments the student's score on
 * it unlocks. `locked` until it is graded; with more than one set for the score, the student picks one.
 */
export interface MasteryPaths {
  locked?: boolean;
  assignment_sets?: MasteryPathSet[];
  selected_set_id?: CanvasId | null;
  awarded_assignment_ids?: CanvasId[];
}
/** One choice of a mastery path. Canvas lists its assignments as assignment_set_associations (older: assignments). */
export interface MasteryPathSet {
  id: CanvasId;
  position?: number;
  assignment_set_associations?: MasteryPathAssignment[];
  assignments?: MasteryPathAssignment[];
}
export interface MasteryPathAssignment {
  assignment_id: CanvasId;
  model?: { id?: CanvasId; name?: string; points_possible?: number | null; due_at?: string | null; submission_types?: string[] } | null;
}

// A Canvas "module" is what instructors use as a unit/week/chapter.
export interface Module {
  id: CanvasId;
  name: string;
  position: number;
  state?: 'locked' | 'unlocked' | 'started' | 'completed';
  unlock_at?: string | null;
  prerequisite_module_ids?: CanvasId[]; // modules to complete before this one opens
  require_sequential_progress?: boolean; // items must be completed in order
  completed_at?: string | null;
  items_count?: number;
  // QUIRK: `items` is omitted when a module has more than 50 items; getModules() fetches those separately.
  items?: ModuleItem[];
}

export interface CourseFile {
  id: CanvasId;
  display_name: string;
  filename: string;
  url: string; // download URL, pre-signed with a verifier so it works without a session
  size: number; // bytes
  'content-type'?: string;
  updated_at?: string;
  locked?: boolean;
  hidden?: boolean;
}

// /users/self/upcoming_events returns a mix of assignments and calendar events.
export interface UpcomingEvent {
  id: string | number; // string like "assignment_123" for assignments
  title: string;
  type: 'assignment' | 'event' | string;
  html_url: string;
  start_at: string | null;
  end_at: string | null;
  context_code?: string; // "course_123" | "user_456" | "group_789"
  assignment?: Assignment;
}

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

/**
 * One entry of a course's Canvas menu, as the student sees it (GET /courses/:id/tabs). `id` is Canvas's: "home",
 * "discussions", "quizzes"… and "context_external_tool_<tool id>" for an external (LTI) tool.
 */
export interface CourseTab {
  id: string;
  label: string;
  type: 'internal' | 'external' | string;
  html_url: string;
  full_url?: string;
  position?: number;
  hidden?: boolean;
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

// --- Course tabs (syllabus, outcomes, conferences, collaborations) ---

/** One learning outcome with the student's own result (from `outcome_rollups`). */
export interface OutcomeResult {
  id: number;
  title: string;
  /** The student's rollup score; null when nothing has been assessed yet. */
  score: number | null;
  points_possible?: number;
  mastery_points?: number;
  /** Score at or above the mastery points; null when not assessed or the outcome has no mastery points. */
  mastered: boolean | null;
  /** The outcome's rating that the score reaches ("Exceeds Mastery"…), when it has ratings. */
  rating?: string;
}

/** One past assessment of an outcome (Tools tab → Outcomes → Past results). */
export interface OutcomeAttempt {
  id: string;
  score: number | null;
  possible?: number;
  /** When it was submitted or assessed. */
  assessedAt?: string;
  /** What it was assessed on (an assignment, a quiz…), and that item's Canvas address. */
  on?: string;
  url?: string;
}

/** A web conference (BigBlueButton…) in a course. `join_url` and `url` may be null, depending on the conference type. */
export interface Conference {
  id: number;
  title: string;
  conference_type?: string;
  description?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  long_running?: boolean;
  url?: string | null;
  join_url?: string | null;
}

/** A collaboration (a shared Google or Microsoft document) the student can open. */
export interface Collaboration {
  id: number;
  title?: string | null;
  description?: string | null;
  collaboration_type?: string;
  url?: string | null;
  user_name?: string | null;
  updated_at?: string | null;
}

// ── modules-links: module progress and the module item sequence ──

/** What completes a module item. `completed` is the student's own state (sent to students only). */
export interface ModuleCompletionRequirement {
  type: 'must_view' | 'must_submit' | 'must_contribute' | 'min_score' | 'min_percentage' | 'must_mark_done' | string;
  min_score?: number;
  min_percentage?: number;
  completed?: boolean;
}

/** GET /courses/:id/module_item_sequence: where an item sits in its module(s), with the items before and after it. */
export interface ModuleItemSequence {
  items: Array<{ prev: ModuleItem | null; current: ModuleItem | null; next: ModuleItem | null }>;
  modules?: Array<Pick<Module, 'id' | 'name'>>;
}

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
  plannable: { id: CanvasId; title?: string; name?: string; due_at?: string | null; todo_date?: string | null; details?: string | null };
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

// --- account-search: Canvas profile, notification preferences, ePortfolios, course search ---

/**
 * The student's Canvas profile as Settings shows it: GET /users/self/profile with what only GET /users/self says
 * (whether the school lets them change their name or picture, and pronouns when the school turned pronouns on).
 */
export interface CanvasAccount {
  id: CanvasId;
  name: string;
  short_name?: string;
  /** Needs profiles turned on at the school; null or missing otherwise. */
  bio?: string | null;
  avatar_url?: string;
  /** Present (maybe null) only when the school has pronouns turned on. */
  pronouns?: string | null;
  pronounsEnabled: boolean;
  canUpdateName: boolean;
  canUpdateAvatar: boolean;
}

/** The profile fields a student may try to change (PUT /users/self, `user[…]`). */
export interface CanvasProfileChange {
  name?: string;
  short_name?: string;
  bio?: string;
  pronouns?: string;
}

/** One picture Canvas offers as the student's avatar (GET /users/self/avatars). */
export interface AvatarOption {
  type: 'gravatar' | 'attachment' | 'no_pic' | string;
  url: string;
  token: string;
  display_name: string;
  /** Attachments only: the file's id. */
  id?: CanvasId;
}

export interface CommunicationChannel {
  id: CanvasId;
  type: 'email' | 'push' | 'sms' | string;
  address: string;
  workflow_state: 'active' | 'unconfirmed' | string;
  position?: number;
}

export type NotificationFrequency = 'immediately' | 'daily' | 'weekly' | 'never';

export interface NotificationPreference {
  notification: string;
  /** The category as Canvas names it ("Due Date" or "due_date"). */
  category: string;
  frequency: NotificationFrequency;
}

/** One entry of the school's Help menu in Canvas (`GET /accounts/self/help_links`). */
export interface HelpLink {
  id?: string;
  text: string;
  subtext?: string | null;
  /** A web address, an address inside Canvas, or a `#…` action of Canvas's own page (`#teacher_feedback`, `#create_ticket`). */
  url: string;
  type?: 'default' | 'custom' | string;
  /** Who sees it: `user` (everyone signed in), `student`, `teacher`, `observer`, `admin`, `unenrolled`. */
  available_to?: string[];
}

export interface EPortfolio {
  id: CanvasId;
  user_id: CanvasId;
  name: string;
  public?: boolean;
  workflow_state: 'active' | 'deleted' | string;
  updated_at?: string;
}

/** A Smart Search (beta) match: GET /courses/:id/smartsearch. */
export interface SmartSearchResult {
  content_id: CanvasId;
  content_type: string;
  title: string;
  body?: string;
  html_url: string;
  distance?: number;
}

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

// --- Grades area: grading periods ---

/** GET /courses/:id/grading_periods (`{ grading_periods: [...] }`). Canvas does not say whether the set is weighted. */
export interface GradingPeriod {
  id: CanvasId;
  title: string;
  start_date?: string | null;
  end_date?: string | null;
  close_date?: string | null;
  weight?: number | null; // percent of the course total, when the periods are weighted
  is_closed?: boolean;
}

// Grades area: letter grading schemes.

/** One letter of a scheme: `value` is the lowest share (0 to 1) of the points that earns it. */
export interface GradingSchemeRow {
  name: string;
  value: number;
}

/** GET /courses/:id/grading_standards/:id (only the fields read here). `points_based` schemes still give `value` as a share. */
export interface GradingStandard {
  id: number;
  title?: string;
  points_based?: boolean;
  scaling_factor?: number;
  grading_scheme: GradingSchemeRow[];
}

// --- Assignment page and submissions (gaps/assignments) ---------------------------------------------------------------
// Extra fields declared by interface merging, so this area's additions stay in one block.

export interface Assignment {
  /** A group assignment: one submission for the student's group in this group set. */
  group_category_id?: CanvasId | null;
  /** A group assignment graded per student, not one grade for the group. */
  grade_group_students_individually?: boolean;
  discussion_topic?: { id: CanvasId; html_url?: string } | null; // a graded discussion: replying there is the submission
  peer_reviews?: boolean; // students review each other's work
  anonymous_peer_reviews?: boolean;
  allowed_attempts?: number | null; // -1 or null: unlimited
  /** How the rubric is shown: hide_points leaves the points out (ratings only); free_form: comments instead of ratings. */
  rubric_settings?: { id?: CanvasId; title?: string; points_possible?: number; free_form_criterion_comments?: boolean; hide_score_total?: boolean; hide_points?: boolean } | null;
}

export interface RubricCriterion {
  /** Each rating covers a range, from the next rating's points up to its own: any points in it may be given. */
  criterion_use_range?: boolean;
  ignore_for_scoring?: boolean;
}

/** Whose submission a rubric or comment is for: a student by id, or by the submission's anonymous id (anonymous peer reviews). */
export type Reviewee = { userId: number } | { anonymousId: string };

/** One criterion of a filled-in rubric (REST's rubric_assessment and GraphQL's ratings share this shape). */
export interface RubricScore {
  points?: number | null;
  rating_id?: string | null;
  comments?: string | null;
  /** The chosen rating's name (GraphQL gives this rather than its id). */
  description?: string | null;
}
/** A filled-in rubric, criterion id → score. */
export type RubricScores = Record<string, RubricScore>;

/** A rubric someone filled in for a submission: the teacher's (grading), the student's own (self_assessment) or a classmate's (peer_review). */
export interface RubricAssessmentRecord {
  id: number;
  type: 'grading' | 'peer_review' | 'self_assessment' | string;
  assessorId: number | null;
  scores: RubricScores;
}

export interface Submission {
  id?: CanvasId; // the submission's own id (GraphQL's legacyNode finds it by this)
  /** The teacher asked for it again ("Mark for redo" in SpeedGrader). */
  redo_request?: boolean | null;
  /** A status of the school's own, in place of late / missing (its name is GraphQL's customGradeStatusesConnection). */
  custom_grade_status_id?: CanvasId | null;
  /** A sticker the teacher put on the submission ("trophy", "star"…). */
  sticker?: string | null;
  points_deducted?: number | null; // the late penalty, in points
  seconds_late?: number | null;
  preview_url?: string | null; // Canvas's preview of the submission (DocViewer for files)
  turnitin_data?: Record<string, SimilarityReport | unknown>; // keyed `attachment_<id>` (or `submission_<id>` for text)
  vericite_data?: Record<string, SimilarityReport | unknown>;
}

/** One attempt in `submission_history`: the same shape as the submission at the time. */
export interface SubmissionAttempt {
  grade?: string | null;
  late?: boolean;
  body?: string | null;
  url?: string | null;
  submission_type?: string | null;
  attachments?: FileAttachment[];
  points_deducted?: number | null;
  workflow_state?: string;
  turnitin_data?: Submission['turnitin_data'];
  vericite_data?: Submission['vericite_data'];
}

export interface SubmissionComment {
  /** A recorded audio or video comment; `url` opens through Canvas's media download (needs a Canvas session). */
  media_comment?: { media_id?: string; media_type?: 'audio' | 'video' | string; display_name?: string; url?: string; 'content-type'?: string } | null;
}

export interface FileAttachment {
  preview_url?: string | null; // DocViewer (with the instructor's annotations) when Canvas can preview the file
}

/** A plagiarism tool's result for one file or text, as Canvas passes it through. */
export interface SimilarityReport {
  similarity_score?: number | null;
  state?: string; // "none" | "acceptable" | "warning" | "problem" | "failure"
  status?: string; // "scored", "pending", "error"
  report_url?: string | null;
}

/** A classmate's work the student was asked to review (GraphQL assessmentRequestsForCurrentUser). */
export interface PeerReviewTask {
  id: string;
  /** The classmate; absent when the reviews are anonymous. */
  userId?: CanvasId;
  userName?: string;
  anonymousId?: string;
  workflowState: 'assigned' | 'completed' | string;
  /** False until the classmate has handed something in. */
  available?: boolean;
}

/** A status the school made up for submissions (Canvas's custom grade statuses), e.g. "Incomplete". */
export interface CustomGradeStatus {
  id: number;
  name: string;
  color?: string | null;
}

/** Whether the student may assess themselves with the rubric (GraphQL), and the rubric's association (where assessments are sent). */
export interface RubricSelfAssessment {
  enabled: boolean;
  canUpdate: boolean;
  /** The assignment's rubric association id; null when it has no rubric or Canvas did not say. */
  associationId: number | null;
}

/** A page the student opened in Canvas, from Canvas's own record (GET /users/self/history, the last three weeks). */
export interface HistoryEntry {
  asset_code: string; // "assignment_123", "wiki_page_4"…
  asset_name?: string | null;
  asset_readable_category?: string | null; // "Assignment", "Page"…
  context_type?: string | null; // "Course", "Group", "User"
  context_id?: number | null;
  context_name?: string | null;
  visited_url: string;
  visited_at: string;
  interaction_seconds?: number | null;
}
