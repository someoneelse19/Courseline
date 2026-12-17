// Assignments, submissions (with their comments, attempts and files), classic quizzes, rubrics and assignment groups.
// The assignment page's extra fields are declared by interface merging at the end, so they stay in this file.

import type { CanvasId } from './core';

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
  // What taking it needs to know (pages/QuizTakePage, lib/quizTaking.ts).
  description?: string | null; // HTML
  /** Minutes; null = no limit. */
  time_limit?: number | null;
  /** -1 = as many as the student likes. */
  allowed_attempts?: number | null;
  scoring_policy?: 'keep_highest' | 'keep_latest' | 'keep_average' | string | null;
  one_question_at_a_time?: boolean;
  /** With one_question_at_a_time: a question that was left cannot be gone back to. */
  cant_go_back?: boolean;
  has_access_code?: boolean;
  require_lockdown_browser?: boolean;
  /** Canvas's question_type of each kind of question in it. */
  question_types?: string[] | null;
  due_at?: string | null;
  lock_at?: string | null;
  locked_for_user?: boolean;
  lock_explanation?: string | null; // HTML
  /** 'always', 'until_after_last_attempt', or null (results shown). */
  hide_results?: string | null;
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
  /** 'untaken': an attempt is open (started, not handed in). 'settings_only': no attempt yet, only extra attempts or time. */
  workflow_state?: 'untaken' | 'pending_review' | 'complete' | 'settings_only' | 'preview' | string;
  // An attempt being taken: every write in it carries its number and token (api/canvas/quizzes.ts).
  /** Only in the student's own submission. */
  validation_token?: string | null;
  started_at?: string | null;
  /** When the open attempt ends by itself: its time limit, or the quiz closing. */
  end_at?: string | null;
  /** Granted by the teacher, on top of the quiz's allowed_attempts. */
  extra_attempts?: number | null;
  /** The open attempt's time ran out: Canvas hands it in once asked to. */
  overdue_and_needs_submission?: boolean;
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
  flagged?: boolean; // a quiz submission's question: marked to come back to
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
