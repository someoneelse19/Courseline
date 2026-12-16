// The course menu and its tabs (syllabus, outcomes, quizzes, conferences, collaborations), staff and classmates,
// a module item's place in its unit.

import { useCallback } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useQuery } from '../useQuery';

/** The course's Canvas menu (token mode; in extension mode it fails, and screens show what they did before). */
export function useCourseTabs(courseId: number) {
  const api = useApi();
  return useQuery(`tabs:${courseId}`, () => api.getCourseTabs(courseId));
}

// --- Course tabs (syllabus, outcomes, conferences, collaborations) ---

/** The course with its syllabus HTML. `enabled` false keeps it from loading (the tab bar asks only when it must). */
export function useCourseSyllabus(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `syllabus:${courseId}` : 'syllabus:none', async () => (enabled ? api.getCourseSyllabus(courseId) : null));
}

/** The student's past results on one outcome, once asked for (`enabled`); null when Canvas refuses them (token mode). */
export function useOutcomeHistory(courseId: number, userId: number | undefined, outcomeId: number, enabled: boolean) {
  const api = useApi();
  const on = enabled && userId !== undefined;
  return useQuery(on ? `outcomeHistory:${courseId}:${userId}:${outcomeId}` : 'outcomeHistory:none', async () => (on ? api.getOutcomeHistory(courseId, userId, outcomeId) : null));
}

/** The student's outcome results; null when Canvas refuses them (token mode). */
export function useOutcomeResults(courseId: number, userId: number | undefined, enabled = true) {
  const api = useApi();
  const on = enabled && userId !== undefined;
  return useQuery(on ? `outcomes:${courseId}:${userId}` : 'outcomes:none', async () => (on ? api.getOutcomeResults(courseId, userId) : null));
}

/** The course's classic quizzes, practice quizzes and surveys included; null when Canvas refuses them or without a token. */
export function useCourseQuizzes(courseId: number) {
  const api = useApi();
  const { source } = useAuth();
  const token = source === 'token';
  return useQuery(token ? `courseQuizzes:${courseId}` : 'courseQuizzes:none', async () => (token ? api.getCourseQuizzes(courseId) : null));
}

/** The course's web conferences; null when Canvas refuses them (token mode). */
export function useConferences(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `conferences:${courseId}` : 'conferences:none', async () => (enabled ? api.getConferences(courseId) : null));
}

/** The course's collaborations; null when Canvas refuses them (token mode). */
export function useCollaborations(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `collaborations:${courseId}` : 'collaborations:none', async () => (enabled ? api.getCollaborations(courseId) : null));
}
// --- end course tabs ---

/** A course's teachers and TAs (token mode; New message). */
export function useCourseStaff(courseId: number | null, enabled = true) {
  const api = useApi();
  const on = enabled && courseId !== null;
  return useQuery(on ? `staff:${courseId}` : 'staff:none', async () => (on ? api.getCourseStaff(courseId) : []));
}

/** Some of a course's students: a name search, given ids, or the first by name (token mode; New message). */
export function useClassmates(courseId: number | null, q: { term?: string; userIds?: number[] }, enabled = true) {
  const api = useApi();
  const key = q.userIds ? `ids=${q.userIds.join(',')}` : `term=${(q.term ?? '').trim().toLowerCase()}`;
  const on = enabled && courseId !== null;
  return useQuery(on ? `classmates:${courseId}:${key}` : 'classmates:none', async () => (on ? api.findClassmates(courseId, q) : []));
}

/** Teachers, TAs and classmates of a course: who the student can message about it. */
export function useCourseRecipients(courseId: number | null) {
  const api = useApi();
  return useQuery(`recipients:${courseId ?? 'none'}`, async () => (courseId ? api.getCourseRecipients(courseId) : []));
}

// ── modules-links: module progress and the item sequence ──

/** Reloads a course's modules (after marking an item done or viewed), with useModules' own key and fetcher. */
export function useRefreshModules(courseId: number) {
  const api = useApi();
  const store = useQueryStore();
  return useCallback(() => store.load(`modules:${courseId}`, () => api.getModules(courseId), true), [store, api, courseId]);
}

/**
 * Where an item sits in the course's modules (prev / next), with a token only: the extension cannot ask. `assetType`
 * `ModuleItem` asks for one module item by its id (the row it was opened from).
 */
export function useModuleItemSequence(courseId: number, assetType: 'Assignment' | 'Discussion' | 'Page' | 'Quiz' | 'ModuleItem', assetId: number | string | null) {
  const api = useApi();
  const on = useAuth().source === 'token' && assetId !== null && assetId !== '';
  return useQuery(on ? `moduleSequence:${courseId}:${assetType}:${assetId}` : 'moduleSequence:none', async () =>
    on ? api.getModuleItemSequence(courseId, assetType, assetId) : { items: [] },
  );
}
