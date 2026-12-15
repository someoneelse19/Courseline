// Pure helpers for the assignment page (gaps/assignments): what a submission's fields mean for the student.
import type { Assignment, PeerReviewTask, Submission } from '../api/types';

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

export type PeerReviewStatus = 'done' | 'todo' | 'waiting';

/** Done once the review is completed; waiting while the classmate has handed in nothing; else to do. */
export function peerReviewStatus(task: Pick<PeerReviewTask, 'workflowState' | 'available'>): PeerReviewStatus {
  if (task.workflowState === 'completed') return 'done';
  return task.available === false ? 'waiting' : 'todo';
}

/** Attempts allowed, used and left; null when unlimited (Canvas sends -1 or null). */
export function attemptsInfo(a: Pick<Assignment, 'allowed_attempts'>, sub: Pick<Submission, 'attempt' | 'workflow_state'> | undefined): { allowed: number; used: number; left: number } | null {
  const allowed = a.allowed_attempts;
  if (allowed == null || allowed <= 0) return null;
  const used = sub && sub.workflow_state !== 'unsubmitted' ? Math.max(sub.attempt ?? 1, 1) : 0;
  return { allowed, used, left: Math.max(allowed - used, 0) };
}
