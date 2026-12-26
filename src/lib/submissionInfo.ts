// Pure helpers for the assignment page (gaps/assignments): what a submission's fields mean for the student.
import type { Assignment, PeerReviewTask, Reviewee, SimilarityReport, Submission, SubmissionAttempt } from '../api/types';
import { TONE_CLASSES } from './assignmentState';

/** A graded discussion's page in Courseline (replying there is the submission); undefined for any other assignment. */
export function gradedDiscussionPath(courseId: number, a: Pick<Assignment, 'submission_types' | 'discussion_topic'>): string | undefined {
  const topicId = (a.submission_types ?? []).includes('discussion_topic') ? a.discussion_topic?.id : undefined;
  return topicId != null ? `/courses/${courseId}/discussions/${topicId}` : undefined;
}

/** An address Canvas gave (often root-relative, like `/courses/1/…`) made absolute on the Canvas host. */
export function canvasHref(baseUrl: string | null | undefined, url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, baseUrl || undefined).href;
  } catch {
    return undefined;
  }
}

/** Where Canvas shows one classmate's work for the student to review (by name, or by anonymous id). */
export function peerReviewPath(courseId: number, assignmentId: number, task: Pick<PeerReviewTask, 'userId' | 'anonymousId'>): string | undefined {
  const base = `/courses/${courseId}/assignments/${assignmentId}`;
  if (task.userId != null && Number.isFinite(task.userId)) return `${base}/submissions/${task.userId}`;
  if (task.anonymousId) return `${base}/anonymous_submissions/${encodeURIComponent(task.anonymousId)}`;
  return undefined;
}

/** Whose work a peer review is of, as Canvas addresses it: by user id, else by the submission's anonymous id. */
export function revieweeOf(task: Pick<PeerReviewTask, 'userId' | 'anonymousId'>): Reviewee | null {
  if (task.userId != null && Number.isFinite(task.userId)) return { userId: Number(task.userId) };
  return task.anonymousId ? { anonymousId: task.anonymousId } : null;
}

/** A reviewee as one URL segment ("user-7", "anonymous-aB3x"), and back (null for anything else). */
export function revieweeKey(who: Reviewee): string {
  return 'userId' in who ? `user-${who.userId}` : `anonymous-${who.anonymousId}`;
}
export function parseRevieweeKey(key: string | undefined): Reviewee | null {
  const user = /^user-(\d+)$/.exec(key ?? '');
  if (user) return { userId: Number(user[1]) };
  const anonymous = /^anonymous-(.+)$/.exec(key ?? '');
  return anonymous ? { anonymousId: anonymous[1] } : null;
}

/** The Courseline page where the student reviews one classmate's work; undefined when Canvas named nobody. */
export function peerReviewPagePath(courseId: number, assignmentId: number, task: Pick<PeerReviewTask, 'userId' | 'anonymousId'>): string | undefined {
  const who = revieweeOf(task);
  return who ? `/courses/${courseId}/assignments/${assignmentId}/peer-reviews/${encodeURIComponent(revieweeKey(who))}` : undefined;
}

/** The task for one reviewee among the student's peer reviews. */
export function taskFor<T extends Pick<PeerReviewTask, 'userId' | 'anonymousId'>>(tasks: T[], who: Reviewee): T | undefined {
  return tasks.find((task) => ('userId' in who ? task.userId != null && Number(task.userId) === who.userId : task.anonymousId === who.anonymousId));
}

export type PeerReviewStatus = 'done' | 'todo' | 'waiting';
/** Its label's colors: those of all other work. */
export const PEER_REVIEW_CLASSES: Record<PeerReviewStatus, string> = { done: TONE_CLASSES.done, todo: TONE_CLASSES.todo, waiting: 'bg-fill text-muted' };

/** Done once the review is completed; waiting while the classmate has handed in nothing; else to do. */
export function peerReviewStatus(task: Pick<PeerReviewTask, 'workflowState' | 'available'>): PeerReviewStatus {
  if (task.workflowState === 'completed') return 'done';
  return task.available === false ? 'waiting' : 'todo';
}

/**
 * Attempts allowed, used and left; null when unlimited (Canvas sends -1 or null). Extra attempts a teacher granted
 * (`extra_attempts`) add to the allowance. A submission with no attempt number (an automatic zero for missing work,
 * or a grade given before anything was handed in) has used none.
 */
export function attemptsInfo(
  a: Pick<Assignment, 'allowed_attempts'>,
  sub: Pick<Submission, 'attempt' | 'workflow_state' | 'extra_attempts'> | undefined,
): { allowed: number; used: number; left: number } | null {
  if (a.allowed_attempts == null || a.allowed_attempts <= 0) return null;
  const allowed = a.allowed_attempts + Math.max(sub?.extra_attempts ?? 0, 0);
  const used = sub && sub.workflow_state !== 'unsubmitted' ? Math.max(sub.attempt ?? 0, 0) : 0;
  return { allowed, used, left: Math.max(allowed - used, 0) };
}

/**
 * The attempts in a submission's history that were handed in, oldest first, one per attempt number (the last entry
 * for a number wins: Canvas adds a history entry when an attempt is graded). Entries without an attempt number
 * (a grade given before anything was handed in) are left out.
 */
export function submittedAttempts(history: SubmissionAttempt[] | undefined): SubmissionAttempt[] {
  const byNumber = new Map<number, SubmissionAttempt>();
  for (const h of history ?? []) {
    if (h.attempt == null || h.attempt < 1 || h.workflow_state === 'unsubmitted') continue;
    byNumber.set(h.attempt, h);
  }
  return [...byNumber.values()].sort((a, b) => a.attempt! - b.attempt!);
}

/** One attempt of the history as a submission, to show with SubmissionView. */
export function attemptSubmission(h: SubmissionAttempt): Submission {
  return { ...h, workflow_state: h.workflow_state ?? 'submitted' } as Submission;
}

/** A plagiarism tool's result for one handed-in file (or the text entry, `attachmentId` null). */
export interface Similarity {
  tool: 'turnitin' | 'vericite';
  attachmentId: number | null;
  /** The file's name; null for the text entry. */
  name: string | null;
  /** Percent, 0-100; null until scored. */
  score: number | null;
  /** Canvas's band for the score: "none" | "acceptable" | "warning" | "problem" | "failure". */
  state?: string;
  /** "scored" | "pending" | "error" (some tools leave it out once scored). */
  status?: string;
  reportUrl?: string;
}

/**
 * Every similarity result on a submission, from `turnitin_data` and `vericite_data` (keyed `attachment_<id>` per file,
 * `submission_<id>` for a text entry; other keys, like `provider`, are skipped). Files come in the submission's order.
 */
export function similarityReports(sub: Pick<Submission, 'attachments' | 'turnitin_data' | 'vericite_data'>): Similarity[] {
  const files = sub.attachments ?? [];
  const out: Similarity[] = [];
  for (const [tool, data] of [['turnitin', sub.turnitin_data], ['vericite', sub.vericite_data]] as const) {
    for (const [key, value] of Object.entries(data ?? {})) {
      const m = /^(attachment|submission)_(\d+)$/.exec(key);
      if (!m || !value || typeof value !== 'object') continue;
      const r = value as SimilarityReport;
      const n = r.similarity_score == null ? NaN : Number(r.similarity_score); // some tools send it as a string
      const score = Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
      const attachmentId = m[1] === 'attachment' ? Number(m[2]) : null;
      const file = attachmentId != null ? files.find((f) => Number(f.id) === attachmentId) : undefined;
      if (attachmentId != null && !file) continue; // a file of another attempt (the data covers every attempt)
      out.push({
        tool,
        attachmentId,
        name: file?.display_name ?? null,
        score,
        state: r.state || undefined,
        status: r.status || undefined,
        reportUrl: r.report_url || undefined,
      });
    }
  }
  const order = (s: Similarity) => (s.attachmentId == null ? -1 : files.findIndex((f) => Number(f.id) === s.attachmentId));
  return out.sort((a, b) => order(a) - order(b));
}

/** How a similarity result reads: the score, still being checked, or not checked. */
export function similarityStatus(s: Pick<Similarity, 'score' | 'status' | 'state'>): 'scored' | 'pending' | 'error' {
  if (s.status === 'error' || (s.score == null && s.state === 'failure')) return 'error';
  if (s.score != null) return 'scored';
  return 'pending';
}
