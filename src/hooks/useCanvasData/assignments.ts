// A course's assignments and the student's submissions; the assignment page (attempts, peer reviews, statuses,
// rubric assessments, quiz results).

import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import type { Reviewee, Submission } from '../../api/types';
import { readQuizResult } from '../../lib/quizResults';
import { useQuery } from '../useQuery';

export function useAssignments(courseId: number) {
  const api = useApi();
  return useQuery(`assignments:${courseId}`, () => api.getAssignments(courseId));
}

/** The student's group for a group assignment (them included). Token mode only; `enabled: false` asks nothing. */
export function useAssignmentTeammates(courseId: number, assignmentId: number, enabled: boolean) {
  const api = useApi();
  const { source, user } = useAuth();
  const ask = enabled && source === 'token' && !!user;
  return useQuery(ask ? `teammates:${courseId}:${assignmentId}` : 'teammates:none', async () => (ask ? api.getAssignmentTeammates(courseId, assignmentId, Number(user!.id)) : []));
}

/** The files the student handed in to a course's assignments (its Files tab). Token mode only: none otherwise. */
export function useSubmittedFiles(courseId: number) {
  const api = useApi();
  const { source } = useAuth();
  const ask = source === 'token';
  return useQuery(ask ? `submittedFiles:${courseId}` : 'submittedFiles:none', async () => (ask ? api.getSubmittedFiles(courseId) : []));
}

/**
 * Assignments across several courses at once (one request per course, in parallel). Each course goes through its own
 * entry, the one useAssignments reads, so the course screens and the cross-course ones share one copy.
 */
export function useAllAssignments(courseIds: number[]) {
  const api = useApi();
  const store = useQueryStore();
  return useQuery(`assignments:all:${courseIds.join(',')}`, async () =>
    (await Promise.all(courseIds.map((id) => store.ensure(`assignments:${id}`, () => api.getAssignments(id))))).flat(),
  );
}

export function useAssignment(courseId: number, assignmentId: number) {
  const api = useApi();
  return useQuery(`assignment:${courseId}:${assignmentId}`, () => api.getAssignment(courseId, assignmentId));
}

export function useMySubmission(courseId: number, assignmentId: number) {
  const api = useApi();
  return useQuery(`submission:${courseId}:${assignmentId}`, () => api.getMySubmission(courseId, assignmentId));
}

// --- Assignment page and submissions (gaps/assignments) ---------------------------------------------------------------

/** Every attempt of the student's submission (`submission_history`), for the attempt switcher and quiz results. Token mode. */
export function useSubmissionHistory(courseId: number, assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `submissionHistory:${courseId}:${assignmentId}` : 'submissionHistory:none', async () =>
    enabled ? ((await api.getMySubmission(courseId, assignmentId, { history: true })).submission_history ?? []) : [],
  );
}

/** Classmates' work the student was asked to review (token mode, assignments with peer reviews). */
export function usePeerReviewTasks(assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `peerReviews:${assignmentId}` : 'peerReviews:none', async () => (enabled ? api.getPeerReviewTasks(assignmentId) : []));
}

/** The school's own submission statuses for a course (only asked when a submission has one). Token mode only. */
export function useCustomGradeStatuses(courseId: number, enabled: boolean) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && source === 'token';
  return useQuery(ask ? `customStatuses:${courseId}` : 'customStatuses:none', async () => (ask ? api.getCustomGradeStatuses(courseId) : []));
}

/** Whether the rubric takes a self-assessment, and where assessments go (token mode, assignments with a rubric). */
export function useRubricSelfAssessment(assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `rubricSelf:${assignmentId}` : 'rubricSelf:none', async () => (enabled ? api.getRubricSelfAssessment(assignmentId) : null));
}

/** The rubrics filled in for one submission that the student may see (token mode; [] when Canvas will not say). */
export function useRubricAssessments(submissionId: number | null | undefined) {
  const api = useApi();
  const { source } = useAuth();
  const ask = submissionId != null && source === 'token';
  return useQuery(ask ? `rubricAssessments:${submissionId}` : 'rubricAssessments:none', async () => (ask ? api.getRubricAssessments(submissionId) : []));
}

/** A classmate's work under peer review, with the comments the student may see (token mode). */
export function useClassmateSubmission(courseId: number, assignmentId: number, who: Reviewee | null) {
  const api = useApi();
  const key = who ? `classmateSubmission:${courseId}:${assignmentId}:${'userId' in who ? `user-${who.userId}` : `anonymous-${who.anonymousId}`}` : 'classmateSubmission:none';
  return useQuery(key, async () => (who ? api.getClassmateSubmission(courseId, assignmentId, who) : null));
}

/**
 * A classic quiz's latest finished attempt, question by question (lib/quizResults.ts, read as the Claude connector
 * reads it). Null when there is nothing to show. Token mode; `attempt` is in the key so a new attempt reloads it.
 */
export function useQuizResult(courseId: number, quiz: { id: number; title: string; assignmentId: number; points: number | null } | null, history: NonNullable<Submission['submission_history']> | undefined) {
  const api = useApi();
  const on = !!quiz && !!history;
  const latest = history?.[history.length - 1]?.attempt ?? 0;
  return useQuery(on ? `quizResult:${courseId}:${quiz.id}:${latest}` : 'quizResult:none', async () =>
    on ? readQuizResult(api, courseId, { id: quiz.id, title: quiz.title, assignment_id: quiz.assignmentId, points_possible: quiz.points }, history) : null,
  );
}
