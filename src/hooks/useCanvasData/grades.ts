// Grades area: the gradebook, grading periods and letter grading schemes.

import { useApi, useAuth } from '../../context/AuthContext';
import { useQuery } from '../useQuery';

/** The gradebook: every assignment, or with `gradingPeriodId` only that grading period's (grades area). */
export function useAssignmentGroups(courseId: number, gradingPeriodId?: number | null) {
  const api = useApi();
  const period = gradingPeriodId ?? undefined;
  return useQuery(period == null ? `assignmentGroups:${courseId}` : `assignmentGroups:${courseId}:period:${period}`, () => api.getAssignmentGroups(courseId, period));
}

// --- Grades area: grading periods ---

/** The course's grading periods; `skip` (Canvas said the course has none) asks nothing and gives []. */
export function useGradingPeriods(courseId: number, skip = false) {
  const api = useApi();
  return useQuery(skip ? `gradingPeriods:none` : `gradingPeriods:${courseId}`, () => (skip ? Promise.resolve([]) : api.getGradingPeriods(courseId)));
}

/** Canvas's own grade for one grading period (null period: nothing asked). */
export function usePeriodGrades(courseId: number, gradingPeriodId: number | null) {
  const api = useApi();
  return useQuery(gradingPeriodId == null ? 'periodGrades:none' : `periodGrades:${courseId}:${gradingPeriodId}`, () =>
    gradingPeriodId == null ? Promise.resolve(null) : api.getPeriodGrades(courseId, gradingPeriodId),
  );
}

// --- Grades area: letter grading schemes ---

/**
 * The course's letter grading scheme, when it names one (`grading_standard_id`); null when it names none, or Canvas
 * refuses it (and always in extension mode). Use `schemeFor` (lib/letterGrades.ts) for the letters to go by.
 */
export function useGradingStandard(courseId: number, standardId: number | null | undefined, enabled = true) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && standardId != null && source === 'token';
  return useQuery(ask ? `gradingStandard:${courseId}:${standardId}` : 'gradingStandard:none', () =>
    ask ? api.getGradingStandard(courseId, standardId!) : Promise.resolve(null),
  );
}
