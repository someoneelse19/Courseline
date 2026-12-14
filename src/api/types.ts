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
  content_details?: { locked_for_user?: boolean; size?: number; due_at?: string | null };
}

// A Canvas "module" is what instructors use as a unit/week/chapter.
export interface Module {
  id: CanvasId;
  name: string;
  position: number;
  state?: 'locked' | 'unlocked' | 'started' | 'completed';
  unlock_at?: string | null;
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
  permissions?: { reply?: boolean; attach?: boolean }; // what the student may do here
  discussion_type?: string; // "not_threaded": replies cannot be answered one by one
  group_category_id?: CanvasId | null; // each group talks in its own copy of the topic
  author?: { display_name?: string };
  context_code?: string; // "course_123"; on /announcements results
  attachments?: FileAttachment[];
  read_state?: 'read' | 'unread'; // the student's own read state in Canvas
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
}

export type MailScope = 'inbox' | 'sent';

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
  subject: string;
  body: string;
  contextCode?: string; // "course_123": which course the message is about
  files?: File[]; // attached: uploaded to the student's "conversation attachments" folder first
}

// --- Assignment page and submissions (gaps/assignments) ---------------------------------------------------------------
// Extra fields declared by interface merging, so this area's additions stay in one block.

export interface Assignment {
  discussion_topic?: { id: CanvasId; html_url?: string } | null; // a graded discussion: replying there is the submission
  peer_reviews?: boolean; // students review each other's work
  anonymous_peer_reviews?: boolean;
  allowed_attempts?: number | null; // -1 or null: unlimited
}

export interface Submission {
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

/** Whether the student may assess themselves with the rubric (GraphQL only; there is no student REST for it). */
export interface RubricSelfAssessment {
  enabled: boolean;
  canUpdate: boolean;
}
