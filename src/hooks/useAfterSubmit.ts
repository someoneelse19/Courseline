import { useCallback } from 'react';
import { useQueryStore, type QueryStore } from '../context/DataContext';

/**
 * Does a new submission change the data under `key`? The submission itself and its history, the assignment, the
 * course's assignment list and the cross-course ones built from it, the grades page's groups (any grading period), the
 * To Do, Calendar and All assignments (planner items carry the submission state), scores, missing work, the modules ("must submit" requirements), and the
 * files the student handed in to the course (its Files tab).
 */
export function changedBySubmit(key: string, courseId: number, assignmentId: number): boolean {
  const exact = [
    `submission:${courseId}:${assignmentId}`,
    `submissionHistory:${courseId}:${assignmentId}`,
    `assignment:${courseId}:${assignmentId}`,
    `assignments:${courseId}`,
    `assignmentGroups:${courseId}`,
    `modules:${courseId}`,
    'missingSubmissions',
    'gradedScores',
    `submittedFiles:${courseId}`,
  ];
  const prefixes = ['assignments:all:', `assignmentGroups:${courseId}:`, 'plannerItems:', `moduleItems:${courseId}:`];
  return exact.includes(key) || prefixes.some((p) => key.startsWith(p));
}

export function refreshAfterSubmit(store: Pick<QueryStore, 'refreshMatching'>, courseId: number, assignmentId: number): void {
  store.refreshMatching((key) => changedBySubmit(key, courseId, assignmentId));
}

/** Call after submitting, so every list shows it handed in at once instead of after the cache's 5 minutes. */
export function useAfterSubmit(courseId: number, assignmentId: number): () => void {
  const store = useQueryStore();
  return useCallback(() => refreshAfterSubmit(store, courseId, assignmentId), [store, courseId, assignmentId]);
}
