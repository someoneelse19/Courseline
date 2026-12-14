// Pure helpers for the assignment page (gaps/assignments): what a submission's fields mean for the student.
import type { Assignment } from '../api/types';

/** A graded discussion's page in Courseline (replying there is the submission); undefined for any other assignment. */
export function gradedDiscussionPath(courseId: number, a: Pick<Assignment, 'submission_types' | 'discussion_topic'>): string | undefined {
  const topicId = (a.submission_types ?? []).includes('discussion_topic') ? a.discussion_topic?.id : undefined;
  return topicId != null ? `/courses/${courseId}/discussions/${topicId}` : undefined;
}
